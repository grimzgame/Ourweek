package app.ourplanesss.ourweek

/**
 * 앱을 열 때 보여 줄 화면 — 홈 화면 위젯이 넘겨 주는 값과 그 주소 규칙을 한곳에 모읍니다.
 *
 * 위젯(MonthWidgetProvider)은 [EXTRA] 에 [MONTH] 를 담아 앱을 열고, 앱(MainActivity)은
 * 처음 열릴 때는 이 주소로(?view=month), 이미 켜져 있으면 onNewIntent 에서
 * `__planner.setMode('month')` 로 월간으로 바꿉니다.
 */
object OpenTab {

    /** Intent extra 이름 */
    const val EXTRA = "app.ourplanesss.ourweek.OPEN_TAB"

    /** 월간 화면 */
    const val MONTH = "month"

    /** 위젯이 넘긴 값이 우리가 아는 화면인지 */
    fun isKnown(tab: String?): Boolean = tab == MONTH

    /**
     * 앱을 처음 열 때 불러올 주소. 월간이면 웹이 읽는 `?view=month` 를 붙입니다.
     * (그 밖의 값·null 이면 평소처럼 주간 화면)
     */
    fun urlFor(baseUrl: String, tab: String?): String =
        if (tab == MONTH) "$baseUrl/?view=month" else baseUrl
}
