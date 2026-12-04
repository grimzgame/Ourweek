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
 * 않습니다(Bitmap 방식의 흐림 원인 제거). Span 은 쓰지 않고, 위젯에서 지원되는
 * 클래스(LinearLayout·TextView·ImageView·GridView)만 씁니다.
 *
 * v28 칸: 왼쪽 색 막대 대신 **본 앱과 같은 파스텔 필 배경 + 가운데 정렬 글씨**.
 * 필 색은 정적 shape drawable 을 `setBackgroundResource` 로 갈아 끼웁니다
 * (View.setBackgroundResource 는 @RemotableViewMethod 라 위젯에서 그대로 동작합니다).
 */
object WidgetViews {

    /** 위젯 본체 — 머리글·요일·달력 틀. 칸 내용은 [MonthViewsFactory] 가 채웁니다. */
    fun header(
        context: Context,
        data: WidgetData,
        metrics: WidgetMetrics,
        adapterIntent: android.content.Intent
    ): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_month)

        val monthIso = data.monthToShow() + "-01"
        val year = Iso.year(monthIso)
        val month = Iso.month(monthIso).coerceIn(1, 12)

        views.setTextViewText(R.id.widget_title, "${year}년 ${month}월")
        views.setTextViewTextSize(R.id.widget_title, TypedValue.COMPLEX_UNIT_SP, metrics.titleSp)

        views.setTextViewTextSize(R.id.widget_dday, TypedValue.COMPLEX_UNIT_SP, metrics.ddaySp)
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
                    "토" -> context.getColor(R.color.widget_sat)
                    "일" -> context.getColor(R.color.widget_sun)
                    else -> context.getColor(R.color.widget_ink_3)
                }
            )
        }

        views.setTextViewTextSize(R.id.widget_hint, TypedValue.COMPLEX_UNIT_SP, metrics.hintSp)
        views.setViewVisibility(R.id.widget_hint, if (data.hasData) View.GONE else View.VISIBLE)

        // 칸은 어댑터(RemoteViewsService)가 채웁니다 — 위젯 본체에는 뷰 12개뿐입니다
        views.setRemoteAdapter(R.id.widget_grid, adapterIntent)

        views.setOnClickPendingIntent(
            R.id.widget_root,
            MonthWidgetProvider.openAppIntent(context)
        )
        return views
    }

    /** 날짜 칸 한 장. 칸마다 높이를 정확히 맞추려고 아래 여백을 계산해 넣습니다. */
    fun cell(
        context: Context,
        metrics: WidgetMetrics,
        cell: Cell,
        click: PendingIntent?
    ): RemoteViews {
        val layout = if (cell.today) R.layout.widget_cell_today else R.layout.widget_cell
        val views = RemoteViews(context.packageName, layout)

        // v29: 맨 왼쪽 열(월요일)은 달력 바깥이라 왼쪽 세로선을 긋지 않습니다.
        // 그래야 오른쪽 끝(일요일 바깥)과 같이 열린 모양으로 대칭이 됩니다.
        // 나머지 열은 layout 이 기본으로 깐 widget_cell_grid(왼쪽·위 선)를 그대로 씁니다.
        if (cell.col == 0) {
            views.setInt(R.id.cell_root, "setBackgroundResource", R.drawable.widget_cell_grid_first)
        }

        views.setTextViewText(R.id.cell_date, cell.dateText)
        views.setTextViewTextSize(R.id.cell_date, TypedValue.COMPLEX_UNIT_SP, metrics.dateSp)
        if (!cell.today) views.setTextColor(R.id.cell_date, dateColor(context, cell.dateKind))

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

    private fun dateColor(context: Context, kind: DateKind): Int = when (kind) {
        DateKind.SUN -> context.getColor(R.color.widget_sun)
        DateKind.SAT -> context.getColor(R.color.widget_sat)
        DateKind.WEEKDAY -> context.getColor(R.color.widget_ink_2)
    }
}
