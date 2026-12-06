"""football-data.org에서 경기 일정/결과를 받아 Firestore `matches` 컬렉션에 저장한다.

사용법
  python scripts/fetch_matches.py --dry-run        # Firestore 대신 data/matches.json 에 저장
  python scripts/fetch_matches.py                  # Firestore 에 저장 (GitHub Actions 용)

환경 변수
  FOOTBALL_DATA_TOKEN       football-data.org API key (필수)
  FIREBASE_SERVICE_ACCOUNT  Firebase service account JSON 문자열 (Firestore 저장 시 필수)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests

API_BASE = "https://api.football-data.org/v4"

# 수집 대상 대회. code 는 football-data.org 기준.
COMPETITIONS = {
    "PL": "Premier League",
    "CL": "UEFA Champions League",
    "EL": "UEFA Europa League",
    "PD": "La Liga",
    "BL1": "Bundesliga",
    "SA": "Serie A",
    "FL1": "Ligue 1",
    "WC": "FIFA World Cup",
}

PAST_DAYS = 3        # 결과 갱신용: 며칠 전 경기까지 다시 볼지
FUTURE_DAYS = 14     # 일정용: 며칠 뒤 경기까지 받을지
CHUNK_DAYS = 10      # 한 요청에 담을 최대 기간
REQUEST_GAP_SEC = 6.5  # 무료 플랜 10 req/min 제한 대응

OUTCOME = {"HOME_TEAM": "H", "AWAY_TEAM": "A", "DRAW": "D"}


def _team(t: dict | None) -> dict:
    t = t or {}
    return {
        "id": t.get("id"),
        "name": t.get("name"),
        "shortName": t.get("shortName"),
        "tla": t.get("tla"),
        "crest": t.get("crest"),
    }


def result_90(score: dict) -> dict | None:
    """정산 기준인 90분(정규시간) 결과. 연장/승부차기는 제외한다.

    연장이나 승부차기가 있었던 경기는 API 가 `regularTime` 을 따로 준다.
    없으면 `fullTime` 이 곧 90분 결과다.
    """
    src = score.get("regularTime") or score.get("fullTime") or {}
    h, a = src.get("home"), src.get("away")
    if h is None or a is None:
        return None
    outcome = "H" if h > a else "A" if a > h else "D"
    return {"home": h, "away": a, "outcome": outcome}


def normalize(m: dict) -> dict:
    """API 의 match 객체를 앱에서 쓸 형태로 바꾼다."""
    score = m.get("score") or {}
    full = score.get("fullTime") or {}
    status = m.get("status")
    comp = m.get("competition") or {}
    return {
        "id": str(m["id"]),
        "competition": comp.get("code"),
        "competitionName": comp.get("name"),
        "season": (m.get("season") or {}).get("startDate", "")[:4] or None,
        "matchday": m.get("matchday"),
        "stage": m.get("stage"),
        "utcDate": m.get("utcDate"),
        "status": status,
        "home": _team(m.get("homeTeam")),
        "away": _team(m.get("awayTeam")),
        "score": {"home": full.get("home"), "away": full.get("away")},
        "duration": score.get("duration"),
        "winner": OUTCOME.get(score.get("winner")),
        # 정산은 FINISHED 이고 result90 이 있는 경기만 한다.
        "result90": result_90(score) if status == "FINISHED" else None,
        "apiLastUpdated": m.get("lastUpdated"),
    }


def content_hash(doc: dict) -> str:
    return hashlib.sha1(json.dumps(doc, sort_keys=True).encode()).hexdigest()


def date_chunks(start: date, end: date, size: int):
    cur = start
    while cur <= end:
        stop = min(cur + timedelta(days=size - 1), end)
        yield cur, stop
        cur = stop + timedelta(days=1)


class Api:
    def __init__(self, token: str, session: requests.Session | None = None, gap: float = REQUEST_GAP_SEC):
        self.s = session or requests.Session()
        self.s.headers["X-Auth-Token"] = token
        self.gap = gap
        self._last = 0.0

    def get(self, path: str, params: dict) -> requests.Response:
        wait = self.gap - (time.monotonic() - self._last)
        if wait > 0:
            time.sleep(wait)
        for attempt in range(3):
            r = self.s.get(f"{API_BASE}{path}", params=params, timeout=30)
            self._last = time.monotonic()
            if r.status_code == 429:  # 요청 한도 초과: 잠시 쉬고 재시도
                time.sleep(int(r.headers.get("X-RequestCounter-Reset", "60")) + 1)
                continue
            return r
        return r


def fetch_all(api: Api, today: date) -> tuple[list[dict], dict]:
    """모든 대회의 경기를 받는다. 반환: (경기 목록, 대회별 상태 보고)"""
    start, end = today - timedelta(days=PAST_DAYS), today + timedelta(days=FUTURE_DAYS)
    matches: dict[str, dict] = {}
    report: dict[str, str] = {}
    for code in COMPETITIONS:
        count, error = 0, None
        for a, b in date_chunks(start, end, CHUNK_DAYS):
            r = api.get(f"/competitions/{code}/matches", {"dateFrom": a.isoformat(), "dateTo": b.isoformat()})
            if r.status_code != 200:
                # 403: 무료 플랜에 없는 대회. 다른 대회는 계속 진행한다.
                error = f"HTTP {r.status_code}: {r.text[:120]}"
                break
            for m in r.json().get("matches", []):
                doc = normalize(m)
                matches[doc["id"]] = doc
                count += 1
        report[code] = error or f"ok ({count} matches)"
    return list(matches.values()), report


def save_json(docs: list[dict], path: Path) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    docs = sorted(docs, key=lambda d: (d["utcDate"] or "", d["id"]))
    path.write_text(json.dumps(docs, ensure_ascii=False, indent=2), encoding="utf-8")
    return len(docs)


def save_firestore(docs: list[dict]) -> int:
    """바뀐 경기만 쓴다 (무료 할당량 절약)."""
    import firebase_admin
    from firebase_admin import credentials, firestore

    if not firebase_admin._apps:
        info = json.loads(os.environ["FIREBASE_SERVICE_ACCOUNT"])
        firebase_admin.initialize_app(credentials.Certificate(info))
    db = firestore.client()
    col = db.collection("matches")
    now = datetime.now(timezone.utc).isoformat()

    written = 0
    for i in range(0, len(docs), 100):
        part = docs[i:i + 100]
        refs = [col.document(d["id"]) for d in part]
        existing = {s.id: (s.to_dict() or {}).get("hash") for s in db.get_all(refs) if s.exists}
        batch = db.batch()
        for ref, d in zip(refs, part):
            h = content_hash(d)
            if existing.get(d["id"]) == h:
                continue
            # kickoff: Firestore rules 가 마감 시간을 비교할 수 있게 Timestamp 로도 저장
            kickoff = datetime.fromisoformat(d["utcDate"].replace("Z", "+00:00")) if d["utcDate"] else None
            batch.set(ref, {**d, "kickoff": kickoff, "hash": h, "fetchedAt": now}, merge=True)
            written += 1
        batch.commit()
    return written


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true", help="Firestore 대신 JSON 파일로 저장")
    p.add_argument("--out", default="data/matches.json")
    args = p.parse_args(argv)

    token = os.environ.get("FOOTBALL_DATA_TOKEN")
    if not token:
        print("FOOTBALL_DATA_TOKEN 환경 변수가 없습니다.", file=sys.stderr)
        return 2

    docs, report = fetch_all(Api(token), datetime.now(timezone.utc).date())
    for code, msg in report.items():
        print(f"{code:4} {COMPETITIONS[code]:24} {msg}")

    if args.dry_run:
        n = save_json(docs, Path(args.out))
        print(f"{n} matches -> {args.out}")
    else:
        n = save_firestore(docs)
        print(f"{len(docs)} matches fetched, {n} written to Firestore")

    # 모든 대회가 실패했으면 workflow 를 실패로 표시한다.
    return 1 if all(not v.startswith("ok") for v in report.values()) else 0


if __name__ == "__main__":
    sys.exit(main())
