package app.ourplanesss.ourweek.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.widget.RemoteViews
import app.ourplanesss.ourweek.MainActivity
import app.ourplanesss.ourweek.R

/**
 * 월 달력 홈 화면 위젯.
 *  - 웹 앱이 일정을 넘겨 주면(OurweekBridge) 바로 다시 그립니다.
 *  - 크기를 바꾸면 그 크기에 맞춰 다시 그립니다.
 *  - 위젯 아무 곳이나 누르면 앱(MainActivity)이 열립니다.
 */
class MonthWidgetProvider : AppWidgetProvider() {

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
        // 위젯을 처음 홈 화면에 올렸을 때: 저장된 일정이 있으면 바로 채워 그립니다.
        updateAll(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) updateAll(context)
    }

    companion object {
        private const val TAG = "OurweekWidget"
        const val ACTION_REFRESH = "app.ourplanesss.ourweek.WIDGET_REFRESH"
        private const val DEFAULT_WIDTH_DP = 250
        private const val DEFAULT_HEIGHT_DP = 250

        /** 홈 화면에 놓인 위젯 전부를 다시 그립니다 (웹 앱에서 일정이 바뀔 때). */
        fun updateAll(context: Context) {
            try {
                val manager = AppWidgetManager.getInstance(context) ?: return
                val component = ComponentName(context, MonthWidgetProvider::class.java)
                val ids = manager.getAppWidgetIds(component)
                ids.forEach { id -> render(context, manager, id) }
            } catch (e: Exception) {
                Log.w(TAG, "위젯을 새로 그리지 못했습니다", e)
            }
        }

        private fun render(context: Context, manager: AppWidgetManager, appWidgetId: Int) {
            val views = buildViews(context, manager, appWidgetId) ?: return
            try {
                manager.updateAppWidget(appWidgetId, views)
            } catch (e: Exception) {
                Log.w(TAG, "위젯 갱신 실패", e)
            }
        }

        /** 위젯 한 장의 RemoteViews — 그리다 실패하면 누를 수 있는 안내 카드로 대신합니다. */
        private fun buildViews(context: Context, manager: AppWidgetManager, appWidgetId: Int): RemoteViews? {
            return try {
                val options: Bundle? = try {
                    manager.getAppWidgetOptions(appWidgetId)
                } catch (e: Exception) {
                    null
                }
                var widthDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
                var heightDp = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) ?: 0
                if (widthDp < 100) widthDp = DEFAULT_WIDTH_DP
                if (heightDp < 100) heightDp = DEFAULT_HEIGHT_DP

                val data = WidgetStore.load(context)
                val bitmap = WidgetRenderer.render(context, data, widthDp, heightDp)

                RemoteViews(context.packageName, R.layout.widget_month).apply {
                    setImageViewBitmap(R.id.widget_image, bitmap)
                    setOnClickPendingIntent(R.id.widget_root, openAppIntent(context))
                }
            } catch (e: Exception) {
                Log.w(TAG, "위젯을 그리지 못해 안내만 표시합니다", e)
                try {
                    RemoteViews(context.packageName, R.layout.widget_fallback).apply {
                        setOnClickPendingIntent(R.id.widget_fallback_root, openAppIntent(context))
                    }
                } catch (inner: Exception) {
                    null
                }
            }
        }

        /** 위젯을 누르면 앱이 바로 열립니다 (이미 열려 있으면 그 화면으로). */
        fun openAppIntent(context: Context): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                action = Intent.ACTION_MAIN
                addCategory(Intent.CATEGORY_LAUNCHER)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            return PendingIntent.getActivity(context, 0, intent, flags)
        }
    }
}
