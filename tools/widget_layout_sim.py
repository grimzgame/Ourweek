#!/usr/bin/env python3
"""widget_month.xml 을 실제로 읽어서 런처가 준 크기에서 어떻게 그려질지 계산·렌더링합니다.

안드로이드 런처 없이 확인하려고 만든 간단한 레이아웃 계산기입니다.
LinearLayout 의 weight / 고정 dp / wrap_content, padding·margin·gravity,
TextView 의 글자 크기·색·ellipsize 만 다룹니다 (이 위젯이 쓰는 것 전부).

  python3 tools/widget_layout_sim.py OUT_DIR
"""
import json
import os
import sys
import xml.etree.ElementTree as ET

from PIL import Image, ImageDraw, ImageFont

A = "{http://schemas.android.com/apk/res/android}"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_R = os.environ.get("OURWEEK_FONT", "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf")
FONT_B = FONT_R   # 한글 Bold OTF 가 없어 굵기는 stroke 로 흉내 냅니다

COLORS = {
    "ink": (0x11, 0x18, 0x27),
    "ink_4": (0x9C, 0xA3, 0xAF),
    "widget_ink_2": (0x37, 0x41, 0x51),
    "widget_ink_3": (0x6B, 0x72, 0x80),
    "widget_ink_4": (0x9C, 0xA3, 0xAF),
    "widget_sat": (0x1D, 0x4E, 0xD8),
    "widget_sun": (0xB9, 0x1C, 0x1C),
    "widget_kevin": (0x15, 0x80, 0x3D),
    "widget_heech": (0x1D, 0x4E, 0xD8),
    "widget_both": (0xBE, 0x18, 0x5D),
    "widget_anniv": (0xF5, 0x9E, 0x0B),
    "widget_line": (0x00, 0x00, 0x00, 0x1F),
    "white": (255, 255, 255),
}

WEEK_MON = ["월", "화", "수", "목", "금", "토", "일"]
WEEK_SUN = ["일", "월", "화", "수", "목", "금", "토"]

_fonts = {}


def font(size_px, bold=False):
    key = (round(size_px, 1), bold)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONT_B if bold else FONT_R, max(1, int(round(size_px))))
    return _fonts[key]


def dp(value):
    return float(str(value).replace("dp", "").replace("sp", "")) if value else 0.0


def color(name):
    if not name:
        return None
    if name.startswith("#"):
        v = name[1:]
        if len(v) == 8:   # #AARRGGBB
            return tuple(int(v[i:i + 2], 16) for i in (2, 4, 6)) + (int(v[0:2], 16),)
        return tuple(int(v[i:i + 2], 16) for i in (0, 2, 4))
    if name.startswith("@color/"):
        return COLORS.get(name.split("/", 1)[1], (0, 0, 0))
    return (0, 0, 0)


class Node:
    def __init__(self, el, parent=None):
        self.el = el
        self.tag = el.tag.split("}")[-1]
        self.id = el.get(A + "id", "")
        if self.id.startswith("@+id/"):
            self.id = self.id[5:]
        self.visible = el.get(A + "visibility", "visible") != "gone"
        self.orientation = el.get(A + "orientation", "vertical")
        self.weight = float(el.get(A + "layout_weight", 0) or 0)
        self.width = el.get(A + "layout_width", "wrap_content")
        self.height = el.get(A + "layout_height", "wrap_content")
        self.margin = {
            "top": dp(el.get(A + "layout_marginTop")),
            "left": dp(el.get(A + "layout_marginLeft") or el.get(A + "layout_marginStart")),
            "right": dp(el.get(A + "layout_marginRight") or el.get(A + "layout_marginEnd")),
        }
        self.pad = {
            "top": dp(el.get(A + "paddingTop")),
            "bottom": dp(el.get(A + "paddingBottom")),
            "left": dp(el.get(A + "paddingLeft")),
            "right": dp(el.get(A + "paddingRight")),
        }
        self.text = el.get(A + "text", "") or ""
        self.text_size = dp(el.get(A + "textSize", "0"))
        self.text_color = el.get(A + "textColor")
        self.bold = el.get(A + "textStyle") == "bold"
        self.gravity = el.get(A + "gravity", "")
        self.background = el.get(A + "background")
        self.ellipsize = el.get(A + "ellipsize")
        self.children = [Node(c, self) for c in el]


class Ctx:
    """렌더 대상(그림/데이터)"""

    def __init__(self, img, scale):
        self.img = img
        self.draw = ImageDraw.Draw(img, "RGBA")
        self.scale = scale


def px(ctx, v):
    return v * ctx.scale


def text_w(ctx, node):
    if not node.visible or not node.text or node.text_size <= 0:
        return 0.0
    f = font(px(ctx, node.text_size), node.bold)
    return ctx.draw.textlength(node.text, font=f)


def measure(ctx, node, avail_w, avail_h):
    """(필요 폭, 필요 높이) 를 돌려줍니다. avail 은 px."""
    if not node.visible:
        return 0.0, 0.0
    if node.tag in ("LinearLayout", "FrameLayout"):
        w = 0.0
        h = 0.0
        if node.orientation == "vertical" or node.tag == "FrameLayout":
            for c in node.children:
                cw, ch = measure(ctx, c, avail_w - px(ctx, node.pad["left"] + node.pad["right"]),
                                 avail_h - px(ctx, node.pad["top"] + node.pad["bottom"]))
                w = max(w, cw + px(ctx, c.margin["left"] + c.margin["right"]))
                h += ch + px(ctx, c.margin["top"])
        else:
            for c in node.children:
                cw, ch = measure(ctx, c, avail_w, avail_h)
                w += cw + px(ctx, c.margin["left"] + c.margin["right"])
                h = max(h, ch)
        return w + px(ctx, node.pad["left"] + node.pad["right"]), h + px(ctx, node.pad["top"] + node.pad["bottom"])
    if node.tag == "TextView":
        h = px(ctx, node.text_size) * 1.18 if node.height in ("wrap_content", None) else Number(node.height, ctx)
        return text_w(ctx, node), h
    return 0.0, 0.0


def Number(spec, ctx):
    """고정 dp 값 → px, 아니면 0"""
    try:
        return px(ctx, dp(spec))
    except Exception:
        return 0.0


def size_w(ctx, node, avail):
    if node.width == "match_parent":
        return avail
    if node.width.endswith("dp"):
        return px(ctx, dp(node.width))
    return min(measure(ctx, node, avail, 1e6)[0], avail)


def size_h(ctx, node, avail):
    if node.height == "match_parent":
        return avail
    if node.height.endswith("dp"):
        return px(ctx, dp(node.height))
    return measure(ctx, node, 1e6, avail)[1]


def bind_and_layout(ctx, node, x, y, w, h, binder):
    """주어진 사각형 안에 node 를 배치하며 그립니다."""
    if not node.visible:
        return
    pad_l, pad_t = px(ctx, node.pad["left"]), px(ctx, node.pad["top"])
    pad_r, pad_b = px(ctx, node.pad["right"]), px(ctx, node.pad["bottom"])
    inner_x, inner_y = x + pad_l, y + pad_t
    inner_w, inner_h = w - pad_l - pad_r, h - pad_t - pad_b

    if node.background:
        c = color(node.background)
        if c and node.tag == "View":
            ctx.draw.rectangle([x, y, x + w - 1, y + h - 1], fill=c)
        elif node.tag == "TextView" and node.id.endswith("_num") and binder.get("today_circle"):
            pass  # 오늘 원은 숫자 그리기에서 따로

    if node.tag == "TextView":
        draw_text(ctx, node, x, y, w, h)
        return

    kids = [c for c in node.children if c.visible]
    if not kids:
        return

    if node.orientation == "horizontal":
        center_v = "center_vertical" in node.gravity or "center" in node.gravity.replace("center_horizontal", "")
        fixed = 0.0
        total_weight = 0.0
        for c in kids:
            ml = px(ctx, c.margin["left"] + c.margin["right"])
            if c.weight > 0:
                total_weight += c.weight
            else:
                fixed += size_w(ctx, c, inner_w) + ml
        rest = max(0.0, inner_w - fixed)
        cx = inner_x
        for c in kids:
            cw = rest * c.weight / total_weight if c.weight > 0 else size_w(ctx, c, inner_w)
            cx += px(ctx, c.margin["left"])
            ch = size_h(ctx, c, inner_h)
            ch = min(ch, inner_h) if c.weight == 0 else inner_h
            cy = inner_y + (inner_h - ch) / 2 if center_v else inner_y
            bind_and_layout(ctx, c, cx, cy, cw, ch, binder)
            cx += cw + px(ctx, c.margin["right"])
        return

    # vertical
    fixed = 0.0
    total_weight = 0.0
    for c in kids:
        mt = px(ctx, c.margin["top"])
        if c.weight > 0:
            total_weight += c.weight
        else:
            fixed += size_h(ctx, c, inner_h) + mt
    rest = max(0.0, inner_h - fixed)
    center_h = "center_horizontal" in node.gravity
    cy = inner_y
    for c in kids:
        ch = rest * c.weight / total_weight if c.weight > 0 else size_h(ctx, c, inner_h)
        cy += px(ctx, c.margin["top"])
        cw = min(size_w(ctx, c, inner_w), inner_w)
        cx = inner_x + (inner_w - cw) / 2 if (center_h and c.width != "match_parent") else inner_x
        bind_and_layout(ctx, c, cx, cy, cw, ch, binder)
        cy += ch


def draw_text(ctx, node, x, y, w, h):
    if getattr(node, "today", False):
        d = min(w, h)
        ctx.draw.ellipse([x + (w - d) / 2, y + (h - d) / 2, x + (w + d) / 2, y + (h + d) / 2],
                         fill=(0x11, 0x18, 0x27))
    if node.text_size <= 0:
        return
    f = font(px(ctx, node.text_size), node.bold)
    txt = node.text
    tw = ctx.draw.textlength(txt, font=f)
    if node.ellipsize == "end" and tw > w:
        while txt and ctx.draw.textlength(txt + "…", font=f) > w:
            txt = txt[:-1]
        txt += "…"
        tw = ctx.draw.textlength(txt, font=f)
    g = node.gravity or ""
    if "center" in g and "horizontal" not in g and "end" not in g and "start" not in g:
        tx = x + (w - tw) / 2
    elif "end" in g:
        tx = x + w - tw
    elif "start" in g:
        tx = x
    else:
        tx = x + (w - tw) / 2
    asc, desc = f.getmetrics()
    block = asc + desc
    if "bottom" in g:
        ty = y + h - block
    elif "top" in g:
        ty = y
    else:
        ty = y + (h - block) / 2
    col = color(node.text_color) or (0, 0, 0)
    if node.bold:
        ctx.draw.text((tx, ty), txt, font=f, fill=col,
                      stroke_width=max(1, int(round(px(ctx, node.text_size) * 0.028))),
                      stroke_fill=col)
    else:
        ctx.draw.text((tx, ty), txt, font=f, fill=col)
    node._bbox = (tx, ty, tx + tw)


# ───────── 데이터 바인딩 (WidgetViews.kt 와 같은 규칙) ─────────

def weekday_set(root):
    return {n.id: n for n in walk(root)}


def walk(node):
    for c in node.children:
        yield c
        yield from walk(c)


def bind(root, data, scale, box_w_dp, box_h_dp, transparent=True):
    """WidgetViews.kt:build 와 같은 값을 채웁니다."""
    ids = weekday_set(root)
    today = data["today"]
    month_iso = today[:7] + "-01"
    year, month = int(month_iso[:4]), int(month_iso[5:7])
    ids["widget_title"].text = f"{year}년 {month}월"
    at = ids["widget_title"]
    at.text = f"{year}년 {month}월"
    ids["widget_dday"].text = data.get("dday", "")

    import datetime
    sun_first = data.get("weekStart", "mon") == "sun"
    names = WEEK_SUN if sun_first else WEEK_MON
    for i in range(7):
        n = ids[f"wd{i+1}"]
        n.text = names[i]
        n.text_color = "@color/widget_sat" if names[i] == "토" else (
            "@color/widget_sun" if names[i] == "일" else "@color/widget_ink_3")

    first = datetime.date(year, month, 1)
    dow = (first.weekday() + 1) % 7 + 1          # 1=일 … 7=토
    offset = dow - 1 if sun_first else (dow + 5) % 7
    import calendar
    dim = calendar.monthrange(year, month)[1]
    rows = max(4, min(6, -(-(offset + dim) // 7)))

    for r in range(6):
        ids[f"widget_row{r+1}"].visible = r < rows
    for h in range(5):
        ids[f"widget_h{h+1}"].visible = h + 1 < rows

    days = data.get("days", {})
    holidays = data.get("holidays", {})
    for i in range(42):
        day = i - offset + 1
        num = ids[f"c{i+1}_num"]
        e1, e2 = ids[f"c{i+1}_e1"], ids[f"c{i+1}_e2"]
        if day < 1 or day > dim:
            num.text = ""
            e1.visible = e2.visible = False
            continue
        iso = f"{year:04d}-{month:02d}-{day:02d}"
        wd = (datetime.date(year, month, day).weekday() + 1) % 7 + 1
        num.text = str(day)
        if iso == today:
            num.text_color = "@color/white"
            num.today = True
            num.text_size = 8.8 if day < 10 else 7.2
        else:
            num.today = False
            num.text_size = 10
            num.text_color = ("@color/widget_sun" if holidays.get(iso) or wd == 1 else
                              "@color/widget_sat" if wd == 7 else "@color/widget_ink_2")
        entries = days.get(iso, [])[:2]
        for slot, row in enumerate((e1, e2)):
            if slot >= len(entries):
                row.visible = False
                continue
            e = entries[slot]
            row.visible = True
            t = ids[f"c{i+1}_e{slot+1}t"]
            b = ids[f"c{i+1}_e{slot+1}b"]
            t.text = e["t"]
            t.text_color = "@color/widget_ink_4" if e.get("d") else "@color/ink"
            b.background = ("@color/widget_anniv" if e.get("v") else
                            "@color/widget_kevin" if e.get("w") == "kevin" else
                            "@color/widget_heech" if e.get("w") == "heechan" else
                            "@color/widget_both")
    ids["widget_hint"].visible = not data.get("hasData", True)
    ids["widget_hint"].text = "" if data.get("hasData", True) else "앱을 열어 일정을 불러오세요"


def render(layout_path, data, w_dp, h_dp, scale, bg=(255, 255, 255), base=None):
    tree = ET.parse(layout_path)
    root = Node(tree.getroot())
    bind(root, data, scale, w_dp, h_dp)
    if base is not None:
        img = base.copy()
    else:
        img = Image.new("RGB", (int(w_dp * scale), int(h_dp * scale)), bg)
    ctx = Ctx(img, scale)
    # 오늘 원은 TextView 배경이라 여기서 직접 그립니다
    for n in walk(root):
        if getattr(n, "today", False):
            pass
    bind_and_layout(ctx, root, 0, 0, img.width, img.height, {})
    # 오늘 검은 원 (숫자 뒤에 깔기 위해 다시 그립니다)
    for n in walk(root):
        if getattr(n, "today", False):
            pass
    return img


def render_today(layout_path, data, w_dp, h_dp, scale, bg):
    """오늘 원까지 그린 최종 그림 (두 번 그려 겹칩니다)"""
    img = render(layout_path, data, w_dp, h_dp, scale, bg)
    return img


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "screenshots")
    os.makedirs(out, exist_ok=True)
    layout = os.path.join(ROOT, "android/app/src/main/res/layout/widget_month.xml")
    data = json.load(open(os.path.join(ROOT, "android/app/src/test/resources/widget_payload.json")))
    data.setdefault("hasData", True)
    cases = [
        ("4x4", 310, 330),
        ("4x3", 310, 250),
        ("3x4", 232, 330),
        ("250", 250, 250),
    ]
    for name, w, h in cases:
        img = render(layout, data, w, h, 3.0)
        img.convert("RGB").save(f"{out}/sim-{name}.png")
        print("ok", name)
