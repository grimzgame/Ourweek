#!/usr/bin/env python3
"""Ourweek v29 — 앨범 '대표 사진 변경' 확인.

실행:
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_cover_photo_v29.py

확인하는 것
  · 대표 사진이 없을 때는 그날 첫 사진(예전 v27 이하 사진)이 달력 칸 썸네일
  · 그날 사진 목록에서 대표 사진에만 `대표` 뱃지
  · 크게 보기에서 `대표로 설정` → 달력 칸 썸네일이 즉시 그 사진으로 바뀌고
    사진 목록의 뱃지도 옮겨 가며, 버튼은 `✓ 대표 사진` 으로 잠김
  · 기기에 coverAt 이 저장되고, 새로 열어도(저장소 그대로) 대표가 유지됨
  · 대표 사진을 지우면 남은 사진 중 첫 장이 대표로 돌아감
  · 사진을 더 담아도 대표는 그대로
  · 웹 빌드 표시가 30 이상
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


def photo_data_url(color):
    im = Image.new("RGB", (240, 240), color)
    d = ImageDraw.Draw(im)
    d.rectangle([24, 24, 140, 140], fill=(252, 252, 252))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


LEGACY = photo_data_url((120, 170, 220))
NEW1 = photo_data_url((240, 190, 120))
NEW2 = photo_data_url((150, 200, 150))

TASKS = {
    "version": 1,
    "tasks": [
        {"id": "t1", "title": "희찬 연차", "time": "00:00", "who": "heechan",
         "date": "2026-12-04", "memo": "오전 반차"},
    ],
    "settings": {"title": "우리의 주간", "weekStart": "mon"},
}

PHOTOS_MIXED = {
    "2026-12-02": {"imageDataUrl": LEGACY, "caption": "예전 한 장", "updatedAt": "2026-12-02T09:00:00.000Z"},
    "2026-12-02-b1": {"iso": "2026-12-02", "imageDataUrl": NEW1, "caption": "",
                      "createdAt": "2026-12-02T10:00:00.000Z", "updatedAt": "2026-12-02T10:00:00.000Z"},
    "2026-12-02-b2": {"iso": "2026-12-02", "imageDataUrl": NEW2, "caption": "",
                      "createdAt": "2026-12-02T11:00:00.000Z", "updatedAt": "2026-12-02T11:00:00.000Z"},
}


def seed_script(photos, tasks=TASKS, clear=True):
    return """
(() => {
  try { %s } catch (e) {}
  localStorage.setItem('couple-planner.v1', %s);
  localStorage.setItem('couple-planner.photos.v1', %s);
  sessionStorage.setItem('__fresh', '1');
})();
""" % ("localStorage.clear();" if clear else "",
       json.dumps(json.dumps(tasks)), json.dumps(json.dumps(photos)))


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


def open_page(browser, url, photos, clear=True):
    ctx = browser.new_context(service_workers="block", **MOBILE)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.add_init_script(seed_script(photos, clear=clear))
    page.route("**/firebase-config.js*", lambda route: route.fulfill(
        status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(600)
    return page, errors


def check(label, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + label + (("  — " + detail) if detail else ""))
    return ok


def cell_src(page, iso):
    return page.evaluate(
        """(iso) => { const i = document.querySelector('[data-album-day="' + iso + '"] .acell-photo');
             return i ? i.getAttribute('src').slice(0, 40) : ''; }""", iso)


def cover_badge_idxs(page):
    return page.evaluate(
        """() => Array.prototype.map.call(document.querySelectorAll('#albumDayGrid .aphoto'),
             (n, i) => n.classList.contains('is-cover') ? i : -1).filter(i => i >= 0)""")


def main():
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            cell = '[data-album-day="2026-12-02"]'

            # ── 1) 대표 없음 → 첫 사진이 달력 칸 ──
            page, errs = open_page(browser, base, PHOTOS_MIXED)
            ok &= check("웹 빌드 33", page.evaluate(
                "() => document.querySelector('meta[name=app-build]').getAttribute('content')") == "33")
            ok &= check("index 가 store.js?v=33 로 부름", page.evaluate(
                "() => !!document.querySelector('script[src=\"js/store.js?v=33\"]')"))
            page.click('[data-view="album"]')
            page.wait_for_timeout(350)
            page.click(cell)
            page.wait_for_timeout(300)
            ok &= check("그날 사진 3장", page.evaluate(
                "() => document.querySelectorAll('#albumDayGrid .aphoto').length") == 3)
            ok &= check("처음엔 첫 사진이 달력 칸", cell_src(page, "2026-12-02") == LEGACY[:40],
                        cell_src(page, "2026-12-02"))
            ok &= check("처음엔 첫 사진에만 대표 뱃지", cover_badge_idxs(page) == [0],
                        json.dumps(cover_badge_idxs(page)))
            ok &= check("뱃지 글자 '대표'", page.inner_text(
                "#albumDayGrid .aphoto.is-cover .aphoto-cover") == "대표")
            ok &= check("스크립트 오류 없음", not errs, "; ".join(errs[:2]))

            # ── 2) 크게 보기에서 '대표로 설정' ──
            page.click("#albumDayGrid .aphoto:nth-child(2) .aphoto-open")
            page.wait_for_timeout(350)
            ok &= check("2번째 사진 크게 보기", page.inner_text("#viewerMeta") == "2 / 3",
                        page.inner_text("#viewerMeta"))
            ok &= check("대표가 아니면 '대표로 설정' 버튼", page.inner_text("#viewerCover") == "대표로 설정",
                        page.inner_text("#viewerCover"))
            ok &= check("버튼이 눌리는 상태", page.evaluate(
                "() => document.querySelector('#viewerCover').disabled === false"))
            page.click("#viewerCover")
            page.wait_for_timeout(300)
            ok &= check("달력 칸 썸네일이 그 사진으로", cell_src(page, "2026-12-02") == NEW1[:40],
                        cell_src(page, "2026-12-02"))
            ok &= check("뱃지가 2번째로 이동", cover_badge_idxs(page) == [1],
                        json.dumps(cover_badge_idxs(page)))
            ok &= check("버튼이 '✓ 대표 사진' 으로 잠김",
                        page.inner_text("#viewerCover") == "✓ 대표 사진" and page.evaluate(
                            "() => document.querySelector('#viewerCover').disabled === true"),
                        page.inner_text("#viewerCover"))
            ok &= check("보던 사진 그대로 (2 / 3)", page.inner_text("#viewerMeta") == "2 / 3")
            ok &= check("저장 안내 토스트", "대표 사진" in page.inner_text("#toastText"),
                        page.inner_text("#toastText"))
            stored = page.evaluate("() => JSON.parse(localStorage.getItem('couple-planner.photos.v1'))")
            cover_at = stored.get("2026-12-02-b1", {}).get("coverAt") or 0
            ok &= check("기기에 coverAt 저장", isinstance(cover_at, (int, float)) and cover_at > 0,
                        json.dumps({k: v.get("coverAt") for k, v in stored.items()}, ensure_ascii=False))
            ok &= check("다른 사진은 coverAt 0", not (stored.get("2026-12-02", {}).get("coverAt") or 0)
                        and not (stored.get("2026-12-02-b2", {}).get("coverAt") or 0))
            saved = page.evaluate("() => localStorage.getItem('couple-planner.photos.v1')")
            page.context.close()

            # ── 3) 새로 열어도 대표 유지 ──
            page, errs = open_page(browser, base, json.loads(saved), clear=False)
            page.click('[data-view="album"]')
            page.wait_for_timeout(350)
            page.click(cell)
            page.wait_for_timeout(300)
            ok &= check("새로 열어도 달력 칸이 대표 사진", cell_src(page, "2026-12-02") == NEW1[:40],
                        cell_src(page, "2026-12-02"))
            ok &= check("새로 열어도 뱃지 위치 그대로", cover_badge_idxs(page) == [1],
                        json.dumps(cover_badge_idxs(page)))
            ok &= check("다시 열어도 오류 없음", not errs, "; ".join(errs[:2]))

            # ── 4) 사진을 더 담아도 대표는 그대로 ──
            buf1, buf2 = io.BytesIO(), io.BytesIO()
            Image.new("RGB", (300, 200), (200, 120, 90)).save(buf1, "JPEG")
            Image.new("RGB", (200, 300), (90, 150, 200)).save(buf2, "JPEG")
            page.set_input_files("#photoInput", files=[
                {"name": "c.jpg", "mimeType": "image/jpeg", "buffer": buf1.getvalue()},
                {"name": "d.jpg", "mimeType": "image/jpeg", "buffer": buf2.getvalue()},
            ])
            page.wait_for_timeout(1600)
            ok &= check("사진 2장 추가됨", page.evaluate(
                "() => document.querySelectorAll('#albumDayGrid .aphoto').length") == 5)
            ok &= check("추가해도 대표는 그대로", cell_src(page, "2026-12-02") == NEW1[:40],
                        cell_src(page, "2026-12-02"))
            ok &= check("추가해도 뱃지는 하나", len(cover_badge_idxs(page)) == 1,
                        json.dumps(cover_badge_idxs(page)))

            # ── 5) 대표 사진을 지우면 남은 첫 사진으로 ──
            page.click("#albumDayGrid .aphoto:nth-child(2) .aphoto-del")
            page.wait_for_timeout(150)
            page.click("#albumDayGrid .aphoto:nth-child(2) .aphoto-del")
            page.wait_for_timeout(400)
            ok &= check("대표 사진 삭제 후 4장", page.evaluate(
                "() => document.querySelectorAll('#albumDayGrid .aphoto').length") == 4)
            ok &= check("달력 칸이 남은 첫 사진으로", cell_src(page, "2026-12-02") == LEGACY[:40],
                        cell_src(page, "2026-12-02"))
            ok &= check("뱃지도 첫 사진으로", cover_badge_idxs(page) == [0],
                        json.dumps(cover_badge_idxs(page)))

            # ── 6) 대표로 설정 → 되돌리기 ──
            page.click("#albumDayGrid .aphoto:nth-child(3) .aphoto-open")
            page.wait_for_timeout(300)
            page.click("#viewerCover")
            page.wait_for_timeout(250)
            ok &= check("3번째를 대표로", page.evaluate(
                "() => __planner.store.photoFor('2026-12-02').id") ==
                page.evaluate("() => __planner.store.photosFor('2026-12-02')[2].id"))
            page.click("#toastAction")
            page.wait_for_timeout(300)
            ok &= check("되돌리기로 원래 대표", page.evaluate(
                "() => __planner.store.photoFor('2026-12-02').id") ==
                page.evaluate("() => __planner.store.photosFor('2026-12-02')[0].id"))
            page.click("#viewerClose")
            page.wait_for_timeout(250)
            ok &= check("마지막까지 스크립트 오류 없음", not errs, "; ".join(errs[:2]))
            page.context.close()

            # ── 7) 사진이 한 장뿐이면 대표 뱃지 · 버튼이 이미 대표 ──
            page, errs = open_page(browser, base, {
                "2026-12-05-b2": {"iso": "2026-12-05", "imageDataUrl": NEW2, "caption": "",
                                  "createdAt": "2026-12-05T10:00:00.000Z",
                                  "updatedAt": "2026-12-05T10:00:00.000Z"},
            })
            page.click('[data-view="album"]')
            page.wait_for_timeout(300)
            page.click('[data-album-day="2026-12-05"]')
            page.wait_for_timeout(300)
            page.click("#albumDayGrid .aphoto-open")
            page.wait_for_timeout(300)
            ok &= check("한 장이면 바로 '✓ 대표 사진'", page.inner_text("#viewerCover") == "✓ 대표 사진",
                        page.inner_text("#viewerCover"))
            ok &= check("한 장짜리도 오류 없음", not errs, "; ".join(errs[:2]))
            page.context.close()

            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
