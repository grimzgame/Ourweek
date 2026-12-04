package app.ourplanesss.ourweek.widget

/**
 * 위젯 색 테마 — v31 부터 두 가지를 함께 등록합니다.
 *
 *  · [BLACK] "우리의 주간 달력 (블랙)" — **밝은 배경화면용**. 진한 검정 글씨(#111827),
 *    토 파랑(#1D4ED8) · 일 빨강(#DC2626), 오늘은 검은 알약 + 흰 글씨,
 *    칸 구분선은 30% 검정(#4D111827).
 *  · [WHITE] "우리의 주간 달력 (화이트)" — **어두운 배경화면용**. 순백 글씨(#FFFFFF),
 *    토 밝은 파랑(#93C5FD) · 일 밝은 빨강(#FCA5A5), 오늘은 흰 알약 + 검정 글씨,
 *    칸 구분선은 50% 흰색(#80FFFFFF).
 *
 * 두 위젯 모두 배경은 투명하고, 실제 글자를 그리는 RemoteViews 방식(MonthWidgetService +
 * GridView)이라 선명합니다. 일정 파스텔 필은 원래 배경이 채워져 있으므로 두 테마 모두
 * 같은 색을 그대로 씁니다(글씨도 필 위에서는 진한 검정).
 *
 * 이 파일은 안드로이드 클래스를 쓰지 않습니다 — 색 이름만 정하고 실제 색은
 * [WidgetViews] 가 res/values/colors.xml 에서 골라 씁니다(기기 없이 테스트 가능).
 */
enum class WidgetTheme(val key: String) {
    BLACK("black"),
    WHITE("white");

    companion object {
        /** 위젯 어댑터 Intent 에 실어 보내는 extra 이름 */
        const val EXTRA = "app.ourplanesss.ourweek.WIDGET_THEME"

        /** 알 수 없는 값(옛 위젯·빈 값)은 블랙으로 — 기존 위젯 모양을 유지합니다. */
        fun fromKey(value: String?): WidgetTheme =
            values().firstOrNull { it.key.equals(value?.trim(), ignoreCase = true) } ?: BLACK
    }
}
