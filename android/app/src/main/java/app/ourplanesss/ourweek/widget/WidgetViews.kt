package app.ourplanesss.ourweek.widget

import android.content.Context
import android.graphics.Paint
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import app.ourplanesss.ourweek.R

/**
 * 홈 화면 월 달력 위젯을 RemoteViews 로 조립합니다.
 *
 * 예전에는 달력 전체를 한 장의 Bitmap 으로 그려 ImageView 에 넣었습니다. 그런데
 * 삼성 OneUI 는 위젯에 배정한 칸(4×4)보다 작은 크기(선언한 minWidth/minHeight)로
 * 뷰를 만들어 주는 경우가 있어, 달력이 그 작은 뷰 안으로 줄어들어 왼쪽 위에 붙고
 * 오른쪽·아래가 비어 보였습니다. 지금은 모든 줄과 칸을 실제 View 로 두고
 * layout_weight 로 늘리므로, 런처가 어떤 크기를 주든 그 크기를 꽉 채웁니다.
 *
 * 색은 앱 화면(css/styles.css)과 같은 값을 씁니다.
 */
object WidgetViews {

    private val WEEK_MON = arrayOf("월", "화", "수", "목", "금", "토", "일")
    private val WEEK_SUN = arrayOf("일", "월", "화", "수", "목", "금", "토")

    private const val CELLS = 42   // 6줄 × 7칸

    // 아래 배열들은 res/layout/widget_month.xml 의 id 와 1:1 로 맞물립니다 (tools/gen_widget_layout.py)
    private val NUMS = intArrayOf(
            R.id.c1_num, R.id.c2_num, R.id.c3_num, R.id.c4_num,
            R.id.c5_num, R.id.c6_num, R.id.c7_num, R.id.c8_num,
            R.id.c9_num, R.id.c10_num, R.id.c11_num, R.id.c12_num,
            R.id.c13_num, R.id.c14_num, R.id.c15_num, R.id.c16_num,
            R.id.c17_num, R.id.c18_num, R.id.c19_num, R.id.c20_num,
            R.id.c21_num, R.id.c22_num, R.id.c23_num, R.id.c24_num,
            R.id.c25_num, R.id.c26_num, R.id.c27_num, R.id.c28_num,
            R.id.c29_num, R.id.c30_num, R.id.c31_num, R.id.c32_num,
            R.id.c33_num, R.id.c34_num, R.id.c35_num, R.id.c36_num,
            R.id.c37_num, R.id.c38_num, R.id.c39_num, R.id.c40_num,
            R.id.c41_num, R.id.c42_num)
    private val E1_ROW = intArrayOf(
            R.id.c1_e1, R.id.c2_e1, R.id.c3_e1, R.id.c4_e1,
            R.id.c5_e1, R.id.c6_e1, R.id.c7_e1, R.id.c8_e1,
            R.id.c9_e1, R.id.c10_e1, R.id.c11_e1, R.id.c12_e1,
            R.id.c13_e1, R.id.c14_e1, R.id.c15_e1, R.id.c16_e1,
            R.id.c17_e1, R.id.c18_e1, R.id.c19_e1, R.id.c20_e1,
            R.id.c21_e1, R.id.c22_e1, R.id.c23_e1, R.id.c24_e1,
            R.id.c25_e1, R.id.c26_e1, R.id.c27_e1, R.id.c28_e1,
            R.id.c29_e1, R.id.c30_e1, R.id.c31_e1, R.id.c32_e1,
            R.id.c33_e1, R.id.c34_e1, R.id.c35_e1, R.id.c36_e1,
            R.id.c37_e1, R.id.c38_e1, R.id.c39_e1, R.id.c40_e1,
            R.id.c41_e1, R.id.c42_e1)
    private val E1_BAR = intArrayOf(
            R.id.c1_e1b, R.id.c2_e1b, R.id.c3_e1b, R.id.c4_e1b,
            R.id.c5_e1b, R.id.c6_e1b, R.id.c7_e1b, R.id.c8_e1b,
            R.id.c9_e1b, R.id.c10_e1b, R.id.c11_e1b, R.id.c12_e1b,
            R.id.c13_e1b, R.id.c14_e1b, R.id.c15_e1b, R.id.c16_e1b,
            R.id.c17_e1b, R.id.c18_e1b, R.id.c19_e1b, R.id.c20_e1b,
            R.id.c21_e1b, R.id.c22_e1b, R.id.c23_e1b, R.id.c24_e1b,
            R.id.c25_e1b, R.id.c26_e1b, R.id.c27_e1b, R.id.c28_e1b,
            R.id.c29_e1b, R.id.c30_e1b, R.id.c31_e1b, R.id.c32_e1b,
            R.id.c33_e1b, R.id.c34_e1b, R.id.c35_e1b, R.id.c36_e1b,
            R.id.c37_e1b, R.id.c38_e1b, R.id.c39_e1b, R.id.c40_e1b,
            R.id.c41_e1b, R.id.c42_e1b)
    private val E1_TEXT = intArrayOf(
            R.id.c1_e1t, R.id.c2_e1t, R.id.c3_e1t, R.id.c4_e1t,
            R.id.c5_e1t, R.id.c6_e1t, R.id.c7_e1t, R.id.c8_e1t,
            R.id.c9_e1t, R.id.c10_e1t, R.id.c11_e1t, R.id.c12_e1t,
            R.id.c13_e1t, R.id.c14_e1t, R.id.c15_e1t, R.id.c16_e1t,
            R.id.c17_e1t, R.id.c18_e1t, R.id.c19_e1t, R.id.c20_e1t,
            R.id.c21_e1t, R.id.c22_e1t, R.id.c23_e1t, R.id.c24_e1t,
            R.id.c25_e1t, R.id.c26_e1t, R.id.c27_e1t, R.id.c28_e1t,
            R.id.c29_e1t, R.id.c30_e1t, R.id.c31_e1t, R.id.c32_e1t,
            R.id.c33_e1t, R.id.c34_e1t, R.id.c35_e1t, R.id.c36_e1t,
            R.id.c37_e1t, R.id.c38_e1t, R.id.c39_e1t, R.id.c40_e1t,
            R.id.c41_e1t, R.id.c42_e1t)
    private val E2_ROW = intArrayOf(
            R.id.c1_e2, R.id.c2_e2, R.id.c3_e2, R.id.c4_e2,
            R.id.c5_e2, R.id.c6_e2, R.id.c7_e2, R.id.c8_e2,
            R.id.c9_e2, R.id.c10_e2, R.id.c11_e2, R.id.c12_e2,
            R.id.c13_e2, R.id.c14_e2, R.id.c15_e2, R.id.c16_e2,
            R.id.c17_e2, R.id.c18_e2, R.id.c19_e2, R.id.c20_e2,
            R.id.c21_e2, R.id.c22_e2, R.id.c23_e2, R.id.c24_e2,
            R.id.c25_e2, R.id.c26_e2, R.id.c27_e2, R.id.c28_e2,
            R.id.c29_e2, R.id.c30_e2, R.id.c31_e2, R.id.c32_e2,
            R.id.c33_e2, R.id.c34_e2, R.id.c35_e2, R.id.c36_e2,
            R.id.c37_e2, R.id.c38_e2, R.id.c39_e2, R.id.c40_e2,
            R.id.c41_e2, R.id.c42_e2)
    private val E2_BAR = intArrayOf(
            R.id.c1_e2b, R.id.c2_e2b, R.id.c3_e2b, R.id.c4_e2b,
            R.id.c5_e2b, R.id.c6_e2b, R.id.c7_e2b, R.id.c8_e2b,
            R.id.c9_e2b, R.id.c10_e2b, R.id.c11_e2b, R.id.c12_e2b,
            R.id.c13_e2b, R.id.c14_e2b, R.id.c15_e2b, R.id.c16_e2b,
            R.id.c17_e2b, R.id.c18_e2b, R.id.c19_e2b, R.id.c20_e2b,
            R.id.c21_e2b, R.id.c22_e2b, R.id.c23_e2b, R.id.c24_e2b,
            R.id.c25_e2b, R.id.c26_e2b, R.id.c27_e2b, R.id.c28_e2b,
            R.id.c29_e2b, R.id.c30_e2b, R.id.c31_e2b, R.id.c32_e2b,
            R.id.c33_e2b, R.id.c34_e2b, R.id.c35_e2b, R.id.c36_e2b,
            R.id.c37_e2b, R.id.c38_e2b, R.id.c39_e2b, R.id.c40_e2b,
            R.id.c41_e2b, R.id.c42_e2b)
    private val E2_TEXT = intArrayOf(
            R.id.c1_e2t, R.id.c2_e2t, R.id.c3_e2t, R.id.c4_e2t,
            R.id.c5_e2t, R.id.c6_e2t, R.id.c7_e2t, R.id.c8_e2t,
            R.id.c9_e2t, R.id.c10_e2t, R.id.c11_e2t, R.id.c12_e2t,
            R.id.c13_e2t, R.id.c14_e2t, R.id.c15_e2t, R.id.c16_e2t,
            R.id.c17_e2t, R.id.c18_e2t, R.id.c19_e2t, R.id.c20_e2t,
            R.id.c21_e2t, R.id.c22_e2t, R.id.c23_e2t, R.id.c24_e2t,
            R.id.c25_e2t, R.id.c26_e2t, R.id.c27_e2t, R.id.c28_e2t,
            R.id.c29_e2t, R.id.c30_e2t, R.id.c31_e2t, R.id.c32_e2t,
            R.id.c33_e2t, R.id.c34_e2t, R.id.c35_e2t, R.id.c36_e2t,
            R.id.c37_e2t, R.id.c38_e2t, R.id.c39_e2t, R.id.c40_e2t,
            R.id.c41_e2t, R.id.c42_e2t)
    private val ROWS = intArrayOf(R.id.widget_row1, R.id.widget_row2, R.id.widget_row3,
        R.id.widget_row4, R.id.widget_row5, R.id.widget_row6)
    private val HLINES = intArrayOf(R.id.widget_h1, R.id.widget_h2, R.id.widget_h3,
        R.id.widget_h4, R.id.widget_h5)
    private val WEEKDAYS = intArrayOf(R.id.wd1, R.id.wd2, R.id.wd3, R.id.wd4,
        R.id.wd5, R.id.wd6, R.id.wd7)

    fun build(context: Context, data: WidgetData): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_month)

        val ink2 = context.getColor(R.color.widget_ink_2)
        val ink3 = context.getColor(R.color.widget_ink_3)
        val ink4 = context.getColor(R.color.widget_ink_4)
        val sat = context.getColor(R.color.widget_sat)
        val sun = context.getColor(R.color.widget_sun)
        val white = context.getColor(R.color.white)

        // ── 머리글: 2026년 12월 (왼쪽) · 💛 D+365 (오른쪽)
        val today = data.todayToMark()                 // 기기의 오늘
        val monthIso = data.monthToShow() + "-01"
        val year = Iso.year(monthIso)
        val month = Iso.month(monthIso)
        views.setTextViewText(R.id.widget_title, "${year}년 ${month}월")
        if (data.dday.isNotEmpty()) {
            views.setTextViewText(R.id.widget_dday, data.dday)
            views.setViewVisibility(R.id.widget_dday, View.VISIBLE)
        } else {
            views.setTextViewText(R.id.widget_dday, "")
            views.setViewVisibility(R.id.widget_dday, View.GONE)
        }

        // ── 요일 줄 (일요일 시작 설정을 따릅니다)
        val sunFirst = data.weekStart == "sun"
        val names = if (sunFirst) WEEK_SUN else WEEK_MON
        for (i in WEEKDAYS.indices) {
            val id = WEEKDAYS[i]
            views.setTextViewText(id, names[i])
            views.setTextColor(
                id,
                when (names[i]) {
                    "토" -> sat
                    "일" -> sun
                    else -> ink3
                }
            )
        }

        // ── 달력 칸
        val offset = MonthGrid.offset(monthIso, sunFirst)
        val dim = MonthGrid.days(monthIso)
        val rows = MonthGrid.rows(monthIso, sunFirst)

        for (r in ROWS.indices) {
            views.setViewVisibility(ROWS[r], if (r < rows) View.VISIBLE else View.GONE)
        }
        for (h in HLINES.indices) {
            // 줄 사이 구분선 — 실제로 보이는 줄 다음에만 남깁니다
            views.setViewVisibility(HLINES[h], if (h + 1 < rows) View.VISIBLE else View.GONE)
        }

        for (i in 0 until CELLS) {
            val day = i - offset + 1
            val numId = NUMS[i]

            // 이번 달이 아닌 칸: 숫자도 일정도 없이 비워 둡니다 (칸 폭은 그대로 차지)
            if (day < 1 || day > dim) {
                views.setTextViewText(numId, "")
                views.setTextColor(numId, ink2)
                views.setTextViewTextSize(numId, TypedValue.COMPLEX_UNIT_DIP, 10f)
                views.setInt(numId, "setBackgroundResource", 0)
                views.setViewVisibility(E1_ROW[i], View.GONE)
                views.setViewVisibility(E2_ROW[i], View.GONE)
                continue
            }

            val iso = Iso.format(year, month, day)
            val dow = Iso.dayOfWeek(iso)                // 1=일 … 7=토
            val holiday = data.holidayOn(iso).isNotEmpty()
            val isToday = iso == today

            if (isToday) {
                views.setTextColor(numId, white)
                views.setTextViewTextSize(numId, TypedValue.COMPLEX_UNIT_DIP, if (day < 10) 8.8f else 7.2f)
                views.setInt(numId, "setBackgroundResource", R.drawable.widget_today)
            } else {
                views.setTextColor(
                    numId,
                    when {
                        holiday || dow == 1 -> sun
                        dow == 7 -> sat
                        else -> ink2
                    }
                )
                views.setTextViewTextSize(numId, TypedValue.COMPLEX_UNIT_DIP, 10f)
                views.setInt(numId, "setBackgroundResource", 0)
            }
            views.setTextViewText(numId, day.toString())

            // 그날 일정 (최대 2개)
            val entries = data.entriesOn(iso).take(2)
            for (slot in 0 until 2) {
                val rowId = if (slot == 0) E1_ROW[i] else E2_ROW[i]
                val barId = if (slot == 0) E1_BAR[i] else E2_BAR[i]
                val textId = if (slot == 0) E1_TEXT[i] else E2_TEXT[i]
                val entry = entries.getOrNull(slot)
                if (entry == null) {
                    views.setViewVisibility(rowId, View.GONE)
                    continue
                }
                views.setTextViewText(textId, entry.title)
                views.setTextColor(textId, if (entry.done) ink4 else context.getColor(R.color.ink))
                views.setInt(
                    textId,
                    "setPaintFlags",
                    if (entry.done) {
                        Paint.ANTI_ALIAS_FLAG or Paint.STRIKE_THRU_TEXT_FLAG
                    } else {
                        Paint.ANTI_ALIAS_FLAG
                    }
                )
                views.setInt(barId, "setBackgroundColor", colorOf(context, entry))
                views.setViewVisibility(rowId, View.VISIBLE)
            }
        }

        // ── 아직 한 번도 일정을 받지 못했을 때 (최초 설치 직후)
        if (data.hasData) {
            views.setViewVisibility(R.id.widget_hint, View.GONE)
        } else {
            views.setTextViewText(R.id.widget_hint, context.getString(R.string.widget_empty_hint))
            views.setViewVisibility(R.id.widget_hint, View.VISIBLE)
        }

        return views
    }

    private fun colorOf(context: Context, entry: WidgetEntry): Int = when {
        entry.virtual -> context.getColor(R.color.widget_anniv)
        entry.who == "kevin" -> context.getColor(R.color.widget_kevin)
        entry.who == "heechan" -> context.getColor(R.color.widget_heech)
        else -> context.getColor(R.color.widget_both)
    }
}
