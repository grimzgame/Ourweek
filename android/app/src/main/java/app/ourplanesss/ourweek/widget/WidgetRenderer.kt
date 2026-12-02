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
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * 월 달력 위젯을 그림 한 장으로 그립니다.
 *
 * RemoteViews 를 달력 칸마다 조립하면(뷰 399개) 삼성 OneUI 가 위젯 추가 자체를
 * 거부했습니다("위젯을 추가할 수 없습니다"). 그래서 위젯은 [배경 투명 FrameLayout +
 * ImageView 두 개]만 두고, 달력은 이 클래스가 Bitmap 한 장으로 그립니다.
 *
 *  · 배경은 투명(ARGB_8888) — 홈 화면 배경이 그대로 보입니다. 구분선은 #1F000000 으로
 *    아주 옅게 그립니다.
 *  · Bitmap 은 런처가 준 칸 크기(widthDp × heightDp) 그대로의 비율로 그려서,
 *    ImageView 의 fitXY 가 칸을 꽉 채워도 글자·오늘 원이 찌그러지지 않습니다.
 *  · 글자 크기는 칸 폭에 맞춰 정하므로 4×4·4×3·3×4 어느 크기에서도 읽힙니다.
 *
 * 색은 웹 앱(css/styles.css)과 같은 값을 씁니다.
 */
object WidgetRenderer {

    private const val INK = 0xFF111827.toInt()      // --ink   제목·오늘 원·머리글 선
    private const val INK_2 = 0xFF374151.toInt()    // --ink-2 날짜
    private const val INK_3 = 0xFF6B7280.toInt()    // --ink-3 평일 요일
    private const val INK_4 = 0xFF9CA3AF.toInt()    // --ink-4 디데이·안내
    private const val LINE = 0x1F000000.toInt()     // 칸 구분선 (아주 옅은 검정 12%)
    private const val SAT = 0xFF1D4ED8.toInt()      // 토요일
    private const val SUN = 0xFFB91C1C.toInt()      // 일요일·공휴일
    private const val KEVIN = 0xFF15803D.toInt()    // 병천
    private const val HEECHAN = 0xFF1D4ED8.toInt()  // 희찬
    private const val BOTH = 0xFFBE185D.toInt()     // 같이
    private const val ANNIV = 0xFFF59E0B.toInt()    // 생일·기념일 (앱의 노란 표시)

    /**
     * Bitmap 이 너무 커지지 않게 하는 픽셀 한도.
     * ARGB_8888 은 4byte/px 이고 RemoteViews 는 Bitmap 을 통째로 바인더(1MB)에 실어
     * 보내므로 200,000px(≈800KB)까지만 씁니다 — 넘기면 위젯 갱신이 통째로 실패합니다.
     */
    private const val MAX_PIXELS = 200_000f

    private val WEEK_MON = arrayOf("월", "화", "수", "목", "금", "토", "일")
    private val WEEK_SUN = arrayOf("일", "월", "화", "수", "목", "금", "토")

    fun render(
        context: Context,
        data: WidgetData,
        widthDp: Int,
        heightDp: Int,
        maxPixels: Float = MAX_PIXELS
    ): Bitmap {
        val w = widthDp.coerceIn(120, 560)
        val h = heightDp.coerceIn(120, 560)
        val scale = scaleFor(w, h, maxPixels)
        val bitmap = Bitmap.createBitmap(
            (w * scale).toInt().coerceAtLeast(1),
            (h * scale).toInt().coerceAtLeast(1),
            Bitmap.Config.ARGB_8888
        )
        // 런처가 위젯 뷰를 Bitmap 의 '원래 크기'로 재는 경우에도 칸에 맞도록,
        // 밀도를 기기 밀도로 두어 원래 크기(dp) = 그린 크기 × scale 이 되게 합니다.
        try {
            bitmap.density = context.resources.displayMetrics.densityDpi
        } catch (e: Exception) {
            // 밀도를 못 넣어도 그리는 데는 지장이 없습니다
        }

        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.TRANSPARENT)   // 배경 투명 (홈 화면 배경이 비칩니다)
        try {
            draw(canvas, data, w.toFloat(), h.toFloat(), scale)
        } catch (e: Exception) {
            // 그리다 문제가 생겨도 빈 화면 대신 안내 문구를 남깁니다
            canvas.drawColor(Color.TRANSPARENT)
            val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = INK_4
                textSize = 11f * scale
                textAlign = Paint.Align.CENTER
            }
            canvas.drawText("앱을 열어 주세요", w * scale / 2f, h * scale / 2f, paint)
        }
        return bitmap
    }

    /** Bitmap 이 커서 RemoteViews 로 넘길 수 없게 되는 일이 없도록 배율을 제한합니다. */
    private fun scaleFor(widthDp: Int, heightDp: Int, maxPixels: Float): Float {
        val byPixels = sqrt(maxPixels / (widthDp.toFloat() * heightDp.toFloat()))
        return min(2.6f, byPixels.coerceAtLeast(0.6f))
    }

    private fun draw(canvas: Canvas, data: WidgetData, widthDp: Float, heightDp: Float, scale: Float) {
        fun dp(value: Float): Float = value * scale

        val padH = dp(10f)
        val padTop = dp(9f)
        val padBottom = dp(9f)
        val contentLeft = padH
        val contentWidth = widthDp - padH * 2
        val cellWidth = contentWidth / 7f

        // 글자 크기는 칸 폭에서 뽑습니다 — 위젯이 커지면 같이 커집니다
        val titleSize = min(14f, max(11f, cellWidth * 0.36f))
        val ddaySize = min(10f, max(8f, titleSize * 0.72f))
        val weekSize = min(10.5f, max(8.4f, cellWidth * 0.25f))
        val entrySize = min(9f, max(6.4f, cellWidth * 0.20f))

        // 기기의 오늘을 기준으로 그립니다 (저장된 데이터가 자정을 넘겨도 맞게)
        val today = data.todayToMark()
        val monthIso = data.monthToShow() + "-01"
        val year = Iso.year(monthIso)
        val month = Iso.month(monthIso)

        // ── 머리글: 2026년 12월 (왼쪽) · 💛 D+365 (오른쪽)
        val headerTop = padTop
        val headerHeight = dp(max(17f, titleSize + 5f))
        val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            color = INK
            textSize = dp(titleSize)
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            isSubpixelText = true
        }
        canvas.drawText(
            "${year}년 ${month}월",
            contentLeft,
            headerTop + dp(titleSize) * 1.02f,
            titlePaint
        )

        if (data.dday.isNotEmpty()) {
            val ddayPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = INK_4
                textSize = dp(ddaySize)
                textAlign = Paint.Align.RIGHT
                isSubpixelText = true
            }
            canvas.drawText(
                data.dday,
                contentLeft + contentWidth,
                headerTop + dp(titleSize) * 1.02f,
                ddayPaint
            )
        }

        // 앱 상단과 같은 검은 가로선
        val dividerY = headerTop + headerHeight
        val dividerPaint = Paint().apply {
            color = INK
            strokeWidth = dp(1.1f)
        }
        canvas.drawLine(contentLeft, dividerY, contentLeft + contentWidth, dividerY, dividerPaint)

        // ── 요일 줄
        val weekTop = dividerY + dp(3f)
        val weekHeight = dp(max(14f, weekSize + 5f))
        val weekPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = dp(weekSize)
            textAlign = Paint.Align.CENTER
            isSubpixelText = true
        }
        val names = if (data.weekStart == "sun") WEEK_SUN else WEEK_MON
        val weekBaseline = weekTop + weekHeight / 2f - (weekPaint.ascent() + weekPaint.descent()) / 2f
        for (i in 0 until 7) {
            weekPaint.color = when (names[i]) {
                "토" -> SAT
                "일" -> SUN
                else -> INK_3
            }
            canvas.drawText(names[i], contentLeft + cellWidth * (i + 0.5f), weekBaseline, weekPaint)
        }

        // ── 달력 칸
        val showHint = !data.hasData
        val hintHeight = if (showHint) dp(14f) else 0f
        val gridTop = weekTop + weekHeight + dp(2f)
        val gridBottom = heightDp - padBottom - hintHeight
        val gridHeight = gridBottom - gridTop
        if (gridHeight <= dp(24f)) return

        val firstDow = Iso.dayOfWeek(monthIso)             // 1=일 … 7=토
        val offset = if (data.weekStart == "sun") firstDow - 1 else (firstDow + 5) % 7
        val dim = Iso.daysInMonth(year, month)
        val rows = ceil((offset + dim) / 7.0).toInt().coerceIn(4, 6)
        val cellHeight = gridHeight / rows

        val linePaint = Paint().apply {
            color = LINE
            strokeWidth = dp(0.8f)
        }
        for (r in 1 until rows) {
            val y = gridTop + cellHeight * r
            canvas.drawLine(contentLeft, y, contentLeft + contentWidth, y, linePaint)
        }
        for (col in 1 until 7) {
            val x = contentLeft + cellWidth * col
            canvas.drawLine(x, gridTop, x, gridBottom, linePaint)
        }

        // 날짜 숫자는 칸 높이에도 맞춰 줄입니다 (아주 납작하게 줄인 위젯에서 오늘 원·숫자가
        // 칸을 넘지 않도록). 보통 4×4 에서는 13dp 그대로입니다.
        val cellHeightDp = cellHeight / scale
        val daySize = min(min(13f, max(10f, cellWidth * 0.32f)), max(8f, cellHeightDp * 0.37f))
        val entrySizeF = min(entrySize, max(5.4f, cellHeightDp * 0.22f))
        val numLineHeight = min(cellHeight * 0.46f, dp(daySize * 1.6f))
        for (day in 1..dim) {
            val cellIndex = offset + day - 1
            val row = cellIndex / 7
            val col = cellIndex % 7
            val cellLeft = contentLeft + cellWidth * col
            val cellTop = gridTop + cellHeight * row
            val iso = Iso.format(year, month, day)
            if (iso.length != 10) continue     // 방어: 비정상 값이면 그리지 않습니다

            val dow = Iso.dayOfWeek(iso)       // 1=일 … 7=토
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
                    textSize = dp(if (day < 10) daySize else daySize * 0.82f)
                    typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
                } else {
                    color = when {
                        holiday || dow == 1 -> SUN
                        dow == 7 -> SAT
                        else -> INK_2
                    }
                    textSize = dp(daySize)
                    typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
                }
            }
            if (isToday) {
                val circle = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = INK }
                val radius = min(
                    min(cellWidth, numLineHeight) * 0.5f,
                    dp(daySize * if (day < 10) 0.60f else 0.64f)
                )
                canvas.drawCircle(cx, numCy, radius, circle)
            }
            val numBaseline = numCy - (numPaint.ascent() + numPaint.descent()) / 2f
            canvas.drawText(day.toString(), cx, numBaseline, numPaint)

            // 그날 일정 (최대 2개)
            val entries = data.entriesOn(iso).take(2)
            if (entries.isEmpty()) continue

            val areaTop = cellTop + numLineHeight
            val areaHeight = cellHeight - numLineHeight - dp(1f)
            val lineHeight = min(dp(entrySizeF * 1.35f), areaHeight / 2f)
            val entryText = min(dp(entrySizeF), lineHeight * 0.84f)

            if (lineHeight < dp(5.4f) || entryText < dp(4.6f)) {
                // 칸이 너무 낮으면 색 점만 찍습니다 (제목은 생략)
                val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG)
                val gap = dp(3.2f)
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
                val barHeight = min(lineHeight * 0.62f, dp(6f))
                val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = if (entry.done) INK_4 else INK
                    textSize = entryText
                    isSubpixelText = true
                    isStrikeThruText = entry.done
                }
                val available = cellWidth - dp(3f)
                val textWidthLimit = (available - barWidth - dp(2.6f)).coerceAtLeast(dp(4f))
                val text = TextUtils.ellipsize(
                    entry.title,
                    textPaint,
                    textWidthLimit,
                    TextUtils.TruncateAt.END
                )
                val groupWidth = barWidth + dp(2.6f) + textPaint.measureText(text, 0, text.length)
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
                canvas.drawText(text, 0, text.length, startX + barWidth + dp(2.6f), baseline, textPaint)
            }
        }

        // ── 아직 한 번도 일정을 받지 못했을 때 (최초 설치 직후)
        if (showHint) {
            val hintPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                color = INK_4
                textSize = dp(max(8f, entrySize))
                textAlign = Paint.Align.CENTER
                isSubpixelText = true
            }
            canvas.drawText(
                "앱을 열어 일정을 불러오세요",
                contentLeft + contentWidth / 2f,
                heightDp - padBottom - dp(2f),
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
