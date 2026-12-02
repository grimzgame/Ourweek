package app.ourplanesss.ourweek.widget

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.text.Layout
import android.text.Spannable
import android.text.SpannableStringBuilder
import android.text.style.AlignmentSpan
import android.text.style.BackgroundColorSpan
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import app.ourplanesss.ourweek.OpenTab
import app.ourplanesss.ourweek.R

/**
 * 홈 화면 월 달력 위젯을 **진짜 글자(TextView)** 로 조립합니다.
 *
 * v24 는 달력 전체를 Bitmap 한 장으로 그려 ImageView 에 넣었습니다. RemoteViews 는 Bitmap 을
 * 바인더(1MB)에 실어 보내야 해서 4×4 칸에 447×447px 밖에 못 그렸고, 런처가 그 그림을 3배로
 * 늘려 붙이는 바람에 글씨가 작고 뭉개졌습니다(사용자: "좀 작고 우글거리는데").
 *
 * v25 는 **한 날짜 칸 = TextView 하나** 입니다. 칸 안의 `날짜` + `일정 두 줄` 은
 * SpannableStringBuilder 로 넣고, RemoteViews 가 직렬화하는 ParcelableSpan 만 씁니다
 * (ForegroundColorSpan · BackgroundColorSpan · StyleSpan · RelativeSizeSpan ·
 * StrikethroughSpan · AlignmentSpan). 커스텀 Span(ReplacementSpan 등)은 쓰지 않습니다.
 *
 * 뷰는 62개(머리글 2 · 선 1 · 요일 7 · 6줄×7칸 42 · 줄 6 · 안내 1 + 뿌리 3), 깊이 3단입니다.
 * v23 이 삼성 OneUI 에서 거부당한 399뷰·5~6단 중첩과는 다른 무게입니다.
 *
 * 색은 앱 화면(css/styles.css)과 같은 값을 씁니다.
 */
object WidgetViews {

    private const val SPAN = Spannable.SPAN_EXCLUSIVE_EXCLUSIVE

    private val WEEK_MON = arrayOf("월", "화", "수", "목", "금", "토", "일")
    private val WEEK_SUN = arrayOf("일", "월", "화", "수", "목", "금", "토")

    /** widget_month_text.xml 의 id 와 1:1 (요일 7칸) */
    private val WEEKDAYS = intArrayOf(
        R.id.wd_1, R.id.wd_2, R.id.wd_3, R.id.wd_4, R.id.wd_5, R.id.wd_6, R.id.wd_7
    )

    private val ROWS = intArrayOf(
        R.id.row_1, R.id.row_2, R.id.row_3, R.id.row_4, R.id.row_5, R.id.row_6
    )

    /** 날짜 칸 6줄 × 7칸 */
    private val CELLS = arrayOf(
        intArrayOf(
            R.id.cell_1_1, R.id.cell_1_2, R.id.cell_1_3, R.id.cell_1_4,
            R.id.cell_1_5, R.id.cell_1_6, R.id.cell_1_7
        ),
        intArrayOf(
            R.id.cell_2_1, R.id.cell_2_2, R.id.cell_2_3, R.id.cell_2_4,
            R.id.cell_2_5, R.id.cell_2_6, R.id.cell_2_7
        ),
        intArrayOf(
            R.id.cell_3_1, R.id.cell_3_2, R.id.cell_3_3, R.id.cell_3_4,
            R.id.cell_3_5, R.id.cell_3_6, R.id.cell_3_7
        ),
        intArrayOf(
            R.id.cell_4_1, R.id.cell_4_2, R.id.cell_4_3, R.id.cell_4_4,
            R.id.cell_4_5, R.id.cell_4_6, R.id.cell_4_7
        ),
        intArrayOf(
            R.id.cell_5_1, R.id.cell_5_2, R.id.cell_5_3, R.id.cell_5_4,
            R.id.cell_5_5, R.id.cell_5_6, R.id.cell_5_7
        ),
        intArrayOf(
            R.id.cell_6_1, R.id.cell_6_2, R.id.cell_6_3, R.id.cell_6_4,
            R.id.cell_6_5, R.id.cell_6_6, R.id.cell_6_7
        )
    )

    fun build(context: Context, data: WidgetData, widthDp: Int, heightDp: Int): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_month_text)

        val ink = context.getColor(R.color.ink)
        val ink2 = context.getColor(R.color.widget_ink_2)
        val ink3 = context.getColor(R.color.widget_ink_3)
        val ink4 = context.getColor(R.color.widget_ink_4)
        val sat = context.getColor(R.color.widget_sat)
        val sun = context.getColor(R.color.widget_sun)
        val kevin = context.getColor(R.color.widget_kevin)
        val heech = context.getColor(R.color.widget_heech)
        val both = context.getColor(R.color.widget_both)
        val anniv = context.getColor(R.color.widget_anniv)
        val ownerColor = { entry: WidgetEntry ->
            when {
                entry.virtual -> anniv
                entry.who == "kevin" -> kevin
                entry.who == "heechan" -> heech
                else -> both
            }
        }
        val white = Color.WHITE

        val today = data.todayToMark()
        val monthIso = data.monthToShow() + "-01"
        val year = Iso.year(monthIso)
        val month = Iso.month(monthIso).coerceIn(1, 12)

        // ── 머리글: 2026년 12월 (왼쪽) · 💛 D+365 (오른쪽)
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
        names.forEachIndexed { index, name ->
            val id = WEEKDAYS[index]
            views.setTextViewText(id, name)
            views.setTextColor(
                id,
                when (name) {
                    "토" -> sat
                    "일" -> sun
                    else -> ink3
                }
            )
        }

        // ── 달력 칸
        val rows = WidgetPlan.rows(year, month, sunFirst)
        val offset = WidgetPlan.offset(year, month, sunFirst)
        val dim = Iso.daysInMonth(year, month)
        val hasHint = !data.hasData
        val metrics = WidgetPlan.metrics(widthDp, heightDp, rows, hasHint)

        for (r in 0 until WidgetPlan.MAX_ROWS) {
            views.setViewVisibility(ROWS[r], if (r < rows) View.VISIBLE else View.GONE)
        }

        for (r in 0 until WidgetPlan.MAX_ROWS) {
            for (c in 0 until WidgetPlan.COLS) {
                val id = CELLS[r][c]
                val day = r * WidgetPlan.COLS + c - offset + 1

                // 이번 달이 아닌 칸: 글자 없이 칸 폭만 차지합니다 (구분선은 배경이 그립니다)
                if (r >= rows || day < 1 || day > dim) {
                    views.setTextViewText(id, "")
                    views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, metrics.dateSp)
                    continue
                }

                val iso = Iso.format(year, month, day)
                val dow = Iso.dayOfWeek(iso)                 // 1=일 … 7=토
                val holiday = data.holidayOn(iso).isNotEmpty()
                val isToday = iso == today
                val entries =
                    if (metrics.maxEntries > 0) data.entriesOn(iso).take(metrics.maxEntries)
                    else emptyList()

                val dateColor = when {
                    holiday || dow == 1 -> sun
                    dow == 7 -> sat
                    else -> ink2
                }

                // 기본 글씨는 일정 글씨, 날짜는 그보다 큰 상대 크기로
                val baseSp = if (entries.isEmpty()) metrics.dateSp else metrics.entrySp
                views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, baseSp)
                views.setTextViewText(
                    id,
                    cellText(day, dateColor, isToday, entries, metrics.dateRatio, ink, ink4, white, ownerColor)
                )
            }
        }

        // ── 아직 한 번도 일정을 받지 못했을 때 (최초 설치 직후)
        views.setViewVisibility(R.id.widget_hint, if (hasHint) View.VISIBLE else View.GONE)

        // ── 위젯을 누르면 앱이 월간으로 열립니다
        views.setOnClickPendingIntent(
            R.id.widget_root,
            MonthWidgetProvider.openAppIntent(context, OpenTab.MONTH)
        )
        return views
    }

    /**
     * 한 칸의 글자 — 첫 줄 날짜(가운데), 그 아래 일정 최대 두 줄.
     *
     * 일정 제목은 [WidgetPlan.shortTitle] 로 **네 글자 + 띄어쓰기 한 번**까지만 씁니다
     * (그 폭에 맞춰 글씨를 키울 수 있습니다).
     * `▎` 같은 글자를 쓰지 않고 **공백 한 칸에 배경색 Span** 을 넣어 담당자 색 막대를 그립니다
     * (글꼴에 없는 기호가 네모로 보이는 일이 없습니다).
     */
    private fun cellText(
        day: Int,
        dateColor: Int,
        isToday: Boolean,
        entries: List<WidgetEntry>,
        dateRatio: Float,
        ink: Int,
        ink4: Int,
        white: Int,
        ownerColor: (WidgetEntry) -> Int
    ): CharSequence {
        val sb = SpannableStringBuilder()

        // 1) 날짜 — 오늘은 검은 알약 배경 + 흰 굵은 글씨 (앱의 검은 원을 글자로 옮긴 모양)
        sb.append(if (isToday) " $day " else day.toString())
        val dateEnd = sb.length
        if (isToday) {
            sb.setSpan(BackgroundColorSpan(ink), 0, dateEnd, SPAN)
            sb.setSpan(ForegroundColorSpan(white), 0, dateEnd, SPAN)
            sb.setSpan(StyleSpan(Typeface.BOLD), 0, dateEnd, SPAN)
        } else {
            sb.setSpan(ForegroundColorSpan(dateColor), 0, dateEnd, SPAN)
        }
        if (entries.isNotEmpty() && dateRatio > 1.001f) {
            sb.setSpan(RelativeSizeSpan(dateRatio), 0, dateEnd, SPAN)
        }

        // 날짜 줄만 가운데 정렬 (나머지 줄은 왼쪽)
        if (entries.isNotEmpty()) sb.append('\n')
        sb.setSpan(
            AlignmentSpan.Standard(Layout.Alignment.ALIGN_CENTER),
            0,
            sb.length,
            SPAN
        )

        // 2) 일정 — [담당자 색 막대][제목], 끝난 일정은 회색 + 취소선
        entries.forEachIndexed { index, entry ->
            if (index > 0) sb.append('\n')
            val barStart = sb.length
            sb.append('\u2009')                  // 담당자 색 막대 (얇은 공백에 배경색)
            sb.setSpan(BackgroundColorSpan(ownerColor(entry)), barStart, sb.length, SPAN)
            val start = sb.length
            sb.append(WidgetPlan.shortTitle(entry.title))
            val end = sb.length
            if (entry.done) {
                sb.setSpan(ForegroundColorSpan(ink4), start, end, SPAN)
                sb.setSpan(StrikethroughSpan(), start, end, SPAN)
            } else {
                sb.setSpan(ForegroundColorSpan(ink), start, end, SPAN)
            }
        }
        return sb
    }
}
