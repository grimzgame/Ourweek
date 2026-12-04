#!/usr/bin/env python3
"""Ourweek v31 — 사진 크게 보기: 사방 여백 균등 · 푸터 높이 고정 · 가벼운 버튼.

실행:
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_viewer_layout_v31.py

확인하는 것
  · 카드(.sheet-viewer) 전체 높이와 푸터(.viewer-foot) 높이가
    '대표로 설정' ↔ '✓ 대표 사진' 두 상태에서 1px도 다르지 않음
  · '대표로 설정' 버튼과 '✓ 대표 사진' 표시의 위·아래·높이가 같음
  · 사진(.viewer-frame) 상·하·좌·우 여백이 모두 같은 값 (모바일 16 · 데스크톱 18)
  · 한 줄 기록이 있는 사진도 사진 아래 간격이 좌우와 같음
  · 넘기기 버튼: 테두리 없음 · 터치 영역 44px 이상 · hover/active 때만 반응
  · 대표 버튼: 테두리 없는 밑줄 글자 버튼
  · 웹 빌드 32 / index ?v=32 / sw v32

스크린샷: downloads/ourweek-v31-viewer-fix-1.png (1/2 · 대표로 설정)
          downloads/ourweek-v31-viewer-fix-2.png (2/2 · ✓ 대표 사진)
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
OUT_DIR = os.path.join(os.path.dirname(ROOT), "downloads")
LOCAL_FIREBASE = "window.PLANNER_FIREBASE_CONFIG={};"
MOBILE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2,
              is_mobile=True, has_touch=True)
DESKTOP = dict(viewport={"width": 1280, "height": 900})

DAY = "2026-12-02"        # 사진 2장 (기록 없음) — 대표로 설정 ↔ ✓ 대표 사진
DAY_CAP = "2026-12-03"    # 사진 1장 + 한 줄 기록


def photo_data_url(color):
    im = Image.new("RGB", (640, 640), color)
    d = ImageDraw.Draw(im)
    d.rectangle([40, 40, 380, 380], fill=(252, 252, 252))
    d.rectangle([80, 420, 600, 600], fill=(255, 240, 210))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


P1 = photo_data_url((96, 140, 205))
P2 = photo_data_url((232, 176, 104))
PC = photo_data_url((126, 192, 140))


def photo(iso, data, hour, caption=""):
    return {"iso": iso, "imageDataUrl": data, "caption": caption,
            "createdAt": "%sT%02d:00:00.000Z" % (iso, hour),
            "updatedAt": "%sT%02d:00:00.000Z" % (iso, hour)}


PHOTOS = {
    DAY + "-p1": photo(DAY, P1, 9),          # 목록 첫 장 (대표 아님)
    DAY + "-p2": dict(photo(DAY, P2, 10), coverAt=1),   # 대표로 잡아 둔 둘째 사진
    DAY_CAP + "-c1": photo(DAY_CAP, PC, 9, "희찬이랑 한강 산책"),
}

TASKS = {
    "version": 1,
    "tasks": [
        {"id": "t1", "title": "희찬 연차", "time": "00:00", "who": "heechan",
         "date": "2026-12-04", "memo": ""},
    ],
    "settings": {"title": "우리의 주간", "weekStart": "mon"},
}


def seed_script():
    return """
(() => {
  try { localStorage.clear(); } catch (e) {}
  localStorage.setItem('couple-planner.v1', %s);
  localStorage.setItem('couple-planner.photos.v1', %s);
  sessionStorage.setItem('__fresh', '1');
})();
""" % (json.dumps(json.dumps(TASKS)), json.dumps(json.dumps(PHOTOS)))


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


def open_page(browser, url, **ctx_kw):
    ctx = browser.new_context(service_workers="block", **ctx_kw)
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
    page.wait_for_timeout(400)


def metrics(page):
    """카드·푸터·버튼 크기와 사진 둘레 여백을 한 번에 읽습니다."""
    return page.evaluate("""() => {
      const r = (el) => { const b = el.getBoundingClientRect();
        return {x: b.x, y: b.y, w: b.width, h: b.height, top: b.top, bottom: b.bottom,
                left: b.left, right: b.right}; };
      const cs = (el) => getComputedStyle(el);
      const sheet = document.querySelector('#viewer');
      const body = document.querySelector('.viewer-body');
      const frame = document.querySelector('#viewerFrame');
      const foot = document.querySelector('.viewer-foot');
      const cover = document.querySelector('#viewerCover');
      const nav = document.querySelector('#viewerNext');
      const prev = document.querySelector('#viewerPrev');
      const text = document.querySelector('#viewerText');
      const bs = cs(body);
      const bsBox = body.getBoundingClientRect();
      const fr = frame.getBoundingClientRect();
      const pt = parseFloat(bs.paddingTop), pb = parseFloat(bs.paddingBottom);
      const pl = parseFloat(bs.paddingLeft), pr = parseFloat(bs.paddingRight);
      const bt = parseFloat(bs.borderTopWidth), bl = parseFloat(bs.borderLeftWidth);
      const bb = parseFloat(bs.borderBottomWidth), br = parseFloat(bs.borderRightWidth);
      const textShown = text && cs(text).display !== 'none' && text.getBoundingClientRect().height > 0;
      const capLabel = document.querySelector('.viewer-cap-label');
      return {
        sheet: r(document.querySelector('#viewer')),
        foot: r(foot),
        cover: r(cover),
        nav: r(nav),
        prev: r(prev),
        frame: r(frame),
        body: r(body),
        pad: {top: pt, bottom: pb, left: pl, right: pr},
        gap: {
          left: fr.left - (bsBox.left + bl),
          right: (bsBox.right - br) - fr.right,
          top: fr.top - (bsBox.top + bt),
          bottom: (bsBox.bottom - bb) - fr.bottom
        },
        capGap: textShown ? (text.getBoundingClientRect().top - fr.bottom) : null,
        coverText: cover.textContent.trim(),
        coverDisabled: cover.disabled,
        coverStyle: {
          border: cs(cover).borderTopWidth,
          decoration: cs(cover).textDecorationLine,
          fontSize: cs(cover).fontSize
        },
        navStyle: {
          border: cs(nav).borderTopWidth,
          bg: cs(nav).backgroundColor,
          width: nav.getBoundingClientRect().width,
          height: nav.getBoundingClientRect().height
        }
      };
    }""")


def near(a, b, tol=0.02):
    return abs(a - b) <= tol


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()

            # ── 0) 빌드 ──
            page, errs = open_page(browser, base, **MOBILE)
            ok &= check("웹 빌드 32", page.evaluate(
                "() => document.querySelector('meta[name=app-build]').getAttribute('content')") == "32")
            ok &= check("index 가 app.js?v=32 로 부름", page.evaluate(
                "() => !!document.querySelector('script[src=\"js/app.js?v=32\"]')"))
            sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
            ok &= check("sw.js v32 캐시", "ourweek-v32" in sw and "./js/app.js?v=32" in sw)

            # ── 1) 1/2 (대표로 설정) ──
            open_day(page, DAY, 1)
            a = metrics(page)
            ok &= check("1/2 에서 '대표로 설정'", a["coverText"] == "대표로 설정" and not a["coverDisabled"],
                        a["coverText"] + " · " + page.inner_text("#viewerMeta"))
            page.screenshot(path=os.path.join(OUT_DIR, "ourweek-v31-viewer-fix-1.png"))

            # ── 2) 2/2 (✓ 대표 사진) ──
            page.click("#viewerNext")
            page.wait_for_timeout(420)
            b = metrics(page)
            ok &= check("2/2 에서 '✓ 대표 사진'", b["coverText"] == "✓ 대표 사진" and b["coverDisabled"],
                        b["coverText"] + " · " + page.inner_text("#viewerMeta"))
            page.screenshot(path=os.path.join(OUT_DIR, "ourweek-v31-viewer-fix-2.png"))

            # ── 3) 같은 사진에서 상태만 바꿔도 높이가 그대로 ──
            page.click("#viewerPrev")
            page.wait_for_timeout(420)
            page.click("#viewerCover")          # 1/2 사진을 대표로 → '✓ 대표 사진'
            page.wait_for_timeout(420)
            c = metrics(page)
            ok &= check("같은 사진이 '✓ 대표 사진'으로 바뀜", c["coverText"] == "✓ 대표 사진" and c["coverDisabled"],
                        c["coverText"] + " · " + page.inner_text("#viewerMeta"))

            # ── 4) 카드·푸터 높이 1px 고정 (같은 사진: 대표로 설정 → ✓ 대표 사진) ──
            ok &= check("카드 높이 동일 (대표로 설정 ↔ ✓ 대표 사진)",
                        c["sheet"]["h"] == a["sheet"]["h"],
                        "%.2f / %.2f" % (a["sheet"]["h"], c["sheet"]["h"]))
            ok &= check("푸터 높이 동일", c["foot"]["h"] == a["foot"]["h"],
                        "%.2f / %.2f" % (a["foot"]["h"], c["foot"]["h"]))
            ok &= check("푸터 위쪽 위치 동일", c["foot"]["top"] == a["foot"]["top"],
                        "%.2f / %.2f" % (a["foot"]["top"], c["foot"]["top"]))
            ok &= check("대표 버튼 높이 동일", c["cover"]["h"] == a["cover"]["h"],
                        "%.2f / %.2f" % (a["cover"]["h"], c["cover"]["h"]))
            ok &= check("대표 버튼 위·아래 자리 동일",
                        c["cover"]["top"] == a["cover"]["top"] and c["cover"]["bottom"] == a["cover"]["bottom"],
                        "top %.2f/%.2f bottom %.2f/%.2f" % (a["cover"]["top"], c["cover"]["top"],
                                                            a["cover"]["bottom"], c["cover"]["bottom"]))
            ok &= check("넘기기 버튼 높이 동일", c["nav"]["h"] == a["nav"]["h"],
                        "%.2f / %.2f" % (a["nav"]["h"], c["nav"]["h"]))
            ok &= check("넘기기 버튼 아래 자리 동일", c["nav"]["bottom"] == a["nav"]["bottom"],
                        "%.2f / %.2f" % (a["nav"]["bottom"], c["nav"]["bottom"]))
            ok &= check("사진 영역 높이 동일 (찌그러짐 없음)",
                        c["frame"]["h"] == a["frame"]["h"] and c["frame"]["w"] == a["frame"]["w"],
                        "%.2f x %.2f / %.2f x %.2f" % (a["frame"]["w"], a["frame"]["h"],
                                                       c["frame"]["w"], c["frame"]["h"]))
            ok &= check("다른 사진으로 넘겨도 카드 높이 그대로", b["sheet"]["h"] == a["sheet"]["h"],
                        "%.2f / %.2f" % (a["sheet"]["h"], b["sheet"]["h"]))

            # ── 5) 사진 사방 여백 동일 (모바일 16) ──
            g = c["gap"]
            ok &= check("본문 패딩이 사방 같은 값 (모바일 16px)",
                        c["pad"]["top"] == c["pad"]["bottom"] == c["pad"]["left"] == c["pad"]["right"] == 16,
                        str(c["pad"]))
            ok &= check("사진 상·하·좌·우 여백 모두 16px",
                        near(g["top"], 16) and near(g["bottom"], 16)
                        and near(g["left"], 16) and near(g["right"], 16),
                        "상 %.2f · 하 %.2f · 좌 %.2f · 우 %.2f" % (g["top"], g["bottom"], g["left"], g["right"]))

            # ── 6) 버튼 생김새 ──
            ok &= check("넘기기 버튼 테두리 없음", float(c["navStyle"]["border"].replace("px", "")) == 0,
                        c["navStyle"]["border"])
            ok &= check("넘기기 버튼 터치 영역 44px 이상 (가로·세로)",
                        c["navStyle"]["width"] >= 44 and c["navStyle"]["height"] >= 44,
                        "%.1f x %.1f" % (c["navStyle"]["width"], c["navStyle"]["height"]))
            ok &= check("넘기기 버튼 기본 배경 투명",
                        c["navStyle"]["bg"].startswith("rgba(0, 0, 0, 0)"), c["navStyle"]["bg"])
            ok &= check("대표 버튼 테두리 없음", float(c["coverStyle"]["border"].replace("px", "")) == 0,
                        c["coverStyle"]["border"])
            ok &= check("대표 버튼은 밑줄 글자", a["coverStyle"]["decoration"] == "underline",
                        a["coverStyle"]["decoration"])
            ok &= check("✓ 상태는 밑줄 없이 조용히", c["coverStyle"]["decoration"] == "none",
                        c["coverStyle"]["decoration"])
            base_nav = page.evaluate("() => getComputedStyle(document.querySelector('#viewerNext')).color")
            page.hover("#viewerNext")
            page.wait_for_timeout(220)
            hover_nav = page.evaluate("() => getComputedStyle(document.querySelector('#viewerNext')).color")
            ok &= check("넘기기 버튼: hover 때만 살짝 진해짐 (기본 테두리·배경 없음)",
                        hover_nav != base_nav,
                        base_nav + " → " + hover_nav)

            # ── 7) 한 줄 기록이 있는 사진도 사진 아래 간격이 같음 ──
            page.click("#viewerClose")
            page.wait_for_timeout(250)
            open_day(page, DAY_CAP, 1)
            d = metrics(page)
            ok &= check("기록 있는 사진: 아래 간격도 16px", d["capGap"] is not None and near(d["capGap"], 16),
                        "%.2f" % (d["capGap"] if d["capGap"] is not None else -1))
            ok &= check("기록 있는 사진: 상·좌·우 16px",
                        near(d["gap"]["top"], 16) and near(d["gap"]["left"], 16) and near(d["gap"]["right"], 16),
                        "상 %.2f · 좌 %.2f · 우 %.2f" % (d["gap"]["top"], d["gap"]["left"], d["gap"]["right"]))
            ok &= check("오류 없음", not errs, "; ".join(errs[:2]))
            page.context.close()

            # ── 8) 데스크톱에서도 사방 18px · 버튼 모양 ──
            page, errs2 = open_page(browser, base, **DESKTOP)
            open_day(page, DAY, 1)
            e = metrics(page)
            g2 = e["gap"]
            ok &= check("데스크톱: 사진 사방 여백 18px",
                        near(g2["top"], 18) and near(g2["bottom"], 18)
                        and near(g2["left"], 18) and near(g2["right"], 18),
                        "상 %.2f · 하 %.2f · 좌 %.2f · 우 %.2f" % (g2["top"], g2["bottom"], g2["left"], g2["right"]))
            ok &= check("데스크톱: 넘기기 버튼 테두리 없음", float(e["navStyle"]["border"].replace("px", "")) == 0,
                        e["navStyle"]["border"])
            ok &= check("데스크톱: 오류 없음", not errs2, "; ".join(errs2[:2]))
            page.context.close()

            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
