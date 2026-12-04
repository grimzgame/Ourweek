#!/usr/bin/env python3
"""Ourweek v28 스크린샷 — 모바일 390px 앨범 달력 / 사진 없는 월간.

    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/shots_v28.py

결과:
    downloads/ourweek-album-calendar-v28.png
    downloads/ourweek-month-clean-v28.png
"""
import base64
import io
import json
import os
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_album_calendar_v28 import serve, open_page, TASKS  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "..", "downloads")
OUT = os.path.abspath(OUT)


def scene(top, bottom, sun, hill):
    im = Image.new("RGB", (720, 720), top)
    d = ImageDraw.Draw(im)
    for y in range(720):
        k = y / 719
        c = tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3))
        d.line([(0, y), (720, y)], fill=c)
    d.ellipse([470, 96, 610, 236], fill=sun)
    d.ellipse([-140, 470, 520, 900], fill=hill)
    d.ellipse([300, 540, 1000, 980], fill=tuple(min(255, c + 12) for c in hill))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=86)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


SCENES = [
    scene((238, 206, 196), (252, 238, 222), (255, 246, 214), (206, 190, 176)),
    scene((196, 214, 228), (246, 248, 250), (255, 250, 232), (176, 196, 212)),
    scene((214, 224, 200), (250, 246, 232), (255, 244, 206), (186, 202, 172)),
    scene((228, 200, 210), (250, 240, 242), (255, 248, 226), (198, 174, 186)),
]


def seed_photos():
    photos = {}
    plan = {
        "2026-12-02": [0, 1],
        "2026-12-05": [2],
        "2026-12-06": [1, 3, 0],
        "2026-12-12": [3, 2],
        "2026-12-19": [0],
        "2026-12-24": [2, 1],
        "2026-12-25": [3],
    }
    for iso, idx in plan.items():
        for n, i in enumerate(idx):
            if n == 0:
                photos[iso] = {"imageDataUrl": SCENES[i], "caption": "", "updatedAt": iso + "T09:00:00Z"}
            else:
                pid = iso + "-s" + str(n)
                photos[pid] = {"iso": iso, "imageDataUrl": SCENES[i], "caption": "",
                               "createdAt": iso + "T09:0%d:00Z" % n, "updatedAt": iso + "T09:0%d:00Z" % n}
    return photos


def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, base = serve()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page, errs = open_page(browser, base, seed_photos())
            page.evaluate("() => __planner.setMode('album')")
            page.wait_for_timeout(400)
            # 사진이 여러 장 담긴 날을 골라, 달력 + 날짜별 사진 + 다중 담기 버튼이 한 화면에 보이게
            page.evaluate("() => __planner.selectAlbumDay('2026-12-06')")
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(OUT, "ourweek-album-calendar-v28.png"), full_page=True)
            print("album", os.path.join(OUT, "ourweek-album-calendar-v28.png"), "errors:", errs[:2])

            page.evaluate("() => __planner.setMode('month')")
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(OUT, "ourweek-month-clean-v28.png"), full_page=True)
            print("month", os.path.join(OUT, "ourweek-month-clean-v28.png"))
            browser.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    main()
