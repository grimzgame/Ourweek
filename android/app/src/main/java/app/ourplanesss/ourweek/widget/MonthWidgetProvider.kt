package app.ourplanesss.ourweek.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import android.util.Log
import android.widget.RemoteViews
import app.ourplanesss.ourweek.MainActivity
import app.ourplanesss.ourweek.OpenTab
import app.ourplanesss.ourweek.R

/**
 * 월 달력 홈 화면 위젯.
 *  - 웹 앱이 일정을 넘겨 주면(OurweekBridge) 바로 다시 그립니다.
 *  - 크기를 바꾸면 그 크기에 맞춰 글자 크기·일정 줄 수를 다시 계산합니다.
 *  - 위젯 아무 곳이나 누르면 앱이 열리면서 **월간** 화면이 뜹니다.
 *
 * 위젯은 v25 부터 **진짜 글자(TextView)** 로 그립니다([WidgetViews]) — 런처가 실제 해상도로
 * 그리므로 확대해도 선명합니다. 혹시 텍스트 위젯을 만들지 못하면 v24 의 그림(Bitmap,
 * [WidgetRenderer])으로, 그것도 안 되면 안내 카드로 물러납니다.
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
            val (widthDp, heightDp) = sizeDp(context, manager, appWidgetId)
            val data = WidgetStore.load(context)

            // ① 진짜 글자 위젯 (v25)
            val views = try {
                WidgetViews.build(context, data, widthDp, heightDp)
            } catch (e: Exception) {
                Log.w(TAG, "텍스트 위젯을 만들지 못해 그림으로 대신합니다", e)
                bitmapViews(context, data, widthDp, heightDp, DEFAULT_PIXELS) ?: return
            }

            try {
                manager.updateAppWidget(appWidgetId, views)
            } catch (e: Exception) {
                // 런처가 이 RemoteViews 를 받아들이지 못할 때 (예: 너무 큼):
                // v24 에서 확인된 그림 위젯으로 한 번만 다시 시도합니다.
                Log.w(TAG, "위젯 갱신 실패, 그림 위젯으로 다시 시도합니다", e)
                try {
                    val retry = bitmapViews(context, data, widthDp, heightDp, SMALL_PIXELS) ?: return
                    manager.updateAppWidget(appWidgetId, retry)
                } catch (inner: Exception) {
                    Log.w(TAG, "위젯 갱신을 다시 시도했지만 실패했습니다", inner)
                }
            }
        }

        /** v24 방식 — 달력 한 장을 Bitmap 으로 그려 ImageView 에 넣는 위젯 (비상용). */
        private fun bitmapViews(
            context: Context,
            data: WidgetData,
            widthDp: Int,
            heightDp: Int,
            maxPixels: Float
        ): RemoteViews? = try {
            val bitmap = WidgetRenderer.render(context, data, widthDp, heightDp, maxPixels)
            RemoteViews(context.packageName, R.layout.widget_month_bitmap).apply {
                setImageViewBitmap(R.id.widget_image, bitmap)
                setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, OpenTab.MONTH))
            }
        } catch (e: Exception) {
            Log.w(TAG, "그림 위젯도 만들지 못했습니다", e)
            fallbackCard(context)
        }

        /** 그것도 안 되면 누를 수 있는 안내 카드라도 보여 줍니다. */
        private fun fallbackCard(context: Context): RemoteViews? = try {
            RemoteViews(context.packageName, R.layout.widget_fallback).apply {
                setOnClickPendingIntent(
                    R.id.widget_fallback_root,
                    openAppIntent(context, OpenTab.MONTH)
                )
            }
        } catch (e: Exception) {
            null
        }

        /**
         * 지금 홈 화면 칸의 크기(dp).
         *
         * AppWidgetManager 의 옵션은 방향이 섞여 들어옵니다 — MIN_ 은 세로, MAX_ 는 가로 기준입니다.
         * 예전(v22)에는 가로·세로 모두 MIN_HEIGHT 를 썼는데, 삼성 OneUI 는 세로 홈 화면에서도
         * MIN_HEIGHT 에 선언한 최소 높이(250dp)를 돌려줘서 달력이 4×4 칸의 70% 만 차지하고
         * 왼쪽 위에 붙어 보였습니다. 지금은 세로일 때 (MIN_WIDTH, MAX_HEIGHT),
         * 가로일 때 (MAX_WIDTH, MIN_HEIGHT) 를 씁니다 — 이게 실제 칸 크기입니다.
         */
        private fun sizeDp(context: Context, manager: AppWidgetManager, appWidgetId: Int): Pair<Int, Int> {
            val options: Bundle? = try {
                manager.getAppWidgetOptions(appWidgetId)
            } catch (e: Exception) {
                null
            }
            val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
            val maxW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH) ?: 0
            val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) ?: 0
            val maxH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
            val portrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE

            // 방향에 맞는 값을 먼저, 없으면 나머지 값으로, 그것도 없으면 4×4 정도로 그립니다
            val width = firstAtLeast100(
                if (portrait) minW else maxW,
                minW,
                maxW
            ) ?: DEFAULT_WIDTH_DP
            val height = firstAtLeast100(
                if (portrait) maxH else minH,
                minH,
                maxH
            ) ?: (width * 1.04f).toInt()

            return width to height
        }

        private fun firstAtLeast100(vararg values: Int): Int? =
            values.firstOrNull { it >= 100 }

        private const val DEFAULT_WIDTH_DP = 330

        /** 그림 위젯을 그릴 때의 픽셀 한도 (약 800KB — RemoteViews 바인더 한계) */
        private const val DEFAULT_PIXELS = 200_000f

        /** 다시 시도할 때 쓰는 픽셀 한도 (약 360KB) */
        private const val SMALL_PIXELS = 90_000f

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
