#!/usr/bin/env python3
"""우리의 주간 앱 아이콘 — 픽셀 토끼(13×13)를 안드로이드 아이콘 세트로 만듭니다.

확정된 원본 `downloads/ourweek-icon-final.png`(1024×1024)은 색이 딱 세 가지입니다.
  · 배경  #144CEB (진한 파랑)
  · 토끼  #FFFFFF → v28부터 **완전한 순백**(v27은 미색 #F2F1ED 였습니다)
  · 눈·코 #121620 (진한 검정)
원본에서 토끼 그림은 13×13 격자, 한 칸 44px 로 놓여 있습니다(226~797px). 그래서 이 스크립트는
원본을 늘리고 줄이는 대신 **격자 자체를 들고 있다가** 필요한 크기에 1:1 픽셀로 다시 그립니다.
(늘리고 줄이면 칸 폭이 19.9px·20.3px 처럼 어긋나 픽셀 경계가 흐트러집니다.)

크기 (v28 — 사용자 요청):
  · 토끼는 108dp 적응형 캔버스의 **42.1%**(182px @xxxhdpi) — v27(61%)의 약 68% 수준.
    런처가 실제로 보여 주는 72dp(288px) 안에서 63% 라, 스쿼클 네 귀퉁이에 파란 여백이 넉넉합니다.
  · 432px 캔버스에서 한 칸 = **14px**(13×14=182px) 로 딱 떨어져 픽셀 경계가 1:1 입니다.

    python3 tools/make_icon.py [OUT_PREVIEW]

빌드에 들어가는 리소스는 `android/app/src/main/res/` 에 바로 씁니다.
"""
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")

BG = (0x14, 0x4C, 0xEB, 255)      # 진한 파랑 #144CEB
WHITE = (0xFF, 0xFF, 0xFF, 255)   # 순백 #FFFFFF
INK = (0x12, 0x16, 0x20, 255)     # 눈·코 #121620

LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE_PX = 432                 # 108dp @ xxxhdpi
MODULE_PX = 14                    # 432px 캔버스에서 픽셀 한 칸 (13×14 = 182px = 42.1%)

# 보이는 영역(72dp=288px) 안에서 토끼가 차지하는 비율 — 레거시 아이콘(마스크 없이 꽉 찬 사각형)
# 도 적응형과 같은 비율로 보이도록 이 값을 씁니다.
VISIBLE_RATIO = (13 * MODULE_PX) / (ADAPTIVE_PX * 72 / 108)   # 182/288 = 0.632

# 13×13 픽셀 토끼 — '.' 배경 / 'W' 토끼 / 'K' 눈·코
RABBIT = [
    "...WW...WW...",
    "..WWWW.WWWW..",
    "..WWWW.WWWW..",
    "..WWWW.WWWW..",
    "..WWWW.WWWW..",
    "..WWWW.WWWW..",
    "..WWWWWWWWW..",
    ".WWWWWWWWWWW.",
    "WWWWKWWWKWWWW",
    "WWWWKWWWKWWWW",
    "WWWWWWKWWWWWW",
    ".WWWWWWWWWWW.",
    "..WWWWWWWWW..",
]


def draw_rabbit(size, ratio, colors=(WHITE, INK), holes=False):
    """[size]×[size] 캔버스 가운데에 세로·가로 [ratio] 만큼의 토끼를 그립니다.

    한 칸 폭은 나눗셈 결과(소수)를 그대로 쓰되, 칸마다 경계를 반올림해 **안티앨리어싱 없이**
    각진 픽셀을 유지합니다 (NEAREST 로 늘린 것과 같은 결과).
    """
    body = colors[0]
    dark = colors[1]
    grid = len(RABBIT)
    cell = size * ratio / grid
    left = (size - cell * grid) / 2
    top = (size - cell * grid) / 2
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    for row in range(grid):
        y0 = int(round(top + cell * row))
        y1 = int(round(top + cell * (row + 1)))
        for col in range(grid):
            ch = RABBIT[row][col]
            if ch == ".":
                continue
            x0 = int(round(left + cell * col))
            x1 = int(round(left + cell * (col + 1)))
            if ch == "W":
                draw.rectangle([x0, y0, x1 - 1, y1 - 1], fill=body)
            else:
                draw.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(0, 0, 0, 0) if holes else dark)
    return img


def adaptive_foreground():
    """108dp 캔버스(432px) — 한 칸 14px 로 딱 떨어지게 그립니다 (1:1 픽셀)."""
    img = Image.new("RGBA", (ADAPTIVE_PX, ADAPTIVE_PX), (0, 0, 0, 0))
    offset = (ADAPTIVE_PX - MODULE_PX * len(RABBIT)) // 2          # 125
    x = draw_rabbit(MODULE_PX * len(RABBIT), 1.0)
    img.paste(x, (offset, offset), x)
    return img


def adaptive_monochrome():
    """테마 아이콘(단색) — 눈·코를 뚫은 흰 실루엣 (런처가 색을 입힙니다)."""
    return draw_rabbit(ADAPTIVE_PX, 13 * MODULE_PX / ADAPTIVE_PX, colors=(WHITE, WHITE), holes=True)


def square_icon(size):
    """레거시 아이콘 — 배경이 끝까지 차는 사각형 (회색 귀퉁이 없음)."""
    img = Image.new("RGBA", (size, size), BG)
    img.alpha_composite(draw_rabbit(size, VISIBLE_RATIO))
    return img


def round_icon(size):
    """레거시 원형 아이콘 — 원 밖은 투명 (가장자리만 부드럽게)."""
    sq = square_icon(size * 4)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = sq.resize((size, size), Image.NEAREST).convert("RGBA")
    out.putalpha(mask)
    return out


def write_resources():
    out_dir = os.path.join(RES, "drawable-xxxhdpi")
    os.makedirs(out_dir, exist_ok=True)
    fg = adaptive_foreground()
    fg.save(os.path.join(out_dir, "ic_launcher_foreground.png"))
    adaptive_monochrome().save(os.path.join(out_dir, "ic_launcher_monochrome.png"))

    for folder, size in LEGACY.items():
        d = os.path.join(RES, "mipmap-" + folder)
        os.makedirs(d, exist_ok=True)
        square_icon(size * 4).resize((size, size), Image.NEAREST).save(
            os.path.join(d, "ic_launcher.png"))
        round_icon(size).save(os.path.join(d, "ic_launcher_round.png"))

    with open(os.path.join(RES, "drawable", "ic_launcher_background.xml"), "w") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            "<!-- 앱 아이콘 배경 — 진한 파랑 #144CEB 단색.\n"
            "     토끼는 drawable-xxxhdpi/ic_launcher_foreground.png (108dp 중 42% 크기). -->\n"
            '<shape xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:shape="rectangle">\n'
            '    <solid android:color="#FF144CEB" />\n'
            "</shape>\n"
        )


def launcher_tile(fg, size, shape="squircle", density=3.0):
    """런처가 보여 주는 모양 그대로 — 배경 + 전경을 합치고 72dp 창만 남겨 마스크를 씌웁니다."""
    big = int(size * 4)
    canvas = Image.new("RGBA", (big, big), BG)
    view = fg.resize((big, big), Image.LANCZOS)
    canvas.alpha_composite(view)
    # 108dp 중 보이는 72dp 만 잘라 냅니다
    cut = int(big * 18 / 108)
    canvas = canvas.crop((cut, cut, big - cut, big - cut))
    canvas = canvas.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    d = ImageDraw.Draw(mask)
    if shape == "circle":
        d.ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * 0.28), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    canvas.putalpha(mask)
    return canvas


def preview(path):
    """런처가 보여 주는 모양 그대로 — 적응형 원·스쿼클, 레거시 사각형, 작은 크기."""
    W, H = 1080, 340
    canvas = Image.new("RGB", (W, H), (245, 245, 243))
    draw = ImageDraw.Draw(canvas)
    draw.text((40, 22), "Ourweek app icon v28 - pixel rabbit", fill=(50, 50, 50))
    draw.text((40, 44), "rabbit 182px of the 432px (108dp) canvas = 42.1%, pure white #FFFFFF",
              fill=(110, 110, 110))

    size = 150
    fg = adaptive_foreground()
    x, y = 40, 90
    for i, shape in enumerate(("circle", "squircle")):
        tile = launcher_tile(fg, size, shape)
        canvas.paste(tile, (x + i * (size + 14), y), tile)

    # 레거시(마스크 없이 꽉 찬 사각형) 와 작은 크기
    sq = square_icon(size)
    canvas.paste(sq, (x + 2 * (size + 14), y), sq)
    small = square_icon(72)
    canvas.paste(small, (x + 3 * (size + 14) + 10, y + (size - 72) // 2), small)
    tiny = square_icon(48)
    canvas.paste(tiny, (x + 3 * (size + 14) + 100, y + (size - 48) // 2), tiny)

    draw.text((40, H - 36), "circle / squircle (adaptive)   |   legacy square   |   72px   |   48px",
              fill=(90, 90, 90))
    canvas.save(path)
    print("preview:", path)


def main():
    preview_path = sys.argv[1] if len(sys.argv) > 1 else None
    write_resources()
    print("adaptive foreground: %dpx, rabbit %dpx (%.1f%% of canvas)"
          % (ADAPTIVE_PX, MODULE_PX * len(RABBIT), 100 * MODULE_PX * len(RABBIT) / ADAPTIVE_PX))
    print("legacy: " + ", ".join("%s %dpx" % (k, v) for k, v in LEGACY.items()))
    if preview_path:
        preview(preview_path)


if __name__ == "__main__":
    main()
