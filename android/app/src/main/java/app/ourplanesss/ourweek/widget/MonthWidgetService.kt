package app.ourplanesss.ourweek.widget

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import app.ourplanesss.ourweek.OpenTab

/**
 * 위젯 달력의 **날짜 칸**을 채우는 서비스.
 *
 * 위젯 본체(RemoteViews)에 42개 뷰를 넣는 대신 GridView 하나만 두고, 칸은 이 서비스의
 * 어댑터가 칸마다 따로 그립니다. 칸 하나의 RemoteViews 는 7개 뷰(날짜 1 + 일정 필 2)라 작고,
 * 글씨는 런처가 시스템 폰트로 실제 해상도에 그립니다(선명).
 */
class MonthWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
        MonthViewsFactory(
            applicationContext,
            intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        )
}

class MonthViewsFactory(
    private val context: android.content.Context,
    private val appWidgetId: Int
) : RemoteViewsService.RemoteViewsFactory {

    private var cells: List<Cell> = emptyList()
    private var metrics: WidgetMetrics? = null
    private var click: android.app.PendingIntent? = null

    override fun onCreate() {
        rebuild()
    }

    override fun onDataSetChanged() {
        rebuild()
    }

    override fun onDestroy() {
        cells = emptyList()
        metrics = null
    }

    override fun getCount(): Int = cells.size

    override fun getViewAt(position: Int): RemoteViews? {
        val currentMetrics = metrics ?: return null
        val cell = cells.getOrNull(position) ?: return null
        return try {
            WidgetViews.cell(context, currentMetrics, cell, click)
        } catch (e: Exception) {
            // 칸 하나를 못 그려도 나머지 달력은 보여 줍니다
            null
        }
    }

    override fun getLoadingView(): RemoteViews? = null

    /** 오늘 칸(알약 배경)과 보통 칸 두 가지 모양 */
    override fun getViewTypeCount(): Int = 2

    override fun getItemId(position: Int): Long = position.toLong()

    override fun hasStableIds(): Boolean = false

    /** 저장된 일정과 지금 칸 크기로 이번 달 달력을 다시 만듭니다. */
    private fun rebuild() {
        try {
            val data = WidgetStore.load(context)
            val (widthDp, heightDp) = WidgetGeometry.sizeDp(context, appWidgetId)
            val monthIso = data.monthToShow() + "-01"
            val year = Iso.year(monthIso)
            val month = Iso.month(monthIso).coerceIn(1, 12)
            val sunFirst = data.weekStart == "sun"
            val rows = WidgetCalendar.rows(year, month, sunFirst)
            val size = WidgetSizes.metrics(context, widthDp, heightDp, rows, !data.hasData)
            metrics = size
            cells = WidgetCalendar.cells(data, year, month, sunFirst, rows, size.maxEntries)
            click = MonthWidgetProvider.openAppIntent(context, OpenTab.MONTH)
        } catch (e: Exception) {
            metrics = null
            cells = emptyList()
        }
    }
}
