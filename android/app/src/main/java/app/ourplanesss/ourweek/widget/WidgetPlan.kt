package app.ourplanesss.ourweek.widget

/**
 * 위젯의 배치·글자 크기 계산.
 *
 * 화면(RemoteViews)을 만들지 않는 순수 계산만 두어 기기 없이 테스트합니다
 * (test/…/WidgetPlanTest.kt). 실제 뷰 조립은 [WidgetViews] 가 합니다.
 */
object WidgetPlan {

    const val COLS = 7
    const val MAX_ROWS = 6

    /**
     * 칸에 쓰는 일정 제목의 길이 — **네 글자 + 띄어쓰기 한 번**.
     * (사용자 요청: "위젯에 최대 다섯 글자 들어가는데 그럴 필요 없고 4글자+띄어쓰기 한 번으로 해줘.
     *  그러면 글씨 좀 더 키울 수 있겠지?")
     * 제목을 짧게 잘라 두면 그 폭에 맞춰 글씨를 키울 수 있습니다.
     */
    const val TITLE_UNITS = 4f

    /** 머리글·선·요일줄·위아래 여백이 먹는 높이(dp) — widget_month_text.xml 의 여백·글자 크기와 맞춘 값 */
    private const val CHROME_DP = 61f

    /** 안내 한 줄이 보일 때 줄어드는 높이(dp) */
    private const val HINT_DP = 14f

    /**
     * 제목 한 줄이 차지하는 폭(em) — [TITLE_UNITS] 글자 + 띄어쓰기 한 번 + 담당자 색 막대(얇은 공백).
     * 이 값으로 칸 폭을 나누면 "네 글자 + 띄어쓰기"가 꼭 들어가는 가장 큰 글씨가 나옵니다.
     * 막대를 얇게(0.167em) 줄이고 틈을 따로 두지 않아, 글씨를 그만큼 더 키웠습니다.
     */
    private const val TITLE_EM = 4.6f

    /**
     * 한 칸에 쓸 글자 크기(SP)와 일정 줄 수.
     *
     * 기본 글씨는 일정 글씨이고, 날짜 숫자는 그보다 큰 비율([dateRatio])로 그립니다
     * — 한 TextView 안에 날짜 + 일정 두 줄을 넣으므로 상대 크기(RelativeSizeSpan)로 키웁니다.
     */
    data class Metrics(val dateSp: Float, val entrySp: Float, val maxEntries: Int) {
        val dateRatio: Float
            get() = if (entrySp <= 0f) 1f else (dateSp / entrySp).coerceAtLeast(1f)
    }

    /** 그 달이 달력에서 몇 줄을 차지하는지 (4~6줄) */
    fun rows(year: Int, month: Int, sunFirst: Boolean): Int {
        if (month < 1 || month > 12) return MAX_ROWS
        val dim = Iso.daysInMonth(year, month)
        if (dim <= 0) return MAX_ROWS
        val cells = offset(year, month, sunFirst) + dim
        return ((cells + COLS - 1) / COLS).coerceIn(4, MAX_ROWS)
    }

    /** 1일 앞에 비는 칸 수 (0~6) */
    fun offset(year: Int, month: Int, sunFirst: Boolean): Int {
        if (month < 1 || month > 12) return 0
        val iso = Iso.format(year, month, 1)
        if (!Iso.isIso(iso)) return 0
        val first = Iso.dayOfWeek(iso)          // 1=일 … 7=토
        return if (sunFirst) first - 1 else (first + 5) % 7
    }

    /** 일정 글씨에 대한 날짜 글씨 비율 (날짜는 한두 글자라 더 큽니다) */
    private const val DATE_RATIO = 1.47f

    /** 글자 한 줄의 높이(em) — Noto Sans CJK 의 ascent+descent 1.45em */
    private const val LINE_EM = 1.45f

    /** 칸 위·아래로 남기는 여유(dp) */
    private const val SLACK_DP = 2f

    /**
     * 위젯 칸 크기(dp)에서 글자 크기와 일정 줄 수를 뽑습니다.
     *
     * 일정 글씨는 **폭**("네 글자 + 띄어쓰기"가 들어가는 크기)과 **높이**(날짜 한 줄 + 일정 두 줄이
     * 들어가는 크기) 중 작은 쪽으로 정합니다. 그래서 6줄짜리 달처럼 칸 높이가 줄면 글씨만 살짝
     * 작아지고 일정 두 줄은 그대로 보입니다 — v24 처럼 9dp 로 고정하지 않습니다.
     */
    fun metrics(widthDp: Int, heightDp: Int, rows: Int, hasHint: Boolean): Metrics {
        val cellWidth = ((widthDp - 20f) / COLS).coerceAtLeast(18f)   // 좌우 여백 10dp 씩
        val gridHeight = (heightDp - CHROME_DP - if (hasHint) HINT_DP else 0f)
            .coerceAtLeast(60f)
        val cellHeight = gridHeight / rows.coerceIn(1, MAX_ROWS)

        // 일정 줄 수 — 가장 작은 글씨(MIN_ENTRY_SP)로도 몇 줄이 들어가는지 먼저 정합니다
        val maxEntries = when {
            fits(cellHeight, MIN_ENTRY_SP, 2) -> 2
            fits(cellHeight, MIN_ENTRY_SP, 1) -> 1
            else -> 0
        }

        // ① 폭: "네 글자 + 띄어쓰기" 가 들어가는 가장 큰 글씨 (칸 좌우 여백 1dp 씩 빼고)
        val widthEntry = ((cellWidth - 2f) / TITLE_EM).coerceAtMost(12f)
        // ② 높이: 날짜 한 줄 + 일정 [maxEntries] 줄이 들어가는 가장 큰 글씨
        //    (0.97 은 반올림·글꼴 차이로 마지막 줄이 잘리지 않게 두는 여유)
        val heightLimit =
            if (maxEntries == 0) MIN_ENTRY_SP
            else ((cellHeight - SLACK_DP) / (LINE_EM * (DATE_RATIO + maxEntries))) * 0.97f

        val entrySp = minOf(widthEntry, heightLimit).coerceIn(MIN_ENTRY_SP, 12f)
        val dateSp = (entrySp * DATE_RATIO).coerceIn(9.5f, 14f)
        return Metrics(dateSp, entrySp, maxEntries)
    }

    /** 일정 글씨의 최소 크기(SP) — 이보다 작으면 읽기 어려워 아예 줄 수를 줄입니다 */
    private const val MIN_ENTRY_SP = 6.5f

    /** 날짜 한 줄 + 일정 [entries] 줄이 칸 높이에 들어가는지 */
    private fun fits(cellHeight: Float, entrySp: Float, entries: Int): Boolean =
        cellHeight >= SLACK_DP + LINE_EM * entrySp * (DATE_RATIO + entries)

    /**
     * 칸에 넣을 제목 — **네 글자 + 띄어쓰기 한 번**까지만 남깁니다.
     *
     *  · 띄어쓰기는 여러 칸이어도 한 칸으로, 앞뒤 공백은 지웁니다.
     *  · 글자 폭을 셈합니다: 한글·한자 1, 영문·숫자 0.55, 이모지 1.6 (이모지 제목이 넘치지 않게).
     *  · 예) "피티 수업" → "피티 수업" · "화사선녕회" → "화사선녕" · "🎂 희찬 생일" → "🎂 희찬"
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
            val width = Character.charCount(cp)
            i += width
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

        // 띄어쓰기 뒤에 한 글자만 남았다면 통째로 버립니다
        // ("헬스장 4" · "요가 · 스" 처럼 잘린 티가 나는 꼬리를 남기지 않음)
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
