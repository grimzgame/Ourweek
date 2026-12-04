package app.ourplanesss.ourweek.widget

/**
 * 위젯 달력의 **순수 계산** — 안드로이드 뷰/리소스를 쓰지 않아 기기 없이 테스트합니다
 * (test/…/WidgetCalendarTest.kt). 실제 뷰 조립은 [WidgetViews] 가 합니다.
 */

/** 일정 담당자 — 위젯에서는 일정 줄의 파스텔 필 배경색으로 쓰입니다. */
enum class Owner { KEVIN, HEECHAN, BOTH, ANNIV }

/** 날짜 숫자 색 종류 */
enum class DateKind { WEEKDAY, SAT, SUN }

/** 위젯 한 칸에 그릴 일정 한 줄 */
data class CellEntry(
    val title: String,
    val owner: Owner,
    val done: Boolean,
    /** 매주·매달 루틴인지 — 본 앱처럼 담당자 색을 루틴용 파스텔로 바꿉니다 (v29) */
    val routine: Boolean = false
)

/**
 * 달력 한 칸.
 *  - [day] 가 0 이면 이번 달이 아닌 빈 칸입니다 (앞·뒤 여백).
 *  - [today] 인 칸은 앱과 같이 검은 알약 배경 + 흰 글씨로 그립니다.
 */
data class Cell(
    val day: Int,
    val dateText: String,
    val dateKind: DateKind,
    val today: Boolean,
    val entries: List<CellEntry>,
    /** 달력에서 몇 번째 열인지 (0열 = 주 시작 요일 — 월요일 시작이면 월요일, 일요일 시작이면 일요일).
     *  0열은 달력 바깥 왼쪽이라 칸의 왼쪽 세로선을 긋지 않습니다 (v29). */
    val col: Int = 0
)

object WidgetCalendar {

    const val COLS = 7
    const val MIN_ROWS = 4
    const val MAX_ROWS = 6

    /** 칸에 쓰는 일정 제목 길이 — **네 글자 + 띄어쓰기 한 번** (사용자 요청) */
    const val TITLE_UNITS = 4f

    private val WEEK_MON = arrayOf("월", "화", "수", "목", "금", "토", "일")
    private val WEEK_SUN = arrayOf("일", "월", "화", "수", "목", "금", "토")

    fun weekdayNames(sunFirst: Boolean): Array<String> = if (sunFirst) WEEK_SUN else WEEK_MON

    /** 그 달이 달력에서 몇 줄을 차지하는지 (4~6줄) */
    fun rows(year: Int, month: Int, sunFirst: Boolean): Int {
        if (month < 1 || month > 12) return MAX_ROWS
        val dim = Iso.daysInMonth(year, month)
        if (dim <= 0) return MAX_ROWS
        val cells = offset(year, month, sunFirst) + dim
        return ((cells + COLS - 1) / COLS).coerceIn(MIN_ROWS, MAX_ROWS)
    }

    /** 1일 앞에 비는 칸 수 (0~6) */
    fun offset(year: Int, month: Int, sunFirst: Boolean): Int {
        if (month < 1 || month > 12) return 0
        val iso = Iso.format(year, month, 1)
        if (!Iso.isIso(iso)) return 0
        val first = Iso.dayOfWeek(iso)          // 1=일 … 7=토
        return if (sunFirst) first - 1 else (first + 5) % 7
    }

    /**
     * 한 달치 칸 목록 — 길이는 항상 `rows * 7`.
     * 날짜가 없는 칸(앞·뒤 여백)은 `day = 0` 으로 두고 글자를 비웁니다.
     */
    fun cells(
        data: WidgetData,
        year: Int,
        month: Int,
        sunFirst: Boolean,
        rows: Int,
        maxEntries: Int
    ): List<Cell> {
        val safeRows = rows.coerceIn(MIN_ROWS, MAX_ROWS)
        val offset = offset(year, month, sunFirst)
        val dim = Iso.daysInMonth(year, month)
        val today = data.todayToMark()
        val out = ArrayList<Cell>(safeRows * COLS)
        for (index in 0 until safeRows * COLS) {
            val day = index - offset + 1
            if (day < 1 || day > dim) {
                out.add(Cell(0, "", DateKind.WEEKDAY, false, emptyList(), index % COLS))
                continue
            }
            val iso = Iso.format(year, month, day)
            val dow = Iso.dayOfWeek(iso)                     // 1=일 … 7=토
            val holiday = data.holidayOn(iso).isNotEmpty()
            val kind = when {
                holiday || dow == 1 -> DateKind.SUN
                dow == 7 -> DateKind.SAT
                else -> DateKind.WEEKDAY
            }
            val entries =
                if (maxEntries > 0) {
                    data.entriesOn(iso).take(maxEntries).map { entry ->
                        CellEntry(
                            title = shortTitle(entry.title),
                            owner = when {
                                entry.virtual -> Owner.ANNIV
                                entry.who == "kevin" -> Owner.KEVIN
                                entry.who == "heechan" -> Owner.HEECHAN
                                else -> Owner.BOTH
                            },
                            done = entry.done,
                            routine = entry.routine
                        )
                    }
                } else emptyList()
            out.add(Cell(day, day.toString(), kind, iso == today, entries, index % COLS))
        }
        return out
    }

    /**
     * 칸에 넣을 제목 — **네 글자 + 띄어쓰기 한 번**까지만 남깁니다.
     *
     *  · 띄어쓰기는 여러 칸이어도 한 칸으로, 앞뒤 공백은 지웁니다.
     *  · 글자 폭을 셈합니다: 한글·한자 1, 영문·숫자 0.55, 이모지 1.6 (이모지 제목이 넘치지 않게).
     *  · 예) "피티 수업" 그대로 · "화사선녕회" → "화사선녕" · "🎂 희찬 생일" → "🎂 희찬"
     */
    fun shortTitle(raw: String, units: Float = TITLE_UNITS): String {
        val text = raw.trim().replace(Regex("\\s+"), " ")
        if (text.isEmpty()) return ""

        val sb = StringBuilder()
        var used = 0f
        var needSpace = false
        var i = 0
        while (i < text.length) {
            val cp = text.codePointAt(i)
            i += Character.charCount(cp)
            if (cp == ' '.code) {
                if (sb.isNotEmpty()) needSpace = true
                continue
            }
            val w = charUnits(cp)
            if (used + w > units) break
            if (needSpace && sb.isNotEmpty()) {
                sb.append(' ')
                needSpace = false
            }
            sb.appendCodePoint(cp)
            used += w
        }

        // 띄어쓰기 뒤에 한 글자만 남았다면 통째로 버립니다 ("헬스장 4" 처럼 잘린 티가 나지 않게)
        val cut = sb.lastIndexOf(" ")
        if (cut > 0 && sb.length - cut - 1 == 1) sb.setLength(cut)
        // 마지막에 남은 기호·공백도 지웁니다 ("요가 ·" → "요가")
        while (sb.isNotEmpty() && (sb.last().isWhitespace() || sb.last() in "·ㆍ,.-–—/&*+~!?:;")) {
            sb.setLength(sb.length - 1)
        }
        return sb.toString()
    }

    /** 글자 하나가 차지하는 폭 (한글 1글자 = 1) */
    fun charUnits(cp: Int): Float = when {
        cp >= 0x1F000 -> 1.6f                                   // 이모지
        cp in 0x1100..0x115F || cp in 0x2E80..0xA4CF ||
            cp in 0xAC00..0xD7A3 || cp in 0xF900..0xFAFF -> 1f   // 한글·한자
        cp == ' '.code -> 0.28f
        else -> 0.55f                                            // 영문·숫자·기호
    }
}
