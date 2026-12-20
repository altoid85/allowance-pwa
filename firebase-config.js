/**
 * firebase-config.js
 *
 * Firebase 콘솔(https://console.firebase.google.com) → 프로젝트 설정 → 내 앱(웹)에서
 * 복사한 설정 값을 아래에 그대로 붙여넣으면 실시간 동기화 모드로 자동 전환됩니다.
 *
 * - 값이 "YOUR_" 로 시작하면 앱은 자동으로 "로컬 데모 모드"(이 기기의 localStorage에만 저장)로 동작합니다.
 * - 실시간으로 여러 폰이 같은 데이터를 보려면 firebaseConfig를 실제 값으로 바꾸고 Hosting에 배포하세요.
 *   자세한 순서는 DEPLOY_GUIDE.md 를 참고하세요.
 */

export const firebaseConfig = {
  apiKey: 'AIzaSyC_qTqL_0ybBVdDwDQ8la6nuZkPVuSbKKY',
  authDomain: 'allowancerecord-520e5.firebaseapp.com',
  projectId: 'allowancerecord-520e5',
  storageBucket: 'allowancerecord-520e5.firebasestorage.app',
  messagingSenderId: '483459394584',
  appId: '1:483459394584:web:126f206208bd3471c3e76d',
};

/**
 * 같은 가족이 함께 쓰는 "장부(ledger)" ID 입니다.
 * Firestore 경로: ledgers/{ledgerId}/members, ledgers/{ledgerId}/transactions
 *
 * 가족끼리만 쓰는 앱이라면 'default-family' 대신 추측하기 어려운 임의의 문자열
 * (예: 'family-7f3k9q2x')로 바꿔 두는 것이 훨씬 안전합니다. 같은 값을 쓰는 폰끼리만 서로 연결됩니다.
 */
export const ledgerId = 'fam-x5dijckiyubb';

/** 앱이 불러오는 Firebase JS SDK 버전 (CDN, 빌드 도구 불필요) */
export const FIREBASE_SDK_VERSION = '10.14.1';
