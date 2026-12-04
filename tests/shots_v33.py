#!/usr/bin/env python3
"""Ourweek v33 스크린샷 — 앨범 사진 꾹 눌러 순서 바꾸기 (모바일 390×844).

    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/shots_v33.py

결과:
    downloads/ourweek-v33-photos-1.png   그날 사진 4장 (꾹 눌러 순서 변경 안내)
    downloads/ourweek-v33-dragging.png   꾹 눌러 들고 옮기는 중 (살짝 들림·그림자·빈 자리)
    downloads/ourweek-v33-reordered.png  놓은 뒤 새 순서 + '사진 순서를 바꿨어요'
"""
import os
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_photo_reorder_v33 import (  # noqa: E402
    GRID_DAY, MOBILE, open_page, open_day, serve, box_of, grid_order,
)

OUT = os.path.abspath(os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "..", "downloads"))


def touch(cdp, kind, x=None, y=None):
    pts = [] if kind == "touchEnd" else [{"x": x, "y": y}]
    cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": pts})


def main():
    os.makedirs(OUT, exist_ok=True)
    httpd, base = serve()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page, errs = open_page(browser, base, ctx_args=MOBILE)
            open_day(page, GRID_DAY)
            page.wait_for_timeout(300)
            page.locator("#albumDay").screenshot(path=os.path.join(OUT, "ourweek-v33-photos-1.png"))

            m4 = box_of(page, "M4")
            m1 = box_of(page, "M1")
            cdp = page.context.new_cdp_session(page)
            touch(cdp, "touchStart", m4["cx"], m4["cy"])
            page.wait_for_timeout(470)                      # 꾹 누르기 → 드래그 모드
            for i in range(1, 7):
                touch(cdp, "touchMove",
                      m4["cx"] + (m1["cx"] - m4["cx"]) * i / 6,
                      m4["cy"] + (m1["y"] + 40 - m4["cy"]) * i / 6)
                page.wait_for_timeout(24)
            page.wait_for_timeout(160)
            page.screenshot(path=os.path.join(OUT, "ourweek-v33-dragging.png"))

            touch(cdp, "touchMove", m1["cx"], m1["y"] + 6)
            page.wait_for_timeout(60)
            touch(cdp, "touchEnd")
            page.wait_for_timeout(320)
            page.locator("#albumDay").screenshot(path=os.path.join(OUT, "ourweek-v33-reordered.png"))
            print("순서:", grid_order(page), "| 오류:", errs)
            browser.close()
    finally:
        httpd.shutdown()
    for name in ("ourweek-v33-photos-1.png", "ourweek-v33-dragging.png", "ourweek-v33-reordered.png"):
        print(os.path.join(OUT, name), os.path.getsize(os.path.join(OUT, name)))


if __name__ == "__main__":
    main()
