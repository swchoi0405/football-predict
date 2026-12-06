// Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹)에서 복사한 값을 넣는다.
// 이 값은 공개되어도 되는 값이다 (보안은 firestore.rules 와 API key referrer 제한이 담당).
// null 이거나 주소에 ?demo 가 있으면 데모 모드(가짜 데이터, 이 기기에만 저장)로 돈다.
export const firebaseConfig = {
  apiKey: "AIzaSyB8zWP5L5ijCcPembn9KyvP3sM2x55ARhk",
  authDomain: "football-predict-7be1b.firebaseapp.com",
  projectId: "football-predict-7be1b",
  storageBucket: "football-predict-7be1b.firebasestorage.app",
  messagingSenderId: "445230633550",
  appId: "1:445230633550:web:8bf49a114583cff0d4e91f",
};

export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/11.0.2";
