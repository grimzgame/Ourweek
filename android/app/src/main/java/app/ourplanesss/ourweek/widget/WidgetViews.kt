package app.ourplanesss.ourweek.widget

import android.app.PendingIntent
import android.content.Context
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import app.ourplanesss.ourweek.R

/**
 * 위젯의 RemoteViews 조립 — 머리글 한 장 + 날짜 칸마다 한 장.
 *
 * 뷰를 아주 적게 쓰고(위젯 본체 약 12개, 칸 하나 7개), 칸마다 별도의 RemoteViews 를 만들어
 * 런처가 **시스템 폰트 그대로 실제 해상도로** 그리게 합니다. 그래서 글씨가 늘어나 뭉개지지
 * 않습니다. Span 은 쓰지 않고, 위젯에서 지원되는
 * 클래스(LinearLayout·TextView·ImageView·GridView)만 씁니다.
 *
 * v28 칸: 왼쪽 색 막대 대신 **본 앱과 같은 파스텔 필 배경 + 가운데 정렬 글씨**.
 * 필 색은 정적 shape drawable 을 `setBackgroundResource` 로 갈아 끼웁니다
 * (View.setBackgroundResource 는 @RemotableViewMethod 라 위젯에서 그대로 동작합니다).
 *
 * v31: [WidgetTheme] 두 가지(블랙·화이트)를 같은 뷰 구조에서 색만 바꿔 그립니다.
 *      글씨색·칸 구분선·오늘 알약을 바인딩할 때 테마에 맞춰 넣으므로 레이아웃 파일은
 *      하나로 유지합니다(두 레이아웃이 어긋날 위험 없음).
 */
object WidgetViews {

    /** 테마별 색 묶음 — res/values/colors.xml 의 widget_black_* / widget_white_* */
    private class Palette(
        val ink: Int,        // 제목 · 디데이 · 평일 요일 · 평일 날짜
        val sat: Int,
        val sun: Int,
        val todayBg: Int,    // 오늘 알약 배경 (그림 리소스)
        val todayText: Int,
        val rule: Int,       // 머리글 아래 가로선
        val hint: Int,       // "앱을 열어 일정을 불러오세요"
        val gridFirst: Int,  // 0열(주 시작 요일) 칸 배경
        val gridCell: Int    // 1~6열 칸 배경 (왼쪽·위 선)
    )

    private fun palette(context: Context, theme: WidgetTheme): Palette =
        if (theme == WidgetTheme.WHITE) Palette(
            ink = context.getColor(R.color.widget_white_ink),
            sat = context.getColor(R.color.widget_white_sat),
            sun = context.getColor(R.color.widget_white_sun),
            todayBg = R.drawable.widget_today_pill_white,
            todayText = context.getColor(R.color.widget_black_ink),
            rule = context.getColor(R.color.widget_white_rule),
            hint = context.getColor(R.color.widget_white_hint),
            gridFirst = R.drawable.widget_cell_grid_first_white,
            gridCell = R.drawable.widget_cell_grid_white
        ) else Palette(
            ink = context.getColor(R.color.widget_black_ink),
            sat = context.getColor(R.color.widget_black_sat),
            sun = context.getColor(R.color.widget_black_sun),
            todayBg = R.drawable.widget_today_pill,
            todayText = context.getColor(R.color.white),
            rule = context.getColor(R.color.widget_black_rule),
            hint = context.getColor(R.color.widget_ink_4),
            gridFirst = R.drawable.widget_cell_grid_first,
            gridCell = R.drawable.widget_cell_grid
        )

    /** 위젯 본체 — 머리글·요일·달력 틀. 칸 내용은 [MonthViewsFactory] 가 채웁니다. */
    fun header(
        context: Context,
        data: WidgetData,
        metrics: WidgetMetrics,
        adapterIntent: android.content.Intent,
        theme: WidgetTheme
    ): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_month)
        val colors = palette(context, theme)

        val monthIso = data.monthToShow() + "-01"
        val year = Iso.year(monthIso)
        val month = Iso.month(monthIso).coerceIn(1, 12)

        views.setTextViewText(R.id.widget_title, "${year}년 ${month}월")
        views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, metrics.titleSp)
        views.setTextColor(R.id.widget_title, colors.ink)

        views.setTextViewTextSize(R.id.widget_dday, TypedValue.COMPLEX_UNIT_SP, metrics.ddaySp)
        views.setTextColor(R.id.widget_dday, colors.ink)
        if (data.dday.isNotEmpty()) {
            views.setTextViewText(R.id.widget_dday, data.dday)
            views.setViewVisibility(R.id.widget_dday, View.VISIBLE)
        } else {
            views.setTextViewText(R.id.widget_dday, "")
            views.setViewVisibility(R.id.widget_dday, View.GONE)
        }

        val names = WidgetCalendar.weekdayNames(data.weekStart == "sun")
        val ids = intArrayOf(
            R.id.wd_1, R.id.wd_2, R.id.wd_3, R.id.wd_4, R.id.wd_5, R.id.wd_6, R.id.wd_7
        )
        for (index in ids.indices) {
            val id = ids[index]
            val name = names[index]
            views.setTextViewText(id, name)
            views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, metrics.weekSp)
            views.setTextColor(
                id,
                when (name) {
                    "토" -> colors.sat
                    "일" -> colors.sun
                    else -> colors.ink
                }
            )
        }

        views.setTextViewTextSize(R.id.widget_hint, TypedValue.COMPLEX_UNIT_SP, metrics.hintSp)
        views.setTextColor(R.id.widget_hint, colors.hint)
        views.setViewVisibility(R.id.widget_hint, if (data.hasData) View.GONE else View.VISIBLE)

        // 앱 화면과 같은 가로선 — 테마에 맞춰 색만 바꿉니다
        views.setInt(R.id.widget_rule, "setBackgroundColor", colors.rule)

        // 칸은 어댑터(RemoteViewsService)가 채웁니다 — 위젯 본체에는 뷰 12개뿐입니다
        views.setRemoteAdapter(R.id.widget_grid, adapterIntent)

        views.setOnClickPendingIntent(
            R.id.widget_root,
            WidgetRefresh.openAppIntent(context)
        )
        return views
    }

    /** 날짜 칸 한 장. 칸마다 높이를 정확히 맞추려고 아래 여백을 계산해 넣습니다. */
    fun cell(
        context: Context,
        metrics: WidgetMetrics,
        cell: Cell,
        click: PendingIntent?,
        theme: WidgetTheme
    ): RemoteViews {
        val colors = palette(context, theme)
        val layout = if (cell.today) R.layout.widget_cell_today else R.layout.widget_cell
        val views = RemoteViews(context.packageName, layout)

        // v29: 맨 왼쪽 열(월요일)은 달력 바깥이라 왼쪽 세로선을 긋지 않습니다.
        // 그래야 오른쪽 끝(일요일 바깥)과 같이 열린 모양으로 대칭이 됩니다.
        // v31: 선 색·두께는 테마별 drawable 이 정합니다(블랙 30% 검정 / 화이트 50% 흰색, 1.2dp).
        views.setInt(
            R.id.cell_root,
            "setBackgroundResource",
            if (cell.col == 0) colors.gridFirst else colors.gridCell
        )

        views.setTextViewText(R.id.cell_date, cell.dateText)
        views.setTextViewTextSize(R.id.cell_date, TypedValue.COMPLEX_UNIT_SP, metrics.dateSp)
        if (cell.today) {
            // 오늘 — 블랙은 검은 알약 + 흰 글씨, 화이트는 흰 알약 + 검정 글씨
            views.setInt(R.id.cell_date, "setBackgroundResource", colors.todayBg)
            views.setTextColor(R.id.cell_date, colors.todayText)
        } else {
            views.setTextColor(R.id.cell_date, dateColor(colors, cell.dateKind))
        }

        bindEntry(views, context, metrics, R.id.cell_entry1, cell.entries.getOrNull(0))
        bindEntry(views, context, metrics, R.id.cell_entry2, cell.entries.getOrNull(1))

        val density = context.resources.displayMetrics.density
        val padH = (1f * density).toInt().coerceAtLeast(1)
        views.setViewPadding(
            R.id.cell_root,
            padH,
            metrics.topPadPx,
            padH,
            metrics.bottomPadPx(cell.entries.size)
        )

        if (click != null) views.setOnClickPendingIntent(R.id.cell_root, click)
        return views
    }

    private fun bindEntry(
        views: RemoteViews,
        context: Context,
        metrics: WidgetMetrics,
        textId: Int,
        entry: CellEntry?
    ) {
        if (entry == null) {
            views.setViewVisibility(textId, View.GONE)
            return
        }
        views.setViewVisibility(textId, View.VISIBLE)
        views.setTextViewText(textId, entry.title)
        views.setTextViewTextSize(textId, TypedValue.COMPLEX_UNIT_SP, metrics.entrySp)
        // 일정 글씨는 파스텔 필 위에 놓이므로 두 테마 모두 진한 검정입니다 (필은 원래 배경이 있음)
        views.setTextColor(
            textId,
            context.getColor(if (entry.done) R.color.widget_ink_4 else R.color.ink)
        )
        views.setInt(textId, "setBackgroundResource", pillFor(entry))
    }

    /** 일정 한 줄의 파스텔 필 — 본 앱처럼 담당자 색 × 루틴 여부(6가지), 끝난 일정은 연한 회색. */
    private fun pillFor(entry: CellEntry): Int = when {
        entry.done -> R.drawable.widget_pill_done
        entry.owner == Owner.ANNIV -> R.drawable.widget_pill_anniv
        entry.owner == Owner.KEVIN && entry.routine -> R.drawable.widget_pill_kevin_routine
        entry.owner == Owner.HEECHAN && entry.routine -> R.drawable.widget_pill_heech_routine
        entry.owner == Owner.BOTH && entry.routine -> R.drawable.widget_pill_both_routine
        entry.owner == Owner.KEVIN -> R.drawable.widget_pill_kevin
        entry.owner == Owner.HEECHAN -> R.drawable.widget_pill_heech
        else -> R.drawable.widget_pill_both
    }

    private fun dateColor(colors: Palette, kind: DateKind): Int = when (kind) {
        DateKind.SUN -> colors.sun
        DateKind.SAT -> colors.sat
        DateKind.WEEKDAY -> colors.ink
    }
}
