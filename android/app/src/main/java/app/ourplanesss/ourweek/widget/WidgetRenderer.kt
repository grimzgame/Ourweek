package app.ourplanesss.ourweek.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.text.TextPaint
import android.text.TextUtils
import kotlin.math.ceil
import kotlin.math.min
import kotlin.math.sqrt

/**
 * 월 달력 위젯을 그림으로 그립니다.
 *
 * RemoteViews 로 7×6 칸을 매번 조립하는 대신 한 장의 비트맵으로 그리면
 * 어느 런처·어느 크기에서도 여백·글자 크기가 똑같이 나오고, 칸 폭에 맞춰
 * 제목을 잘라 넣기 쉽습니다. 4×4(약 250~280dp)에서도 읽히도록 크기를 맞춥니다.
 *
 * 색은 웹 앱(css/styles.css)과 같은 값을 씁니다.
 */
object WidgetRenderer {

    private const val INK = 0xFF111827.toInt()      // --ink   제목·오늘 원
    private const val INK_2 = 0xFF374151.toInt()    // --ink-2 날짜
    private const val INK_3 = 0xFF6B7280.toInt()    // --ink-3 평일 요일
    private const val INK_4 = 0xFF9CA3AF.toInt()    // --ink-4 안내·완료
    private const val LINE = 0xFFE9EAEE.toInt()     // 칸 구분선
    private const val SAT = 0xFF1D4ED8.toInt()      // 토요일
    private const val SUN = 0xFFB91C1C.toInt()      // 일요일·공휴일
    private const val KEVIN = 0xFF15803D.toInt()    // 병천
    private const val HEECHAN = 0xFF1D4ED8.toInt()  // 희찬
    private const val BOTH = 0xFFBE185D.toInt()     // 같이
    private const val ANNIV = 0xFFF59E0B.toInt()    // 생일·기념일 (앱의 노란 표시)

    private const val MAX_PIXELS = 340_000f         // RemoteViews 1MB 제한 안쪽 (RGB_565 = 2byte/px)

    private val WEEK_MON = arrayOf("월", "화", "수", "목", "금", "토", "일")
    private val WEEK_SUN = arrayOf("일", "월", "화", "수", "목", "금", "토")

    fun render(context: Context, data: WidgetData, widthDp: Int, heightDp: Int): Bitmap {
        val w = widthDp.coerceIn(120, 520)
        val h = heightDp.coerceIn(120, 520)
        val scale = scaleFor(w, h)
        val bitmap = Bitmap.createBitmap((w * scale).toInt(), (h * scale).toInt(), Bitmap.Config.RGB_565)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        try {
            draw(canvas, data, w.toFloat(), h.toFloat(), scale)
        } catch (e: Exception) {
            // 그리다 문제가 생겨도 흰 화면 대신 안내 문구를 남깁니다
            canvas.drawColor(Color.WHITE)
            val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = INK_4
                textSize = 11f * scale
                textAlign = Paint.Align.CENTER
            }
            canvas.drawText("앱을 열어 주세요", w * scale / 2f, h * scale / 2f, paint)
        }
        return bitmap
    }

    /** 비트맵이 커서 RemoteViews 로 넘길 수 없게 되는 일이 없도록 배율을 제한합니다. */
    private fun scaleFor(widthDp: Int, heightDp: Int): Float {
        val byPixels = sqrt(MAX_PIXELS / (widthDp.toFloat() * heightDp.toFloat()))
        return min(2.4f, byPixels.coerceAtLeast(1.0f))
    }

    private fun draw(canvas: Canvas, data: WidgetData, widthDp: Float, heightDp: Float, scale: Float) {
        fun dp(value: Float): Float = value * scale

        val padH = dp(9f)
        val padTop = dp(7f)
        val padBottom = dp(6f)
        val contentLeft = padH
        val contentWidth = widthDp - padH * 2

        // 기기의 오늘을 기준으로 그립니다 (저장된 데이터가 자정을 넘겨도 맞게)
        val today = data.todayToMark()
        val monthIso = data.monthToShow() + "-01"
        val year = Iso.year(monthIso)
        val month = Iso.month(monthIso)

        // ── 머리글: 2026년 12월 (왼쪽) · 💛 D+365 (오른쪽)
        val headerTop = padTop
        val headerHeight = dp(17f)
        val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = INK
            textSize = dp(11.5f)
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            isSubpixelText = true
        }
        canvas.drawText("${year}년 ${month}월", contentLeft, headerTop + dp(11.5f), titlePaint)

        if (data.dday.isNotEmpty()) {
            val ddayPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = INK_4
                textSize = dp(8.5f)
                textAlign = Paint.Align.RIGHT
                isSubpixelText = true
            }
            canvas.drawText(data.dday, contentLeft + contentWidth, headerTop + dp(10f), ddayPaint)
        }

        // 앱 상단과 같은 검은 가로선
        val dividerY = headerTop + headerHeight
        val dividerPaint = Paint().apply {
            color = INK
            strokeWidth = dp(1.1f)
        }
        canvas.drawLine(contentLeft, dividerY, contentLeft + contentWidth, dividerY + dp(0.55f), dividerPaint)

        // ── 요일 줄
        val weekTop = dividerY + dp(3.5f)
        val weekHeight = dp(14f)
        val weekPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = dp(8.3f)
            textAlign = Paint.Align.CENTER
            isSubpixelText = true
        }
        val names = if (data.weekStart == "sun") WEEK_SUN else WEEK_MON
        val cellWidth = contentWidth / 7f
        val weekBaseline = weekTop + weekHeight / 2f - (weekPaint.ascent() + weekPaint.descent()) / 2f
        for (i in 0 until 7) {
            val name = names[i]
            weekPaint.color = when (name) {
                "토" -> SAT
                "일" -> SUN
                else -> INK_3
            }
            canvas.drawText(name, contentLeft + cellWidth * (i + 0.5f), weekBaseline, weekPaint)
        }

        // ── 달력 칸
        val showHint = !data.hasData
        val hintHeight = if (showHint) dp(13f) else 0f
        val gridTop = weekTop + weekHeight + dp(2.5f)
        val gridBottom = heightDp - padBottom - hintHeight
        val gridHeight = gridBottom - gridTop
        if (gridHeight <= dp(30f)) return

        val firstDow = Iso.dayOfWeek(monthIso)             // 1=일 … 7=토
        val offset = if (data.weekStart == "sun") firstDow - 1 else (firstDow + 5) % 7
        val dim = Iso.daysInMonth(year, month)
        val rows = ceil((offset + dim) / 7.0).toInt().coerceIn(4, 6)
        val cellHeight = gridHeight / rows

        val linePaint = Paint().apply {
            color = LINE
            strokeWidth = dp(0.8f)
        }
        // 가로선
        for (r in 1 until rows) {
            val y = gridTop + cellHeight * r
            canvas.drawLine(contentLeft, y, contentLeft + contentWidth, y, linePaint)
        }
        // 세로선
        for (col in 1 until 7) {
            val x = contentLeft + cellWidth * col
            canvas.drawLine(x, gridTop, x, gridBottom, linePaint)
        }

        val numLineHeight = min(cellHeight * 0.44f, dp(14f))
        for (day in 1..dim) {
            val cellIndex = offset + day - 1
            val row = cellIndex / 7
            val col = cellIndex % 7
            val cellLeft = contentLeft + cellWidth * col
            val cellTop = gridTop + cellHeight * row
            val iso = Iso.format(year, month, day)
            if (iso.length != 10) {   // 방어: 비정상 값이면 그리지 않습니다
                continue
            }

            val dow = Iso.dayOfWeek(iso)     // 1=일 … 7=토
            val holiday = data.holidayOn(iso).isNotEmpty()
            val isToday = iso == today

            // 날짜 숫자
            val cx = cellLeft + cellWidth / 2f
            val numCy = cellTop + numLineHeight / 2f
            val numPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                textAlign = Paint.Align.CENTER
                isSubpixelText = true
                if (isToday) {
                    color = Color.WHITE
                    // 두 자리(15·28…)는 원 안에 넘치지 않게 조금 작게
                    textSize = if (day < 10) dp(8.8f) else dp(7.2f)
                    typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                } else {
                    color = when {
                        holiday || dow == 1 -> SUN
                        dow == 7 -> SAT
                        else -> INK_2
                    }
                    textSize = dp(10f)
                    typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
                }
            }
            if (isToday) {
                val radius = min(min(cellWidth, numLineHeight) * 0.44f, if (day < 10) dp(7.4f) else dp(8.2f))
                val circle = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = INK }
                canvas.drawCircle(cx, numCy, radius, circle)
            }
            val numBaseline = numCy - (numPaint.ascent() + numPaint.descent()) / 2f
            canvas.drawText(day.toString(), cx, numBaseline, numPaint)

            // 그날 일정 (최대 2개)
            val entries = data.entriesOn(iso).take(2)
            if (entries.isEmpty()) continue

            val areaTop = cellTop + numLineHeight
            val areaHeight = cellHeight - numLineHeight - dp(1f)
            val lineHeight = min(dp(10.2f), areaHeight / 2f)
            val entryTextSize = min(dp(7.4f), lineHeight * 0.84f)

            if (lineHeight < dp(5.6f) || entryTextSize < dp(4.6f)) {
                // 칸이 너무 낮으면 색 점만 찍습니다 (제목은 생략)
                val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG)
                val gap = dp(3f)
                val startX = cx - (entries.size - 1) * gap / 2f
                entries.forEachIndexed { index, entry ->
                    dotPaint.color = colorOf(entry)
                    canvas.drawCircle(
                        startX + index * gap,
                        areaTop + areaHeight / 2f,
                        dp(1.3f),
                        dotPaint
                    )
                }
                continue
            }

            entries.forEachIndexed { index, entry ->
                val lineCy = areaTop + lineHeight * (index + 0.5f)
                val barWidth = dp(2f)
                val barHeight = min(lineHeight * 0.6f, dp(5.4f))
                val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = if (entry.done) INK_4 else INK
                    textSize = entryTextSize
                    isSubpixelText = true
                    isStrikeThruText = entry.done
                }
                val available = cellWidth - dp(3f)
                val textWidthLimit = (available - barWidth - dp(2.8f)).coerceAtLeast(dp(4f))
                val text = TextUtils.ellipsize(entry.title, textPaint, textWidthLimit, TextUtils.TruncateAt.END)
                val groupWidth = barWidth + dp(2.8f) + textPaint.measureText(text, 0, text.length)
                val startX = cx - groupWidth / 2f
                val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = colorOf(entry) }
                canvas.drawRect(
                    startX,
                    lineCy - barHeight / 2f,
                    startX + barWidth,
                    lineCy + barHeight / 2f,
                    barPaint
                )
                val baseline = lineCy - (textPaint.ascent() + textPaint.descent()) / 2f
                canvas.drawText(text, 0, text.length, startX + barWidth + dp(2.8f), baseline, textPaint)
            }
        }

        // ── 아직 한 번도 일정을 받지 못했을 때 (최초 설치 직후)
        if (showHint) {
            val hintPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = INK_4
                textSize = dp(8.2f)
                textAlign = Paint.Align.CENTER
                isSubpixelText = true
            }
            canvas.drawText(
                "앱을 열어 일정을 불러오세요",
                contentLeft + contentWidth / 2f,
                heightDp - padBottom - dp(2.5f),
                hintPaint
            )
        }
    }

    private fun colorOf(entry: WidgetEntry): Int = when {
        entry.virtual -> ANNIV
        entry.who == "kevin" -> KEVIN
        entry.who == "heechan" -> HEECHAN
        else -> BOTH
    }
}
