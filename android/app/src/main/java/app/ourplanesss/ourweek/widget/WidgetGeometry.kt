package app.ourplanesss.ourweek.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.res.Configuration

/**
 * 홈 화면 칸의 실제 크기(dp)를 읽습니다.
 *
 * AppWidgetManager 의 옵션은 방향이 섞여 들어옵니다 — MIN_ 은 세로, MAX_ 는 가로 기준입니다.
 * 예전(v22)에는 가로·세로 모두 MIN_HEIGHT 를 썼는데, 삼성 OneUI 는 세로 홈 화면에서도
 * MIN_HEIGHT 에 선언한 최소 높이(250dp)를 돌려줘서 달력이 4×4 칸의 70% 만 차지하고
 * 왼쪽 위에 붙어 보였습니다. 지금은 세로일 때 (MIN_WIDTH, MAX_HEIGHT),
 * 가로일 때 (MAX_WIDTH, MIN_HEIGHT) 를 씁니다 — 이게 실제 칸 크기입니다.
 */
object WidgetGeometry {

    private const val DEFAULT_WIDTH_DP = 330

    fun sizeDp(context: Context, appWidgetId: Int): Pair<Int, Int> {
        val manager = try {
            AppWidgetManager.getInstance(context)
        } catch (e: Exception) {
            null
        }
        val options = try {
            manager?.getAppWidgetOptions(appWidgetId)
        } catch (e: Exception) {
            null
        }
        val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH) ?: 0
        val maxW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH) ?: 0
        val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT) ?: 0
        val maxH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT) ?: 0
        val portrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE

        val width = firstAtLeast100(if (portrait) minW else maxW, minW, maxW) ?: DEFAULT_WIDTH_DP
        val height = firstAtLeast100(if (portrait) maxH else minH, minH, maxH)
            ?: (width * 1.04f).toInt()
        return width to height
    }

    private fun firstAtLeast100(vararg values: Int): Int? = values.firstOrNull { it >= 100 }
}
