package app.ourplanesss.ourweek.widget

import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/** 홈 화면 위젯에 그릴 일정 한 줄 */
data class WidgetEntry(
    val title: String,
    val who: String,      // kevin | heechan | both
    val time: String,     // "19:30" (없으면 "")
    val done: Boolean,
    val virtual: Boolean, // 생일·기념일처럼 저장하지 않고 계산해 보여 주는 일정
    val routine: Boolean = false // 매주·매달 반복하는 루틴 (본 앱의 필 색이 일반과 다릅니다)
)

/**
 * 웹 앱(js/app.js)이 OurweekBridge.syncWidgetData(json) 로 넘겨 주는 데이터.
 *
 * {
 *   "v": 1, "build": "20", "today": "2026-12-02", "weekStart": "mon", "dday": "💛 D+365",
 *   "months": ["2026-11", "2026-12", "2027-01"],
 *   "days":    { "2026-12-02": [{"t":"영화","w":"both","u":"19:30","d":0,"v":0,"r":0}] },
 *   "holidays":{ "2026-12-25": "성탄절" }
 * }
 */
data class WidgetData(
    val today: String,
    val weekStart: String,
    val dday: String,
    val months: List<String>,
    val days: Map<String, List<WidgetEntry>>,
    val holidays: Map<String, String>,
    val hasData: Boolean
) {
    fun entriesOn(iso: String): List<WidgetEntry> = days[iso] ?: emptyList()
    fun holidayOn(iso: String): String = holidays[iso] ?: ""

    /**
     * 위젯에 그릴 달 — 기기의 오늘이 든 달(YYYY-MM).
     * 저장된 데이터가 오래돼도(달이 바뀌었어도) 지난달을 그리지 않도록,
     * 기기 오늘이 데이터 범위(앞뒤 3개월) 안이면 그 달을 씁니다.
     */
    fun monthToShow(): String {
        val deviceMonth = Iso.monthOf(Iso.today())
        if (months.contains(deviceMonth)) return deviceMonth
        val stored = if (Iso.isIso(today)) Iso.monthOf(today) else deviceMonth
        if (months.isEmpty() || months.contains(stored)) return stored
        return months.getOrElse(1) { stored }
    }

    /** 위젯에서 검은 원으로 표시할 날 — 기기의 오늘 */
    fun todayToMark(): String = Iso.today()

    /** 글자가 깨졌거나 저장된 값이 없어도 위젯이 무너지지 않게 하는 기본값 */
    companion object {
        val EMPTY = WidgetData("", "mon", "", emptyList(), emptyMap(), emptyMap(), false)

        fun parse(json: String?): WidgetData {
            if (json.isNullOrBlank()) return EMPTY
            return try {
                val root = JSONObject(json)
                val days = HashMap<String, List<WidgetEntry>>()
                root.optJSONObject("days")?.let { obj ->
                    val keys = obj.keys()
                    while (keys.hasNext()) {
                        val iso = keys.next()
                        if (!Iso.isIso(iso)) continue
                        val list = ArrayList<WidgetEntry>()
                        val arr = obj.optJSONArray(iso) ?: continue
                        for (i in 0 until arr.length()) {
                            val item = arr.optJSONObject(i) ?: continue
                            val title = item.optString("t", "").trim()
                            if (title.isEmpty()) continue   // 빈 제목 칸은 그리지 않습니다
                            list.add(
                                WidgetEntry(
                                    title = title,
                                    who = when (item.optString("w", "both")) {
                                        "kevin" -> "kevin"
                                        "heechan" -> "heechan"
                                        else -> "both"
                                    },
                                    time = item.optString("u", ""),
                                    done = item.optInt("d", 0) == 1,
                                    virtual = item.optInt("v", 0) == 1,
                                    // v29: 루틴(매주·매달)은 본 앱처럼 필 색이 따로입니다.
                                    // 옛 페이로드에 "r" 이 없으면 일반 일정으로 봅니다.
                                    routine = item.optInt("r", 0) == 1
                                )
                            )
                            if (list.size >= 8) break
                        }
                        if (list.isNotEmpty()) days[iso] = list
                    }
                }

                val holidays = HashMap<String, String>()
                root.optJSONObject("holidays")?.let { obj ->
                    val keys = obj.keys()
                    while (keys.hasNext()) {
                        val iso = keys.next()
                        val name = obj.optString(iso, "")
                        if (Iso.isIso(iso) && name.isNotEmpty()) holidays[iso] = name
                    }
                }

                val months = ArrayList<String>()
                val monthsArr: JSONArray? = root.optJSONArray("months")
                if (monthsArr != null) {
                    for (i in 0 until monthsArr.length()) {
                        val m = monthsArr.optString(i, "")
                        if (m.length == 7) months.add(m)
                    }
                }

                WidgetData(
                    today = root.optString("today", ""),
                    weekStart = if (root.optString("weekStart", "mon") == "sun") "sun" else "mon",
                    dday = root.optString("dday", ""),
                    months = months,
                    days = days,
                    holidays = holidays,
                    hasData = true
                )
            } catch (e: Exception) {
                EMPTY
            }
        }
    }
}

/** 날짜 계산 — java.time 은 minSdk 24 에서 desugaring 이 필요해 Calendar 로 씁니다. */
object Iso {
    private val ISO = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    fun isIso(value: String?): Boolean = value != null && ISO.matches(value)

    fun today(): String {
        val c = Calendar.getInstance()
        return format(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
    }

    fun format(year: Int, month: Int, day: Int): String =
        String.format(Locale.US, "%04d-%02d-%02d", year, month, day)

    fun year(iso: String): Int = iso.substring(0, 4).toIntOrNull() ?: 0
    fun month(iso: String): Int = iso.substring(5, 7).toIntOrNull() ?: 1
    fun day(iso: String): Int = iso.substring(8, 10).toIntOrNull() ?: 1
    fun monthOf(iso: String): String = iso.take(7)

    /** 1=일 … 7=토 */
    fun dayOfWeek(iso: String): Int {
        val c = Calendar.getInstance()
        c.set(year(iso), month(iso) - 1, day(iso), 12, 0, 0)
        c.set(Calendar.MILLISECOND, 0)
        return c.get(Calendar.DAY_OF_WEEK)
    }

    fun daysInMonth(year: Int, month: Int): Int {
        val c = Calendar.getInstance()
        c.set(year, month - 1, 1, 12, 0, 0)
        return c.getActualMaximum(Calendar.DAY_OF_MONTH)
    }
}
