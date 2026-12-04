package app.ourplanesss.ourweek.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.widget.RemoteViews
import app.ourplanesss.ourweek.OpenTab
import app.ourplanesss.ourweek.R

/**
 * 예전 방식(그림 한 장) 월 달력 위젯 — **비상용**으로만 남깁니다.
 *
 * v24/v26 이 삼성 OneUI 에서 100% 추가되던 방식 그대로입니다. 대신 RemoteViews 는
 * Bitmap 을 바인더(1MB)에 실어 보내야 해서 4×4 칸에 447×447px 밖에 못 그리고, 런처가
 * 그 그림을 약 2배로 늘려 붙이므로 작은 글씨가 뭉개집니다(그래서 v27 부터 기본 위젯은
 * [MonthWidgetProvider] 의 글자 위젯입니다).
 *
 * 새 위젯이 어떤 기기에서 추가되지 않을 때 쓸 수 있도록 위젯 고르기에
 * "우리의 주간 달력 (그림)" 으로 함께 등록해 둡니다.
 */
class BitmapMonthWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        appWidgetIds.forEach { id -> render(context, appWidgetManager, id) }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        render(context, appWidgetManager, appWidgetId)
    }

    override fun onEnabled(context: Context) {
        updateAll(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) updateAll(context)
    }

    companion object {
        private const val TAG = "OurweekWidget"
        const val ACTION_REFRESH = "app.ourplanesss.ourweek.BITMAP_WIDGET_REFRESH"

        /** 예전 그림 위젯의 픽셀 한도 (약 800KB) */
        private const val MAX_PIXELS = 200_000f

        /** 다시 시도할 때 쓰는 픽셀 한도 (약 360KB) */
        private const val SMALL_PIXELS = 90_000f

        fun updateAll(context: Context) {
            try {
                val manager = AppWidgetManager.getInstance(context) ?: return
                val component = ComponentName(context, BitmapMonthWidgetProvider::class.java)
                manager.getAppWidgetIds(component).forEach { id -> render(context, manager, id) }
            } catch (e: Exception) {
                Log.w(TAG, "그림 위젯을 새로 그리지 못했습니다", e)
            }
        }

        private fun render(context: Context, manager: AppWidgetManager, appWidgetId: Int) {
            val (widthDp, heightDp) = WidgetGeometry.sizeDp(context, appWidgetId)
            val data = WidgetStore.load(context)
            try {
                manager.updateAppWidget(appWidgetId, views(context, data, widthDp, heightDp, MAX_PIXELS))
            } catch (e: Exception) {
                Log.w(TAG, "그림 위젯 갱신 실패, 작은 그림으로 다시 시도합니다", e)
                try {
                    manager.updateAppWidget(appWidgetId, views(context, data, widthDp, heightDp, SMALL_PIXELS))
                } catch (inner: Exception) {
                    Log.w(TAG, "그림 위젯 갱신을 다시 시도했지만 실패했습니다", inner)
                }
            }
        }

        private fun views(
            context: Context,
            data: WidgetData,
            widthDp: Int,
            heightDp: Int,
            maxPixels: Float
        ): RemoteViews {
            val bitmap = WidgetRenderer.render(context, data, widthDp, heightDp, maxPixels)
            return RemoteViews(context.packageName, R.layout.widget_month_bitmap).apply {
                setImageViewBitmap(R.id.widget_image, bitmap)
                setOnClickPendingIntent(
                    R.id.widget_root,
                    MonthWidgetProvider.openAppIntent(context, OpenTab.MONTH)
                )
            }
        }
    }
}
