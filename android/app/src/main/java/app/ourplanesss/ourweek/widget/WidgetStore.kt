package app.ourplanesss.ourweek.widget

import android.content.Context

/** 웹 앱이 넘겨 준 위젯용 JSON 을 앱 저장소(SharedPreferences)에 둡니다. */
object WidgetStore {
    private const val PREFS = "ourweek_widget"
    private const val KEY_JSON = "widget_json"
    private const val KEY_SAVED_AT = "saved_at"

    fun save(context: Context, json: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_JSON, json)
            .putLong(KEY_SAVED_AT, System.currentTimeMillis())
            .apply()
    }

    fun raw(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_JSON, null)

    fun savedAt(context: Context): Long =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_SAVED_AT, 0L)

    fun load(context: Context): WidgetData = WidgetData.parse(raw(context))
}
