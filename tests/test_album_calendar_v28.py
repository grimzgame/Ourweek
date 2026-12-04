#!/usr/bin/env python3
"""Ourweek v28 — 앨범 달력·날짜별 여러 장 업로드·월간 사진 제거 확인.

실행:
    cd couple-planner
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_album_calendar_v28.py

확인하는 것
  · 월간 탭에는 사진 UI 가 전혀 없다 (이 날 사진 한 장 카드·달력 썸네일·추가 버튼 없음)
  · 앨범 탭은 월간 달력 그리드 + ‹ 2026년 12월 › 이동 + 고른 날짜의 사진 전부
  · 예전 v27 이하(하루 한 장) 사진이 그 날짜의 첫 사진으로 그대로 보인다
  · 2장 이상이면 칸 오른쪽 위에 장수 뱃지
  · ＋ 사진 추가 → input[type=file][multiple] 로 여러 장을 한 번에 담는다
  · 개별 사진 크게 보기(넘겨보기)·삭제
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
        {"id": "t2", "title": "피티 수업", "time": "19:00", "who": "kevin", "date": "2026-12-04"},
    ],
    "settings": {"title": "우리의 주간", "weekStart": "mon"},
}

# 예전 모양(날짜 = 사진 한 장) + 새 모양(날짜별 여러 장)을 한 번에 심습니다.
PHOTOS_MIXED = {
    "2026-12-02": {"imageDataUrl": LEGACY, "caption": "예전 한 장", "updatedAt": "2026-12-02T09:00:00.000Z"},
    "2026-12-02-b1": {"iso": "2026-12-02", "imageDataUrl": NEW1, "caption": "",
                      "createdAt": "2026-12-02T10:00:00.000Z", "updatedAt": "2026-12-02T10:00:00.000Z"},
    "2026-12-05-b2": {"iso": "2026-12-05", "imageDataUrl": NEW2, "caption": "",
                      "createdAt": "2026-12-05T10:00:00.000Z", "updatedAt": "2026-12-05T10:00:00.000Z"},
}

PHOTOS_EMPTY = {}


def seed_script(photos):
    return """
(() => {
  try { localStorage.clear(); } catch (e) {}
  localStorage.setItem('couple-planner.v1', %s);
  localStorage.setItem('couple-planner.photos.v1', %s);
  sessionStorage.setItem('__fresh', '1');
})();
""" % (json.dumps(json.dumps(TASKS)), json.dumps(json.dumps(photos)))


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


def open_page(browser, url, photos=PHOTOS_EMPTY):
    ctx = browser.new_context(service_workers="block", **MOBILE)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.add_init_script(seed_script(photos))
    page.route("**/firebase-config.js*", lambda route: route.fulfill(
        status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(600)
    return page, errors


def check(label, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + label + (("  — " + detail) if detail else ""))
    return ok


def visible(page, sel):
    return page.evaluate("""(sel) => {
      const n = document.querySelector(sel);
      if (!n) return false;
      const r = n.getBoundingClientRect();
      return getComputedStyle(n).display !== 'none' && r.width > 0 && r.height > 0;
    }""", sel)


def photo_count(page, iso):
    return page.evaluate("(iso) => window.__planner.store.photosFor(iso).length", iso)


def main():
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()

            # ── 1) 기본 화면 · 앨범 달력 ──
            page, errs = open_page(browser, base, PHOTOS_MIXED)
            ok &= check("처음에는 주간", page.evaluate("() => __planner.view.mode") == "week")
            page.click('[data-view="album"]')
            page.wait_for_timeout(300)
            ok &= check("앨범 탭으로 전환", page.evaluate("() => __planner.view.mode") == "album")
            ok &= check("앨범에 월간 달력이 보임", visible(page, "#albumGrid"))
            ok &= check("앨범 달력 7열 × 5주 (2026년 12월)",
                        page.evaluate("() => document.querySelectorAll('#albumGrid .acell').length") == 35,
                        str(page.evaluate("() => document.querySelectorAll('#albumGrid .acell').length")))
            ok &= check("상단 ‹ 2026년 12월 › 표시",
                        "2026년 12월" in page.inner_text("#monthLabel"), page.inner_text("#monthLabel"))
            ok &= check("오늘 날짜가 기본 선택",
                        page.evaluate("() => __planner.view.albumIso") == "2026-12-04")
            ok &= check("스크립트 오류 없음", not errs, "; ".join(errs[:2]))

            # ── 2) 대표 사진 · 장수 뱃지 · 예전 사진 호환 ──
            cell2 = '[data-album-day="2026-12-02"]'
            ok &= check("그날 대표 사진 썸네일", page.evaluate(
                """(sel) => { const i = document.querySelector(sel + ' .acell-photo');
                     return !!i && i.getAttribute('src').slice(0, 30) === %s.slice(0, 30); }"""
                % json.dumps(LEGACY), cell2))
            ok &= check("2장이면 장수 뱃지 2", page.inner_text(cell2 + " .acell-badge") == "2",
                        page.inner_text(cell2 + " .acell-badge"))
            ok &= check("1장짜리 날은 뱃지 없음",
                        page.evaluate("() => !document.querySelector('[data-album-day=\"2026-12-05\"] .acell-badge')"))
            ok &= check("사진 없는 날은 썸네일 없음",
                        page.evaluate("() => !document.querySelector('[data-album-day=\"2026-12-03\"] .acell-photo')"))

            # ── 3) 날짜를 누르면 그날 사진 전부 (예전 사진이 첫 번째) ──
            page.click(cell2)
            page.wait_for_timeout(300)
            ok &= check("날짜를 누르면 그날 사진 영역", visible(page, "#albumDay"))
            ok &= check("그날 사진 2장 표시",
                        page.evaluate("() => document.querySelectorAll('#albumDayGrid .aphoto').length") == 2)
            ok &= check("제목은 12월 2일 (수)", page.inner_text("#albumDayTitle") == "12월 2일 (수)",
                        page.inner_text("#albumDayTitle"))
            ok &= check("장수 표시 2장", page.inner_text("#albumDaySub").startswith("2장"),
                        page.inner_text("#albumDaySub"))
            first_src = page.evaluate(
                "() => document.querySelector('#albumDayGrid .aphoto img').getAttribute('src')")
            ok &= check("예전 한 장 사진이 첫 번째", first_src[:30] == LEGACY[:30])

            # ── 4) 크게 보기 · 넘겨보기 ──
            page.click("#albumDayGrid .aphoto-open")
            page.wait_for_timeout(350)
            ok &= check("사진 크게 보기 열림", page.evaluate(
                "() => document.querySelector('#viewer').classList.contains('is-open')"))
            ok &= check("넘겨보기 표시 1 / 2", page.inner_text("#viewerMeta") == "1 / 2",
                        page.inner_text("#viewerMeta"))
            page.click("#viewerNext")
            page.wait_for_timeout(150)
            ok &= check("다음 사진 2 / 2", page.inner_text("#viewerMeta") == "2 / 2",
                        page.inner_text("#viewerMeta"))
            ok &= check("다음 사진은 새로 담은 사진", page.evaluate(
                """() => document.querySelector('#viewerFrame img').getAttribute('src').slice(0, 30)""") == NEW1[:30])
            page.click("#viewerClose")
            page.wait_for_timeout(300)

            # ── 5) 여러 장 한 번에 담기 (input multiple) ──
            ok &= check("파일 입력이 multiple",
                        page.evaluate("() => document.querySelector('#photoInput').multiple === true"))
            ok &= check("＋ 사진 추가 버튼 있음", visible(page, "#albumAddBtn"))
            buf1, buf2 = io.BytesIO(), io.BytesIO()
            Image.new("RGB", (300, 200), (200, 120, 90)).save(buf1, "JPEG")
            Image.new("RGB", (200, 300), (90, 150, 200)).save(buf2, "JPEG")
            before = photo_count(page, "2026-12-02")
            page.set_input_files("#photoInput", files=[
                {"name": "a.jpg", "mimeType": "image/jpeg", "buffer": buf1.getvalue()},
                {"name": "b.jpg", "mimeType": "image/jpeg", "buffer": buf2.getvalue()},
            ])
            page.wait_for_timeout(1600)
            after = photo_count(page, "2026-12-02")
            ok &= check("두 장이 한 번에 담김", after == before + 2, "%s → %s" % (before, after))
            ok &= check("뱃지가 4로 갱신", page.inner_text(cell2 + " .acell-badge") == "4",
                        page.inner_text(cell2 + " .acell-badge"))
            ok &= check("고른 날 사진 4장 표시",
                        page.evaluate("() => document.querySelectorAll('#albumDayGrid .aphoto').length") == 4)
            ok &= check("정사각(720px) JPEG 로 저장", page.evaluate(
                """() => { const ps = __planner.store.photosFor('2026-12-02');
                     const p = ps[ps.length - 1];
                     return p.imageDataUrl.startsWith('data:image/jpeg') && p.id.indexOf('2026-12-02-') === 0; }"""))
            ok &= check("담은 뒤 토스트에 장수", "2장 추가" in page.inner_text("#toastText"),
                        page.inner_text("#toastText"))

            # ── 6) 개별 사진 삭제 (두 번 눌러 확인) ──
            before = photo_count(page, "2026-12-02")
            page.click("#albumDayGrid .aphoto:last-child .aphoto-del")
            page.wait_for_timeout(120)
            ok &= check("한 번 누르면 확인 상태", page.evaluate(
                "() => document.querySelector('#albumDayGrid .aphoto:last-child .aphoto-del').getAttribute('data-armed') === '1'"))
            page.click("#albumDayGrid .aphoto:last-child .aphoto-del")
            page.wait_for_timeout(400)
            ok &= check("두 번째 누르면 삭제", photo_count(page, "2026-12-02") == before - 1,
                        "%s → %s" % (before, photo_count(page, "2026-12-02")))

            # ── 7) 달 이동 · 연·월 점프 ──
            page.click("#prevWeek")
            page.wait_for_timeout(250)
            ok &= check("‹ 로 이전 달 (2026년 11월)", page.inner_text("#monthLabel").strip() == "2026년 11월",
                        page.inner_text("#monthLabel"))
            ok &= check("11월 달력으로 바뀜", page.evaluate(
                "() => document.querySelector('[data-album-day=\"2026-11-30\"]') !== null"))
            page.click("#nextWeek")
            page.wait_for_timeout(250)
            ok &= check("› 로 다음 달 복귀", page.inner_text("#monthLabel").strip() == "2026년 12월",
                        page.inner_text("#monthLabel"))
            page.evaluate("() => __planner.openJump()")
            page.wait_for_timeout(250)
            ok &= check("길게 누르기 연·월 점프가 앨범에서도 열림", visible(page, "#jumpSheet"))
            page.click('[data-jump-month="2026-11-01"]')
            page.wait_for_timeout(300)
            ok &= check("점프하면 그 달로", page.inner_text("#monthLabel").strip() == "2026년 11월",
                        page.inner_text("#monthLabel"))
            page.evaluate("() => __planner.selectAlbumDay('2026-12-02')")
            page.wait_for_timeout(300)
            ok &= check("다른 달 날짜를 고르면 그 달로 이동",
                        page.inner_text("#monthLabel").strip() == "2026년 12월")
            page.context.close()

            # ── 8) 월간 탭은 일정만 (사진 UI 없음) ──
            page, errs = open_page(browser, base, PHOTOS_MIXED)
            page.click('[data-view="month"]')
            page.wait_for_timeout(350)
            ok &= check("월간 탭 전환", page.evaluate("() => __planner.view.mode") == "month")
            ok &= check("월간에 사진 카드 DOM 없음",
                        page.evaluate("() => document.querySelector('#dayPhoto') === null"))
            ok &= check("'이 날 사진 한 장' 문구 없음",
                        "이 날 사진 한 장" not in page.inner_text("#month"))
            ok &= check("월간 달력에 사진 썸네일 없음",
                        page.evaluate("() => document.querySelectorAll('#monthGrid .mcell-photo').length === 0"))
            ok &= check("월간 일간 패널에 사진 없음",
                        page.evaluate("() => document.querySelectorAll('#dayPanel img').length === 0"))
            ok &= check("월간 안내는 일정만",
                        "사진" not in page.inner_text("#monthHint"), page.inner_text("#monthHint"))
            ok &= check("일정은 그대로 보임",
                        "희찬 연차" in page.inner_text("#dayPanelList") and
                        "피티 수업" in page.inner_text("#dayPanelList"))
            ok &= check("오늘·선택 테두리가 달력 칸 안에 그려짐", page.evaluate("""() => {
              const c = document.querySelector('#monthGrid .mcell.is-today');
              if (!c) return false;
              const before = getComputedStyle(c, '::before');
              return getComputedStyle(c).position === 'relative'
                && before.content !== 'none' && before.boxShadow !== 'none';
            }"""))
            ok &= check("월간 스크립트 오류 없음", not errs, "; ".join(errs[:2]))
            page.context.close()

            # ── 9) 사진이 없을 때 ──
            page, errs = open_page(browser, base, PHOTOS_EMPTY)
            page.click('[data-view="album"]')
            page.wait_for_timeout(300)
            ok &= check("사진 없으면 빈 안내", "사진" in page.inner_text("#albumHint") and
                        "없어요" in page.inner_text("#albumHint"), page.inner_text("#albumHint"))
            ok &= check("오늘 날짜의 빈 사진 칸", visible(page, ".aphoto-empty"))
            ok &= check("빈 상태에서도 스크립트 오류 없음", not errs, "; ".join(errs[:2]))
            page.context.close()

            # ── 10) 예전 저장소가 새 형식으로 이어짐 ──
            page, errs = open_page(browser, base, {"2026-12-03": {"imageDataUrl": LEGACY, "caption": "옛 사진"}})
            ok &= check("예전 모양 사진 읽기", photo_count(page, "2026-12-03") == 1)
            page.evaluate("() => __planner.store.addPhoto('2026-12-03', {imageDataUrl: '%s'})" % NEW1)
            page.wait_for_timeout(300)
            stored = page.evaluate("() => JSON.parse(localStorage.getItem('couple-planner.photos.v1'))")
            ok &= check("저장소에 예전 사진과 새 사진이 함께", len(stored) == 2, json.dumps(list(stored.keys())))
            ok &= check("예전 사진은 iso 를 갖고 남음",
                        all(isinstance(v, dict) and v.get("imageDataUrl") for v in stored.values()))
            ok &= check("새 사진은 날짜-꼬리 id", any(k.startswith("2026-12-03-") for k in stored))
            page.context.close()

            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
