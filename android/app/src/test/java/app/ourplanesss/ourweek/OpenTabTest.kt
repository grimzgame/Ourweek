package app.ourplanesss.ourweek

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 홈 화면 위젯을 눌러 들어왔을 때 월간으로 열리는 경로.
 *
 * 위젯(MonthWidgetProvider) → Intent extra "month" → 앱(MainActivity)
 *   · 앱이 꺼져 있으면 https://…/?view=month 로 열고 (웹: tests/test_open_month.py 가 확인)
 *   · 이미 켜져 있으면 __planner.setMode('month') 를 부릅니다
 */
class OpenTabTest {

    private val base = "https://ourplanesss.firebaseapp.com"

    @Test
    fun `위젯이 월간을 원하면 view=month 주소로 연다`() {
        assertEquals("$base/?view=month", OpenTab.urlFor(base, OpenTab.MONTH))
    }

    @Test
    fun `아무 값도 없거나 모르는 값이면 평소 주간으로 연다`() {
        assertEquals(base, OpenTab.urlFor(base, null))
        assertEquals(base, OpenTab.urlFor(base, ""))
        assertEquals(base, OpenTab.urlFor(base, "album"))
    }

    @Test
    fun `위젯과 앱이 같은 extra 이름을 쓴다`() {
        // 이름이 바뀌면 위젯을 눌러도 월간으로 열리지 않습니다 (조용히 깨지는 부분)
        assertEquals("app.ourplanesss.ourweek.OPEN_TAB", OpenTab.EXTRA)
        assertEquals("month", OpenTab.MONTH)
        assertTrue(OpenTab.isKnown("month"))
        assertFalse(OpenTab.isKnown(null))
        assertFalse(OpenTab.isKnown("week"))
    }
}
