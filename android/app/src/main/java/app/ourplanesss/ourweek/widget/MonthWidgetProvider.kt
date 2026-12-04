package app.ourplanesss.ourweek.widget

import android.content.Context

/**
 * 월 달력 홈 화면 위젯 — **블랙** (v31, 밝은 배경화면용).
 *
 * 제목·디데이·평일 요일·평일 날짜가 진한 검정(#111827)이라 밝은 배경화면 위에서 또렷하고,
 * 토는 파랑(#1D4ED8) · 일·공휴일은 빨강(#DC2626), 오늘은 검은 알약 + 흰 글씨입니다.
 * 칸 구분선은 30% 검정(#4D111827)을 1.2dp 로 그어 배경이 밝아도 경계가 빠지지 않습니다.
 *
 * 화이트 버전은 [WhiteMonthWidgetProvider] 입니다.
 */
class MonthWidgetProvider : ThemeMonthWidgetProvider(WidgetTheme.BLACK) {

    companion object {
        /** 웹 앱이 일정을 넘겨 줄 때처럼, 두 위젯을 한 번에 다시 그립니다. */
        fun updateAll(context: Context) = WidgetRefresh.updateAll(context)
    }
}
