// 데이터 계층. Firebase 가 설정되어 있으면 Firestore, 아니면 데모(localStorage)를 쓴다.
// 화면 코드(app.js)는 이 인터페이스만 쓴다:
//   onUser(cb)          로그인 상태가 바뀔 때 cb(user|null). user = { uid, nickname }
//   signIn() / signOut()
//   setNickname(name)
//   watchMatches(cb)    cb(matches[])
//   watchMyPredictions(cb)  cb({ [matchId]: prediction })
//   savePrediction(matchId, { pick, scoreHome, scoreAway })
//   deletePrediction(matchId)
import { firebaseConfig, FIREBASE_SDK } from "./config.js";
import { demoMatches } from "./demo-data.js";
import { predictionId } from "./logic.js";

const PAST_DAYS = 3;
const FUTURE_DAYS = 14;

export function isDemo() {
  return !firebaseConfig || new URLSearchParams(location.search).has("demo");
}

export async function createStore() {
  return isDemo() ? createDemoStore() : createFirebaseStore();
}

function toScore(v) {
  return v === "" || v === null || v === undefined ? null : Number(v);
}

// ---------------------------------------------------------------- demo
function createDemoStore() {
  const KEY = "fp-demo";
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"user":null,"preds":{}}');
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const userCbs = [], predCbs = [];
  const emitUser = () => userCbs.forEach((cb) => cb(load().user));
  const emitPreds = () => predCbs.forEach((cb) => cb(load().preds));
  return {
    demo: true,
    onUser(cb) { userCbs.push(cb); cb(load().user); },
    async signIn() { const s = load(); s.user = { uid: "demo", nickname: s.user?.nickname || "" }; save(s); emitUser(); },
    async signOut() { const s = load(); s.user = null; save(s); emitUser(); },
    async setNickname(name) { const s = load(); s.user.nickname = name; save(s); emitUser(); },
    watchMatches(cb) { cb(demoMatches()); return () => {}; },
    watchMyPredictions(cb) {
      predCbs.push(cb); cb(load().preds);
      return () => { const i = predCbs.indexOf(cb); if (i >= 0) predCbs.splice(i, 1); };
    },
    async savePrediction(matchId, p) {
      const s = load();
      s.preds[matchId] = { matchId, pick: p.pick, scoreHome: toScore(p.scoreHome), scoreAway: toScore(p.scoreAway) };
      save(s); emitPreds();
    },
    async deletePrediction(matchId) { const s = load(); delete s.preds[matchId]; save(s); emitPreds(); },
  };
}

// ---------------------------------------------------------------- firebase
async function createFirebaseStore() {
  const { initializeApp } = await import(`${FIREBASE_SDK}/firebase-app.js`);
  const A = await import(`${FIREBASE_SDK}/firebase-auth.js`);
  const F = await import(`${FIREBASE_SDK}/firebase-firestore.js`);

  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  let current = null;
  let unsubUserDoc = () => {};

  return {
    demo: false,
    onUser(cb) {
      A.onAuthStateChanged(auth, (u) => {
        unsubUserDoc();
        if (!u) { current = null; cb(null); return; }
        unsubUserDoc = F.onSnapshot(F.doc(db, "users", u.uid), (snap) => {
          current = { uid: u.uid, nickname: snap.data()?.nickname || "" };
          cb(current);
        });
      });
    },
    async signIn() {
      await A.signInWithPopup(auth, new A.GoogleAuthProvider());
    },
    async signOut() { await A.signOut(auth); },
    async setNickname(name) {
      const ref = F.doc(db, "users", current.uid);
      const snap = await F.getDoc(ref);
      if (snap.exists()) await F.updateDoc(ref, { nickname: name });
      else await F.setDoc(ref, { nickname: name, createdAt: F.serverTimestamp() });
    },
    watchMatches(cb, onError) {
      const day = 86400e3;
      const from = new Date(Date.now() - PAST_DAYS * day).toISOString();
      const to = new Date(Date.now() + FUTURE_DAYS * day).toISOString();
      const q = F.query(F.collection(db, "matches"), F.where("utcDate", ">=", from), F.where("utcDate", "<=", to), F.orderBy("utcDate"));
      return F.onSnapshot(q, (s) => cb(s.docs.map((d) => d.data())), onError);
    },
    watchMyPredictions(cb, onError) {
      const q = F.query(F.collection(db, "predictions"), F.where("uid", "==", current.uid));
      return F.onSnapshot(q, (s) => {
        const out = {};
        s.docs.forEach((d) => { out[d.data().matchId] = d.data(); });
        cb(out);
      }, onError);
    },
    async savePrediction(matchId, p) {
      await F.setDoc(F.doc(db, "predictions", predictionId(matchId, current.uid)), {
        uid: current.uid, matchId, pick: p.pick,
        scoreHome: toScore(p.scoreHome), scoreAway: toScore(p.scoreAway),
        updatedAt: F.serverTimestamp(),
      });
    },
    async deletePrediction(matchId) {
      await F.deleteDoc(F.doc(db, "predictions", predictionId(matchId, current.uid)));
    },
  };
}
