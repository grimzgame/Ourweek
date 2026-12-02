# 안드로이드 앱 — 우리의 주간

`https://ourplanesss.web.app` 을 그대로 띄우는 WebView 앱과 홈 화면 **월 달력 위젯**입니다.
웹 앱(`../index.html`, `../js/app.js`)이 화면의 일정을 JSON 으로 넘겨 주면 위젯이 그립니다.

- 앱 이름: **우리의 주간**
- 패키지: `app.ourplanesss.ourweek`
- 최소 지원: Android 7.0 (API 24) · 대상: Android 14 (API 34)

## APK 받기

1. GitHub → **Actions** → **Build Ourweek APK** → 최근 실행 → **Artifacts** 에서 `ourweek-v20-apk` 내려받기
2. 폰에서 `app-debug.apk` 설치 (출처를 알 수 없는 앱 설치 허용 필요)
3. 앱을 열고 구글 로그인 → 홈 화면 길게 눌러 위젯 → **우리의 주간 달력** 추가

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
| `widget/WidgetRenderer.kt` | 달력 한 장을 **투명 배경** 비트맵으로 그립니다 (7×n 칸, 담당자 색 바 + 제목, 오늘 검은 원) |
| `widget/MonthWidgetProvider.kt` | `AppWidgetProvider` — 갱신·크기 변경·탭하면 앱 열기 |
| `res/xml/month_widget_info.xml` | 4×4 기본, 180~420dp 리사이즈 (minWidth/minHeight 250dp — 이 값에서 삼성 OneUI 추가가 확실히 됩니다) |
| `res/layout/widget_month.xml` | 뷰는 딱 둘 — 투명 `FrameLayout` + `ImageView`(`match_parent`·`fitXY`) |

## 위젯이 받는 JSON (웹 → 앱)

`js/app.js` 의 `buildWidgetData()` 가 만듭니다. 앞뒤 달까지 3개월치입니다.

```json
{
  "v": 1, "build": "20", "today": "2026-12-02", "weekStart": "mon",
  "dday": "💛 D-21",
  "months": ["2026-11", "2026-12", "2027-01"],
  "days": { "2026-12-02": [{ "t": "저녁 김치찌개", "w": "heechan", "u": "19:00", "d": 0, "v": 0 }] },
  "holidays": { "2026-12-25": "성탄절" }
}
```

`w` 담당(kevin·heechan·both) · `u` 시간 · `d` 완료 · `v` 생일·기념일처럼 계산해 보여 주는 일정.

## 디자인 규칙

웹 앱과 같은 값을 씁니다 — 흰 종이, 직각, 검은 글씨, 담당 색(병천 초록 `#15803D` · 희찬 파랑 `#1D4ED8` · 같이 핑크 `#BE185D`),
오늘은 검은 원, 토 파랑 `#1D4ED8` · 일·공휴일 빨강 `#B91C1C`. 위젯은 7×n 칸에 일정을 최대 2개까지
담당 색 바 + 짧은 제목으로 보여 주고, 칸이 낮으면 색 점만 찍습니다.

`res/drawable-nodpi/widget_preview.png` 는 위젯 고르기 화면에 보이는 미리보기입니다
(실제 렌더러를 그대로 옮긴 `tools/render_widget.py` 가 그립니다 — 렌더러를 고치면 `python3 tools/render_widget.py OUT_DIR` 로 함께 다시 만들어 주세요).
