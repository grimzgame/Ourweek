package app.ourplanesss.ourweek.widget

/**
 * 월 달력 홈 화면 위젯 — **화이트** (v31, 어두운 배경화면용).
 *
 * 제목·디데이·평일 요일·평일 날짜가 순백(#FFFFFF)이라 어두운 배경화면 위에서 또렷하고,
 * 토는 밝은 파랑(#93C5FD) · 일·공휴일은 밝은 빨강(#FCA5A5), 오늘은 흰 알약 + 검정 글씨입니다.
 * 칸 구분선은 50% 흰색(#80FFFFFF)을 1.2dp 로 그어 어두운 배경에서도 경계가 보입니다.
 * 일정 파스텔 필은 원래 배경이 채워져 있어 두 테마 모두 같은 색 그대로입니다.
 *
 * 블랙 버전은 [MonthWidgetProvider] 입니다.
 */
class WhiteMonthWidgetProvider : ThemeMonthWidgetProvider(WidgetTheme.WHITE)
