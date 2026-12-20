# 용돈기입장 PWA — Firebase 연결 & 배포 가이드

이 앱은 **Firebase 설정 없이도 바로** 열어서 쓸 수 있어요. (로컬 데모 모드 · 이 기기의 저장소에만 저장)
가족 폰끼리 **실시간으로 함께 쓰려면** 아래 순서대로 무료 Firebase(Firebase Spark 요금제 · 0원)에 연결하고 배포하면 됩니다. 걸리는 시간은 10분 정도예요.

---

## 준비물
- Google 계정 1개 (무료)
- 이 폴더(`allowance-pwa`)의 파일들
- 배포용 PC의 터미널 (Node.js LTS가 설치되어 있으면 좋아요 — Firebase CLI 설치용)

> 💡 PC 없이 폰만으로도 Firebase 콘솔 설정(1~3단계)까지는 할 수 있지만, 실제 배포(4단계)는 Node.js가 있는 PC나 GitHub Actions 같은 환경에서 실행하는 것이 가장 간단합니다.

---

## 1단계. 무료 Firebase 프로젝트 만들기 (0원)
1. <https://console.firebase.google.com> 에 Google 계정으로 로그인합니다.
2. **프로젝트 추가(만들기)** 를 누릅니다.
3. 프로젝트 이름을 정합니다. (예: `uri-jip-yongdon`)
4. **Google Analytics** 설정은 꺼 두어도 됩니다. (켜도 무료 범위 안이지만 설정이 줄어들어요)
5. **프로젝트 만들기** → 생성될 때까지 잠시 기다립니다.

## 2단계. Cloud Firestore 데이터베이스 켜기
1. 왼쪽 메뉴 **빌드 → Firestore Database** 를 엽니다.
2. **데이터베이스 만들기** 를 누릅니다.
3. **프로덕션 모드로 시작** 을 선택합니다. (규칙은 다음 단계에서 배포할 `firestore.rules`로 바꿉니다)
4. **위치(Location)** 는 `asia-northeast3 (서울)` 을 권장합니다. → **사용 설정** → 준비될 때까지 기다립니다.

## 3단계. 웹 앱 등록 → `firebase-config.js` 에 설정 붙여넣기
1. 왼쪽 위 **프로젝트 개요(⚙️) → 프로젝트 설정** → **일반** 탭의 아래쪽 **내 앱** 영역에서 **웹(`</>`) 앱 추가** 를 누릅니다.
2. 앱 닉네임을 입력하고(예: `용돈기입장`) **Firebase Hosting 설정**은 체크하지 않아도 됩니다. → **앱 등록**.
3. 화면에 표시되는 `const firebaseConfig = { ... };` 값을 복사합니다.
4. 이 폴더의 **`firebase-config.js`** 파일을 열어 `firebaseConfig` 를 복사한 값으로 바꿉니다.

```js
export const firebaseConfig = {
  apiKey: 'AIza...복사한 값',
  authDomain: 'uri-jip-yongdon.firebaseapp.com',
  projectId: 'uri-jip-yongdon',
  storageBucket: 'uri-jip-yongdon.appspot.com',
  messagingSenderId: '123456789012',
  appId: '1:123456789012:web:abcdef123456',
};
```

5. 같은 파일 아래쪽의 **`ledgerId`** 도 가족만 아는 임의의 문자열로 바꿔 주세요. 예: `family-7f3k9q2x`.
   - 이 값을 같은 폰끼리만 서로 연결됩니다. (`default-family` 그대로 두면 추측하기 쉬워요!)
   - 앱 주소가 바뀌지 않으므로, 나중에 `ledgerId`만 바꾸고 다시 배포하면 기존 데이터와 분리해 새로 시작할 수 있습니다.

> ✅ `apiKey` 가 `YOUR_` 로 시작하지 않게 저장하면 앱은 자동으로 **실시간 동기화 모드**로 전환됩니다. (앱 오른쪽 위 배지가 "실시간 동기화 중"으로 바뀜)

## 4단계. Firebase Hosting + 보안 규칙 배포
Node.js(LTS)가 설치된 PC의 터미널에서 이 폴더로 이동한 뒤 아래를 순서대로 실행합니다.

```bash
# 1) Firebase CLI 설치 (처음 한 번만)
npm install -g firebase-tools

# 2) Google 계정으로 로그인 (브라우저 창이 열림)
firebase login

# 3) 이 폴더(downloads/allowance-pwa)로 이동
cd "allowance-pwa 폴더 경로"

# 4) 방금 만든 프로젝트와 연결 (프로젝트를 목록에서 선택)
firebase use --add

# 5) 배포 — Hosting(웹 주소) + Firestore 보안 규칙이 함께 올라갑니다
firebase deploy
```

- 배포가 끝나면 `Hosting URL` 이 주소처럼 표시됩니다: `https://uri-jip-yongdon.web.app`
- 이 주소를 폰 크롬/사파리에서 열면 됩니다.
- 보안 규칙(`firestore.rules`)은 `firebase.json` 의 `firestore.rules` 설정 덕분에 `firebase deploy` 때 **함께 배포**됩니다. (따로 배포하려면 `firebase deploy --only firestore:rules`)
- `firebase deploy` 대신 **Hosting만** 올리고 싶으면 `firebase deploy --only hosting`.

### 이 주소는 공개인데 괜찮을까요?
- 웹 주소 자체는 공개 URL이지만, 앱은 `ledgerId` 가 일치하는 문서만 읽고 씁니다. `ledgerId` 를 추측하기 어려운 값으로 바꿔 두면 사실상 가족만 접근할 수 있어요.
- `firestore.rules` 에는 데이터 형식 검증만 들어 있고, 지금은 **인증(Auth) 없이** `ledgerId` 를 아는 사람이 읽고 쓸 수 있습니다. 더 강한 보안이 필요하거나 외부인과 공유해야 한다면 Firebase **Authentication**(Google/이메일 로그인)을 붙이고 규칙에 `request.auth != null` 과 허용 사용자 목록 검사를 추가하세요. (`firestore.rules` 주석 참고)
- 주소를 유출하고 싶지 않다면 Firebase Hosting의 "비공개" 기능은 없으니, URL을 가족에게만 전달하세요.

## 5단계. 폰 홈 화면에 설치 & 잠금 설정
### Android (Chrome · 삼성 인터넷)
1. 위 배포 주소를 Chrome에서 엽니다.
2. 주소창 옆 **⋮ 메뉴 → 홈 화면에 추가(또는 앱 설치)** 를 누릅니다.
3. 홈 화면에 생긴 **용돈기입장** 아이콘으로 실행합니다.

### iPhone (Safari)
1. Safari에서 배포 주소를 엽니다. (Chrome이 아니라 **Safari**)
2. 아래 **공유(⬆️) 버튼 → 홈 화면에 추가** → **추가**.
3. 홈 화면의 **용돈기입장** 아이콘으로 실행합니다.

### 앱 안에서 잠금 켜기
1. 앱 아래 **설정** 탭 → **보안 설정**.
2. **앱 실행 시 비밀번호 잠금** 스위치를 켜고, 4자리 PIN을 두 번 입력해 설정합니다.
3. (지원 기기라면) **생체인식(지문/얼굴) 사용** 스위치를 켜면 기기 등록 창이 뜨고, 이후 잠금 화면 왼쪽 아래 지문 버튼으로 바로 풀 수 있어요.
   - 생체인식은 **HTTPS 주소 또는 localhost** 에서만 동작합니다. (Firebase Hosting 주소는 HTTPS라 OK)
   - 아이폰은 홈 화면에 추가한 **PWA(standalone)로 실행할 때** Face ID/Touch ID가 동작합니다.
   - 지원하지 않거나 취소되면 자동으로 PIN 입력으로 안내합니다.
4. 앱을 30초 이상 백그라운드에 두었다가 돌아오면 다시 잠깁니다.

## 6단계. 가족 폰 연결하기
- 같은 배포 주소를 가족 각자 폰에서 열고 **홈 화면에 추가**만 하면 끝입니다.
- 한 폰에서 사용자 추가·내역 입력·수정·삭제를 하면 **다른 폰에 실시간으로** 반영됩니다. (Firestore `onSnapshot`)
- 사용자별 잔액과 누적 잔액은 모든 기록을 시간순으로 다시 계산해 자동으로 맞춰집니다.

---

## 로컬에서 먼저 체험하기 (Firebase 없이)
- Firebase 설정이 비어 있으면 앱은 자동으로 **로컬 데모 모드**로 동작합니다.
- 브라우저 보안상 `index.html`을 파일로 직접 더블클릭(file://)하면 ES 모듈이 차단되므로, 아래처럼 간단한 정적 서버로 열어 보세요:
  ```bash
  cd "allowance-pwa 폴더 경로"
  python3 -m http.server 8080
  # 브라우저에서 http://localhost:8080
  ```
  (Node.js가 있다면 `npx serve .` 도 같은 역할을 합니다.)
- 로컬 데모 모드의 첫 실행 시에는 예시 데이터(석원 · 민수 · 영희)가 자동으로 채워집니다. (이 기기의 브라우저 저장소에만 저장)
- Firebase 모드에서는 빈 장부로 시작하므로, 첫 화면의 **+ 추가** 카드로 가족을 추가하면 됩니다.
- 4단계까지 마치고 Firebase Hosting 주소로 배포하면 폰에서는 별도 서버 없이 바로 열 수 있습니다.

## 자주 묻는 것 / 문제 해결
| 증상 | 해결 |
| --- | --- |
| 배지가 "로컬 데모 모드" 그대로 | `firebase-config.js` 의 `apiKey` 가 아직 `YOUR_...` 인지 확인하세요. 저장 후 새로고침. |
| "동기화 오류 — 연결을 확인해주세요" | ① `firebase deploy` 로 `firestore.rules` 가 배포됐는지 ② Firestore Database 가 만들어졌는지 ③ `firebase-config.js` 의 프로젝트 값이 맞는지 확인하세요. |
| 다른 폰과 데이터가 따로 보임 | 두 폰의 `ledgerId` 가 같은지 확인하세요. (다른 `ledgerId` 면 서로 다른 장부입니다) |
| 생체인식이 "지원하지 않아요" | HTTPS(배포 주소/localhost)인지, 기기에 지문·얼굴·화면 잠금이 등록돼 있는지 확인하세요. 아이폰은 홈 화면 추가 후 실행해야 합니다. |
| PIN을 잊어버림 | 브라우저 저장소를 지우면 PIN·생체인식 설정이 초기화됩니다. (이 기기의 앱 데이터만 삭제되며, Firestore의 가족 기록은 그대로 남습니다) |
| 기록 백업 | 설정 → 데이터 백업 → **JSON 내보내기 / 가져오기** |
| 무료 한도 | Firestore Spark 요금제: 하루 읽기 5만 건 · 쓰기 2만 건 · 삭제 2만 건 · 저장 1GiB. 가족 용돈기입장에는 충분합니다. |
| 코드를 수정한 뒤 | 다시 `firebase deploy` 만 하면 됩니다. (브라우저 새로고침 시 서비스 워커가 새 파일을 받아옵니다) |

## 파일 구성
| 파일 | 역할 |
| --- | --- |
| `index.html` | 앱 화면 뼈대 (홈 · 설정 · 바텀 시트 · 잠금 화면) |
| `styles.css` | 토스 스타일 UI · 다크 모드 · 모바일 퍼스트 스타일 |
| `app.js` | 잔액/누적 계산 · 화면 렌더링 · 입력/수정/삭제 · 잠금 흐름 |
| `security.js` | PIN(SHA-256 해시) · WebAuthn 생체인식 |
| `firebase-config.js` | Firebase 설정 값 · `ledgerId` |
| `firebase-sync.js` | Firestore 실시간 동기화(onSnapshot) + 로컬 데모 저장소 |
| `manifest.json` | PWA 설치 정보(이름·아이콘·테마색) |
| `sw.js` | 서비스 워커(오프라인 앱 껍데기 캐시) |
| `firestore.rules` | Firestore 보안 규칙 |
| `firebase.json` | Firebase Hosting · Firestore 배포 설정 |
| `icons/` | 앱 아이콘 (192 · 512 · maskable · apple-touch) |
| `fonts/` | Pretendard 가변 폰트 (오프라인 한글 타이포그래피 · SIL OFL 1.1) |

## 데이터 구조 (Firestore)
```
ledgers/{ledgerId}/members/{memberId}
  name: string, color: string, order: number, createdAt: number

ledgers/{ledgerId}/transactions/{txId}
  memberId: string, date: "YYYY-MM-DD", type: "income" | "expense",
  amount: integer, description: string, createdAt: number, updatedAt: number
```
