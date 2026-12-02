# 안드로이드 앱 — 우리의 주간

`https://ourplanesss.web.app` 을 그대로 띄우는 WebView 앱과 홈 화면 **월 달력 위젯**입니다.
웹 앱(`../index.html`, `../js/app.js`)이 화면의 일정을 JSON 으로 넘겨 주면 위젯이 그립니다.

- 앱 이름: **우리의 주간**
- 패키지: `app.ourplanesss.ourweek`
- 최소 지원: Android 7.0 (API 24) · 대상: Android 14 (API 34)

## APK 설치

1. `ourweek-v25-debug.apk` 를 폰에서 열어 설치 (출처를 알 수 없는 앱 설치 허용 필요)
2. 앱을 열고 구글 로그인 → 홈 화면 길게 눌러 위젯 → **우리의 주간 달력** 추가
3. 이미 위젯을 올려 두었다면 앱을 한 번 열어 일정을 다시 넘겨 주면 새 모양으로 바뀝니다

## 직접 빌드

```bash
cd android
./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
./gradlew testDebugUnitTest      # 위젯 JSON 파싱 테스트 (기기 필요 없음)
```

JDK 17 과 Android SDK(플랫폼 34, 빌드 도구 34.0.0)가 필요합니다.
(`.github/workflows/` 에는 웹 배포만 있어서 APK 는 위 명령으로 직접 빌드해 건넵니다.)

## 구성

| 파일 | 하는 일 |
| --- | --- |
| `MainActivity.kt` | WebView 로 웹 앱을 띄웁니다. 구글 로그인 팝업(`onCreateWindow`), 사진 고르기, 뒤로가기, 외부 링크를 브라우저로 넘기기 |
| `OurweekBridge.kt` | `window.OurweekBridge.syncWidgetData(json)` 를 받아 저장하고 위젯을 다시 그립니다 |
| `widget/WidgetStore.kt` | 받은 JSON 을 SharedPreferences(`ourweek_widget`)에 보관 |
| `widget/WidgetData.kt` | JSON 파싱 + 날짜 계산 (java.time 대신 Calendar — minSdk 24) |
| `widget/WidgetViews.kt` | 달력을 **진짜 글자(TextView)** 로 조립합니다 — 한 칸 = TextView 하나, 안에 날짜 + 일정 두 줄을 Spannable 로 |
| `widget/WidgetPlan.kt` | 칸 글자 크기·일정 줄 수·제목 자르기를 계산합니다 (기기 없이 테스트) |
| `widget/WidgetRenderer.kt` | (비상용) 달력 한 장을 투명 비트맵으로 그립니다 — 텍스트 위젯을 못 만들 때만 씁니다 |
| `widget/MonthWidgetProvider.kt` | `AppWidgetProvider` — 갱신·크기 변경·탭하면 앱 열기 |
| `res/xml/month_widget_info.xml` | 4×4 기본, 180~420dp 리사이즈 (minWidth/minHeight 250dp — 이 값에서 삼성 OneUI 추가가 확실히 됩니다) |
| `res/layout/widget_month_text.xml` | **위젯 본체** — 뷰 63개(글자 52 · 선 1 · 묶음 10), 깊이 4단 |
| `res/layout/widget_month_bitmap.xml` | (비상용) 투명 `FrameLayout` + `ImageView`(`match_parent`·`fitXY`) |
| `res/drawable/widget_cell.xml` | 칸 배경 — 왼쪽·위 구분선(`#1F000000`)만 그어 뷰를 늘리지 않습니다 |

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
오늘은 검은 원(위젯은 흰 글씨 알약), 토 파랑 `#1D4ED8` · 일·공휴일 빨강 `#B91C1C`.

- **글씨**는 v25 부터 런처가 실제 해상도로 그립니다(그림을 늘려 붙이지 않음). 날짜 `13~14sp`, 일정 `9~11sp`.
- **일정 제목은 "네 글자 + 띄어쓰기 한 번"** 까지만 씁니다(`WidgetPlan.shortTitle`) —
  `피티 수업`, `화사선녕회 → 화사선녕`, `🎂 희찬 생일 → 🎂 희찬`. 그 폭에 맞춰 글씨를 최대한 키웁니다.
- 제목 앞의 얇은 색 막대가 담당자입니다(병천 초록 · 희찬 파랑 · 같이 핑크 · 생일/기념일 노랑, 끝난 일정은 회색 + 취소선).
- 칸 높이가 모자라면 일정 줄 수를 2 → 1 → 0 으로 줄입니다(글씨를 뭉개지 않음). 6줄짜리 달은 글씨가 조금 작아집니다.

`res/drawable-nodpi/widget_preview.png` 는 위젯 고르기 화면에 보이는 미리보기입니다
(위젯 화면을 그대로 옮긴 `tools/render_widget_text.py` 가 그립니다 —
렌더러를 고치면 `python3 tools/render_widget_text.py android/app/src/main/res/drawable-nodpi` 로 함께 다시 만들어 주세요).

`tools/render_widget.py` 는 비상용 그림 위젯(`WidgetRenderer`)을 그리는 도구로 남겨 두었습니다.
