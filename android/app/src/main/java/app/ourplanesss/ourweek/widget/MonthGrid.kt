package app.ourplanesss.ourweek.widget

import kotlin.math.ceil

/**
 * 달력 칸 배치 계산 — 위젯(WidgetViews)과 테스트가 함께 씁니다.
 *
 * 칸은 7개씩 6줄이고, 1일이 무슨 요일인지에 따라 앞을 비웁니다.
 * 4줄짜리 달(2월)부터 6줄짜리 달까지 있어서, 줄 수만큼만 보여 주고 나머지 줄은 숨깁니다.
 */
object MonthGrid {

    /** 1일 앞에 비울 칸 수 (0=일요일 칸부터 시작) */
    fun offset(monthIso: String, sunFirst: Boolean): Int {
        val firstDow = Iso.dayOfWeek(monthIso)              // 1=일 … 7=토
        return if (sunFirst) firstDow - 1 else (firstDow + 5) % 7
    }

    /** 이 달의 일수 */
    fun days(monthIso: String): Int = Iso.daysInMonth(Iso.year(monthIso), Iso.month(monthIso))

    /** 이 달에 필요한 줄 수 (4~6) */
    fun rows(monthIso: String, sunFirst: Boolean): Int =
        ceil((offset(monthIso, sunFirst) + days(monthIso)) / 7.0).toInt().coerceIn(4, 6)

    /** 칸 번호(0-based) → 그 달의 날짜. 이 달이 아니면 0 */
    fun dayAt(cellIndex: Int, monthIso: String, sunFirst: Boolean): Int {
        val day = cellIndex - offset(monthIso, sunFirst) + 1
        return if (day in 1..days(monthIso)) day else 0
    }
}
