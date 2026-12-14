# 몽글

나 혼자 쓰는 파스텔톤 노트 · 계획 · 생각 지도. 카톡 나와의 채팅에 쓰듯 아무렇게나 적으면 날짜와 종류를 알아서 정리하고, 쌓인 생각에서 반복되는 관심사를 찾아 별자리처럼 이어 줍니다.

웹 · 데스크톱(Windows/macOS/Linux) · iPhone이 같은 코드 하나로 돌아가요.

## 할 수 있는 것

| 화면 | 하는 일 |
| --- | --- |
| 빠르게 적기 | `Ctrl/⌘+J` 또는 `+` 버튼. 「내일 3시 치과」, 「3개월 후 이사 준비」, 「매달 25일 적금 50만원」을 날짜·반복 일정으로 바꿔요. 카톡 대화를 통째로 붙여넣으면 한 줄씩 나눠 저장해요 |
| 오늘 | 오늘 할 일, 지난 일, 다가오는 2주, 오늘의 일기, 목표 진행률, 다시 떠오른 생각 |
| 인박스 | 일단 쌓아 둔 메모를 한꺼번에 분류·날짜·프로젝트 지정. 비슷한 것끼리 묶어 보기 |
| 캘린더 | 월/연 보기. 그날 할 일을 다 하면 도장이 찍히고, 날마다 일기를 남겨요 |
| 미래 계획 | 「1주 후 · 1개월 후 · 3개월 후 · 6개월 후 · 1년 후 · 언젠가」로 계획을 올리면 이번 주 / 이번 달 / 3개월 안 / 올해 / 내년 / 그 이후 길로 보여줘요 |
| 목표 | 돈, 책, 운동 등 무엇이든. 마감까지 매일·매주·매달 얼마씩 해야 하는지 계산하고, 반복 일정으로 캘린더에 올려요. 체크하면 자동으로 기록돼요 |
| 생각 보드 | 아이디어 · 할 일 · 걱정 · 고민 네 칸. 카드를 끌어 다시 분류하고, 8주 동안의 흐름을 봐요 |
| 지식 지도 | 비슷한 생각끼리 선으로 이어진 밤하늘. 반복되는 주제는 큰 별로 떠요 |
| 관심사 발견 | 여러 날에 걸쳐 돌아오는 단어, 공통점 있는 생각 묶음, 마음 날씨(이번 달 vs 지난달), 가장 많이 바뀐 생각 |
| 캔버스 | 무한 캔버스에 메모 · 이미지 · 링크 · 생각 카드를 놓고 선으로 잇기 |
| 프로젝트 · 문서 | 프로젝트 폴더마다 문서, 할 일, 생각. 문서는 `/` 블록 메뉴, 마크다운 단축 입력, 읽기 설정(글꼴·크기·줄 간격·너비), 목차, 버전 기록 |
| 생각 타임라인 | 생각을 고치고 「바뀐 생각으로 기록」을 누르면 언제 어떻게 왜 바뀌었는지 비교해서 남아요 |
| 테마 | 라벤더 · 복숭아 · 민트 · 하늘 · 레몬 · 밤하늘 |

## 저장 (무료)

- 기본: 기기 안(IndexedDB)에 저장. 오프라인에서도 동작해요.
- 여러 기기 동기화: **GitHub 비공개 레포**를 무료 클라우드로 써요. 앱의 설정 → 클라우드 동기화에서 연결합니다.
  1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token
  2. Repository access: 데이터를 둘 비공개 레포 하나 (이 레포 `monggle`을 써도 돼요)
  3. Permissions → Contents: Read and write
  4. 앱에 사용자 이름 · 레포 · 토큰을 넣고 「저장하고 연결」
- 데이터는 `monggle-data` 브랜치의 `monggle/` 폴더에 저장돼요(코드 브랜치와 섞이지 않아요). 항목마다 더 최근에 고친 쪽이 이겨요.
- 설정 → 백업에서 JSON으로 내보내고 불러올 수도 있어요.

## 설치 · 배포

| 대상 | 방법 |
| --- | --- |
| 데스크톱 | Actions → **Desktop** → Run workflow → 실행 화면 아래 Artifacts(`monggle-desktop-Windows/macOS/Linux`)에서 설치 파일 받기. 전역 단축키 `Ctrl/⌘+Shift+Space`로 어디서나 적기 |
| iPhone | Actions → **iOS** → Run workflow → Artifacts의 `monggle-ios`(.ipa) → Sideloadly/AltStore로 무료 Apple ID 설치(7일마다 재서명). 또는 Safari에서 웹 주소 → 공유 → 홈 화면에 추가 |
| 웹 | `main`에 푸시하면 **Web** 워크플로가 빌드. 레포가 public이면 GitHub Pages, private이면 Cloudflare Pages(Secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) |

> private 레포에서 macOS 러너는 무료 한도(월 2,000분)를 10배로 써요. iOS 빌드 한 번에 대략 10분 안팎이라 개인용으로는 충분해요.

## 개발

```bash
npm install
npm run dev          # 웹 (http://localhost:5173)
npm run tauri dev    # 데스크톱 (Rust 필요)
npm run build        # dist/
node scripts/icons.mjs   # 새 아이콘 이름을 코드에 썼다면 아이콘 묶음 다시 만들기
```

구조

```
src/
  main.js        사이드바 · 라우터 · 검색(Ctrl+K) · 단축키 · 플랫폼 연결
  store.js       IndexedDB 저장소, 생각 변화 기록, 반복 일정
  nlp.js         한국어 날짜 해석, 카톡 형식 인식, 핵심어 · 반복 관심사 · 묶음 · 연결 계산
  sync.js        GitHub 비공개 레포 동기화
  components.js  할 일 줄, 빠른 기록, 생각 상세 + 타임라인
  views/         오늘 · 인박스 · 캘린더 · 미래 · 목표 · 보드 · 지도 · 발견 · 캔버스 · 프로젝트 · 문서 · 설정
src-tauri/       데스크톱 앱 (Tauri 2)
capacitor.config.json  iPhone 앱 (Capacitor 7, CI에서 Xcode 프로젝트 생성)
```

## 사용한 오픈 리소스

- 글꼴: Pretendard, 고운바탕, 나눔명조 (SIL Open Font License)
- 아이콘: Lucide (ISC)
- 편집기: Tiptap (MIT), 그래프 배치: d3-force (ISC)
- 앱 아이콘은 직접 그렸어요.
