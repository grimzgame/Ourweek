#!/usr/bin/env python3
"""새 앱 아이콘(구름 + 하트)에서 안드로이드 아이콘 세트를 만듭니다.

원본 `downloads/ourweek-icon-final.png` 은 둥근 사각형 하늘색 배경에 연한 회색
귀퉁이가 붙어 있습니다. 그 회색이 아이콘에 섞이지 않도록:

  ① 배경 — 회색 귀퉁이를 원본의 하늘색 그라데이션으로 채운 **꽉 찬 사각형/원**
     (`mipmap-*/ic_launcher.png`, `ic_launcher_round.png`)과
     적응형 아이콘 배경 drawable(`drawable/ic_launcher_background.xml`, 그라데이션)
  ② 전경 — 회색·하늘색을 지우고 **구름·눈·하트만** 남긴 투명 PNG
     (`drawable-xxxhdpi/ic_launcher_foreground.png`, 108dp 중앙 72dp 안전 영역에 배치)

    python3 tools/make_icon.py [OUT_PREVIEW]

빌드에 들어가는 리소스는 `android/app/src/main/res/` 에 바로 씁니다.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get("OURWEEK_ICON", os.path.join(ROOT, "..", "downloads", "ourweek-icon-final.png"))
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")

LEGACY = {  # mipmap 폴더: (ic_launcher, ic_launcher_round) 픽셀 크기
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}

ADAPTIVE_PX = 432          # 108dp @ xxxhdpi
SAFE_PX = 288              # 72dp 안전 영역


def load():
    return np.array(Image.open(SRC).convert("RGB")).astype(np.float32)


def corner_mask(a):
    """이미지 가장자리에서 이어진 연한 회색(원본의 둥근 사각형 바깥)만 골라냅니다."""
    h, w, _ = a.shape
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    mean = a.mean(axis=2)
    gray = (mx - mn < 18) & (mean > 195) & (mean < 252)

    # 가장자리에서 번져 나가는 flood fill (BFS)
    from collections import deque

    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if gray[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if gray[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and gray[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    return seen


def gradient_model(a, mask_bg):
    """하늘색 배경 그라데이션(세로 방향)을 줄마다 재서 1차 함수로 적합합니다.

    구름(흰색)·눈(검정)·회색 귀퉁이와 그 가장자리의 섞인 색은 빼고,
    "진한 파랑" 픽셀만 써서 원본과 같은 채도(#0EB1FE → #55CBFC)를 지킵니다.
    """
    h, w, _ = a.shape
    blue = (~mask_bg) & ((a[:, :, 2] - a[:, :, 0]) > 80) & (a[:, :, 2] > 200)
    ys = []
    cols = [[], [], []]
    for y in range(h):
        row = blue[y]
        if row.sum() < w * 0.05:
            continue
        ys.append(y)
        for c in range(3):
            cols[c].append(np.median(a[y, row, c]))
    ys = np.array(ys, dtype=np.float32)
    model = np.zeros_like(a)
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    for c in range(3):
        coef = np.polyfit(ys, np.array(cols[c], dtype=np.float32), 1)
        model[:, :, c] = coef[0] * gy + coef[1]
    return np.clip(model, 0, 255)


def square_icon(a, bg_mask, model):
    """회색 귀퉁이를 그라데이션으로 채운 꽉 찬 사각형."""
    out = a.copy()
    out[bg_mask] = model[bg_mask]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")


def round_icon(square):
    """꽉 찬 사각형을 원으로 (가장자리 안티앨리어싱)."""
    n = square.size[0]
    big = 4
    mask = Image.new("L", (n * big, n * big), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, n * big - 1, n * big - 1), fill=255)
    mask = mask.resize((n, n), Image.LANCZOS)
    out = square.convert("RGBA")
    out.putalpha(mask)
    return out


def foreground(a, bg_mask, model):
    """구름·눈·하트만 남긴 투명 PNG (배경색과의 차이로 알파를 뽑습니다)."""
    diff = np.abs(a - model).max(axis=2)
    alpha = np.clip((diff - 6.0) / 18.0, 0.0, 1.0)
    alpha[bg_mask] = 0.0
    # 아주 옅게 남은 얼룩(JPEG 잡티)은 지웁니다
    alpha[alpha < 0.22] = 0.0
    al = alpha[:, :, None]
    with np.errstate(invalid="ignore", divide="ignore"):
        color = np.where(al > 0.02, (a - (1 - al) * model) / np.maximum(al, 1e-3), 0)
    color = np.clip(color, 0, 255)
    rgba = np.dstack([color, alpha * 255.0])
    return Image.fromarray(rgba.astype(np.uint8), "RGBA")


def adaptive_foreground(fg_img):
    """108dp 캔버스 가운데 72dp(안전 영역)에 전경을 배치."""
    bbox = fg_img.split()[3].getbbox()
    fg = fg_img.crop(bbox)
    # 안전 영역 안에서 조금 여유를 두고 (가로 100%, 세로 100%) 맞춥니다
    inner = int(SAFE_PX * 0.92)   # 안전 영역 안에서 살짝 여유 (원형 마스크에서도 잘리지 않게)
    scale = min(inner / fg.width, inner / fg.height)
    fg = fg.resize((max(1, int(fg.width * scale)), max(1, int(fg.height * scale))), Image.NEAREST)
    canvas = Image.new("RGBA", (ADAPTIVE_PX, ADAPTIVE_PX), (0, 0, 0, 0))
    canvas.paste(fg, ((ADAPTIVE_PX - fg.width) // 2, (ADAPTIVE_PX - fg.height) // 2), fg)
    return canvas


def gradient_colors(model):
    """배경 XML 에 쓸 위·아래 색 (그라데이션 모델에서 뽑습니다)."""
    h = model.shape[0]
    w = model.shape[1]
    top = model[max(0, int(h * 0.04)), w // 2]
    bottom = model[min(h - 1, int(h * 0.96)), w // 2]
    return tuple(int(round(v)) for v in top), tuple(int(round(v)) for v in bottom)


def main():
    preview_path = sys.argv[1] if len(sys.argv) > 1 else None
    a = load()
    bg_mask = corner_mask(a)
    model = gradient_model(a, bg_mask)
    top, bottom = gradient_colors(model)
    square = square_icon(a, bg_mask, model)
    fg = foreground(a, bg_mask, model)
    adaptive = adaptive_foreground(fg)
    print("background gradient: #%02X%02X%02X -> #%02X%02X%02X" % (top + bottom))

    # ① 적응형 전경 (108dp = 432px @xxxhdpi)
    out_dir = os.path.join(RES, "drawable-xxxhdpi")
    os.makedirs(out_dir, exist_ok=True)
    adaptive.save(os.path.join(out_dir, "ic_launcher_foreground.png"))

    # ①-2 테마 아이콘(단색) — 구름·하트 모양만 남기고 눈은 뚫어 둡니다
    mono = adaptive.copy()
    m = np.array(mono)
    dark = (m[:, :, 0] < 90) & (m[:, :, 1] < 90) & (m[:, :, 2] < 90) & (m[:, :, 3] > 0)
    m[dark, 3] = 0
    m[:, :, 0] = 255
    m[:, :, 1] = 255
    m[:, :, 2] = 255
    Image.fromarray(m, "RGBA").save(os.path.join(out_dir, "ic_launcher_monochrome.png"))

    # ② 레거시 아이콘 (사각형 · 원)
    for folder, size in LEGACY.items():
        d = os.path.join(RES, "mipmap-" + folder)
        os.makedirs(d, exist_ok=True)
        square.resize((size, size), Image.NEAREST).save(os.path.join(d, "ic_launcher.png"))
        round_icon(square).resize((size, size), Image.LANCZOS).save(
            os.path.join(d, "ic_launcher_round.png")
        )

    # ③ 적응형 배경 drawable (단색 아이콘이면 solid, 그라데이션이면 gradient)
    solid = max(abs(top[i] - bottom[i]) for i in range(3)) <= 6
    with open(os.path.join(RES, "drawable/ic_launcher_background.xml"), "w") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            "<!-- 새 아이콘(downloads/ourweek-icon-final.png)의 배경색.\n"
            "     아이콘 뒤를 이 색으로 꽉 채웁니다 (원본에 회색 여백이 있어도 섞이지 않습니다). -->\n"
            '<shape xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:shape="rectangle">\n'
        )
        if solid:
            f.write('    <solid android:color="#FF%02X%02X%02X" />\n' % top)
        else:
            f.write(
                '    <gradient\n'
                '        android:angle="270"\n'
                '        android:endColor="#FF%02X%02X%02X"\n'
                '        android:startColor="#FF%02X%02X%02X"\n'
                '        android:type="linear" />\n' % (bottom + top)
            )
        f.write("</shape>\n")

    # ④ 미리보기 (원 · 둥근 사각형 · 사각형 · 작은 크기)
    if preview_path:
        preview(square, adaptive, top, bottom, preview_path)
        print("preview:", preview_path)


def preview(square, adaptive, top, bottom, path):
    W, H = 1080, 420
    canvas = Image.new("RGB", (W, H), (245, 245, 243))
    draw = ImageDraw.Draw(canvas)
    draw.text((40, 24), "Ourweek v27 app icon - adaptive (circle / squircle) and legacy", fill=(60, 60, 60))

    # 적응형 아이콘을 실제 마스크 모양으로
    size = 220
    bg = Image.new("RGB", (size, size), "#E9E9E9")
    grad = Image.new("RGB", (size, size))
    gd = ImageDraw.Draw(grad)
    for y in range(size):
        t = y / (size - 1)
        gd.line([(0, y), (size, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    # 108dp 캔버스 중 보이는 72dp 를 잘라 씀
    view = adaptive.resize((size, size), Image.LANCZOS)
    composed = grad.copy()
    composed.paste(view, (0, 0), view)

    def masked(img, kind, px):
        big = 8
        m = Image.new("L", (px / 72 * 108 * big, px / 72 * 108 * big), 0)
        # 108dp 전체를 그린 뒤 보이는 72dp 로 자릅니다
        return img

    # 72dp 창: 432px 전경 중 중앙 288px 만 보이고, 배경은 그라데이션
    crop_box = ((ADAPTIVE_PX - SAFE_PX) // 2, (ADAPTIVE_PX - SAFE_PX) // 2,
                (ADAPTIVE_PX + SAFE_PX) // 2, (ADAPTIVE_PX + SAFE_PX) // 2)
    view72 = adaptive.crop(crop_box)
    shown = grad.copy()
    shown.paste(view72.resize((size, size), Image.LANCZOS), (0, 0), view72.resize((size, size), Image.LANCZOS))

    def apply_mask(img, shape):
        s = img.size[0]
        big = 8
        m = Image.new("L", (s * big, s * big), 0)
        d = ImageDraw.Draw(m)
        if shape == "circle":
            d.ellipse((0, 0, s * big - 1, s * big - 1), fill=255)
        else:
            r = int(s * big * 0.22)
            d.rounded_rectangle((0, 0, s * big - 1, s * big - 1), radius=r, fill=255)
        m = m.resize((s, s), Image.LANCZOS)
        out = img.convert("RGBA")
        out.putalpha(m)
        return out

    items = [
        (apply_mask(shown, "circle"), "adaptive - circle mask"),
        (apply_mask(shown, "squircle"), "adaptive - rounded mask"),
        (square.resize((size, size), Image.LANCZOS), "legacy square"),
        (round_icon(square).resize((size, size), Image.LANCZOS), "legacy round"),
    ]
    x = 40
    for img, label in items:
        canvas.paste(img, (x, 90), img if img.mode == "RGBA" else None)
        draw.text((x, 90 + size + 10), label, fill=(70, 70, 70))
        x += size + 30

    # 작은 크기(실제 홈 화면 크기감) 확인
    small = square.resize((48, 48), Image.LANCZOS)
    canvas.paste(small, (40, 90 + size + 40))
    draw.text((100, 90 + size + 52), "48px (mdpi)", fill=(70, 70, 70))
    canvas.save(path)


if __name__ == "__main__":
    main()
