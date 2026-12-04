package app.ourplanesss.ourweek.widget

import android.content.Context
import android.graphics.Paint
import android.graphics.Typeface
import android.text.TextPaint
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 위젯 칸 크기(dp)에서 글자 크기(sp)·줄 수·칸 높이(px)를 뽑습니다.
 *
 * 글씨는 **기기 시스템 폰트 그대로** 텍스트로 그리므로 확대가 없습니다(선명). 대신
 * 칸 높이에 정확히 맞춰야 줄이 넘치거나 남지 않으므로, 실제 폰트의 줄 높이
 * (`Paint.FontMetrics`)를 직접 재어 계산합니다.
 *
 * 크기 계산식은 [WidgetCalendar]·[metrics] 안에만 있고, 뷰 조립([WidgetViews])과
 * 칸 목록 만들기([WidgetCalendar.cells])가 같은 값을 함께 씁니다.
 */
data class WidgetMetrics(
    val rows: Int,
    val titleSp: Float,
    val ddaySp: Float,
    val weekSp: Float,
    val hintSp: Float,
    val dateSp: Float,
    val entrySp: Float,
    val maxEntries: Int,
    val cellWidthPx: Int,
    val cellHeightPx: Float,
    val dateLinePx: Float,
    val entryLinePx: Float,
    val topPadPx: Int
) {
    /** 칸 하나에 들어가는 내용 높이(px) — 일정 줄 수에 따라 다릅니다. */
    fun contentPx(entries: Int): Float =
        topPadPx + dateLinePx + entryLinePx * entries.coerceIn(0, maxEntries)

    /** 칸 높이를 꽉 채우기 위해 남는 아래 여백(px) — 칸마다 계산합니다. */
    fun bottomPadPx(entries: Int): Int =
        (cellHeightPx - contentPx(entries)).roundToInt().coerceAtLeast(0)
}

object WidgetSizes {

    // 위젯 둘레 여백 (widget_month.xml 과 같은 값)
    private const val PAD_H_DP = 10f
    private const val PAD_TOP_DP = 8f
    private const val PAD_BOTTOM_DP = 6f

    private const val RULE_MARGIN_DP = 3f

    /** 머리글 아래 가로선 두께 — widget_month.xml 의 widget_rule 높이와 같은 값 (v32: 1dp → 2.5dp) */
    private const val RULE_DP = 2.5f
    private const val WEEK_TOP_DP = 4f
    private const val WEEK_BOTTOM_DP = 3f

    /** 칸 안쪽 위 여백 (widget_cell.xml paddingTop 과 같아야 합니다) */
    private const val CELL_TOP_DP = 2f

    /** 일정 글씨가 "네 글자 + 띄어쓰기"로 차지하는 폭 (em) — 막대·틈 포함 */
    private const val TITLE_EM = 4.6f

    private const val MIN_ENTRY_SP = 6.5f
    private const val MAX_ENTRY_SP = 12f
    private const val DATE_MIN_SP = 9.5f
    private const val DATE_MAX_SP = 15f

    /** 글자 크기별 한 줄 높이(px). includeFontPadding=false 이므로 descent-ascent 입니다. */
    private fun linePx(sizeSp: Float, scaledDensity: Float, bold: Boolean = false): Float {
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG)
        paint.typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
        paint.textSize = max(1f, sizeSp * scaledDensity)
        val fm = paint.fontMetrics
        return fm.descent - fm.ascent
    }

    fun metrics(
        context: Context,
        widthDp: Int,
        heightDp: Int,
        rows: Int,
        hasHint: Boolean
    ): WidgetMetrics {
        val dm = context.resources.displayMetrics
        val density = dm.density
        val sd = dm.scaledDensity
        fun dp(value: Float) = value * density

        val safeRows = rows.coerceIn(WidgetCalendar.MIN_ROWS, WidgetCalendar.MAX_ROWS)
        val widthPx = (widthDp.coerceIn(120, 560) * density)
        val heightPx = (heightDp.coerceIn(120, 560) * density)

        // 칸 폭은 위젯 폭에서만 나옵니다 — 위젯이 커지면 글씨도 같이 커집니다
        val cellWidthDp = (widthDp.coerceIn(120, 560) - PAD_H_DP * 2) / WidgetCalendar.COLS
        val titleSp = (cellWidthDp * 0.40f).coerceIn(12f, 16.5f)
        val weekSp = (cellWidthDp * 0.26f).coerceIn(9f, 11.5f)
        val ddaySp = (cellWidthDp * 0.24f).coerceIn(8.5f, 10.5f)
        val hintSp = (cellWidthDp * 0.24f).coerceIn(8.5f, 10.5f)

        val headerPx = max(dp(18f), linePx(titleSp, sd, bold = true))
        val rulePx = max(1f, dp(RULE_DP))
        val weekPx = linePx(weekSp, sd)
        val hintPx = if (hasHint) linePx(hintSp, sd) + dp(2f) else 0f

        val gridTopPx = dp(PAD_TOP_DP) + headerPx + dp(RULE_MARGIN_DP) + rulePx +
            dp(WEEK_TOP_DP) + weekPx + dp(WEEK_BOTTOM_DP)
        val gridHeightPx = max(dp(40f), heightPx - gridTopPx - dp(PAD_BOTTOM_DP) - hintPx)

        val cellWidthPx = (widthPx - dp(PAD_H_DP) * 2) / WidgetCalendar.COLS
        val cellHeightPx = gridHeightPx / safeRows
        val topPadPx = dp(CELL_TOP_DP)

        // ── 일정 줄 수: 가장 작은 글씨로 몇 줄이 들어가는지 먼저 정합니다
        val minEntryLine = linePx(MIN_ENTRY_SP, sd)
        var dateSp = min(DATE_MAX_SP, (cellWidthPx - dp(8f)) / (1.3f * sd)).coerceAtLeast(DATE_MIN_SP)
        var maxEntries = 0
        // 날짜 글씨를 조금 줄이면 일정 두 줄이 들어가는 경우가 많아, 들어갈 때까지 한 단계씩 줄여 봅니다
        for (candidate in floatArrayOf(dateSp, 13f, 12f, 11f, DATE_MIN_SP)) {
            val d = min(candidate, dateSp).coerceAtLeast(DATE_MIN_SP)
            val space = cellHeightPx - topPadPx - linePx(d, sd)
            val fits = when {
                space >= minEntryLine * 2 -> 2
                space >= minEntryLine -> 1
                else -> 0
            }
            if (fits > maxEntries || (fits == maxEntries && d > dateSp)) {
                dateSp = d
                maxEntries = fits
            }
            if (maxEntries >= 2) break
        }

        val dateLinePx = linePx(dateSp, sd)
        val space = cellHeightPx - topPadPx - dateLinePx
        val entryByHeight = if (maxEntries > 0) (space / maxEntries) / (dateLinePx / dateSp) else 0f
        val entryByWidth = (cellWidthPx - dp(5f)) / (TITLE_EM * sd)
        val entrySp = if (maxEntries > 0) {
            min(entryByHeight, entryByWidth).coerceIn(MIN_ENTRY_SP, MAX_ENTRY_SP)
        } else {
            MIN_ENTRY_SP
        }
        val entryLinePx = linePx(entrySp, sd)

        return WidgetMetrics(
            rows = safeRows,
            titleSp = titleSp,
            ddaySp = ddaySp,
            weekSp = weekSp,
            hintSp = hintSp,
            dateSp = dateSp,
            entrySp = entrySp,
            maxEntries = maxEntries,
            cellWidthPx = cellWidthPx.toInt(),
            cellHeightPx = cellHeightPx,
            dateLinePx = dateLinePx,
            entryLinePx = entryLinePx,
            topPadPx = topPadPx.toInt()
        )
    }
}
