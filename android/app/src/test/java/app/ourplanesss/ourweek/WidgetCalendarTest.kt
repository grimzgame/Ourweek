package app.ourplanesss.ourweek

import app.ourplanesss.ourweek.widget.CellEntry
import app.ourplanesss.ourweek.widget.DateKind
import app.ourplanesss.ourweek.widget.Owner
import app.ourplanesss.ourweek.widget.WidgetCalendar
import app.ourplanesss.ourweek.widget.WidgetData
import app.ourplanesss.ourweek.widget.WidgetEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 위젯 달력의 순수 계산(칸 배치·제목 자르기)을 기기 없이 검사합니다. */
class WidgetCalendarTest {

    private fun data(
        days: Map<String, List<WidgetEntry>> = emptyMap(),
        today: String = "2026-12-04",
        weekStart: String = "mon",
        holidays: Map<String, String> = emptyMap()
    ) = WidgetData(
        today = today,
        weekStart = weekStart,
        dday = "",
        months = listOf("2026-11", "2026-12", "2027-01"),
        days = days,
        holidays = holidays,
        hasData = true
    )

    @Test
    fun shortTitle_keepsFourLettersAndOneSpace() {
        assertEquals("피티 수업", WidgetCalendar.shortTitle("피티 수업"))
        assertEquals("조카 결혼", WidgetCalendar.shortTitle("조카 결혼"))
        assertEquals("화사선녕", WidgetCalendar.shortTitle("화사선녕회"))
        assertEquals("넷플릭스", WidgetCalendar.shortTitle("넷플릭스 볼 거 고르기"))
        assertEquals("저녁 김치", WidgetCalendar.shortTitle("저녁 김치찌개 끓이기"))
        assertEquals("🎂 희찬", WidgetCalendar.shortTitle("🎂 희찬 생일"))
        assertEquals("헬스장", WidgetCalendar.shortTitle("헬스장 40분"))
        assertEquals("요가", WidgetCalendar.shortTitle("요가 · 스트레칭"))
        // 네 글자를 넘지 않습니다
        for (title in listOf("아주아주긴제목입니다", "🎂 병천 생일 파티")) {
            assertTrue(WidgetCalendar.shortTitle(title).length <= 6)
        }
    }

    @Test
    fun rows_and_offset_matchRealMonths() {
        // 2026-12-01 은 화요일 → 월요일 시작이면 앞 빈 칸 1개, 5줄
        assertEquals(1, WidgetCalendar.offset(2026, 12, sunFirst = false))
        assertEquals(5, WidgetCalendar.rows(2026, 12, sunFirst = false))
        assertEquals(2, WidgetCalendar.offset(2026, 12, sunFirst = true))

        // 2026-11-01 은 일요일 → 일요일 시작이면 앞 빈 칸 0개
        assertEquals(0, WidgetCalendar.offset(2026, 11, sunFirst = true))
        assertEquals(5, WidgetCalendar.rows(2026, 11, sunFirst = true))

        // 6줄짜리 달도 나옵니다 (2026-08: 8/1 토요일, 31일 → 앞 5칸 + 31 = 36 → 6줄)
        assertEquals(6, WidgetCalendar.rows(2026, 8, sunFirst = false))
    }

    @Test
    fun cells_alignDatesAndSkipLeadingBlanks() {
        val cells = WidgetCalendar.cells(
            data(),
            year = 2026,
            month = 12,
            sunFirst = false,
            rows = 5,
            maxEntries = 2
        )
        assertEquals(5 * 7, cells.size)
        // 월요일 시작 → 0번 칸은 11월 30일 자리(비어 있음), 1번 칸이 12월 1일
        assertEquals(0, cells[0].day)
        assertEquals("", cells[0].dateText)
        assertEquals(1, cells[1].day)
        assertEquals("1", cells[1].dateText)
        // 월요일 시작 + 1칸 비움 → 12월 31일은 32번째 칸(인덱스 31), 그 뒤는 빈 칸
        assertEquals(31, cells[1 + 30].day)
        assertEquals(0, cells[5 * 7 - 1].day)
    }

    @Test
    fun cells_markTodayAndWeekendColors() {
        val cells = WidgetCalendar.cells(
            data(today = "2026-12-04"),
            year = 2026, month = 12, sunFirst = false, rows = 5, maxEntries = 2
        )
        val today = cells.first { it.day == 4 }
        assertTrue(today.today)
        // 12/5 은 토요일, 12/6 은 일요일
        assertEquals(DateKind.SAT, cells.first { it.day == 5 }.dateKind)
        assertEquals(DateKind.SUN, cells.first { it.day == 6 }.dateKind)
        assertEquals(1, cells.count { it.today })    // 오늘 표시는 한 칸뿐
    }

    @Test
    fun cells_takeAtMostTwoEntriesWithOwnerColor() {        val day = "2026-12-04"
        val entries = listOf(
            WidgetEntry("칫솔 교체", "kevin", "08:00", done = false, virtual = false),
            WidgetEntry("피부 미용", "heechan", "19:00", done = true, virtual = false),
            WidgetEntry("저녁 약속", "both", "21:00", done = false, virtual = false)
        )
        val cells = WidgetCalendar.cells(
            data(days = mapOf(day to entries)),
            year = 2026, month = 12, sunFirst = false, rows = 5, maxEntries = 2
        )
        val cell = cells.first { it.day == 4 }
        assertEquals(2, cell.entries.size)                       // 두 줄까지만
        assertEquals(listOf("칫솔 교체", "피부 미용"), cell.entries.map(CellEntry::title))
        assertEquals(Owner.KEVIN, cell.entries[0].owner)
        assertEquals(Owner.HEECHAN, cell.entries[1].owner)
        assertTrue(cell.entries[1].done)
    }

    @Test
    fun cells_markRoutineSoWidgetCanUseItsOwnPillColor() {
        val entries = listOf(
            WidgetEntry("헬스장 가기", "kevin", "07:00", done = false, virtual = false, routine = true),
            WidgetEntry("친구들 모임", "kevin", "21:00", done = false, virtual = false, routine = false)
        )
        val cells = WidgetCalendar.cells(
            data(days = mapOf("2026-12-04" to entries)),
            year = 2026, month = 12, sunFirst = false, rows = 5, maxEntries = 2
        )
        val cell = cells.first { it.day == 4 }
        assertTrue("루틴 칸", cell.entries[0].routine)
        assertTrue("일반 일정은 루틴이 아님", !cell.entries[1].routine)
        // 옛 페이로드처럼 routine 이 없으면 기본값은 일반(false)
        assertTrue(!CellEntry("x", Owner.KEVIN, false).routine)
    }

    @Test
    fun cells_knowTheirColumnSoLeftmostColumnCanDropItsOuterLine() {
        val cells = WidgetCalendar.cells(
            data(), year = 2026, month = 12, sunFirst = false, rows = 5, maxEntries = 2
        )
        // 월요일 시작 → 0열이 월요일, 6열이 일요일
        assertEquals(0, cells[0].col)
        assertEquals(1, cells[1].col)
        assertEquals(6, cells[6].col)
        assertEquals(0, cells[7].col)          // 둘째 줄 월요일도 0열
        assertEquals(6, cells.last().col)      // 마지막 칸은 일요일 열
    }

    @Test
    fun cells_withoutEntriesStayEmpty() {
        val cells = WidgetCalendar.cells(
            data(), year = 2026, month = 12, sunFirst = true, rows = 5, maxEntries = 0
        )
        assertEquals(35, cells.size)
        assertTrue(cells.all { it.entries.isEmpty() })
    }
}
