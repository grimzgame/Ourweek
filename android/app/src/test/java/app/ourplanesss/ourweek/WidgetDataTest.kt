package app.ourplanesss.ourweek

import app.ourplanesss.ourweek.widget.Iso
import app.ourplanesss.ourweek.widget.WidgetData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 웹 앱이 넘겨 주는 JSON 을 위젯이 그대로 쓸 수 있는지 확인합니다.
 * (test/resources/widget_payload.json 은 실제 app.js 가 만든 값을 그대로 저장한 것입니다)
 */
class WidgetDataTest {

    private fun fixture(): String =
        javaClass.classLoader!!.getResourceAsStream("widget_payload.json")!!.bufferedReader().readText()

    @Test
    fun `실제 페이로드를 읽는다`() {
        val data = WidgetData.parse(fixture())
        assertTrue(data.hasData)
        assertTrue("오늘 날짜", Iso.isIso(data.today))
        assertEquals(3, data.months.size)
        assertTrue("일정이 담겨 있어야 함", data.days.isNotEmpty())
        assertTrue("이번 달이 가운데", data.months[1] == data.today.take(7))

        // 모든 날짜 키와 일정이 정상 범위인지
        data.days.forEach { (iso, entries) ->
            assertTrue("날짜 키: $iso", Iso.isIso(iso))
            assertTrue("범위: $iso", iso.take(7) in data.months)
            assertTrue(entries.isNotEmpty())
            entries.forEach { entry ->
                assertTrue("제목이 비었음", entry.title.isNotEmpty())
                assertTrue("담당자: ${entry.who}", entry.who in listOf("kevin", "heechan", "both"))
            }
        }
        assertTrue("공휴일", data.holidays.containsKey("2026-12-25"))
        assertEquals("성탄절", data.holidays["2026-12-25"])
        assertTrue("디데이", data.dday.startsWith("💛"))
    }

    @Test
    fun `루틴 여부를 읽는다`() {
        // v29 부터 위젯은 루틴(매주·매달) 일정을 본 앱과 다른 파스텔 필 색으로 그립니다.
        val data = WidgetData.parse(fixture())
        val all = data.days.values.flatten()
        assertTrue("루틴 일정이 있어야 함", all.any { it.routine })
        assertTrue("일반 일정도 있어야 함", all.any { !it.routine })

        // "r":1 이면 루틴, 없거나 0 이면 일반
        val mixed = WidgetData.parse(
            "{\"today\":\"2026-12-02\",\"months\":[\"2026-12\"]," +
                "\"days\":{\"2026-12-02\":[" +
                "{\"t\":\"헬스장 가기\",\"w\":\"kevin\",\"u\":\"\",\"d\":0,\"v\":0,\"r\":1}," +
                "{\"t\":\"친구들 모임\",\"w\":\"both\",\"u\":\"\",\"d\":0,\"v\":0}]}}"
        )
        val entries = mixed.entriesOn("2026-12-02")
        assertTrue(entries[0].routine)
        assertFalse(entries[1].routine)
    }

    @Test
    fun `날짜 계산`() {
        assertEquals("2026-12-02", Iso.format(2026, 12, 2))
        assertEquals(2026, Iso.year("2026-12-02"))
        assertEquals(12, Iso.month("2026-12-02"))
        assertEquals(2, Iso.day("2026-12-02"))
        // 2026-12-02 는 수요일 (1=일 … 7=토)
        assertEquals(4, Iso.dayOfWeek("2026-12-02"))
        assertEquals(31, Iso.daysInMonth(2026, 12))
        assertEquals(28, Iso.daysInMonth(2026, 2))
        assertEquals("2026-12", Iso.monthOf("2026-12-02"))
    }

    @Test
    fun `깨진 값이 와도 위젯이 무너지지 않는다`() {
        listOf(null, "", "   ", "{", "[]", "{\"days\":[]}", "{\"days\":{\"이상한날\":[{\"t\":\"x\"}]}}")
            .forEach { broken ->
                val data = WidgetData.parse(broken)
                assertNotNull(data)
                if (broken == null || broken.isBlank() || broken == "{" || broken == "[]") {
                    assertFalse("빈 데이터여야 함: $broken", data.hasData)
                }
                // 그리기에 쓰는 값은 항상 안전한 문자열이어야 합니다
                assertNotNull(data.today)
                assertNotNull(data.dday)
                assertNotNull(data.monthToShow())
                data.entriesOn("2026-12-02")
            }
    }

    @Test
    fun `그릴 달과 일정을 고른다`() {
        val data = WidgetData.parse(fixture())
        assertEquals(data.today.take(7), data.monthToShow())

        // 저장된 데이터의 '오늘'이 낡아도 그릴 달을 찾을 수 있어야 함
        val stale = WidgetData.parse(
            "{\"today\":\"2020-01-01\",\"months\":[\"2026-11\",\"2026-12\",\"2027-01\"]," +
                "\"days\":{\"2026-12-02\":[{\"t\":\"영화\",\"w\":\"both\",\"u\":\"19:30\",\"d\":0,\"v\":0}]}}"
        )
        assertEquals("2026-12", stale.monthToShow())
        assertEquals(1, stale.entriesOn("2026-12-02").size)
        assertEquals("영화", stale.entriesOn("2026-12-02")[0].title)
        assertEquals("19:30", stale.entriesOn("2026-12-02")[0].time)
        assertTrue(stale.entriesOn("2026-12-03").isEmpty())
    }
}
