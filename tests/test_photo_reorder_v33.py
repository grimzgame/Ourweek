#!/usr/bin/env python3
"""Ourweek v33 — 앨범 그날 사진을 꾹 눌러 끌어 순서 바꾸기.

실행:
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_photo_reorder_v33.py

확인하는 것
  · 사진 3장짜리 날: 3번째 사진을 꾹 누른 뒤(330ms) 첫 자리로 끌어 놓으면 순서가 바뀜
  · 짧게 탭하면 그대로 크게 보기가 열림 (순서는 그대로)
  · 꾹 누르기 전에 10px 넘게 움직이면 드래그로 들어가지 않음 (기존 스크롤과 충돌 없음)
  · 바뀐 순서가 order(0,1,2) 로 기기에 저장되고, 새로 열어도(새로고침) 그대로
  · 크게 보기 좌우 넘김도 바뀐 순서를 그대로 따름
  · 대표 사진(coverAt)을 정해 둔 날은 순서를 바꿔도 대표가 그대로
  · 대표를 정하지 않은 날은 첫 사진이 대표 → 순서를 바꾸면 대표도 그 사진으로
  · order 가 없는 예전 사진(v27 이하, id=날짜)은 맨 앞에 오고, 순서를 정하면 함께 정리됨
  · 다른 날 사진 순서는 건드리지 않음
  · 사진이 4장(2줄)일 때 아래줄에서 맨 앞으로도 옮김
  · 마우스(데스크톱)로 끌어도 순서가 바뀜
  · 웹 빌드 33 / index ?v=33 / sw v33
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
DESKTOP = dict(viewport={"width": 900, "height": 900})

DAY_A = "2026-12-02"
DAY_B = "2026-12-03"
LEGACY_DAY = "2026-12-06"
GRID_DAY = "2026-12-08"      # 사진 4장 (2줄) — 다른 줄로도 끌 수 있는지


def photo_data_url(color):
    im = Image.new("RGB", (240, 240), color)
    d = ImageDraw.Draw(im)
    d.rectangle([24, 24, 140, 140], fill=(252, 252, 252))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


A1 = photo_data_url((90, 140, 210))
A2 = photo_data_url((235, 180, 100))
A3 = photo_data_url((130, 195, 140))
B1 = photo_data_url((205, 105, 120))
B2 = photo_data_url((150, 120, 205))
L1 = photo_data_url((120, 200, 205))
L2 = photo_data_url((225, 140, 190))
M1 = photo_data_url((240, 165, 150))
M2 = photo_data_url((160, 190, 235))
M3 = photo_data_url((200, 215, 140))
M4 = photo_data_url((215, 165, 225))
PHOTO_SRC = {"A1": A1, "A2": A2, "A3": A3, "B1": B1, "B2": B2, "L1": L1, "L2": L2,
             "M1": M1, "M2": M2, "M3": M3, "M4": M4}
CAP = {v: k for k, v in PHOTO_SRC.items()}


def photo(iso, key, data, hour, order=None):
    doc = {"iso": iso, "imageDataUrl": data, "caption": key,
           "createdAt": "%sT%02d:00:00.000Z" % (iso, hour),
           "updatedAt": "%sT%02d:00:00.000Z" % (iso, hour)}
    if order is not None:
        doc["order"] = order
    return doc


PHOTOS = {
    # 순서를 바꿀 날 (3장, order 없음 → 담은 순서대로 A1·A2·A3)
    DAY_A + "-a1": photo(DAY_A, "A1", A1, 9),
    DAY_A + "-a2": photo(DAY_A, "A2", A2, 10),
    DAY_A + "-a3": photo(DAY_A, "A3", A3, 11),
    # 다른 날 (2장) — 이 날 순서는 건드리면 안 됩니다
    DAY_B + "-b1": photo(DAY_B, "B1", B1, 9),
    DAY_B + "-b2": photo(DAY_B, "B2", B2, 10),
    # 예전(v27 이하) 사진: 문서 id 가 날짜뿐이고 order 도 없음
    LEGACY_DAY: photo(LEGACY_DAY, "L1", L1, 9),
    LEGACY_DAY + "-l2": photo(LEGACY_DAY, "L2", L2, 10),
    # 사진 4장 (2줄) — 아래줄에서 윗줄로도 옮길 수 있어야 합니다
    GRID_DAY + "-m1": photo(GRID_DAY, "M1", M1, 9),
    GRID_DAY + "-m2": photo(GRID_DAY, "M2", M2, 10),
    GRID_DAY + "-m3": photo(GRID_DAY, "M3", M3, 11),
    GRID_DAY + "-m4": photo(GRID_DAY, "M4", M4, 12),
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
    # 새 화면(새 탭·새 context)에서만 심습니다. 새로고침(같은 탭)에서는 저장된 순서를 그대로 두고
    # 그게 남아 있는지 확인해야 하므로 sessionStorage 로 한 번만 심습니다.
    return """
(() => {
  try {
    if (sessionStorage.getItem('__seeded') === '1') return;
    localStorage.clear();
    localStorage.setItem('couple-planner.v1', %s);
    localStorage.setItem('couple-planner.photos.v1', %s);
    sessionStorage.setItem('__seeded', '1');
  } catch (e) {}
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


def open_page(browser, url, ctx_args=MOBILE, seed=True):
    ctx = browser.new_context(service_workers="block", **ctx_args)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    if seed:
        page.add_init_script(seed_script())
    page.route("**/firebase-config.js*", lambda route: route.fulfill(
        status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(450)
    return page, errors


def check(label, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + label + (("  — " + detail) if detail else ""))
    return ok


def open_day(page, iso):
    page.click('[data-view="album"]')
    page.wait_for_timeout(320)
    page.click('[data-album-day="%s"]' % iso)
    page.wait_for_timeout(320)


def grid_order(page):
    """지금 #albumDayGrid 에 보이는 사진 이름 순서 (A1, A2 …)"""
    srcs = page.evaluate(
        "() => Array.from(document.querySelectorAll('#albumDayGrid .aphoto img'))"
        ".map(i => i.getAttribute('src'))")
    return [CAP.get(s, "?") for s in srcs]


def stored_order(page, iso):
    """기기에 저장된 그날 사진의 (이름, order) — 화면이 아니라 저장소를 봅니다."""
    raw = page.evaluate("() => localStorage.getItem('couple-planner.photos.v1')")
    data = json.loads(raw) if raw else {}
    rows = []
    for doc in data.values():
        if doc.get("iso") == iso:
            rows.append((CAP.get(doc.get("imageDataUrl"), doc.get("caption", "?")),
                         doc.get("order")))
    rows.sort(key=lambda r: (r[1] is None, r[1] if r[1] is not None else 0))
    return rows


def box_of(page, name):
    """그 사진 칸의 화면 좌표"""
    return page.evaluate(
        """(name) => {
            const figs = Array.from(document.querySelectorAll('#albumDayGrid .aphoto'));
            const el = figs.find(f => {
                const img = f.querySelector('img');
                return img && img.getAttribute('src') === name;
            });
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return {x: r.left, y: r.top, w: r.width, h: r.height,
                    cx: r.left + r.width / 2, cy: r.top + r.height / 2};
        }""", PHOTO_SRC[name])


def touch_hold_drag(page, start, end, hold_ms=460, steps=10, ms=22):
    """꾹 누른 뒤(hold_ms) 끌어서 놓기 — 실제 터치 이벤트(CDP)로 합니다."""
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent",
             {"type": "touchStart", "touchPoints": [{"x": start[0], "y": start[1]}]})
    page.wait_for_timeout(hold_ms)
    for i in range(1, steps + 1):
        x = start[0] + (end[0] - start[0]) * i / steps
        y = start[1] + (end[1] - start[1]) * i / steps
        cdp.send("Input.dispatchTouchEvent",
                 {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
        page.wait_for_timeout(ms)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(320)


def touch_tap(page, x, y):
    cdp = page.context.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent",
             {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    page.wait_for_timeout(70)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(320)


def main():
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()

            # ── 0) 빌드 ──
            page, errs = open_page(browser, base)
            ok &= check("웹 빌드 33", page.evaluate(
                "() => document.querySelector('meta[name=app-build]').getAttribute('content')") == "33")
            ok &= check("index 가 app.js?v=33 으로 부름", page.evaluate(
                "() => !!document.querySelector('script[src=\"js/app.js?v=33\"]')"))
            sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
            ok &= check("sw.js v33 캐시", "ourweek-v33" in sw and "./js/app.js?v=33" in sw)

            # ── 1) 기본 순서 (order 없는 사진은 담은 순서) ──
            open_day(page, DAY_A)
            ok &= check("처음 순서 A1·A2·A3", grid_order(page) == ["A1", "A2", "A3"], str(grid_order(page)))
            ok &= check("꾹 눌러 바꾸기 안내", "꾹 눌러 순서 변경" in page.inner_text("#albumDaySub"),
                        page.inner_text("#albumDaySub"))
            ok &= check("사진이 2장 이상이면 끌기 안내(title)", page.evaluate(
                "() => !!document.querySelector('#albumDayGrid .aphoto-open[title*=\"꾹\"]')"))

            # ── 2) 3번째 사진을 꾹 눌러 첫 자리로 ──
            a3 = box_of(page, "A3")
            a1 = box_of(page, "A1")
            touch_hold_drag(page, (a3["cx"], a3["cy"]),
                            (a1["x"] + a1["w"] * 0.25, a1["cy"]))
            ok &= check("꾹 눌러 끌어 놓으면 A3·A1·A2", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))
            ok &= check("드래그 흔적이 남지 않음", page.evaluate(
                "() => !document.querySelector('.aphoto-ghost')"
                " && !document.querySelector('.is-photo-dragging')"
                " && !document.body.classList.contains('reordering-photos')"))
            ok &= check("저장소에 order 0·1·2", stored_order(page, DAY_A) ==
                        [("A3", 0), ("A1", 1), ("A2", 2)], str(stored_order(page, DAY_A)))
            ok &= check("다른 날 순서는 그대로", stored_order(page, DAY_B) == [("B1", None), ("B2", None)],
                        str(stored_order(page, DAY_B)))
            ok &= check("바꾼 뒤 오류 없음", not errs, "; ".join(errs[:2]))

            # ── 2-1) '되돌리기'로 원래 순서 · 다시 끌어서 되돌리기 ──
            ok &= check("바꾸면 '되돌리기' 토스트", page.evaluate(
                "() => { const t = document.querySelector('#toast'); return !t.hidden && !document.querySelector('#toastAction').hidden; }"))
            page.click("#toastAction")
            page.wait_for_timeout(300)
            ok &= check("되돌리기 → 원래 A1·A2·A3", grid_order(page) == ["A1", "A2", "A3"],
                        str(grid_order(page)))
            ok &= check("되돌린 순서도 저장", stored_order(page, DAY_A) ==
                        [("A1", 0), ("A2", 1), ("A3", 2)], str(stored_order(page, DAY_A)))
            a3 = box_of(page, "A3")
            a1 = box_of(page, "A1")
            touch_hold_drag(page, (a3["cx"], a3["cy"]),
                            (a1["x"] + a1["w"] * 0.25, a1["cy"]))
            ok &= check("다시 끌어도 A3·A1·A2", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))

            # ── 3) 새로 열어도(새로고침) 순서 유지 ──
            page.reload(wait_until="networkidle")
            page.wait_for_timeout(500)
            open_day(page, DAY_A)
            ok &= check("새로 열어도 A3·A1·A2", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))

            # ── 4) 크게 보기 좌우 넘김도 바뀐 순서 ──
            page.click("#albumDayGrid .aphoto:nth-child(%d) .aphoto-open" % 1)
            page.wait_for_timeout(320)
            def viewer_name():
                src = page.evaluate(
                    "() => { const i = document.querySelector('#viewerFrame img'); return i ? i.getAttribute('src') : ''; }")
                return CAP.get(src, "")
            ok &= check("크게 보기 첫 장 A3 (1/3)",
                        viewer_name() == "A3" and page.inner_text("#viewerMeta") == "1 / 3",
                        viewer_name() + " " + page.inner_text("#viewerMeta"))
            page.click("#viewerNext")
            page.wait_for_timeout(260)
            ok &= check("› 다음은 A1", viewer_name() == "A1", viewer_name())
            page.wait_for_timeout(280)          # 버튼 중복 탭 방지(450ms) 지나서
            page.click("#viewerNext")
            page.wait_for_timeout(260)
            ok &= check("그다음 A2", viewer_name() == "A2", viewer_name())
            page.click("#viewerClose")
            page.wait_for_timeout(260)

            # ── 5) 짧게 탭하면 그대로 크게 보기 (순서 안 바뀜) ──
            a2 = box_of(page, "A2")
            touch_tap(page, a2["cx"], a2["cy"])
            ok &= check("짧은 탭이면 크게 보기 열림", page.evaluate(
                "() => document.querySelector('#viewer').classList.contains('is-open')"))
            page.click("#viewerClose")
            page.wait_for_timeout(260)
            ok &= check("짧은 탭 뒤 순서 그대로", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))

            # ── 6) 꾹 누르기 전에 움직이면 드래그 아님 (기존 스크롤·넘기기와 충돌 없음) ──
            a2 = box_of(page, "A2")
            touch_hold_drag(page, (a2["cx"], a2["cy"]),
                            (a2["cx"] - 40, a2["cy"]), hold_ms=90, steps=5, ms=14)
            ok &= check("살짝 움직이면 순서 그대로 (드래그 안 됨)", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))
            ok &= check("그때는 아직 12월", page.inner_text("#monthLabel").startswith("2026년 12월"),
                        page.inner_text("#monthLabel"))

            # 사진 위에서 크게 가로로 밀면 기존처럼 달이 넘어가고, 순서는 그대로
            a2 = box_of(page, "A2")
            touch_hold_drag(page, (a2["cx"], a2["cy"]),
                            (a2["cx"] - 130, a2["cy"]), hold_ms=60, steps=8, ms=14)
            page.wait_for_timeout(450)
            ok &= check("사진 위 가로 밀기는 기존대로 달 넘김",
                        page.inner_text("#monthLabel").startswith("2027년 1월"),
                        page.inner_text("#monthLabel"))
            ok &= check("넘긴 뒤에도 순서 그대로", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))
            page.click("#prevWeek")
            page.wait_for_timeout(420)
            open_day(page, DAY_A)
            ok &= check("12월로 돌아오면 그 순서 그대로", grid_order(page) == ["A3", "A1", "A2"],
                        str(grid_order(page)))

            # ── 7) 대표 사진을 정해 둔 날: 순서를 바꿔도 대표 그대로 ──
            # 화면에서 A1(지금 2번째)을 크게 열어 '대표로 설정'
            page.evaluate("() => window.__planner.openViewer('2026-12-02-a1')")
            page.wait_for_timeout(320)
            page.click("#viewerCover")
            page.wait_for_timeout(300)
            page.click("#viewerClose")
            page.wait_for_timeout(260)
            ok &= check("A1 이 대표", page.evaluate(
                "() => { const f = document.querySelectorAll('#albumDayGrid .aphoto')[1];"
                " return !!f.querySelector('.aphoto-cover'); }"))
            a3 = box_of(page, "A3")
            a2 = box_of(page, "A2")
            touch_hold_drag(page, (a3["cx"], a3["cy"]),
                            (a2["x"] + a2["w"] * 0.75, a2["cy"]))
            ok &= check("다시 바꾸면 A1·A2·A3", grid_order(page) == ["A1", "A2", "A3"],
                        str(grid_order(page)))
            ok &= check("대표(A1)는 그대로 첫 칸", page.evaluate(
                "() => { const f = document.querySelectorAll('#albumDayGrid .aphoto')[0];"
                " return !!f.querySelector('.aphoto-cover'); }"))

            # ── 8) 마우스(데스크톱)로도 끌 수 있음 ──
            page.context.close()
            page, errs3 = open_page(browser, base, ctx_args=DESKTOP)
            open_day(page, DAY_B)
            ok &= check("데스크톱 처음 순서 B1·B2", grid_order(page) == ["B1", "B2"], str(grid_order(page)))
            b2 = box_of(page, "B2")
            b1 = box_of(page, "B1")
            page.mouse.move(b2["cx"], b2["cy"])
            page.mouse.down()
            for i in range(1, 9):
                page.mouse.move(b2["cx"] + (b1["x"] + b1["w"] * 0.2 - b2["cx"]) * i / 8,
                                b2["cy"])
                page.wait_for_timeout(20)
            page.mouse.up()
            page.wait_for_timeout(320)
            ok &= check("마우스로 끌어 B2·B1", grid_order(page) == ["B2", "B1"], str(grid_order(page)))
            ok &= check("마우스 순서도 저장", stored_order(page, DAY_B) == [("B2", 0), ("B1", 1)],
                        str(stored_order(page, DAY_B)))
            ok &= check("데스크톱 오류 없음", not errs3, "; ".join(errs3[:2]))
            page.context.close()

            # ── 9) 예전 사진(id=날짜, order 없음)과 섞여 있을 때 ──
            page, errs4 = open_page(browser, base)
            open_day(page, LEGACY_DAY)
            ok &= check("예전 사진이 첫 칸", grid_order(page) == ["L1", "L2"], str(grid_order(page)))
            l2 = box_of(page, "L2")
            l1 = box_of(page, "L1")
            touch_hold_drag(page, (l2["cx"], l2["cy"]),
                            (l1["x"] + l1["w"] * 0.25, l1["cy"]))
            ok &= check("예전 사진도 순서 바뀜 (L2·L1)", grid_order(page) == ["L2", "L1"],
                        str(grid_order(page)))
            ok &= check("둘 다 order 가 적힘", stored_order(page, LEGACY_DAY) ==
                        [("L2", 0), ("L1", 1)], str(stored_order(page, LEGACY_DAY)))
            ok &= check("예전 날 확인 중 오류 없음", not errs4, "; ".join(errs4[:2]))
            page.context.close()

            # ── 10) 사진이 여러 줄일 때: 아래줄 4번째를 맨 앞으로 ──
            page, errs5 = open_page(browser, base)
            open_day(page, GRID_DAY)
            ok &= check("4장이면 2줄로 놓임", page.evaluate(
                "() => { const r = Array.from(document.querySelectorAll('#albumDayGrid .aphoto'))"
                ".map(f => f.getBoundingClientRect().top); return new Set(r).size; }") == 2)
            ok &= check("처음 4장 순서", grid_order(page) == ["M1", "M2", "M3", "M4"],
                        str(grid_order(page)))
            m4 = box_of(page, "M4")
            m1 = box_of(page, "M1")
            touch_hold_drag(page, (m4["cx"], m4["cy"]), (m1["cx"], m1["y"] - 4))
            ok &= check("아래줄 → 맨 앞 (M4·M1·M2·M3)", grid_order(page) == ["M4", "M1", "M2", "M3"],
                        str(grid_order(page)))
            ok &= check("4장 순서도 0·1·2·3 으로 저장", stored_order(page, GRID_DAY) ==
                        [("M4", 0), ("M1", 1), ("M2", 2), ("M3", 3)],
                        str(stored_order(page, GRID_DAY)))

            # 지우고 되살려도 그 자리로 돌아오기 (드래그 직후 누르기는 450ms 동안 무시됩니다)
            page.wait_for_timeout(600)
            page.click("#albumDayGrid .aphoto:nth-child(3) .aphoto-del")   # M2
            page.wait_for_timeout(220)
            page.click("#albumDayGrid .aphoto:nth-child(3) .aphoto-del")
            page.wait_for_timeout(300)
            ok &= check("지우면 M4·M1·M3", grid_order(page) == ["M4", "M1", "M3"],
                        str(grid_order(page)))
            ok &= check("삭제 토스트", "사진 삭제" in page.inner_text("#toastText"),
                        page.inner_text("#toastText"))
            page.click("#toastAction")
            page.wait_for_timeout(320)
            ok &= check("삭제 취소하면 원래 자리로 (M4·M1·M2·M3)",
                        grid_order(page) == ["M4", "M1", "M2", "M3"], str(grid_order(page)))
            ok &= check("되살린 사진도 order 저장", stored_order(page, GRID_DAY) ==
                        [("M4", 0), ("M1", 1), ("M2", 2), ("M3", 3)],
                        str(stored_order(page, GRID_DAY)))
            ok &= check("여러 줄에서도 오류 없음", not errs5, "; ".join(errs5[:2]))
            page.context.close()

            # ── 11) 사진이 없는 날 ──
            page, errs6 = open_page(browser, base)
            open_day(page, "2026-12-07")
            ok &= check("사진 없는 날은 빈 안내", "담긴 사진이 없어요" in page.inner_text("#albumDayGrid"),
                        page.inner_text("#albumDayGrid")[:40])
            ok &= check("마지막까지 오류 없음", not errs6, "; ".join(errs6[:2]))
            page.context.close()

            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
