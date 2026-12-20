# AI 유지보수 주의사항 (AI_MAINTENANCE.md)

이 문서는 다른 AI 또는 개발자가 이 프로젝트를 분석·유지보수할 때 **작업 전에 반드시 읽어야 할 규칙**을 정리한 문서입니다.
(최종 갱신: 2026-12-20, 대상 버전 v2.0)

---

## 1. 프로젝트 한눈에 보기

| 항목 | 내용 |
| --- | --- |
| 배포 주소 | https://altoid85.github.io/allowance-pwa/ |
| 저장소 | https://github.com/altoid85/allowance-pwa (`main` 브랜치 → GitHub Pages 자동 배포) |
| 기술 스택 | 무빌드 바닐라 HTML / CSS / ES Modules PWA + Firebase Firestore 실시간 동기화 (SDK `10.14.1`) + WebAuthn 생체인식 / PIN 잠금 |
| 현재 버전 | **v2.0** — 홈 `✎ 사용자 추가` 버튼, 하단 `홈 \| 내역 \| 설정` 3탭, `내역` 탭 최근 3개월 기본 조회·최초 기록일 표시·기간/유형 필터 |

- 빌드 도구가 없습니다. 파일을 직접 수정하고 저장소에 push 하면 그대로 배포됩니다.
- Firebase SDK는 CDN에서 ES Module로 불러오며(`firebase-config.js`의 `FIREBASE_SDK_VERSION`), `firebase-config.js`의 값이 `YOUR_`로 시작하면 자동으로 **로컬 데모 모드**(localStorage 저장)로 동작합니다.

---

## 2. 절대 건드리면 안 되는 것 (데이터 보존 필수)

> ⚠️ 아래 값이나 구조를 바꾸면 **이미 입력된 가족 데이터가 앱에서 보이지 않게 됩니다.** 특별한 요청이 없는 한 수정하지 마세요.

1. **`firebase-config.js`의 `firebaseConfig`와 `ledgerId`**
   - `firebaseConfig.projectId`: `allowancerecord-520e5`
   - `ledgerId`: `fam-x5dijckiyubb`
   - `firebaseConfig`의 다른 필드(`apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`, `appId`)와 `FIREBASE_SDK_VERSION`도 임의로 바꾸지 마세요.
   - `ledgerId`는 가족 데이터가 저장된 장부(ledger)의 주소입니다. 바꾸면 기존 데이터와 완전히 분리된 새 장부가 됩니다.

2. **Firestore 경로 구조**
   - `ledgers/{ledgerId}/members/{memberId}`
   - `ledgers/{ledgerId}/transactions/{txId}`
   - 필드 스키마(보안 규칙의 허용 키와 1:1):
     - member: `name`, `color`, `order`, `createdAt`
     - transaction: `memberId`, `date`(`YYYY-MM-DD`), `type`(`income` | `expense`), `amount`(0~100,000,000), `description`(≤100자), `createdAt`, `updatedAt`
   - 필드 이름·타입을 추가/변경하면 **`firestore.rules`의 `isValidMember` / `isValidTransaction`도 반드시 함께 수정**해야 저장이 거부되지 않습니다.

3. **`firestore.rules`**
   - Firebase 콘솔에 게시된 규칙과 어긋나지 않게 유지하세요. `firestore.rules`만 고치고 콘솔 게시(또는 `firebase deploy --only firestore:rules`)를 하지 않으면 실제 규칙은 바뀌지 않습니다.
   - 허용 키를 좁히는 `data.keys().hasOnly([...])` 검증이 있으므로, 앱에서 새 필드를 쓰기 시작하면 규칙도 같이 넓혀야 합니다.

4. **상대경로(`./`)와 `.nojekyll`**
   - `manifest.json`과 `sw.js`의 모든 경로는 `./` 상대경로입니다. GitHub Pages 서브경로(`/allowance-pwa/`) 배포에 필수이므로 절대경로(`/...`)로 바꾸지 마세요.
   - `index.html`의 자산 링크(`./styles.css`, `./app.js`, `./manifest.json`, `./icons/...`)도 상대경로를 유지하세요.
   - 저장소 루트의 `.nojekyll` 파일은 GitHub Pages가 정적 파일을 그대로 서빙하도록 하는 빈 파일입니다. 삭제하지 마세요.

---

## 3. 수정·배포 시 반드시 할 일 (재설치 없는 자동 업데이트)

앱은 서비스 워커(SW)와 브라우저 HTTP 캐시를 사용합니다. 파일을 고친 뒤 아래를 빠뜨리면 **사용자 폰에 변경사항이 반영되지 않습니다.**

1. **`sw.js`의 `CACHE_NAME` 버전 올리기**
   - 현재: `'allowance-pwa-v2'` → 다음 수정 시 `'allowance-pwa-v3'`처럼 반드시 올립니다.
   - 새 `CACHE_NAME`으로 설치되면 이전 캐시는 `activate` 단계에서 자동 삭제됩니다.

2. **정적 자산 쿼리스트링(`?v=`) 함께 올리기** (GitHub Pages HTTP 캐시 `max-age=600` 우회)
   - `index.html`: `./styles.css?v=2`, `./app.js?v=2` → `?v=3`
   - `sw.js`: `PRECACHE_URLS`의 `'./styles.css?v=2'`, `'./app.js?v=2'` → 같은 숫자로 함께 변경
   - CSS/JS를 바꾸지 않았더라도 `CACHE_NAME`을 올릴 때 숫자를 맞춰 두면 실수가 없습니다.

3. **앱 버전 표기 갱신**
   - `index.html` 설정 화면 하단: `용돈기입장 · PWA v2.0` → 새 버전에 맞게 갱신 (예: `PWA v2.1`).

4. **배포 확인**
   - `main` 브랜치에 push 하면 약 30~60초 후 GitHub Pages에 자동 반영됩니다.
   - 사용자 폰의 앱(PWA)은 **완전히 닫았다가 다시 열면** 새 서비스 워커가 적용됩니다. (앱 재설치 불필요, Firestore·localStorage 데이터 100% 보존)

5. **함께 갱신할 문서**
   - 버전이나 사용법이 바뀌면 `DEPLOY_GUIDE.md`와 이 문서의 버전 표기를 맞춰 주세요.

---

## 4. 주요 UX·설계 원칙 (유지해야 할 규칙)

1. **가계부가 아닌 "구성원 각자의 용돈기입장"**
   - 가구 전체를 합산하는 가계부가 아닙니다. `'전체'` 사용자 필터나 모든 사용자를 합산하는 뷰는 **넣지 않습니다.** 홈 화면은 사용자별 잔액 카드 그리드와, 선택한 사용자의 최근 내역만 보여 줍니다.

2. **사용자 추가 진입점**
   - 홈 화면 그리드에 큰 `+ 추가` 빈 카드를 두지 않습니다. 상단 헤더의 `✎ 사용자 추가` 버튼(`#btn-quick-add-user`)으로 추가합니다.

3. **`내역` 탭 동작**
   - 기본 선택 사용자는 홈 화면에서 선택한 사용자와 동기화됩니다.
   - 기본 조회 기간은 **최근 3개월**(`1개월` / `3개월` / `6개월` / `전체` / `사용자 지정`).
   - 필터 시트에는 선택한 사용자의 **최초 기록일**을 표시합니다(`최초 기록: YYYY-MM-DD`, 기록이 없으면 `아직 기록 없음`).

4. **하단 3탭 구조**
   - `홈` | `내역` | `설정` 3탭을 유지합니다. 입력은 플로팅 `+` 버튼(`#fab`)으로 엽니다.

5. **로컬 모드와 실시간 모드 모두 동작**
   - Firebase 설정이 없는 환경(로컬 데모 모드)에서도 앱이 열리고 저장되어야 합니다. 새 기능을 넣을 때는 두 모드 모두 확인하세요.

---

## 5. 파일 구성 요약

| 파일 | 역할 |
| --- | --- |
| `index.html` | 앱 껍데기(홈·내역·설정 3개 뷰, 바텀 시트, 모달). `?v=` 캐시 쿼리스트링 위치 |
| `styles.css` | 전체 스타일(라이트/다크 테마 지원) |
| `app.js` | 앱 로직 전부(상태, 렌더링, 내역/사용자 CRUD, 내역 탭 필터·요약, 탭 전환, SW 등록) |
| `security.js` | PIN 잠금(SHA-256 소금 해시, localStorage `allowance-pwa:security:v1`) · WebAuthn 생체인식 |
| `firebase-config.js` | Firebase 프로젝트 설정·`ledgerId`·SDK 버전 — **수정 금지 값 포함** |
| `firebase-sync.js` | Firestore 실시간 동기화 어댑터, 로컬 데모 모드(localStorage `allowance-pwa:data:v1`) |
| `manifest.json` | PWA 매니페스트(상대경로 `./`) |
| `sw.js` | 서비스 워커 — 네트워크 우선 + 오프라인 캐시, `CACHE_NAME` 버전 관리 |
| `firestore.rules` | Firestore 보안 규칙(유효성 검증 포함) |
| `firebase.json` | Firebase Hosting/Firestore 설정 |
| `.nojekyll` | GitHub Pages Jekyll 처리 비활성화용 빈 파일(저장소 루트) |
| `DEPLOY_GUIDE.md` | Firebase 연결·배포 안내 |
| `AI_MAINTENANCE.md` | 이 문서 — AI/개발자 유지보수 주의사항 |
| `icons/` | 앱 아이콘 4종(192, 512, 512 maskable, apple-touch-icon) |
| `fonts/` | Pretendard 가변 폰트(`PretendardVariable.woff2`) 및 라이선스 |

---

## 6. 작업 전 체크리스트 (요약)

- [ ] `firebase-config.js`의 `projectId`·`ledgerId`를 건드리지 않았는가?
- [ ] Firestore 경로·필드 스키마를 바꿨다면 `firestore.rules`도 함께 고쳤는가?
- [ ] `sw.js` `CACHE_NAME`을 올렸는가?
- [ ] `index.html`과 `sw.js`의 `?v=` 숫자를 함께 올렸는가?
- [ ] 앱 버전 표기(`PWA v2.0`)를 갱신했는가?
- [ ] 상대경로(`./`)와 `.nojekyll`을 유지했는가?
- [ ] `'전체'` 합산 뷰를 넣지 않는 등 UX 원칙을 지켰는가?
- [ ] 실제 개인정보(전화번호, 이메일, 주소, 가족 실명·금액 등)를 문서나 코드 주석에 적지 않았는가?
