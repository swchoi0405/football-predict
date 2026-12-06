// 데모 모드용 가짜 경기. 지금 시각 기준으로 만든다.
const T = (name, tla) => ({ id: tla, name, shortName: name, tla, crest: null });
const pairs = [
  ["PL", T("Arsenal", "ARS"), T("Chelsea", "CHE")],
  ["PL", T("Liverpool", "LIV"), T("Man City", "MCI")],
  ["PD", T("Real Madrid", "RMA"), T("Barcelona", "FCB")],
  ["BL1", T("Bayern", "FCB"), T("Dortmund", "BVB")],
  ["SA", T("Inter", "INT"), T("Milan", "MIL")],
  ["FL1", T("PSG", "PSG"), T("Marseille", "OM")],
  ["CL", T("Man United", "MUN"), T("Juventus", "JUV")],
  ["EL", T("Tottenham", "TOT"), T("Roma", "ROM")],
];

export function demoMatches(now = Date.now()) {
  const H = 3600e3;
  const offsets = [-50, -26, -0.5, 3, 7, 27, 31, 52];
  return pairs.map(([code, home, away], i) => {
    const utcDate = new Date(Math.round((now + offsets[i] * H) / 900e3) * 900e3).toISOString();
    const done = offsets[i] < -2;
    const live = !done && offsets[i] < 0;
    const sc = done ? [[2, 1], [1, 1]][i % 2] : [null, null];
    return {
      id: `demo${i}`, competition: code, utcDate,
      status: done ? "FINISHED" : live ? "IN_PLAY" : "TIMED",
      home, away, score: { home: sc[0], away: sc[1] },
      result90: done ? { home: sc[0], away: sc[1], outcome: sc[0] > sc[1] ? "H" : sc[0] < sc[1] ? "A" : "D" } : null,
    };
  });
}
