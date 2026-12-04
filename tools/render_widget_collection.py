#!/usr/bin/env python3
"""문자 위젯(RemoteViewsService + GridView) 미리보기 렌더러 — v31 기준.

WidgetSizes.kt / WidgetCalendar.kt 의 계산식을 그대로 옮겨, 기기 없이 위젯이 각 크기에서
어떻게 보이는지 확인하고 위젯 고르기 썸네일(`res/drawable-nodpi/widget_preview.png`)을 만듭니다.

    python3 tools/render_widget_collection.py OUT_DIR

- 글씨는 기기와 같은 Noto Sans CJK KR 로 실제 해상도(3배)에서 그립니다 (위젯은 텍스트라 확대가 없음).
- v31: 블랙(밝은 배경화면용) · 화이트(어두운 배경화면용) 두 테마를 그립니다.
  칸 구분선은 두 테마 모두 1.2dp — 폰 배율에 따라 0px 로 사라지지 않게 두껍게 잡았습니다.
- v32: 머리글 아래 가로선을 1dp → 2.5dp 로 키워 칸 구분선(1.2dp)보다 뚜렷하게 그립니다.
  화이트 테마 머리글 선은 90% 흰색(#E6FFFFFF) 입니다.
"""
import calendar
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT = os.environ.get("OURWEEK_FONT", "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf")
PAYLOAD = os.path.join(ROOT, "android/app/src/test/resources/widget_payload.json")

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
WHITE = (255, 255, 255, 255)

# ── v31 위젯 테마 (res/values/colors.xml 의 widget_black_* / widget_white_*) ──────────
THEMES = {
    # 블랙 — 밝은 배경화면용. 진한 검정 글씨 · 30% 검정 구분선
    "black": dict(
        title=INK,
        dday=INK,
        weekday=INK,
        date=INK,
        sat=(0x1D, 0x4E, 0xD8, 255),
        sun=(0xDC, 0x26, 0x26, 255),
        rule=INK,
        line=(0x11, 0x18, 0x27, 0x4D),      # #4D111827
        today_bg=INK,
        today_text=WHITE,
        hint=INK_4,
    ),
    # 화이트 — 어두운 배경화면용. 순백 글씨 · 50% 흰 구분선
    "white": dict(
        title=WHITE,
        dday=WHITE,
        weekday=WHITE,
        date=WHITE,
        sat=(0x93, 0xC5, 0xFD, 255),
        sun=(0xFC, 0xA5, 0xA5, 255),
        rule=(255, 255, 255, 0xE6),
        line=(255, 255, 255, 0x80),          # #80FFFFFF
        today_bg=WHITE,
        today_text=INK,
        hint=(0xD1, 0xD5, 0xDB, 255),
    ),
}

def rule_width(d):
    """머리글 아래 가로선 두께 — widget_month.xml 의 2.5dp 와 같게."""
    return max(1.0, 2.5 * d)


def line_width(d):
    """칸 구분선 두께 — drawable 1.2dp 와 같게. 0px 로 뭉개지지 않도록 최소 1px 보장."""
    return max(1.0, 1.2 * d)

# 일정 줄 파스텔 필 색 — res/values/colors.xml 의 widget_pill_* 와 같은 값 (일반 / 루틴)
PILL_KEVIN = (0xD2, 0xF2, 0xE2, 255)
PILL_HEECHAN = (0xD3, 0xE2, 0xFC, 255)
PILL_BOTH = (0xFB, 0xD5, 0xE4, 255)
PILL_KEVIN_ROUTINE = (0xE7, 0xF7, 0xC3, 255)
PILL_HEECHAN_ROUTINE = (0xBF, 0xEE, 0xF7, 255)
PILL_BOTH_ROUTINE = (0xFB, 0xD2, 0xCD, 255)
PILL_ANNIV = (0xFE, 0xF3, 0xC7, 255)
PILL_DONE = (0xF1, 0xF2, 0xF4, 255)

WEEK_MON = ["월", "화", "수", "목", "금", "토", "일"]
WEEK_SUN = ["일", "월", "화", "수", "목", "금", "토"]

_fonts = {}


def font(px, bold=False):
    key = (int(round(px)), bold)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONT, key[0])
    return _fonts[key]


def line_px(sp, sd, bold=False):
    asc, desc = font(sp * sd, bold).getmetrics()
    return asc + desc


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


# ── WidgetSizes.kt 와 같은 계산 ─────────────────────────────────────────────
def metrics(width_dp, height_dp, rows, density, has_hint=False):
    sd = density
    width_px = width_dp * density
    height_px = height_dp * density
    cell_w_dp = (width_dp - 20) / 7
    title_sp = clamp(cell_w_dp * 0.40, 12, 16.5)
    week_sp = clamp(cell_w_dp * 0.26, 9, 11.5)
    dday_sp = clamp(cell_w_dp * 0.24, 8.5, 10.5)
    hint_sp = dday_sp

    header_px = max(18 * density, line_px(title_sp, sd, True))
    rule_px = max(1.0, 2.5 * density)
    week_px = line_px(week_sp, sd)
    hint_px = (line_px(hint_sp, sd) + 2 * density) if has_hint else 0
    grid_top = (8 * density + header_px + 3 * density + rule_px +
                4 * density + week_px + 3 * density)
    grid_h = max(40 * density, height_px - grid_top - 6 * density - hint_px)
    cell_w_px = (width_px - 20 * density) / 7
    cell_h_px = grid_h / rows
    top_pad = 2 * density

    min_entry_line = line_px(6.5, sd)
    date_sp = max(9.5, min(15.0, (cell_w_px - 8 * density) / (1.3 * sd)))
    max_entries = 0
    for cand in (date_sp, 13.0, 12.0, 11.0, 9.5):
        d = max(9.5, min(cand, date_sp))
        space = cell_h_px - top_pad - line_px(d, sd)
        fits = 2 if space >= 2 * min_entry_line else (1 if space >= min_entry_line else 0)
        if fits > max_entries or (fits == max_entries and d > date_sp):
            date_sp, max_entries = d, fits
        if max_entries >= 2:
            break

    date_line = line_px(date_sp, sd)
    space = cell_h_px - top_pad - date_line
    by_h = (space / max_entries) / (date_line / date_sp) if max_entries else 0
    by_w = (cell_w_px - 5 * density) / (4.6 * sd)
    entry_sp = clamp(min(by_h, by_w), 6.5, 12.0) if max_entries else 6.5

    return dict(
        rows=rows, title_sp=title_sp, dday_sp=dday_sp, week_sp=week_sp, hint_sp=hint_sp,
        date_sp=date_sp, entry_sp=entry_sp, max_entries=max_entries,
        cell_w_px=cell_w_px, cell_h_px=cell_h_px,
        date_line=date_line, entry_line=line_px(entry_sp, sd), top_pad=top_pad,
        grid_top=grid_top, grid_h=grid_h, width_px=width_px, height_px=height_px,
        density=density,
    )


def char_units(cp):
    if cp >= 0x1F000:
        return 1.6
    if (0x1100 <= cp <= 0x115F or 0x2E80 <= cp <= 0xA4CF or 0xAC00 <= cp <= 0xD7A3
            or 0xF900 <= cp <= 0xFAFF):
        return 1.0
    if cp == 0x20:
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
    if " " in s and len(s) - s.rindex(" ") - 1 == 1:
        s = s[: s.rindex(" ")]
    while s and (s[-1].isspace() or s[-1] in "·ㆍ,.-–—/&*+~!?:;"):
        s = s[:-1]
    return s


def month_cells(payload, year, month, sun_first, rows, max_entries, today):
    days = payload.get("days", {})
    holidays = payload.get("holidays", {})
    first_dow = calendar.weekday(year, month, 1)          # 월=0 … 일=6
    offset = (first_dow + 1) % 7 if sun_first else first_dow
    dim = calendar.monthrange(year, month)[1]
    cells = []
    for index in range(rows * 7):
        day = index - offset + 1
        if day < 1 or day > dim:
            cells.append(None)
            continue
        iso = "%04d-%02d-%02d" % (year, month, day)
        dow = (calendar.weekday(year, month, day) + 1) % 7   # 일=0 … 토=6
        holiday = iso in holidays
        kind = "sun" if (holiday or dow == 0) else ("sat" if dow == 6 else "weekday")
        entries = []
        for item in days.get(iso, [])[:max_entries]:
            who = item.get("w", "both")
            owner = "anniv" if item.get("v") else ("kevin" if who == "kevin" else ("heechan" if who == "heechan" else "both"))
            entries.append(dict(title=short_title(item.get("t", "")), owner=owner,
                                done=item.get("d") == 1, routine=item.get("r") == 1))
        cells.append(dict(day=day, kind=kind, today=(iso == today), entries=entries))
    return cells


OWNER_PILL = dict(kevin=PILL_KEVIN, heechan=PILL_HEECHAN, both=PILL_BOTH, anniv=PILL_ANNIV)
# 루틴(매주·매달) 필 색 — 본 앱의 data-routine="routine" 색 (v29)
OWNER_PILL_ROUTINE = dict(kevin=PILL_KEVIN_ROUTINE, heechan=PILL_HEECHAN_ROUTINE, both=PILL_BOTH_ROUTINE)


def pill_color(entry):
    """WidgetViews.pillFor 와 같은 순서 — 끝난 일정 > 기념일 > 루틴 색 > 일반 색"""
    if entry["done"]:
        return PILL_DONE
    if entry["owner"] == "anniv":
        return PILL_ANNIV
    if entry.get("routine"):
        return OWNER_PILL_ROUTINE.get(entry["owner"], PILL_BOTH_ROUTINE)
    return OWNER_PILL.get(entry["owner"], PILL_BOTH)


def draw_text(draw, xy, text, f, color, anchor="la", bold=False):
    draw.text(xy, text, font=f, fill=color, anchor=anchor,
              stroke_width=1 if bold else 0, stroke_fill=color)


def render(payload, width_dp, height_dp, today, density=3.0, bg=(255, 255, 255, 0),
           theme="black"):
    t = THEMES[theme]
    year, month = int(today[:4]), int(today[5:7])
    sun_first = payload.get("weekStart") == "sun"
    first_dow = calendar.weekday(year, month, 1)
    offset = (first_dow + 1) % 7 if sun_first else first_dow
    dim = calendar.monthrange(year, month)[1]
    rows = clamp(-(-(offset + dim) // 7), 4, 6)
    m = metrics(width_dp, height_dp, rows, density)
    d = density

    img = Image.new("RGBA", (int(round(m["width_px"])), int(round(m["height_px"]))), bg)
    draw = ImageDraw.Draw(img)

    pad_h = 10 * d
    pad_top = 8 * d
    # 머리글
    title_font = font(m["title_sp"] * d, bold=True)
    asc, desc = title_font.getmetrics()
    header_h = max(18 * d, asc + desc)
    title_box = pad_top + (header_h - (asc + desc)) / 2
    draw_text(draw, (pad_h, title_box), "%d년 %d월" % (year, month), title_font, t["title"], bold=True)
    dday = payload.get("dday", "")
    if dday:
        dday = "".join(ch for ch in dday if ord(ch) < 0x1F000).strip()
        f = font(m["dday_sp"] * d)
        asc2, desc2 = f.getmetrics()
        draw_text(draw, (m["width_px"] - pad_h, pad_top + (header_h - (asc2 + desc2)) / 2),
                  dday, f, t["dday"], anchor="ra")
        # 이모지 자리에 작은 노란 하트
        hx = m["width_px"] - pad_h - draw.textlength(dday, font=f) - 10 * d
        hy = pad_top + header_h / 2
        r = 4.2 * d
        draw.ellipse([hx - r, hy - r * 0.9, hx, hy + r * 0.2], fill=(0xF5, 0xC2, 0x11, 255))
        draw.ellipse([hx, hy - r * 0.9, hx + r, hy + r * 0.2], fill=(0xF5, 0xC2, 0x11, 255))
        draw.polygon([(hx - r, hy - r * 0.1), (hx + r, hy - r * 0.1), (hx, hy + r)], fill=(0xF5, 0xC2, 0x11, 255))

    # 가로선 — v32: 2.5dp (칸 구분선 1.2dp 보다 뚜렷하게)
    y_rule = pad_top + header_h + 3 * d
    rule_h = rule_width(d)
    draw.rectangle([pad_h, y_rule, m["width_px"] - pad_h, y_rule + rule_h], fill=t["rule"])

    # 요일
    week_font = font(m["week_sp"] * d)
    wa, wd_ = week_font.getmetrics()
    y_week = y_rule + rule_h + 4 * d
    names = WEEK_SUN if sun_first else WEEK_MON
    cell_w = m["cell_w_px"]
    for i, name in enumerate(names):
        color = t["sat"] if name == "토" else (t["sun"] if name == "일" else t["weekday"])
        cx = pad_h + cell_w * (i + 0.5)
        draw_text(draw, (cx, y_week + (wa + wd_ - (wa + wd_)) / 2), name, week_font, color, anchor="ma")

    # 달력 칸 — 실제 TextView 처럼 칸 밖으로 넘치지 않게 칸마다 잘라 그립니다
    cells = month_cells(payload, year, month, sun_first, rows, m["max_entries"], today)
    grid_top = m["grid_top"]
    cell_w_i = int(round(cell_w))
    cell_h_i = int(round(m["cell_h_px"]))
    for index, cell in enumerate(cells):
        r, c = divmod(index, 7)
        left = pad_h + cell_w * c
        top = grid_top + m["cell_h_px"] * r
        # 칸 선 — 위(가로선)는 모든 칸, 왼쪽(세로선)은 1~6열만.
        # 0열 왼쪽은 달력 바깥이라 긋지 않습니다 (v29, 오른쪽 끝과 대칭).
        lw = line_width(d)
        if c > 0:
            draw.rectangle([left, top, left + lw, top + m["cell_h_px"]], fill=t["line"])
        draw.rectangle([left, top, left + cell_w, top + lw], fill=t["line"])
        if cell is None:
            continue
        tile = Image.new("RGBA", (cell_w_i, cell_h_i), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        date_font = font(m["date_sp"] * d, bold=cell["today"])
        da, dd = date_font.getmetrics()
        cx = cell_w_i / 2
        if cell["today"]:
            text_w = td.textlength(str(cell["day"]), font=date_font)
            pill_h = da + dd
            pill_w = text_w + 8 * d
            td.rounded_rectangle(
                [cx - pill_w / 2, m["top_pad"], cx + pill_w / 2, m["top_pad"] + pill_h],
                radius=pill_h / 2, fill=t["today_bg"])
            draw_text(td, (cx, m["top_pad"]), str(cell["day"]), date_font, t["today_text"],
                      anchor="ma", bold=True)
        else:
            color = (t["sun"] if cell["kind"] == "sun"
                     else (t["sat"] if cell["kind"] == "sat" else t["date"]))
            draw_text(td, (cx, m["top_pad"]), str(cell["day"]), date_font, color, anchor="ma")

        entry_font = font(m["entry_sp"] * d)
        ea, ed = entry_font.getmetrics()
        y = m["top_pad"] + m["date_line"]
        for entry in cell["entries"]:
            # 본 앱처럼 글자에 맞춰 줄어드는 파스텔 필 — 칸 가운데에 놓고 글씨도 가운데
            done = entry["done"]
            fill = pill_color(entry)
            ink = INK_4 if done else INK
            text_w = td.textlength(entry["title"], font=entry_font)
            pill_w = min(cell_w_i - 2 * d, text_w + 6 * d)
            pill_h = (ea + ed) - 2 * d
            px0 = (cell_w_i - pill_w) / 2
            td.rounded_rectangle([px0, y + 1 * d, px0 + pill_w, y + 1 * d + pill_h],
                                 radius=min(5 * d, pill_h / 2), fill=fill)
            draw_text(td, (cell_w_i / 2, y + (ea + ed) / 2), entry["title"], entry_font, ink,
                      anchor="mm")
            y += m["entry_line"]
        img.alpha_composite(tile, (int(round(left)), int(round(top))))

    if not payload.get("days"):
        f = font(m["hint_sp"] * d)
        draw_text(draw, (m["width_px"] / 2, m["height_px"] - 6 * d), "앱을 열어 일정을 불러오세요", f, t["hint"], anchor="md")
    return img, m


def checkerboard(size, a=(252, 249, 240, 255), b=(240, 236, 226, 255), step=24):
    img = Image.new("RGBA", size, a)
    d = ImageDraw.Draw(img)
    for y in range(0, size[1], step):
        for x in range(0, size[0], step):
            if (x // step + y // step) % 2:
                d.rectangle([x, y, x + step - 1, y + step - 1], fill=b)
    return img


def wallpaper(size, dark=False):
    """미리보기용 배경화면 느낌 — 위에서 아래로 부드러운 그라데이션."""
    top, bottom = ((22, 24, 32), (54, 60, 78)) if dark else ((248, 250, 253), (219, 229, 240))
    img = Image.new("RGBA", size)
    draw = ImageDraw.Draw(img)
    h = max(1, size[1] - 1)
    for y in range(size[1]):
        k = y / h
        color = tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3)) + (255,)
        draw.line([(0, y), (size[0], y)], fill=color)
    return img


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "tmp/widget-preview")
    os.makedirs(out_dir, exist_ok=True)
    payload = json.load(open(PAYLOAD))
    # 미리보기는 실제 화면과 같게 — 오늘 2026-12-04, 디데이는 지금 쓰는 값(💛 D+264)
    payload = dict(payload, today="2026-12-04", dday="\U0001F49B D+264")
    today = payload["today"]

    shots = [
        ("4x4-330", 330, 344),
        ("4x4-380", 380, 396),
        ("6rows", 330, 344),
    ]
    made = {}
    for theme in ("black", "white"):
        for name, w, h in shots:
            data = dict(payload, today="2026-08-12") if name == "6rows" else payload
            img, m = render(data, w, h, data["today"], density=3.0, theme=theme)
            made[(theme, name)] = (img, m)
            print("%-6s %-8s %dx%dpx rows=%d date=%.1fsp entry=%.1fsp maxEntries=%d cell=%.1fx%.1fpx" % (
                theme, name, img.width, img.height, m["rows"], m["date_sp"], m["entry_sp"],
                m["max_entries"], m["cell_w_px"], m["cell_h_px"]))

    # 미리보기 — 테마에 맞는 배경 위에 올린 카드 (밝은/어두운 배경화면에서 어떻게 보이는지)
    for theme in ("black", "white"):
        img = made[(theme, "4x4-330")][0]
        card = wallpaper((img.width + 60, img.height + 60), dark=(theme == "white"))
        card.alpha_composite(img, (30, 30))
        card.save(os.path.join(out_dir, "widget-%s-wallpaper.png" % theme))
        canvas = checkerboard((img.width + 40, img.height + 40))
        canvas.alpha_composite(img, (20, 20))
        canvas.save(os.path.join(out_dir, "widget-%s-4x4.png" % theme))

    # 위젯 고르기 썸네일 (res/drawable-nodpi/widget_preview_{black,white}.png) — 2배로 그려 담습니다
    for theme, tile_bg in (("black", (247, 245, 240, 255)), ("white", (26, 28, 35, 255))):
        preview, _ = render(payload, 330, 344, today, density=2.0, bg=tile_bg, theme=theme)
        target = os.path.join(ROOT, "android/app/src/main/res/drawable-nodpi/widget_preview_%s.png" % theme)
        preview.save(target)
        print("picker preview (%s):" % theme, target, preview.size)

    print("out:", out_dir)


if __name__ == "__main__":
    main()
