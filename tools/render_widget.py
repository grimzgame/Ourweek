#!/usr/bin/env python3
"""WidgetRenderer.kt 를 파이썬으로 옮긴 미리보기 렌더러.

기기 없이 위젯이 어떤 크기에서 어떻게 보이는지 확인하고, 위젯 고르기 화면에
쓰는 `res/drawable-nodpi/widget_preview.png` 를 만들 때 씁니다.

    python3 tools/render_widget.py OUT_DIR

안드로이드 Canvas 좌표(dp × scale)를 그대로 따라 그립니다.
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_R = os.environ.get("OURWEEK_FONT", "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf")
FONT_B = os.environ.get("OURWEEK_FONT_BOLD", FONT_R)
DATA_PATH = os.path.join(ROOT, "android/app/src/test/resources/widget_payload.json")

INK = (0x11, 0x18, 0x27, 255)
INK_2 = (0x37, 0x41, 0x51, 255)
INK_3 = (0x6B, 0x72, 0x80, 255)
INK_4 = (0x9C, 0xA3, 0xAF, 255)
LINE = (0x00, 0x00, 0x00, 0x1F)
SAT = (0x1D, 0x4E, 0xD8, 255)
SUN = (0xB9, 0x1C, 0x1C, 255)
KEVIN = (0x15, 0x80, 0x3D, 255)
HEECHAN = (0x1D, 0x4E, 0xD8, 255)
BOTH = (0xBE, 0x18, 0x5D, 255)
ANNIV = (0xF5, 0x9E, 0x0B, 255)

WEEK_MON = ["월", "화", "수", "목", "금", "토", "일"]
WEEK_SUN = ["일", "월", "화", "수", "목", "금", "토"]

_fonts = {}
_emoji_cache = {}
EMOJI_FONT = "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf"   # 색 이모지(109px 비트맵 전용)


def emoji_image(ch, px):
    """색 이모지 한 글자를 px 크기 RGBA 로 (NotoColorEmoji 는 109px 만 지원해서 줄여 씁니다)."""
    key = (ch, int(round(px)))
    if key in _emoji_cache:
        return _emoji_cache[key]
    if not os.path.exists(EMOJI_FONT):
        return None
    try:
        big = Image.new("RGBA", (150, 150), (0, 0, 0, 0))
        ImageDraw.Draw(big).text((8, 8), ch, font=ImageFont.truetype(EMOJI_FONT, 109), embedded_color=True)
        box = big.getbbox()
        big = big.crop(box) if box else big
        im = big.resize((max(1, int(round(px))), max(1, int(round(px)))), Image.LANCZOS)
        _emoji_cache[key] = im
        return im
    except Exception:
        return None


def font(px, bold=False):
    key = (max(1, int(round(px))), bold)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONT_B if bold else FONT_R, key[0])
    return _fonts[key]


def days_in_month(y, m):
    import calendar
    return calendar.monthrange(y, m)[1]


def dow(y, m, d):
    import datetime
    return (datetime.date(y, m, d).isoweekday() % 7) + 1   # 1=일 … 7=토


def load_data():
    raw = json.load(open(DATA_PATH))
    raw.setdefault("hasData", True)
    return raw


def _entry_color(e):
    if e.get("v"):
        return ANNIV
    who = e.get("w")
    return {"kevin": KEVIN, "heechan": HEECHAN}.get(who, BOTH)


def draw(img, data, width_dp, height_dp, scale=3.0, show_today=True):
    """WidgetRenderer.draw() 와 같은 순서로 그립니다 (배경은 투명)."""
    dr = ImageDraw.Draw(img, "RGBA")

    def dp(v):
        return v * scale

    pad_h = dp(10)
    pad_top = dp(9)
    pad_bottom = dp(9)
    width = int(round(width_dp * scale))
    height = int(round(height_dp * scale))
    left = pad_h
    content_w = width - pad_h * 2
    cell_w = content_w / 7.0

    title_size = min(14.0, max(11.0, (content_w / scale) / 7 * 0.36))
    dday_size = min(10.0, max(8.0, title_size * 0.72))
    week_size = min(10.5, max(8.4, (content_w / scale) / 7 * 0.25))
    entry_size = min(9.0, max(6.4, (content_w / scale) / 7 * 0.20))

    today = data.get("today", "")
    month_iso = today[:7] if today else "2026-12"
    y, m = int(month_iso[:4]), int(month_iso[5:7])

    def text(x, baseline, s, size, color, bold=False, align="left"):
        f = font(size * scale, bold)
        asc, desc = f.getmetrics()
        if align == "left":
            dr.text((x, baseline - asc), s, font=f, fill=color)
        elif align == "center":
            w = dr.textlength(s, font=f)
            dr.text((x - w / 2, baseline - asc), s, font=f, fill=color)
        else:
            w = dr.textlength(s, font=f)
            dr.text((x - w, baseline - asc), s, font=f, fill=color)

    # 머리글
    header_top = pad_top
    header_h = dp(max(17.0, title_size + 5.0))
    text(left, header_top + dp(title_size) * 1.02, f"{y}년 {m}월", title_size, INK, bold=True)
    dday = data.get("dday", "")
    if dday:
        yy = header_top + dp(title_size) * 1.02
        head = dday.split(" ")[0] if " " in dday else ""
        rest = dday[len(head):].strip() if head and not head[0].isascii() else dday
        emoji = head if rest is not dday else ""
        rest_w = 0.0
        if rest:
            text(left + content_w, yy, rest, dday_size, INK_4, align="right")
            rest_w = dr.textlength(rest, font=font(dday_size * scale))
        if emoji:
            epx = dday_size * scale * 1.15
            im = emoji_image(emoji, epx)
            if im is not None:
                asc, desc = font(dday_size * scale).getmetrics()
                cy = yy - (asc + desc) / 2
                img.paste(im, (int(round(left + content_w - rest_w - epx * (1.05 if rest else 0))), int(round(cy - epx / 2))), im)

    divider_y = header_top + header_h
    dr.line([(left, divider_y), (left + content_w, divider_y)], fill=INK, width=max(1, int(round(dp(1.1)))))

    # 요일 줄
    week_top = divider_y + dp(3)
    week_h = dp(max(14.0, week_size + 5))
    names = WEEK_SUN if data.get("weekStart") == "sun" else WEEK_MON
    week_baseline = week_top + week_h / 2 + (week_size * scale) * 0.36
    for i, name in enumerate(names):
        color = SAT if name == "토" else SUN if name == "일" else INK_3
        text(left + cell_w * (i + 0.5), week_baseline, name, week_size, color, align="center")

    # 달력 칸
    show_hint = not data.get("hasData", True)
    hint_h = dp(14) if show_hint else 0
    grid_top = week_top + week_h + dp(2)
    grid_bottom = height - pad_bottom - hint_h
    grid_h = grid_bottom - grid_top
    if grid_h <= dp(24):
        return img

    first = dow(y, m, 1)
    offset = first - 1 if data.get("weekStart") == "sun" else (first + 5) % 7
    dim = days_in_month(y, m)
    rows = min(6, max(4, int(-(-(offset + dim) // 7))))
    cell_h = grid_h / rows

    for r in range(1, rows):
        yy = grid_top + cell_h * r
        dr.line([(left, yy), (left + content_w, yy)], fill=LINE, width=max(1, int(round(dp(0.8)))))
    for col in range(1, 7):
        xx = left + cell_w * col
        dr.line([(xx, grid_top), (xx, grid_bottom)], fill=LINE, width=max(1, int(round(dp(0.8)))))

    cell_h_dp = cell_h / scale
    day_size = min(min(13.0, max(10.0, (content_w / scale) / 7 * 0.32)), max(8.0, cell_h_dp * 0.37))
    entry_size = min(entry_size, max(5.4, cell_h_dp * 0.22))
    num_line_h = min(cell_h * 0.46, dp(day_size * 1.6))
    days = data.get("days", {})
    holidays = data.get("holidays", {})

    for day in range(1, dim + 1):
        idx = offset + day - 1
        row, col = idx // 7, idx % 7
        cell_left = left + cell_w * col
        cell_top = grid_top + cell_h * row
        iso = f"{y:04d}-{m:02d}-{day:02d}"
        w = dow(y, m, day)
        holiday = iso in holidays
        is_today = show_today and iso == today

        cx = cell_left + cell_w / 2
        num_cy = cell_top + num_line_h / 2
        if is_today:
            radius = min(min(cell_w, num_line_h) * 0.5, dp(day_size * (0.60 if day < 10 else 0.64)))
            dr.ellipse([cx - radius, num_cy - radius, cx + radius, num_cy + radius], fill=INK)
            color, size, bold = (255, 255, 255, 255), day_size * (1 if day < 10 else 0.82), True
        else:
            color = SUN if (holiday or w == 1) else SAT if w == 7 else INK_2
            size, bold = day_size, False
        # 숫자 가운데 정렬 (베이스라인 근사: 글자 높이의 0.52 만큼 내림)
        text(cx, num_cy + size * scale * 0.36, str(day), size, color, bold=bold, align="center")

        entries = (days.get(iso) or [])[:2]
        if not entries:
            continue

        area_top = cell_top + num_line_h
        area_h = cell_h - num_line_h - dp(1)
        line_h = min(dp(entry_size * 1.35), area_h / 2)
        text_size = min(dp(entry_size), line_h * 0.84)

        if line_h < dp(5.4) or text_size < dp(4.6):
            gap = dp(3.2)
            start_x = cx - (len(entries) - 1) * gap / 2
            for i, e in enumerate(entries):
                dr.ellipse(
                    [start_x + i * gap - dp(1.3), area_top + area_h / 2 - dp(1.3),
                     start_x + i * gap + dp(1.3), area_top + area_h / 2 + dp(1.3)],
                    fill=_entry_color(e),
                )
            continue

        for i, e in enumerate(entries):
            line_cy = area_top + line_h * (i + 0.5)
            bar_w = dp(2)
            bar_h = min(line_h * 0.62, dp(6))
            f = font(text_size, bold=False)
            title = e.get("t", "")
            limit = cell_w - dp(3) - bar_w - dp(2.6)
            full = e.get("t", "")
            if dr.textlength(full, font=f) > limit:
                cut = full
                while cut and dr.textlength(cut + "…", font=f) > limit:
                    cut = cut[:-1]
                title = (cut.rstrip() + "…") if cut else "…"
            else:
                title = full
            group_w = bar_w + dp(2.6) + dr.textlength(title, font=f)
            start_x = cx - group_w / 2
            color = INK_4 if e.get("d") else INK
            dr.rectangle([start_x, line_cy - bar_h / 2, start_x + bar_w, line_cy + bar_h / 2], fill=_entry_color(e))
            asc, desc = f.getmetrics()
            dr.text((start_x + bar_w + dp(2.6), line_cy - (asc + desc) / 2), title, font=f, fill=color)

    if show_hint:
        text(left + content_w / 2, height - pad_bottom - dp(2) + 2, "앱을 열어 일정을 불러오세요",
             max(8.0, entry_size), INK_4, align="center")
    return img


def render(width_dp, height_dp, scale=3.0, bg=None, data=None, show_today=True):
    img = Image.new("RGBA", (int(width_dp * scale), int(height_dp * scale)), bg or (0, 0, 0, 0))
    return draw(img, data or load_data(), width_dp, height_dp, scale, show_today)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "/workspace/tmp/widget-v24"
    os.makedirs(out, exist_ok=True)
    for name, w, h in [("4x4", 350, 362), ("4x3", 350, 272), ("3x4", 262, 362), ("250", 250, 260)]:
        im = render(w, h, 3.0, bg=(252, 250, 243, 255))
        im.convert("RGB").save(f"{out}/v24-{name}.png")
    # 투명 확인: 크림색 홈 배경 위에 얹기
    for name, w, h in [("4x4", 350, 362), ("4x3", 350, 272)]:
        base = Image.new("RGBA", (int(w * 3), int(h * 3)), (243, 233, 197, 255))
        for x in range(0, base.width, 120):
            ImageDraw.Draw(base).line([(x, 0), (x, base.height)], fill=(120, 100, 40, 60), width=6)
        im = draw(base, load_data(), w, h, 3.0)
        im.convert("RGB").save(f"{out}/v24-{name}-wallpaper.png")
    # 위젯 고르기 미리보기 (실기기 4×4 기준)
    picker = render(350, 362, 2.0, bg=(252, 250, 243, 255)).convert("RGB")
    picker.save(f"{out}/widget_preview.png")
    print("saved to", out)


if __name__ == "__main__":
    main()
