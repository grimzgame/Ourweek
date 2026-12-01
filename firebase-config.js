/**
 * 우리의 주간 — Firebase 설정 파일
 *
 * 아래 값이 비어 있으면 앱은 자동으로 "로컬 테스트 모드"(localStorage)로 동작합니다.
 * 값을 채우면 Google 로그인 + Firestore 실시간 동기화 모드로 바뀝니다.
 *
 * 채우는 방법은 README.md 의 [3. Firebase 연결하기] 를 그대로 따라 하면 됩니다.
 */
window.PLANNER_FIREBASE_CONFIG = {
  // Firebase 콘솔 > 프로젝트 설정 > 내 앱 > SDK 설정 및 구성 에서 복사
  apiKey: "AIzaSyC0upnVAH50U7tGivHAk7CaS_8W1_e4qxg",
  authDomain: "ourplanesss.firebaseapp.com",
  projectId: "ourplanesss",
  storageBucket: "ourplanesss.firebasestorage.app",
  messagingSenderId: "916363146283",
  appId: "1:916363146283:web:d165ef6aa6c0a5d9de266e",

  // 이 두 사람만 접근할 수 있게 하는 이메일 화이트리스트 (소문자로)
  allowedEmails: [
    "lbthousand870924@gmail.com",
    "heechan0121@gmail.com",
  ],

  // Firestore 문서 경로: planners/{roomId}
  // 두 사람이 같은 roomId 를 쓰면 같은 플래너를 봅니다. (여러 개 만들 땐 값을 바꿔서)
  roomId: "our-week",
};
