import test from "node:test";
import assert from "node:assert/strict";
import { isLocked, validatePrediction, groupByKstDate, kstTime } from "../../src/logic.js";

const m = (o) => ({ id: "1", status: "TIMED", utcDate: "2026-12-07T12:00:00Z", ...o });

test("킥오프 전에는 열려 있고 이후엔 잠긴다", () => {
  const ko = Date.parse("2026-12-07T12:00:00Z");
  assert.equal(isLocked(m(), ko - 1000), false);
  assert.equal(isLocked(m(), ko), true);
  assert.equal(isLocked(m({ status: "IN_PLAY" }), ko - 1000), true);
  assert.equal(isLocked(m({ status: "POSTPONED" }), ko - 1000), true);
});

test("예측 검증", () => {
  assert.equal(validatePrediction({ pick: "H" }), null);
  assert.equal(validatePrediction({ pick: "H", scoreHome: 2, scoreAway: 1 }), null);
  assert.equal(validatePrediction({ pick: "D", scoreHome: "1", scoreAway: "1" }), null);
  assert.match(validatePrediction({ pick: "H", scoreHome: 0, scoreAway: 1 }), /원정 승/);
  assert.match(validatePrediction({ pick: "H", scoreHome: 2, scoreAway: "" }), /양쪽/);
  assert.match(validatePrediction({ pick: "X" }), /골라/);
  assert.match(validatePrediction({ pick: "H", scoreHome: 1.5, scoreAway: 0 }), /정수/);
});

test("한국 시간으로 날짜를 나눈다 (UTC 15:00 = KST 다음날 0시)", () => {
  const g = groupByKstDate([m({ id: "a", utcDate: "2026-12-07T14:59:00Z" }), m({ id: "b", utcDate: "2026-12-07T15:00:00Z" })]);
  assert.equal(g.length, 2);
  assert.match(g[0][0], /12월 7일/);
  assert.match(g[1][0], /12월 8일/);
  assert.equal(kstTime("2026-12-07T15:00:00Z"), "00:00");
});
