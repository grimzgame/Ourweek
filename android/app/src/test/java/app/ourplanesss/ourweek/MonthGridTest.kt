package app.ourplanesss.ourweek

import app.ourplanesss.ourweek.widget.MonthGrid
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * 위젯 달력 칸 배치 — 1일이 무슨 요일인지, 몇 줄이 필요한지.
 * (월간 화면과 같은 규칙이라 여기가 틀리면 날짜가 하루씩 밀립니다)
 */
class MonthGridTest {

    private val dec = "2026-12-01"

    @Test
    fun `2026년 12월 — 월요일 시작이면 1일 앞에 한 칸`() {
        // 2026-12-01 은 화요일
        assertEquals(1, MonthGrid.offset(dec, sunFirst = false))
        assertEquals(31, MonthGrid.days(dec))
        assertEquals(5, MonthGrid.rows(dec, sunFirst = false))
        // 첫 칸은 비고, 두 번째 칸이 1일, 마지막(31일)은 33번째 칸
        assertEquals(0, MonthGrid.dayAt(0, dec, sunFirst = false))
        assertEquals(1, MonthGrid.dayAt(1, dec, sunFirst = false))
        assertEquals(2, MonthGrid.dayAt(2, dec, sunFirst = false))
        assertEquals(31, MonthGrid.dayAt(31, dec, sunFirst = false))
        assertEquals(0, MonthGrid.dayAt(32, dec, sunFirst = false))
    }

    @Test
    fun `2026년 12월 — 일요일 시작이면 두 칸을 비운다`() {
        assertEquals(2, MonthGrid.offset(dec, sunFirst = true))
        assertEquals(5, MonthGrid.rows(dec, sunFirst = true))
        assertEquals(0, MonthGrid.dayAt(1, dec, sunFirst = true))
        assertEquals(1, MonthGrid.dayAt(2, dec, sunFirst = true))
    }

    @Test
    fun `줄 수는 4~6 사이 — 2월은 4줄, 일요일 시작 11월은 6줄`() {
        // 2027-02-01 은 월요일 → 월요일 시작이면 0칸 비우고 28일 → 4줄
        assertEquals(4, MonthGrid.rows("2027-02-01", sunFirst = false))
        // 2026-11-01 은 일요일 → 일요일 시작이면 0칸 비우고 30일 → 5줄
        assertEquals(5, MonthGrid.rows("2026-11-01", sunFirst = true))
        // 2026-11-01 은 일요일 → 월요일 시작이면 6칸 비우고 30일 → 36칸 → 6줄
        assertEquals(6, MonthGrid.rows("2026-11-01", sunFirst = false))
        assertEquals(6, MonthGrid.offset("2026-11-01", sunFirst = false))
    }

    @Test
    fun `모든 달이 6줄 안에 들어간다`() {
        for (year in 2026..2028) {
            for (month in 1..12) {
                val iso = String.format("%04d-%02d-01", year, month)
                for (sun in listOf(true, false)) {
                    val rows = MonthGrid.rows(iso, sun)
                    val lastCell = MonthGrid.offset(iso, sun) + MonthGrid.days(iso) - 1
                    assertEquals("$iso sun=$sun", true, rows in 4..6)
                    assertEquals("$iso sun=$sun 마지막 칸", true, lastCell < rows * 7)
                    assertEquals("$iso sun=$sun 날짜", MonthGrid.days(iso), MonthGrid.dayAt(lastCell, iso, sun))
                }
            }
        }
    }
}
