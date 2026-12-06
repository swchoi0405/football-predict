import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import fetch_matches as fm


def match(id_, status="FINISHED", ft=(2, 1), rt=None, winner="HOME_TEAM", duration="REGULAR", code="PL"):
    score = {"winner": winner, "duration": duration,
             "fullTime": {"home": ft[0], "away": ft[1]}}
    if rt:
        score["regularTime"] = {"home": rt[0], "away": rt[1]}
    return {"id": id_, "status": status, "utcDate": "2026-12-06T15:00:00Z",
            "competition": {"code": code, "name": "x"}, "season": {"startDate": "2026-08-15"},
            "homeTeam": {"id": 1, "name": "A FC"}, "awayTeam": {"id": 2, "name": "B FC"},
            "score": score, "matchday": 15, "stage": "REGULAR_SEASON"}


def test_regular_win():
    d = fm.normalize(match(1))
    assert d["id"] == "1" and d["season"] == "2026"
    assert d["result90"] == {"home": 2, "away": 1, "outcome": "H"}


def test_extra_time_uses_90min_result():
    # 90분 1-1, 연장 후 2-1 홈 승 -> 베팅 정산은 무승부
    d = fm.normalize(match(2, ft=(2, 1), rt=(1, 1), duration="EXTRA_TIME"))
    assert d["winner"] == "H"
    assert d["result90"] == {"home": 1, "away": 1, "outcome": "D"}


def test_not_finished_has_no_result():
    d = fm.normalize(match(3, status="TIMED", ft=(None, None), winner=None))
    assert d["result90"] is None


def test_date_chunks_cover_range():
    chunks = list(fm.date_chunks(date(2026, 12, 1), date(2026, 12, 18), 10))
    assert chunks == [(date(2026, 12, 1), date(2026, 12, 10)), (date(2026, 12, 11), date(2026, 12, 18))]


class FakeResp:
    def __init__(self, code, data=None):
        self.status_code, self._d, self.text, self.headers = code, data, "forbidden", {}
    def json(self):
        return self._d


class FakeApi:
    def get(self, path, params):
        if "/EL/" in path:
            return FakeResp(403)
        return FakeResp(200, {"matches": [match(hash(path) % 1000, code=path.split("/")[2])]})


def test_fetch_all_skips_forbidden_competition():
    docs, report = fm.fetch_all(FakeApi(), date(2026, 12, 6))
    assert report["EL"].startswith("HTTP 403")
    assert report["PL"].startswith("ok")
    assert {d["competition"] for d in docs} >= {"PL", "CL"}


def test_hash_stable():
    d = fm.normalize(match(1))
    assert fm.content_hash(d) == fm.content_hash(dict(reversed(list(d.items()))))
