package app.ourplanesss.ourweek

import app.ourplanesss.ourweek.widget.WidgetPlan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * 위젯 배치 계산 — 기기 없이 확인합니다.
 *
 *  · 칸 제목은 "네 글자 + 띄어쓰기 한 번"까지만 (사용자 요청)
 *  · 글씨 크기는 그 폭에 맞춰 뽑고, 위젯이 넓을수록 커집니다
 *  · 달력 줄 수·앞 빈 칸은 월요일/일요일 시작을 모두 따릅니다
 */
class WidgetPlanTest {

    @Test
    fun `제목은 네 글자와 띄어쓰기 한 번까지만 남긴다`() {
        // 사용자가 든 예 — 두 글자 + 띄어쓰기 + 두 글자는 그대로
        assertEquals("피티 수업", WidgetPlan.shortTitle("피티 수업"))
        assertEquals("조카 결혼", WidgetPlan.shortTitle("조카 결혼"))
        // 다섯 글자는 네 글자에서 자름
        assertEquals("화사선녕", WidgetPlan.shortTitle("화사선녕회"))
        assertEquals("넷플릭스", WidgetPlan.shortTitle("넷플릭스 볼 거 고르기"))
        // 세 글자 + 한 글자
        assertEquals("저녁 김치", WidgetPlan.shortTitle("저녁 김치찌개 끓이기"))
        // 이모지는 넓게 셈 — 생일 제목이 칸을 넘지 않게
        assertEquals("🎂 희찬", WidgetPlan.shortTitle("🎂 희찬 생일"))
        // 띄어쓰기 여러 칸은 한 칸으로, 앞뒤 공백은 지움
        assertEquals("집 청소", WidgetPlan.shortTitle("   집     청소   "))
        // 잘린 꼬리 한 글자·기호는 버림
        assertEquals("헬스장", WidgetPlan.shortTitle("헬스장 40분"))
        assertEquals("요가", WidgetPlan.shortTitle("요가 · 스트레칭"))
        // 영문·숫자는 좁게 셈
        assertEquals("Workout", WidgetPlan.shortTitle("Workout 40min"))
        assertEquals("", WidgetPlan.shortTitle("   "))
        assertEquals("", WidgetPlan.shortTitle(""))
    }

    @Test
    fun `제목은 여섯 자를 넘지 않는다`() {
        listOf(
            "피티 수업", "화사선녕회", "🎂 희찬 생일", "요가 · 스트레칭",
            "넷플릭스 볼 거 고르기", "저녁 김치찌개 끓이기", "A", "", "   "
        ).forEach { title ->
            val short = WidgetPlan.shortTitle(title)
            val spaces = short.count { it == ' ' }
            assertTrue("띄어쓰기는 한 번: $title → $short", spaces <= 1)
            val chars = short.replace(" ", "")
            assertTrue("네 글자 이하: $title → $short", chars.codePointCount(0, chars.length) <= 4)
        }
    }

    @Test
    fun `달력 줄 수와 앞 빈 칸`() {
        // 2026-12-01 은 화요일 · 31일
        assertEquals(1, WidgetPlan.offset(2026, 12, sunFirst = false))
        assertEquals(2, WidgetPlan.offset(2026, 12, sunFirst = true))
        assertEquals(5, WidgetPlan.rows(2026, 12, sunFirst = false))
        assertEquals(5, WidgetPlan.rows(2026, 12, sunFirst = true))

        // 어느 달이든 4~6줄 안에 들어간다
        for (year in 2026..2028) {
            for (month in 1..12) {
                listOf(true, false).forEach { sunFirst ->
                    val rows = WidgetPlan.rows(year, month, sunFirst)
                    assertTrue("$year-$month 줄 수: $rows", rows in 4..6)
                    val offset = WidgetPlan.offset(year, month, sunFirst)
                    assertTrue("$year-$month 빈 칸: $offset", offset in 0..6)
                    // 마지막 날이 그 줄 안에 들어가는지
                    val iso = app.ourplanesss.ourweek.widget.Iso
                    val dim = iso.daysInMonth(year, month)
                    assertTrue(
                        "$year-$month 칸이 넘침",
                        offset + dim <= rows * 7
                    )
                }
            }
        }
    }

    @Test
    fun `글씨는 네 글자 폭에 맞춰 키운다`() {
        val small = WidgetPlan.metrics(240, 240, 5, hasHint = false)
        val normal = WidgetPlan.metrics(330, 340, 5, hasHint = false)
        val wide = WidgetPlan.metrics(400, 420, 5, hasHint = false)

        // 위젯이 넓을수록 일정 글씨가 커진다 (v24 처럼 9dp 로 고정하지 않음)
        assertTrue("좁은 칸 ${small.entrySp}", small.entrySp >= 6.5f)
        assertTrue("보통 칸 ${normal.entrySp}", normal.entrySp > 8.8f)
        assertTrue("넓은 칸 ${wide.entrySp}", wide.entrySp > normal.entrySp)
        assertTrue("넓은 칸 상한 ${wide.entrySp}", wide.entrySp <= 12f)

        // 날짜는 일정 글씨보다 크다
        listOf(small, normal, wide).forEach { m ->
            assertTrue("날짜가 일정보다 커야 함", m.dateRatio >= 1f)
            assertTrue("날짜 크기 ${m.dateSp}", m.dateSp in 9.5f..14f)
        }

        // 칸이 낮으면 일정 줄 수를 줄인다
        assertEquals(2, WidgetPlan.metrics(330, 340, 5, hasHint = false).maxEntries)
        assertEquals(1, WidgetPlan.metrics(330, 215, 5, hasHint = false).maxEntries)
        assertEquals(0, WidgetPlan.metrics(330, 170, 5, hasHint = false).maxEntries)

        // 6줄짜리 달은 칸이 낮아지므로 글씨만 살짝 작아지고 일정 두 줄은 그대로
        val sixRows = WidgetPlan.metrics(330, 340, 6, hasHint = false)
        assertEquals(2, sixRows.maxEntries)
        assertTrue("6줄 ${sixRows.entrySp} < ${normal.entrySp}", sixRows.entrySp < normal.entrySp)

        // 안내 줄이 보이면 한 줄만큼 좁아진다
        assertTrue(
            WidgetPlan.metrics(330, 240, 5, hasHint = true).maxEntries <=
                WidgetPlan.metrics(330, 240, 5, hasHint = false).maxEntries
        )
    }
}
