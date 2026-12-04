package app.ourplanesss.ourweek

import app.ourplanesss.ourweek.widget.WidgetTheme
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * v31 위젯 두 가지(블랙·화이트)의 테마 값이 어댑터 Intent 를 거칠 때 그대로 유지되는지 확인합니다.
 * (칸 색을 위젯마다 다르게 바인딩하려고 Intent extra 에 key 문자열을 실어 보냅니다)
 */
class WidgetThemeTest {

    @Test
    fun `테마 키로 되돌린다`() {
        WidgetTheme.values().forEach { theme ->
            assertEquals(theme, WidgetTheme.fromKey(theme.key))
        }
    }

    @Test
    fun `대소문자와 공백은 무시한다`() {
        assertEquals(WidgetTheme.WHITE, WidgetTheme.fromKey(" WHITE "))
        assertEquals(WidgetTheme.BLACK, WidgetTheme.fromKey("Black"))
    }

    @Test
    fun `모르는 값이나 빈 값은 블랙 - 기존 위젯 모양을 유지한다`() {
        assertEquals(WidgetTheme.BLACK, WidgetTheme.fromKey(null))
        assertEquals(WidgetTheme.BLACK, WidgetTheme.fromKey(""))
        assertEquals(WidgetTheme.BLACK, WidgetTheme.fromKey("rainbow"))
    }
}
