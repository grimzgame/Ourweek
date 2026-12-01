package app.ourplanesss.ourweek

import android.content.Context
import android.webkit.JavascriptInterface
import app.ourplanesss.ourweek.widget.MonthWidgetProvider
import app.ourplanesss.ourweek.widget.WidgetStore

/**
 * 웹 앱(js/app.js)과 앱을 잇는 다리.
 *
 * app.js 는 window.OurweekBridge.syncWidgetData(json) 이 있을 때만 호출하므로,
 * 일반 브라우저에서는 이 코드가 아예 쓰이지 않습니다.
 */
class OurweekBridge(private val context: Context) {

    /** 화면에 보이는 달(앞뒤 달 포함)의 일정·공휴일·디데이를 받아 위젯을 다시 그립니다. */
    @JavascriptInterface
    fun syncWidgetData(json: String?) {
        if (json.isNullOrBlank()) return
        try {
            WidgetStore.save(context, json)
            MonthWidgetProvider.updateAll(context)
        } catch (e: Throwable) {
            // 위젯 갱신이 실패해도 웹 화면은 그대로 쓸 수 있어야 합니다.
        }
    }

    /** 웹에서 앱 버전을 확인할 때 (없어도 동작에 지장 없음) */
    @JavascriptInterface
    fun appVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun platform(): String = "android"
}
