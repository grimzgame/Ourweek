package app.ourplanesss.ourweek.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import android.widget.RemoteViews
import app.ourplanesss.ourweek.MainActivity
import app.ourplanesss.ourweek.OpenTab
import app.ourplanesss.ourweek.R

/**
 * 위젯을 실제로 그려 붙이는 곳 — 블랙([MonthWidgetProvider])·화이트([WhiteMonthWidgetProvider])
 * 두 위젯이 같은 코드를 씁니다.
 *
 *  · 위젯 본체 RemoteViews 는 약 12개 뷰(머리글·요일·GridView)뿐이고, 달력 42칸은
 *    [MonthWidgetService] 어댑터가 칸마다 따로 그립니다(시스템 폰트 = 선명).
 *  · 어댑터 Intent 에 테마를 extra 로 실어 보내 칸 색을 위젯마다 다르게 바인딩합니다.
 *  · 두 위젯 모두 누르면 월간 탭이 열립니다.
 */
object WidgetRefresh {

    private const val TAG = "OurweekWidget"

    /** 위젯 갱신 브로드캐스트 — 두 위젯이 같은 action 을 듣고 함께 다시 그립니다. */
    const val ACTION_REFRESH = "app.ourplanesss.ourweek.WIDGET_REFRESH"

    fun providerFor(theme: WidgetTheme): Class<out AppWidgetProvider> = when (theme) {
        WidgetTheme.BLACK -> MonthWidgetProvider::class.java
        WidgetTheme.WHITE -> WhiteMonthWidgetProvider::class.java
    }

    /** 홈 화면에 놓인 위젯 전부를 다시 그립니다 (웹 앱에서 일정이 바뀔 때). */
    fun updateAll(context: Context) {
        WidgetTheme.values().forEach { theme -> updateTheme(context, theme) }
    }

    fun updateTheme(context: Context, theme: WidgetTheme) {
        try {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val component = ComponentName(context, providerFor(theme))
            manager.getAppWidgetIds(component).forEach { id -> update(context, manager, id, theme) }
        } catch (e: Exception) {
            // 위젯이 하나도 없으면 여기로 옵니다 — 조용히 넘어갑니다
            Log.w(TAG, "위젯을 다시 그리지 못했습니다 (${theme.key})", e)
        }
    }

    fun update(context: Context, manager: AppWidgetManager, appWidgetId: Int, theme: WidgetTheme) {
        val views = build(context, appWidgetId, theme) ?: return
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

    private fun build(context: Context, appWidgetId: Int, theme: WidgetTheme): RemoteViews? = try {
        val data = WidgetStore.load(context)
        val (widthDp, heightDp) = WidgetGeometry.sizeDp(context, appWidgetId)
        val monthIso = data.monthToShow() + "-01"
        val rows = WidgetCalendar.rows(
            Iso.year(monthIso),
            Iso.month(monthIso).coerceIn(1, 12),
            data.weekStart == "sun"
        )
        val metrics = WidgetSizes.metrics(context, widthDp, heightDp, rows, !data.hasData)
        WidgetViews.header(context, data, metrics, adapterIntent(context, appWidgetId, theme), theme)
    } catch (e: Exception) {
        Log.w(TAG, "위젯을 만들지 못해 안내만 표시합니다", e)
        null
    }

    /** 어댑터(칸)를 붙일 Intent — 위젯마다 다른 data URI 를 둬 서로 섞이지 않게 합니다. */
    fun adapterIntent(context: Context, appWidgetId: Int, theme: WidgetTheme): Intent {
        val intent = Intent(context, MonthWidgetService::class.java)
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        intent.putExtra(WidgetTheme.EXTRA, theme.key)
        intent.data = Uri.parse(intent.toUri(Intent.URI_INTENT_SCHEME))
        return intent
    }

    /** 마지막 수단 — 눌러서 앱을 열 수 있는 안내 카드 */
    fun fallbackCard(context: Context): RemoteViews =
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
