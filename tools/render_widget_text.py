#!/usr/bin/env python3
"""위젯(v25, 진짜 글자 판)을 파이썬으로 옮긴 미리보기 렌더러.

WidgetPlan.kt 의 글자 크기 계산과 WidgetViews.kt 의 칸 구성(날짜 한 줄 + 일정 두 줄,
담당자 색 막대, 오늘 알약)을 그대로 따라 그립니다. 기기 없이 크기별로 어떻게 보이는지
확인하고, 위젯 고르기 화면에 쓰는 `res/drawable-nodpi/widget_preview.png` 를 만들 때 씁니다.

    python3 tools/render_widget_text.py OUT_DIR [CHECK_DIR]

OUT_DIR 에는 위젯 고르기 미리보기(widget_preview.png)를 쓰고, CHECK_DIR 을 주면
그곳에 크기별(4×4 · 3×3 · 4×3) 확인 그림도 씁니다.
(v24 의 그림 위젯은 tools/render_widget.py 가 그립니다 — 이제 비상용입니다.)
"""
import json
import os
import sys

import re

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_R = os.environ.get("OURWEEK_FONT", "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf")
EMOJI_FONT = "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf"   # 색 이모지(109px 비트맵 전용)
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

# widget_month_text.xml 의 여백 (dp)
PAD_H, PAD_TOP, PAD_BOTTOM = 10.0, 8.0, 6.0
TITLE_SP, DDAY_SP, WEEK_SP = 16.0, 10.0, 11.0
CHROME_DP = 61.0
HINT_DP = 14.0

_fonts = {}
_emoji_cache = {}
EMOJI_RE = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF]+")


def emoji_image(ch, px):
    """색 이모지 한 글자를 px 크기 RGBA 로 (NotoColorEmoji 는 109px 만 지원해서 줄여 씁니다)."""
    key = (ch, int(round(px)))
    if key in _emoji_cache:
        return _emoji_cache[key]
    if not os.path.exists(EMOJI_FONT):
        return None
    try:
        big = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        ImageDraw.Draw(big).text((8, 8), ch, font=ImageFont.truetype(EMOJI_FONT, 109), embedded_color=True)
        box = big.getbbox()
        big = big.crop(box) if box else big
        side = max(1, int(round(px)))
        im = big.resize((side, side), Image.LANCZOS)
        _emoji_cache[key] = im
        return im
    except Exception:
        return None


def font(px, bold=False):
    key = (max(1, int(round(px))), bold)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONT_R, key[0])
    return _fonts[key]


# ── WidgetPlan.kt 와 같은 계산 ───────────────────────────────────────────────

def char_units(cp):
    ch = chr(cp)
    if cp >= 0x1F000:
        return 1.6
    if 0x1100 <= cp <= 0x115F or 0x2E80 <= cp <= 0xA4CF or 0xAC00 <= cp <= 0xD7A3 or 0xF900 <= cp <= 0xFAFF:
        return 1.0
    if ch == " ":
        return 0.28
    return 0.55


def short_title(raw, units=4.0):
    text = " ".join(raw.split())
    if not text:
        return ""
    out = []
    used = 0.0
    need_space = False
    for ch in text:
        if ch == " ":
            if out:
                need_space = True
            continue
        w = char_units(ord(ch))
        if used + w > units:
            break
        if need_space and out:
            out.append(" ")
            need_space = False
        out.append(ch)
        used += w
    s = "".join(out)
    if " " in s and len(s.split(" ")[-1]) == 1:
        s = s[: s.rindex(" ")]
    return s.rstrip(" ·ㆍ,.-–—/&*+~!?:;")


DATE_RATIO, LINE_EM, SLACK = 1.47, 1.45, 2.0


def metrics(width_dp, height_dp, rows, has_hint):
    cell_w = max(18.0, (width_dp - PAD_H * 2) / 7.0)
    grid_h = max(60.0, height_dp - CHROME_DP - (HINT_DP if has_hint else 0.0))
    cell_h = grid_h / max(1, rows)
    fits = lambda n, sp: cell_h >= SLACK + LINE_EM * sp * (DATE_RATIO + n)
    max_entries = 2 if fits(2, 6.5) else 1 if fits(1, 6.5) else 0
    width_entry = min(12.0, (cell_w - 2.0) / 4.6)
    height_limit = (6.5 if max_entries == 0
                    else (cell_h - SLACK) / (LINE_EM * (DATE_RATIO + max_entries)) * 0.97)
    entry_sp = min(12.0, max(6.5, min(width_entry, height_limit)))
    date_sp = min(14.0, max(9.5, entry_sp * DATE_RATIO))
    return dict(cell_w=cell_w, entry_sp=entry_sp, date_sp=date_sp,
                date_line=date_sp * LINE_EM, entry_line=entry_sp * LINE_EM,
                max_entries=max_entries)


def rows_of(year, month, sun_first):
    import calendar
    import datetime
    first = datetime.date(year, month, 1)
    dow = (first.isoweekday() % 7) + 1                 # 1=일 … 7=토
    offset = dow - 1 if sun_first else (dow + 5) % 7
    dim = calendar.monthrange(year, month)[1]
    return offset, dim, max(4, min(6, -(-(offset + dim) // 7)))


def entry_color(e):
    if e.get("v"):
        return ANNIV
    return {"kevin": KEVIN, "heechan": HEECHAN}.get(e.get("w"), BOTH)


def draw_dday(img, dr, s, right, center_y, px):
    """디데이 — 앞의 이모지(💛)는 색 이모지로, 나머지는 회색 글자로 오른쪽 정렬해 그립니다."""
    m = EMOJI_RE.match(s)
    emoji, rest = (m.group(0), s[m.end():].strip()) if m else ("", s)
    parts = []
    if emoji:
        im = emoji_image(emoji, px * 1.05)
        if im is not None:
            parts.append(("img", im, im.width))
        else:
            parts.append(("txt", emoji, px))
    if rest:
        parts.append(("txt", " " + rest if parts else rest, 0))
    total = 0.0
    laid = []
    for kind, v, w in parts:
        if kind == "img":
            laid.append((kind, v, w))
            total += w
        else:
            f = font(px)
            w = dr.textlength(v, font=f)
            laid.append((kind, v, w))
            total += w
    x = right - total
    for kind, v, w in laid:
        if kind == "img":
            asc, desc = font(px).getmetrics()
            img.paste(v, (int(round(x)), int(round(center_y - v.height / 2))), v)
        else:
            f = font(px)
            asc, desc = f.getmetrics()
            dr.text((x, center_y - (asc + desc) / 2 + asc), v, font=f, fill=INK_4, anchor="ls")
        x += w


def draw(data, width_dp, height_dp, scale=3.0, indent=None, sun_first=False):
    W, H = int(round(width_dp * scale)), int(round(height_dp * scale))
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img, "RGBA")

    def dp(v):
        return v * scale

    def text(x, center_y, s, size, color, bold=False, align="left"):
        f = font(size * scale, bold)
        asc, desc = f.getmetrics()
        baseline = center_y - (asc + desc) / 2.0 + asc
        anchor = {"left": "ls", "center": "ms", "right": "rs"}[align]
        dr.text((x, baseline), s, font=f, fill=color, anchor=anchor,
                stroke_width=1 if bold else 0, stroke_fill=color)
        return dr.textlength(s, font=f)

    month = data.get("today", "2026-12-01")[:7]
    y, m = int(month[:4]), int(month[5:7])
    offset, dim, rows = rows_of(y, m, sun_first)
    mt = metrics(width_dp, height_dp, rows, not data.get("hasData", True))

    left, content_w = dp(PAD_H), W - dp(PAD_H) * 2
    cell_w = content_w / 7.0
    y_top = dp(PAD_TOP)

    # 머리글
    title_h = dp(TITLE_SP) * 1.30
    text(left, y_top + title_h / 2, f"{y}년 {m}월", TITLE_SP, INK, bold=True)
    dday = data.get("dday", "")
    if dday:
        draw_dday(img, dr, dday, left + content_w, y_top + title_h / 2, dp(DDAY_SP))

    # 검은 가로선
    rule_y = y_top + title_h + dp(3)
    dr.rectangle([left, rule_y, left + content_w, rule_y + max(1, dp(1))], fill=INK)

    # 요일
    week_top = rule_y + max(1, dp(1)) + dp(4)
    week_h = dp(WEEK_SP) * 1.30
    names = WEEK_SUN if sun_first else WEEK_MON
    for i, name in enumerate(names):
        color = SAT if name == "토" else SUN if name == "일" else INK_3
        text(left + cell_w * (i + 0.5), week_top + week_h / 2, name, WEEK_SP, color, align="center")

    # 격자
    grid_top = week_top + week_h + dp(3)
    grid_bottom = H - dp(PAD_BOTTOM) - (dp(HINT_DP) if not data.get("hasData", True) else 0)
    row_h = (grid_bottom - grid_top) / rows

    for r in range(rows):
        for c in range(7):
            x0, y0 = left + cell_w * c, grid_top + row_h * r
            # 칸 구분선 (왼쪽·위)
            dr.rectangle([x0, y0, x0 + max(1, dp(1)) - 1, y0 + row_h], fill=LINE)
            dr.rectangle([x0, y0, x0 + cell_w, y0 + max(1, dp(1)) - 1], fill=LINE)

            day = r * 7 + c - offset + 1
            if day < 1 or day > dim:
                continue
            iso = f"{y:04d}-{m:02d}-{day:02d}"
            dweek = (__import__("datetime").date(y, m, day).isoweekday() % 7) + 1
            holiday = iso in data.get("holidays", {})
            is_today = iso == data.get("today")
            entries = data.get("days", {}).get(iso, [])[: mt["max_entries"]]

            cx = x0 + cell_w / 2
            date_cy = y0 + dp(3) + dp(mt["date_line"]) / 2
            label = f" {day} " if is_today else str(day)
            if is_today:
                f = font(mt["date_sp"] * scale, True)
                tw = dr.textlength(label, font=f)
                asc, desc = f.getmetrics()
                bh = (asc + desc) * 1.02
                dr.rounded_rectangle([cx - tw / 2, date_cy - bh / 2, cx + tw / 2, date_cy + bh / 2],
                                     radius=bh / 2, fill=INK)
                text(cx, date_cy, label, mt["date_sp"], (255, 255, 255, 255), bold=True, align="center")
            else:
                color = SUN if (holiday or dweek == 1) else SAT if dweek == 7 else INK_2
                text(cx, date_cy, label, mt["date_sp"], color, align="center")

            for i, e in enumerate(entries):
                line_cy = y0 + dp(3) + dp(mt["date_line"]) + dp(mt["entry_line"]) * (i + 0.5)
                bar_w = dr.textlength("\u2009", font=font(mt["entry_sp"] * scale))
                bar_h = min(dp(mt["entry_line"]) * 0.66, dp(mt["entry_sp"]) * 1.02)
                bx = x0 + dp(1)
                dr.rectangle([bx, line_cy - bar_h / 2, bx + bar_w, line_cy + bar_h / 2],
                             fill=entry_color(e))
                tx = bx + bar_w
                title = short_title(e.get("t", ""))
                col = INK_4 if e.get("d") else INK
                text(tx, line_cy, title, mt["entry_sp"], col)
                if e.get("d"):
                    f = font(mt["entry_sp"] * scale)
                    tw = dr.textlength(title, font=f)
                    dr.line([tx, line_cy, tx + tw, line_cy], fill=INK_4, width=max(1, int(dp(0.6))))

    # 격자 오른쪽·아래 바깥 선
    dr.rectangle([left + content_w - max(1, dp(1)), grid_top, left + content_w - 1, grid_bottom], fill=LINE)
    dr.rectangle([left, grid_bottom - max(1, dp(1)), left + content_w - 1, grid_bottom - 1], fill=LINE)

    if not data.get("hasData", True):
        text(left + content_w / 2, H - dp(PAD_BOTTOM) - dp(HINT_DP) / 2,
             "앱을 열어 일정을 불러오세요", 10.0, INK_4, align="center")
    return img


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "android/app/src/main/res/drawable-nodpi")
    os.makedirs(out, exist_ok=True)
    data = json.load(open(DATA_PATH))
    data.setdefault("hasData", True)

    # 위젯 고르기 미리보기 (4×4 기본 칸 · 700px 폭)
    preview = draw(data, 330, 340, scale=700 / 330.0)
    bg = Image.new("RGBA", preview.size, (255, 255, 255, 255))
    preview = Image.alpha_composite(bg, preview).convert("RGB")
    path = os.path.join(out, "widget_preview.png")
    preview.save(path)
    print("wrote", path)

    # 크기별 확인 그림 — 두 번째 인자로 폴더를 주면 그곳에 씁니다 (res/ 안에는 쓰지 않습니다)
    if len(sys.argv) > 2:
        checks = [(330, 340, "4x4-330"), (380, 400, "4x4-380"),
                  (240, 240, "3x3-240"), (420, 300, "4x3-420")]
        check_dir = sys.argv[2]
        os.makedirs(check_dir, exist_ok=True)
        for w, h, name in checks:
            im = draw(data, w, h, scale=3.0)
            card = Image.new("RGBA", im.size, (250, 247, 242, 255))
            p = os.path.join(check_dir, f"check-{name}.png")
            Image.alpha_composite(card, im).convert("RGB").save(p)
            print("wrote", p)


if __name__ == "__main__":
    main()
