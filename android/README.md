# 안드로이드 앱 — 우리의 주간

`https://ourplanesss.web.app` 을 그대로 띄우는 WebView 앱과 홈 화면 **월 달력 위젯**입니다.
웹 앱(`../index.html`, `../js/app.js`)이 화면의 일정을 JSON 으로 넘겨 주면 위젯이 그립니다.

- 앱 이름: **우리의 주간**
- 패키지: `app.ourplanesss.ourweek`
- 최소 지원: Android 7.0 (API 24) · 대상: Android 14 (API 34)

## APK 받기

1. GitHub → **Actions** → **Build Ourweek APK** → 최근 실행 → **Artifacts** 에서 `ourweek-v20-apk` 내려받기
2. 폰에서 `app-debug.apk` 설치 (출처를 알 수 없는 앱 설치 허용 필요)
3. 앱을 열고 구글 로그인 → 홈 화면 길게 눌러 위젯 → **우리의 주간 달력 (블랙)** 또는 **우리의 주간 달력 (화이트)** 추가

## 직접 빌드

```bash
cd android
./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
./gradlew testDebugUnitTest      # 위젯 JSON 파싱 테스트 (기기 필요 없음)
```

JDK 17 과 Android SDK(플랫폼 34, 빌드 도구 34.0.0)가 필요합니다. GitHub Actions(`ubuntu-latest`)에는
둘 다 들어 있어서 `.github/workflows/build-apk.yml` 이 그대로 빌드합니다.

## 구성

| 파일 | 하는 일 |
| --- | --- |
| `MainActivity.kt` | WebView 로 웹 앱을 띄웁니다. 구글 로그인 팝업(`onCreateWindow`), 사진 고르기, 뒤로가기, 외부 링크를 브라우저로 넘기기 |
| `OurweekBridge.kt` | `window.OurweekBridge.syncWidgetData(json)` 를 받아 저장하고 위젯을 다시 그립니다 |
| `widget/WidgetStore.kt` | 받은 JSON 을 SharedPreferences(`ourweek_widget`)에 보관 |
| `widget/WidgetData.kt` | JSON 파싱 + 날짜 계산 (java.time 대신 Calendar — minSdk 24) |
| `widget/ThemeMonthWidgetProvider.kt` | 위젯 공통 몸통 — 갱신·크기 변경·탭하면 앱 열기 (본체 RemoteViews 약 12뷰) |
| `widget/MonthWidgetProvider.kt` | **블랙** 위젯 (v31, 밝은 배경화면용) |
| `widget/WhiteMonthWidgetProvider.kt` | **화이트** 위젯 (v31, 어두운 배경화면용) |
| `widget/WidgetRefresh.kt` | 두 위젯을 실제로 그려 붙이는 곳 (어댑터 Intent 에 테마를 실어 보냄) |
| `widget/WidgetTheme.kt` | 테마 이름(black·white) — 안드로이드 클래스 없이 기기에서 테스트 |
| `widget/MonthWidgetService.kt` | `RemoteViewsService` — 달력 42칸을 칸마다 작은 RemoteViews 로 그립니다 (시스템 폰트 = 선명) |
| `widget/WidgetCalendar.kt` | 칸 배치·제목 자르기(네 글자+띄어쓰기) 계산 (기기 없이 테스트) |
| `widget/WidgetSizes.kt` | 칸 크기(dp)에서 글자 크기(sp)·줄 수·칸 높이(px) 계산 |
| `widget/WidgetViews.kt` | 머리글·칸 RemoteViews 조립 (Span 없이 TextView/ImageView 만) |
| `widget/WidgetGeometry.kt` | 런처가 준 실제 칸 크기(dp) 읽기 |
| `res/xml/month_widget_info.xml` · `month_widget_info_white.xml` | 블랙·화이트 위젯 정보 — 4×4 기본, 180~420dp 리사이즈 (minWidth/minHeight 250dp — 이 값에서 삼성 OneUI 추가가 확실히 됩니다) |
| `res/layout/widget_month.xml` | 위젯 본체 — 머리글·요일·`GridView` 약 14뷰·깊이 3단 |
| `res/layout/widget_cell.xml` · `widget_cell_today.xml` | 달력 한 칸 (날짜 + 일정 두 줄), 오늘 칸은 검은 알약 |
| `res/drawable/widget_cell_grid*.xml` | 칸 구분선 — 블랙 `widget_cell_grid`(왼쪽·위) · `widget_cell_grid_first`(0열, 위만) / 화이트 `..._white` 두 가지 |

## 위젯이 받는 JSON (웹 → 앱)

`js/app.js` 의 `buildWidgetData()` 가 만듭니다. 앞뒤 달까지 3개월치입니다.

```json
{
  "v": 1, "build": "20", "today": "2026-12-02", "weekStart": "mon",
  "dday": "💛 D-21",
  "months": ["2026-11", "2026-12", "2027-01"],
  "days": { "2026-12-02": [{ "t": "저녁 김치찌개", "w": "heechan", "u": "19:00", "d": 0, "v": 0, "r": 0 }] },
  "holidays": { "2026-12-25": "성탄절" }
}
```

`w` 담당(kevin·heechan·both) · `u` 시간 · `d` 완료 · `v` 생일·기념일처럼 계산해 보여 주는 일정 ·
`r` 루틴(매주·매달)이면 1 (v29 — 본 앱과 같이 루틴 필 색을 따로 씁니다. `r` 이 없는 옛 페이로드는 일반 일정으로 봅니다).

## 디자인 규칙

웹 앱과 같은 값을 씁니다 — 흰 종이, 직각, 검은 글씨, 담당 색(병천 초록 `#15803D` · 희찬 파랑 `#1D4ED8` · 같이 핑크 `#BE185D`),
오늘은 검은 원, 토 파랑 `#1D4ED8` · 일·공휴일 빨강 `#B91C1C`. 위젯은 7×n 칸에 일정을 최대 2개까지
**본 앱과 같은 파스텔 필**에 가운데 정렬한 진한 글씨로 보여 줍니다 (v28 — v27 의 왼쪽 색 막대는 없앴습니다).

필 색은 본 앱의 `css/styles.css` `--pill-bg` 와 같은 **6가지 + 기념일·끝난 일정**입니다 (v29 부터 루틴 구분):

| 담당 | 일반 일정 | 루틴(매주·매달) |
| --- | --- | --- |
| 병천 | `#D2F2E2` | `#E7F7C3` |
| 희찬 | `#D3E2FC` | `#BFEEF7` |
| 같이 | `#FBD5E4` | `#FBD2CD` |

기념일 `#FEF3C7` · 끝난 일정 `#F1F2F4`(회색)은 그대로이고, 끝난 일정이 가장 먼저입니다.

### 위젯 두 가지 (v31 · 선 두께 v32)

같은 글자 위젯(RemoteViews)을 색만 바꿔 두 개 등록합니다. 둘 다 배경 투명 · 4×4 · 탭하면 월간 탭입니다.

| | (블랙) — 밝은 배경화면용 | (화이트) — 어두운 배경화면용 |
| --- | --- | --- |
| 제목·디데이·평일 요일·평일 날짜 | 진한 검정 `#111827` | 순백 `#FFFFFF` |
| 토요일 | `#1D4ED8` | `#93C5FD` |
| 일요일·공휴일 | `#DC2626` | `#FCA5A5` |
| 오늘 | 검은 알약 + 흰 글씨 | 흰 알약 + 검정 글씨 |
| 머리글 가로선 (2.5dp) | `#111827` | `#E6FFFFFF` (90% 흰색) |
| 칸 구분선 (1.2dp) | `#4D111827` (30% 검정) | `#80FFFFFF` (50% 흰색) |

- 머리글 가로선은 v31 까지 1dp(칸 구분선보다 얇음)이었는데, v32 에서 **2.5dp** 로 올려
  칸 구분선(1.2dp)보다 뚜렷하게 했습니다. 화이트 테마 선 색도 70% → 90% 흰색으로 진하게.
- 칸 구분선은 v30 까지 1dp · 12% 검정이라 폰 배율에 따라 1px 도 안 되게 뭉개져 어떤 칸은 선이
  아예 사라져 보였습니다. v31 에서 **1.2dp · 30%(블랙) / 50% 흰색(화이트)** 으로 올려
  밝은 배경(눈 내리는 배경화면)·어두운 배경 어디서든 칸 경계가 빠짐없이 보입니다.
- 일정 파스텔 필(아래 표)은 필 자체에 배경색이 있으므로 두 테마 모두 같은 색 그대로이고,
  필 위 글씨도 두 테마 모두 진한 검정입니다.
- 디데이(`💛 D+264`)는 웹 앱이 보낸 값이 있을 때만 표시합니다(설정 → 디데이 기준일이 비면
  머리글 오른쪽이 비어 있습니다). 앱을 한 번 열면 서버 값이 위젯으로 들어옵니다.

달력 칸 선은 **행 사이 가로선과 열 사이 세로선만** 긋습니다 — 맨 왼쪽(월요일 바깥)과
맨 오른쪽(일요일 바깥)은 선 없이 열려 있어 좌우가 대칭입니다 (v29). 0열 칸만
`widget_cell_grid_first`(가로선만)를 쓰고 나머지는 `widget_cell_grid`(왼쪽·위 선)를 씁니다.

`res/drawable-nodpi/widget_preview_black.png` · `widget_preview_white.png` 는 위젯 고르기 화면에 보이는 미리보기입니다
(위젯 화면을 그대로 옮긴 `tools/render_widget_collection.py` 가 그립니다 — 위젯 계산을 고치면
`python3 tools/render_widget_collection.py OUT_DIR` 로 함께 다시 만들어 주세요).
