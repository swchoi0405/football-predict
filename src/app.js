import { createStore } from "./store.js";
import { COMPETITIONS, PICKS, isLocked, validatePrediction, groupByKstDate, kstTime } from "./logic.js";
import "./touch-guard.js";

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const state = { user: null, matches: [], preds: {}, comp: "ALL", tab: "upcoming", drafts: {} };
let store;
let unsubPreds = () => {};
let unsubMatches = () => {};

async function main() {
  try {
    store = await createStore();
  } catch (e) {
    $("#app").innerHTML = `<div class="center"><p>서버에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.</p><button class="primary" onclick="location.reload()">새로고침</button></div>`;
    console.error(e);
    return;
  }
  $("#demo-badge").hidden = !store.demo;
  let watchingUid = null;
  store.onUser((u) => {
    state.user = u;
    // 경기/예측 읽기는 로그인한 사람만 허용되므로(firestore.rules) 로그인 후에 구독한다.
    if ((u?.uid || null) !== watchingUid) {
      watchingUid = u?.uid || null;
      unsubPreds(); unsubMatches();
      state.preds = {}; state.matches = [];
      if (u) {
        unsubMatches = store.watchMatches((m) => { state.matches = m; render(); }, onLoadError);
        unsubPreds = store.watchMyPredictions((p) => { state.preds = p; render(); }, onLoadError);
      }
    }
    render();
  });
  setInterval(render, 30_000); // 킥오프 마감을 화면에도 반영
  bindEvents();
}

function render() {
  const root = $("#app");
  if (!state.user) { root.innerHTML = loginView(); return; }
  if (!state.user.nickname) { root.innerHTML = nicknameView(); return; }
  $("#me").textContent = state.user.nickname;
  $("#me").hidden = false;
  renderChips();
  const now = Date.now();
  const list = state.matches
    .filter((m) => state.comp === "ALL" || m.competition === state.comp)
    .filter((m) => (state.tab === "upcoming" ? !isLocked(m, now) : isLocked(m, now)));
  if (state.tab === "results") list.reverse();
  const groups = groupByKstDate(list);
  if (state.tab === "results") groups.reverse();
  root.innerHTML = groups.length
    ? groups.map(([day, ms]) => `<section class="day"><h2>${esc(day)}</h2>${ms.map((m) => card(m, now)).join("")}</section>`).join("")
    : `<p class="empty">${state.tab === "upcoming" ? "예측할 수 있는 경기가 없어요." : "지난 경기가 없어요."}</p>`;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === state.tab));
}

function renderChips() {
  const codes = ["ALL", ...Object.keys(COMPETITIONS)];
  $("#chips").innerHTML = codes.map((c) => `<button data-comp="${c}" class="${state.comp === c ? "on" : ""}">${c === "ALL" ? "전체" : COMPETITIONS[c]}</button>`).join("");
}

function team(t, side) {
  const crest = t.crest ? `<img src="${esc(t.crest)}" alt="" loading="lazy">` : `<span class="tla">${esc(t.tla || "?")}</span>`;
  return `<div class="team ${side}">${crest}<span class="name">${esc(t.shortName || t.name)}</span></div>`;
}

function card(m, now) {
  const locked = isLocked(m, now);
  const saved = state.preds[m.id];
  const draft = state.drafts[m.id] || saved || {};
  const sc = m.score?.home != null ? `${m.score.home} : ${m.score.away}` : "vs";
  const statusText = { IN_PLAY: "진행 중", PAUSED: "하프타임", FINISHED: "종료", POSTPONED: "연기", CANCELLED: "취소", SUSPENDED: "중단" }[m.status] || kstTime(m.utcDate);
  const head = `<div class="meta"><span class="comp">${esc(COMPETITIONS[m.competition] || m.competition)}</span><span>${statusText}</span></div>
    <div class="teams">${team(m.home, "home")}<div class="score">${sc}</div>${team(m.away, "away")}</div>`;

  if (locked) {
    let mine = `<p class="mine none">예측 안 함</p>`;
    if (saved) {
      const s = saved.scoreHome != null ? ` · ${saved.scoreHome}:${saved.scoreAway}` : "";
      const r = m.result90;
      const hit = r ? (r.outcome === saved.pick ? (saved.scoreHome === r.home && saved.scoreAway === r.away ? "exact" : "hit") : "miss") : "";
      const label = { exact: "스코어 적중!", hit: "승무패 적중", miss: "빗나감" }[hit] || "결과 대기";
      mine = `<p class="mine ${hit}">내 예측: ${PICKS[saved.pick]}${s} <b>${label}</b></p>`;
    }
    return `<article class="match locked" data-id="${esc(m.id)}">${head}${mine}</article>`;
  }

  const btns = Object.entries(PICKS).map(([k, v]) => `<button class="pick ${draft.pick === k ? "on" : ""}" data-pick="${k}">${v}</button>`).join("");
  const dirty = state.drafts[m.id] !== undefined;
  return `<article class="match" data-id="${esc(m.id)}">${head}
    <div class="picks">${btns}</div>
    <div class="exact"><span>스코어(선택)</span>
      <input type="number" inputmode="numeric" min="0" max="20" data-side="scoreHome" value="${draft.scoreHome ?? ""}">
      <span>:</span>
      <input type="number" inputmode="numeric" min="0" max="20" data-side="scoreAway" value="${draft.scoreAway ?? ""}">
      <button class="save" ${dirty ? "" : "disabled"}>${saved && !dirty ? "저장됨" : "저장"}</button>
    </div>
    <p class="err" hidden></p></article>`;
}

function loginView() {
  return `<div class="center"><h1>승부예측</h1><p>친구들과 재미로 하는 축구 승부예측이에요.<br>캐시는 현금으로 바꿀 수 없는 게임 포인트예요.</p>
    <button id="login" class="primary">Google로 로그인</button></div>`;
}

function nicknameView() {
  return `<form class="center" id="nick-form"><h1>닉네임</h1><p>친구들에게 보일 이름을 정해 주세요.</p>
    <input id="nick" maxlength="12" required placeholder="2~12자"><button class="primary">시작</button></form>`;
}

function bindEvents() {
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.id === "login") return store.signIn().catch((err) => alertBox(err.message));
    if (t.id === "me") { if (confirm("로그아웃할까요?")) store.signOut(); return; }
    if (t.dataset.comp) { state.comp = t.dataset.comp; return render(); }
    if (t.dataset.tab) { state.tab = t.dataset.tab; return render(); }
    const card = t.closest(".match");
    if (!card) return;
    const id = card.dataset.id;
    const draft = (state.drafts[id] ??= { ...(state.preds[id] || {}) });
    if (t.dataset.pick) { draft.pick = t.dataset.pick; return render(); }
    if (t.classList.contains("save")) {
      const m = state.matches.find((x) => x.id === id);
      const err = isLocked(m) ? "이미 마감된 경기예요." : validatePrediction(draft);
      const box = $(".err", card);
      if (err) { box.textContent = err; box.hidden = false; return; }
      t.disabled = true;
      try {
        await store.savePrediction(id, draft);
        delete state.drafts[id];
        render();
      } catch (ex) { box.textContent = "저장 실패: " + ex.message; box.hidden = false; t.disabled = false; }
    }
  });
  document.addEventListener("input", (e) => {
    const side = e.target.dataset.side;
    const card = e.target.closest(".match");
    if (!side || !card) return;
    const id = card.dataset.id;
    const draft = (state.drafts[id] ??= { ...(state.preds[id] || {}) });
    draft[side] = e.target.value;
    const save = $(".save", card);
    save.disabled = false; save.textContent = "저장";
  });
  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "nick-form") return;
    e.preventDefault();
    const v = $("#nick").value.trim();
    if (v.length < 2) return;
    await store.setNickname(v);
  });
}

function onLoadError(err) {
  console.error(err);
  alertBox("데이터를 불러오지 못했어요: " + (err.code || err.message));
}

function alertBox(msg) {
  const p = document.createElement("p");
  p.className = "toast"; p.textContent = msg;
  document.body.append(p);
  setTimeout(() => p.remove(), 4000);
}

main();
