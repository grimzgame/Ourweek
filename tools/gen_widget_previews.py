#!/usr/bin/env python3
"""위젯 미리보기·검증 이미지를 만듭니다 (widget_month.xml 시뮬레이션)."""
import json
import os
import sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import widget_layout_sim as W

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAYOUT = os.path.join(ROOT, "android/app/src/main/res/layout/widget_month.xml")
DATA = json.load(open(os.path.join(ROOT, "android/app/src/test/resources/widget_payload.json")))
DATA.setdefault("hasData", True)
SHOT = os.environ.get("OURWEEK_WALLPAPER", "")  # 없으면 흰 배경으로만 렌더
OUT = os.path.join(ROOT, "screenshots")


def wallpaper(w, h):
    """사용자 홈 화면 배경(스크린샷 아래쪽 크림색)을 잘라 배경으로 씁니다."""
    im = Image.open(SHOT).convert("RGB")
    crop = im.crop((0, 1090, im.width, 1450)).resize((w, h), Image.LANCZOS)
    return crop


def main():
    # 1) 크기별 검증 (흰 배경)
    for name, w_dp, h_dp in [("4x4", 310, 330), ("4x3", 310, 250), ("3x4", 232, 330), ("250", 250, 250)]:
        img = W.render(LAYOUT, DATA, w_dp, h_dp, 3.0)
        img.save(f"{OUT}/sim-{name}.png")

    # 2) 투명 배경 확인 — 홈 화면 배경 위에 그대로 얹기
    img = W.render(LAYOUT, DATA, 310, 330, 3.0, base=wallpaper(930, 990))
    img.save(f"{OUT}/wallpaper-4x4.jpg", quality=92)

    # 3) 위젯 고르기 미리보기 + 저장소 스크린샷
    picker = W.render(LAYOUT, DATA, 310, 330, 2.0, bg=(252, 250, 243))
    picker.save("/workspace/couple-planner/android/app/src/main/res/drawable-nodpi/widget_preview.png")
    picker.save("/workspace/couple-planner/screenshots/android-widget-4x4.png")

    # 4) 홈 화면 목업 (투명 배경이 어떻게 보이는지)
    W4, H4 = 900, 1180
    bg = wallpaper(W4, H4)
    bg = bg.filter(__import__("PIL.ImageFilter", fromlist=["ImageFilter"]).GaussianBlur(6))
    dr = ImageDraw.Draw(bg)
    dr.text((40, 40), "홈 화면에 놓았을 때 (배경 투명)", font=W.font(22), fill=(0x6B, 0x72, 0x80))
    card = W.render(LAYOUT, DATA, 310, 330, 2.0, base=bg.crop((60, 90, 60 + 620, 90 + 660)))
    shadow = Image.new("RGBA", (640, 680), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([0, 0, 639, 679], radius=30, fill=(0, 0, 0, 20))
    bg.paste(shadow, (50, 80), shadow)
    bg.paste(card, (60, 90))
    bg.save("/workspace/couple-planner/screenshots/android-widget-preview.png")
    print("previews ok")


if __name__ == "__main__":
    main()
