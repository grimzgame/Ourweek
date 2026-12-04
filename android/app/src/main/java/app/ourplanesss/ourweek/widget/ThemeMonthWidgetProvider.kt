package app.ourplanesss.ourweek.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

/**
 * 테마가 붙은 월 달력 위젯의 공통 몸통 (v31).
 *
 * 블랙([MonthWidgetProvider] · 밝은 배경화면용)과 화이트([WhiteMonthWidgetProvider] ·
 * 어두운 배경화면용)가 이 클래스를 그대로 쓰고 색만 다릅니다. 실제 그리기는
 * [WidgetRefresh] 가 합니다.
 *
 *  · 위젯 본체의 RemoteViews 는 **약 12개 뷰**(머리글·요일·GridView)뿐입니다.
 *    달력 42칸은 [MonthWidgetService] 어댑터가 칸마다 따로 그립니다.
 *  · 배경 투명 · 4×4 칸 꽉 채우기 · 누르면 월간 탭이 열립니다.
 */
open class ThemeMonthWidgetProvider(private val theme: WidgetTheme) : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        appWidgetIds.forEach { id -> WidgetRefresh.update(context, appWidgetManager, id, theme) }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        WidgetRefresh.update(context, appWidgetManager, appWidgetId, theme)
    }

    override fun onEnabled(context: Context) {
        // 위젯을 처음 홈 화면에 올렸을 때: 저장된 일정이 있으면 바로 채워 그립니다.
        WidgetRefresh.updateTheme(context, theme)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == WidgetRefresh.ACTION_REFRESH) WidgetRefresh.updateAll(context)
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        // 지운 위젯이 남긴 어댑터 정리는 시스템이 합니다 — 여기서 할 일은 없습니다.
        super.onDeleted(context, appWidgetIds)
    }
}
