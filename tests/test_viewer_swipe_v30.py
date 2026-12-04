#!/usr/bin/env python3
"""Ourweek v30 — 사진 크게 보기에서 좌우로 밀어 이전/다음 사진 넘기기.

실행:
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_viewer_swipe_v30.py

확인하는 것
  · 왼쪽으로 밀면 다음 사진, 오른쪽으로 밀면 이전 사진
  · 그 날짜의 사진 안에서만 넘어감 — 첫 장/마지막 장에서 더 밀어도 멈춤
    (다른 날짜 사진으로 넘어가지 않음)
  · 40px 보다 작게 밀거나 세로로 밀면 사진이 바뀌지 않음 (누르기·스크롤)
  · 사진이 한 장뿐인 날은 밀어도 그대로
  · 기존 ‹ › 버튼은 그대로 동작
  · 사진 영역 touch-action 이 pan-y (가로 밀기를 스크롤이 먹지 않음)
  · 웹 빌드 30 / index ?v=30 / sw v30
"""
import base64
import io
import json
import os
import socketserver
import sys
import threading
import http.server

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_FIREBASE = "window.PLANNER_FIREBASE_CONFIG={};"
MOBILE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2,
              is_mobile=True, has_touch=True)

DAY_A = "2026-12-02"
DAY_B = "2026-12-03"
DAY_ONE = "2026-12-05"


def photo_data_url(color):
    im = Image.new("RGB", (240, 240), color)
    d = ImageDraw.Draw(im)
    d.rectangle([24, 24, 140, 140], fill=(252, 252, 252))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


# 날짜마다 다른 색 → 지금 보이는 사진이 어느 날 것인지 구분할 수 있습니다
A1 = photo_data_url((90, 140, 210))
A2 = photo_data_url((235, 180, 100))
A3 = photo_data_url((130, 195, 140))
B1 = photo_data_url((205, 105, 120))
B2 = photo_data_url((150, 120, 205))
C1 = photo_data_url((120, 200, 205))
PHOTO_SRC = {"A1": A1, "A2": A2, "A3": A3, "B1": B1, "B2": B2, "C1": C1}


def photo(iso, key, data, hour):
    return {"iso": iso, "imageDataUrl": data, "caption": key,
            "createdAt": "%sT%02d:00:00.000Z" % (iso, hour),
            "updatedAt": "%sT%02d:00:00.000Z" % (iso, hour)}


PHOTOS = {
    # 앨범에서 고른 날 (3장) — 이 안에서만 넘어가야 합니다
    DAY_A + "-a1": photo(DAY_A, "A1", A1, 9),
    DAY_A + "-a2": photo(DAY_A, "A2", A2, 10),
    DAY_A + "-a3": photo(DAY_A, "A3", A3, 11),
    # 다음 날 (2장) — 여기로 넘어가면 안 됩니다
    DAY_B + "-b1": photo(DAY_B, "B1", B1, 9),
    DAY_B + "-b2": photo(DAY_B, "B2", B2, 10),
    # 한 장뿐인 날
    DAY_ONE + "-c1": photo(DAY_ONE, "C1", C1, 9),
}

TASKS = {
    "version": 1,
    "tasks": [
        {"id": "t1", "title": "희찬 연차", "time": "00:00", "who": "heechan",
         "date": "2026-12-04", "memo": ""},
    ],
    "settings": {"title": "우리의 주간", "weekStart": "mon"},
}


def seed_script(tasks=TASKS, photos=PHOTOS):
    return """
(() => {
  try { localStorage.clear(); } catch (e) {}
  localStorage.setItem('couple-planner.v1', %s);
  localStorage.setItem('couple-planner.photos.v1', %s);
  sessionStorage.setItem('__fresh', '1');
})();
""" % (json.dumps(json.dumps(tasks)), json.dumps(json.dumps(photos)))


class _Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=ROOT, **kw)

        def log_message(self, *a):
            pass

    httpd = _Server(("127.0.0.1", 0), Quiet)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, "http://127.0.0.1:%d/index.html" % httpd.server_address[1]


def open_page(browser, url):
    ctx = browser.new_context(service_workers="block", **MOBILE)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.add_init_script(seed_script())
    page.route("**/firebase-config.js*", lambda route: route.fulfill(
        status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(500)
    return page, errors


def check(label, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + label + (("  — " + detail) if detail else ""))
    return ok


def open_day(page, iso, nth=1):
    page.click('[data-view="album"]')
    page.wait_for_timeout(350)
    page.click('[data-album-day="%s"]' % iso)
    page.wait_for_timeout(300)
    page.click("#albumDayGrid .aphoto:nth-child(%d) .aphoto-open" % nth)
    page.wait_for_timeout(350)


def shown_photo(page):
    """지금 크게 보이는 사진의 이름(A1…) — 모르는 사진이면 '' """
    src = page.evaluate(
        "() => { const i = document.querySelector('#viewerFrame img'); return i ? i.getAttribute('src') : ''; }")
    for name, url in PHOTO_SRC.items():
        if src == url:
            return name
    return ""


def meta(page):
    return page.inner_text("#viewerMeta")


def touch_swipe(page, dx, dy=0, steps=8, ms=14):
    """실제 터치 이벤트(CDP)로 사진 영역을 끕니다."""
    box = page.locator("#viewerFrame").bounding_box()
    x0 = box["x"] + box["width"] / 2
    y0 = box["y"] + box["height"] / 2
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent",
             {"type": "touchStart", "touchPoints": [{"x": x0, "y": y0}]})
    for i in range(1, steps + 1):
        cdp.send("Input.dispatchTouchEvent",
                 {"type": "touchMove",
                  "touchPoints": [{"x": x0 + dx * i / steps, "y": y0 + dy * i / steps}]})
        page.wait_for_timeout(ms)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(250)


def main():
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page, errs = open_page(browser, base)

            # ── 0) 빌드 ──
            ok &= check("웹 빌드 30", page.evaluate(
                "() => document.querySelector('meta[name=app-build]').getAttribute('content')") == "30")
            ok &= check("index 가 app.js?v=30 으로 부름", page.evaluate(
                "() => !!document.querySelector('script[src=\"js/app.js?v=30\"]')"))
            sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
            ok &= check("sw.js v30 캐시", "ourweek-v30" in sw and "./js/app.js?v=30" in sw)

            # ── 1) 3장짜리 날 — 크게 보기 ──
            open_day(page, DAY_A, 1)
            title0 = page.inner_text("#viewerTitle")
            ok &= check("크게 보기 열림 (1 / 3)", meta(page) == "1 / 3", meta(page))
            ok &= check("첫 사진 A1", shown_photo(page) == "A1", shown_photo(page))
            ok &= check("사진 영역 touch-action: pan-y", page.evaluate(
                "() => getComputedStyle(document.querySelector('#viewerFrame')).touchAction") == "pan-y",
                page.evaluate("() => getComputedStyle(document.querySelector('#viewerFrame')).touchAction"))

            # 왼쪽으로 밀면 다음
            touch_swipe(page, -140)
            ok &= check("왼쪽으로 밀면 다음 (2 / 3)", meta(page) == "2 / 3", meta(page))
            ok &= check("보이는 사진 A2", shown_photo(page) == "A2", shown_photo(page))
            touch_swipe(page, -140)
            ok &= check("한 번 더 → 3 / 3 (A3)", meta(page) == "3 / 3" and shown_photo(page) == "A3",
                        meta(page) + " / " + shown_photo(page))

            # 마지막에서 더 밀어도 멈춤 (다음 날 사진으로 가지 않음)
            touch_swipe(page, -160)
            ok &= check("마지막 장에서 더 밀어도 3 / 3 그대로", meta(page) == "3 / 3", meta(page))
            ok &= check("다음 날 사진(B)으로 넘어가지 않음", shown_photo(page) == "A3", shown_photo(page))
            ok &= check("날짜 제목도 그날 그대로", page.inner_text("#viewerTitle") == title0,
                        page.inner_text("#viewerTitle"))

            # 오른쪽으로 밀면 이전
            touch_swipe(page, 150)
            ok &= check("오른쪽으로 밀면 이전 (2 / 3, A2)", meta(page) == "2 / 3" and shown_photo(page) == "A2",
                        meta(page) + " / " + shown_photo(page))
            touch_swipe(page, 150)
            ok &= check("한 번 더 → 1 / 3 (A1)", meta(page) == "1 / 3" and shown_photo(page) == "A1",
                        meta(page) + " / " + shown_photo(page))
            touch_swipe(page, 160)
            ok &= check("첫 장에서 더 밀어도 1 / 3 그대로", meta(page) == "1 / 3", meta(page))
            ok &= check("이전 날 사진으로도 가지 않음", shown_photo(page) == "A1", shown_photo(page))

            # ── 2) 살짝 밀기 · 세로 밀기는 사진을 바꾸지 않음 ──
            touch_swipe(page, -30)
            ok &= check("30px 만 밀면 그대로 (누르기)", meta(page) == "1 / 3", meta(page))
            touch_swipe(page, -40, 120)   # 가로 40 · 세로 120 → 스크롤
            ok &= check("세로로 밀면 사진 그대로", meta(page) == "1 / 3", meta(page))
            touch_swipe(page, 0, -140)
            ok &= check("위아래로만 밀어도 그대로", meta(page) == "1 / 3", meta(page))

            # ── 3) 기존 ‹ › 버튼은 그대로 ──
            page.click("#viewerNext")
            page.wait_for_timeout(520)
            ok &= check("› 버튼으로 다음 (2 / 3)", meta(page) == "2 / 3", meta(page))
            page.click("#viewerPrev")
            page.wait_for_timeout(520)
            ok &= check("‹ 버튼으로 이전 (1 / 3)", meta(page) == "1 / 3", meta(page))
            page.click("#viewerPrev")
            page.wait_for_timeout(520)
            ok &= check("‹ 버튼은 마지막에서 첫 장으로 (기존 그대로)", meta(page) == "3 / 3", meta(page))
            ok &= check("버튼·밀기 섞어도 오류 없음", not errs, "; ".join(errs[:2]))

            # ── 4) 대표로 설정 뒤에도 밀기가 그대로 ──
            page.click("#viewerPrev")            # 3 / 3 → 2 / 3 (대표가 아닌 사진)
            page.wait_for_timeout(520)
            ok &= check("대표로 설정 전 버튼이 눌리는 상태",
                        page.evaluate("() => document.querySelector('#viewerCover').disabled === false"))
            page.click("#viewerCover")
            page.wait_for_timeout(250)
            before = meta(page)
            touch_swipe(page, -140)
            ok &= check("대표 설정 후에도 밀기 동작", meta(page) != before,
                        before + " → " + meta(page))
            touch_swipe(page, 140)
            ok &= check("대표 사진에서도 이전으로 밀림", meta(page) == before, meta(page))
            page.click("#viewerClose")
            page.wait_for_timeout(250)

            # ── 5) 사진이 한 장뿐인 날 ──
            open_day(page, DAY_ONE, 1)
            ok &= check("한 장짜리 날 크게 보기", shown_photo(page) == "C1", shown_photo(page))
            touch_swipe(page, -160)
            touch_swipe(page, 160)
            ok &= check("한 장이면 밀어도 그 사진 그대로", shown_photo(page) == "C1", shown_photo(page))
            ok &= check("넘길 사진 없으면 표시 없음", meta(page) == "", meta(page))
            page.click("#viewerClose")
            page.wait_for_timeout(200)

            # ── 6) 마우스로 끌어도 (데스크톱) ──
            open_day(page, DAY_A, 1)
            box = page.locator("#viewerFrame").bounding_box()
            cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            page.mouse.move(cx, cy)
            page.mouse.down()
            for i in range(1, 7):
                page.mouse.move(cx - 25 * i, cy)
                page.wait_for_timeout(12)
            page.mouse.up()
            page.wait_for_timeout(250)
            ok &= check("마우스로 끌어도 다음 (2 / 3)", meta(page) == "2 / 3", meta(page))
            ok &= check("마지막까지 스크립트 오류 없음", not errs, "; ".join(errs[:3]))
            page.context.close()

            # ── 7) 다른 날 사진은 그 날 것만 (각 날 독립) ──
            page, errs2 = open_page(browser, base)
            open_day(page, DAY_B, 1)
            ok &= check("다음 날은 그 날 1 / 2", meta(page) == "1 / 2", meta(page))
            touch_swipe(page, -140)
            ok &= check("그 날 안에서 2 / 2", meta(page) == "2 / 2" and shown_photo(page) == "B2",
                        meta(page) + " / " + shown_photo(page))
            touch_swipe(page, -140)
            ok &= check("그 날 마지막에서 멈춤 (A 사진 안 나옴)", meta(page) == "2 / 2", meta(page))
            ok &= check("A 사진이 보이지 않음", shown_photo(page) in ("B2",), shown_photo(page))
            ok &= check("독립 확인 중 오류 없음", not errs2, "; ".join(errs2[:2]))
            page.context.close()

            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
