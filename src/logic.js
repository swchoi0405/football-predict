// 화면과 상관없는 순수 함수들. node --test 로 테스트한다.

export const COMPETITIONS = {
  PL: "프리미어리그",
  CL: "챔피언스리그",
  EL: "유로파리그",
  PD: "라리가",
  BL1: "분데스리가",
  SA: "세리에A",
  FL1: "리그1",
  WC: "월드컵",
};

export const PICKS = { H: "홈 승", D: "무", A: "원정 승" };

const OPEN_STATUSES = new Set(["SCHEDULED", "TIMED"]);

/** 킥오프 시간이 지났거나 경기가 이미 시작/취소되면 예측을 막는다. */
export function isLocked(match, now = Date.now()) {
  if (!OPEN_STATUSES.has(match.status)) return true;
  return new Date(match.utcDate).getTime() <= now;
}

/** 스코어 입력이 있으면 승무패와 맞는지 확인한다. 반환: 에러 메시지 또는 null */
export function validatePrediction({ pick, scoreHome, scoreAway }) {
  if (!PICKS[pick]) return "승무패를 골라 주세요.";
  const hasH = scoreHome !== null && scoreHome !== undefined && scoreHome !== "";
  const hasA = scoreAway !== null && scoreAway !== undefined && scoreAway !== "";
  if (hasH !== hasA) return "스코어는 양쪽 다 입력하거나 둘 다 비워 주세요.";
  if (!hasH) return null;
  const h = Number(scoreHome), a = Number(scoreAway);
  if (![h, a].every((n) => Number.isInteger(n) && n >= 0 && n <= 20)) return "스코어는 0~20 사이 정수예요.";
  const implied = h > a ? "H" : h < a ? "A" : "D";
  if (implied !== pick) return `스코어 ${h}:${a} 는 '${PICKS[implied]}'라서 고른 승무패와 달라요.`;
  return null;
}

/** 한국 시간 기준 날짜별로 묶는다. 반환: [[ "12월 7일 (일)", [match...] ], ...] */
export function groupByKstDate(matches) {
  const fmt = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });
  const sorted = [...matches].sort((a, b) => a.utcDate.localeCompare(b.utcDate) || a.id.localeCompare(b.id));
  const groups = new Map();
  for (const m of sorted) {
    const key = fmt.format(new Date(m.utcDate));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  return [...groups.entries()];
}

export function kstTime(utcDate) {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(utcDate));
}

export function predictionId(matchId, uid) {
  return `${matchId}_${uid}`;
}
