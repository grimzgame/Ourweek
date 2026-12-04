package app.ourplanesss.ourweek.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.widget.RemoteViews
import app.ourplanesss.ourweek.MainActivity
import app.ourplanesss.ourweek.OpenTab
import app.ourplanesss.ourweek.R

/**
 * 월 달력 홈 화면 위젯 (v27 — 진짜 글자로 그리는 달력).
 *
 *  · 위젯 본체의 RemoteViews 는 **약 12개 뷰**뿐입니다(머리글·요일·GridView).
 *    v23(399뷰)·v25(62뷰)가 삼성 OneUI 에서 "위젯을 추가할 수 없습니다"로 거부된 원인을
 *    없애기 위해, 달력 42칸은 [MonthWidgetService] 어댑터가 칸마다 따로 그립니다.
 *  · 칸마다 별도의 RemoteViews 라 뷰 개수·전송 용량 제한이 없고, 글씨는 런처가
 *    **시스템 폰트 그대로 실제 해상도**로 그리므로 Bitmap 처럼 늘어나 뭉개지지 않습니다.
 *  · 배경 투명 · 4×4 칸 꽉 채우기 · 누르면 월간(`?view=month` → OpenTab.MONTH) 열기 유지.
 */
class MonthWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        appWidgetIds.forEach { id -> update(context, appWidgetManager, id) }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        update(context, appWidgetManager, appWidgetId)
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

        /** 홈 화면에 놓인 위젯 전부를 다시 그립니다 (웹 앱에서 일정이 바뀔 때). */
        fun updateAll(context: Context) {
            try {
                val manager = AppWidgetManager.getInstance(context) ?: return
                val component = ComponentName(context, MonthWidgetProvider::class.java)
                manager.getAppWidgetIds(component).forEach { id -> update(context, manager, id) }
            } catch (e: Exception) {
                Log.w(TAG, "위젯을 새로 그리지 못했습니다", e)
            }
        }

        private fun update(context: Context, manager: AppWidgetManager, appWidgetId: Int) {
            val views = build(context, appWidgetId) ?: return
            try {
                manager.updateAppWidget(appWidgetId, views)
                // 어댑터(날짜 칸)도 새 일정으로 다시 채웁니다
                manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_grid)
            } catch (e: Exception) {
                Log.w(TAG, "위젯 갱신에 실패해 안내 카드로 대신합니다", e)
                try {
                    manager.updateAppWidget(appWidgetId, fallbackCard(context))
                } catch (inner: Exception) {
                    Log.w(TAG, "위젯 갱신을 다시 시도했지만 실패했습니다", inner)
                }
            }
        }

        private fun build(context: Context, appWidgetId: Int): RemoteViews? = try {
            val data = WidgetStore.load(context)
            val (widthDp, heightDp) = WidgetGeometry.sizeDp(context, appWidgetId)
            val monthIso = data.monthToShow() + "-01"
            val rows = WidgetCalendar.rows(
                Iso.year(monthIso),
                Iso.month(monthIso).coerceIn(1, 12),
                data.weekStart == "sun"
            )
            val metrics = WidgetSizes.metrics(context, widthDp, heightDp, rows, !data.hasData)
            WidgetViews.header(context, data, metrics, adapterIntent(context, appWidgetId))
        } catch (e: Exception) {
            Log.w(TAG, "위젯을 만들지 못해 안내만 표시합니다", e)
            null
        }

        /** 어댑터(칸)를 붙일 Intent — 위젯마다 다른 data URI 를 둬 서로 섞이지 않게 합니다. */
        private fun adapterIntent(context: Context, appWidgetId: Int): Intent {
            val intent = Intent(context, MonthWidgetService::class.java)
            intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
            intent.data = Uri.parse(intent.toUri(Intent.URI_INTENT_SCHEME))
            return intent
        }

        /** 마지막 수단 — 눌러서 앱을 열 수 있는 안내 카드 */
        private fun fallbackCard(context: Context): RemoteViews =
            RemoteViews(context.packageName, R.layout.widget_fallback).apply {
                setOnClickPendingIntent(
                    R.id.widget_fallback_root,
                    openAppIntent(context, OpenTab.MONTH)
                )
            }

        /**
         * 위젯을 누르면 앱이 바로 열립니다 (이미 열려 있으면 그 화면으로).
         * [tab] 을 주면 앱이 그 화면(월간)부터 보여 줍니다.
         */
        fun openAppIntent(context: Context, tab: String? = OpenTab.MONTH): PendingIntent {
            val intent = Intent(context, MainActivity::class.java).apply {
                action = Intent.ACTION_MAIN
                addCategory(Intent.CATEGORY_LAUNCHER)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                if (tab != null) putExtra(OpenTab.EXTRA, tab)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            // 탭마다 다른 PendingIntent 가 되도록 requestCode 를 나눕니다
            val requestCode = if (tab == OpenTab.MONTH) 1 else 0
            return PendingIntent.getActivity(context, requestCode, intent, flags)
        }
    }
}
