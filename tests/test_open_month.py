#!/usr/bin/env python3
"""우리의 주간 — 위젯을 눌러 들어왔을 때 '월간' 화면으로 열리는지 확인합니다.

실행:
    cd couple-planner
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_open_month.py

앱(안드로이드)은 두 가지 경로로 월간을 요청합니다.
  1) 앱이 꺼져 있을 때  → https://ourplanesss.firebaseapp.com/?view=month 로 엽니다
  2) 앱이 켜져 있을 때  → onNewIntent 에서 __planner.setMode('month') 를 실행합니다
     (웹 쪽 도우미: __planner.openMonth())
그 밖의 링크(?tab=month)로도 열 수 있어야 하고, 주소는 열린 뒤 깔끔히 정리되어야 합니다.
"""
import http.server
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_FIREBASE = "window.PLANNER_FIREBASE_CONFIG={};"
MOBILE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2,
              is_mobile=True, has_touch=True)

CLEAN_INIT = """
(() => {
  try {
    if (!sessionStorage.getItem('__fresh')) {
      localStorage.clear();
      sessionStorage.setItem('__fresh', '1');
    }
  } catch (e) {}
})();
"""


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
    page.add_init_script(CLEAN_INIT)
    page.route("**/firebase-config.js*", lambda route: route.fulfill(
        status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(700)
    return page, errors


def mode(page):
    return page.evaluate("() => window.__planner && window.__planner.view.mode")


def check(label, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + label + (("  — " + detail) if detail else ""))
    return ok


def main():
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()

            # 1) 앱이 꺼져 있을 때 여는 주소 (?view=month)
            page, errs = open_page(browser, base + "?view=month")
            ok &= check("?view=month 로 열면 월간", mode(page) == "month", str(mode(page)))
            ok &= check("주소에서 view 파라미터 제거",
                        "view=" not in page.url, page.url)
            ok &= check("스크립트 오류 없음", not errs, "; ".join(errs[:2]))
            page.context.close()

            # 2) 링크용 ?tab=month
            page, errs = open_page(browser, base + "?tab=month")
            ok &= check("?tab=month 로 열어도 월간", mode(page) == "month", str(mode(page)))
            ok &= check("주소에서 tab 파라미터 제거", "tab=" not in page.url, page.url)
            page.context.close()

            # 3) 앱이 켜져 있을 때 (onNewIntent) — setMode('month') 와 같은 호출
            page, errs = open_page(browser, base)
            ok &= check("기본은 주간", mode(page) == "week", str(mode(page)))
            page.evaluate("() => window.__planner.setMode('month')")
            page.wait_for_timeout(250)
            ok &= check("setMode('month') 로 월간 전환", mode(page) == "month", str(mode(page)))
            ok &= check("월간 화면이 실제로 보임",
                        page.evaluate("() => !!document.querySelector('#month') && "
                                      "getComputedStyle(document.querySelector('#month')).display !== 'none'"))
            page.context.close()

            # 4) 위젯용 도우미 openMonth()
            page, errs = open_page(browser, base)
            ok &= check("openMonth 도우미 있음",
                        page.evaluate("() => typeof window.__planner.openMonth === 'function'"))
            page.evaluate("() => window.__planner.openMonth()")
            page.wait_for_timeout(250)
            ok &= check("openMonth() 로 월간 전환", mode(page) == "month", str(mode(page)))
            page.context.close()

            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
