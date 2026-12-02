#!/usr/bin/env python3
"""우리의 주간 — 월간 달력 생일 라벨이 잘리지 않는지 확인합니다.

실행:
    cd couple-planner
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_birthday_month_label.py

월간 달력 칸은 좁아서 생일은 이모지 뒤 사람 이름만(🎂 희찬 / 🎂 병천) 보입니다.
주간 보드와 월간 아래 일간 패널은 예전처럼 🎂 희찬 생일 그대로입니다.
홈 화면 위젯도 같은 짧은 이름으로 넘어갑니다(APK 수정 없이 웹만으로 반영).
"""
import http.server
import json
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_FIREBASE = "window.PLANNER_FIREBASE_CONFIG={};"

MOBILE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2,
              is_mobile=True, has_touch=True)
DESKTOP = dict(viewport={"width": 1280, "height": 800})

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

BRIDGE_INIT = """
window.__widgetCalls = [];
window.OurweekBridge = {
  syncWidgetData: function (json) { window.__widgetCalls.push(String(json)); }
};
"""

CASES = [
    ("2027-01-21", "🎂 희찬", "🎂 희찬 생일"),
    ("2027-09-24", "🎂 병천", "🎂 병천 생일"),
]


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


def open_page(browser, base, device, bridge=False):
    ctx = browser.new_context(service_workers="block", **device)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.add_init_script(CLEAN_INIT)
    if bridge:
        page.add_init_script(BRIDGE_INIT)
    page.route("**/firebase-config.js*", lambda route: route.fulfill(
        status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
    page.goto(base, wait_until="networkidle")
    page.wait_for_timeout(260)
    return ctx, page, errors


def goto_month(page, iso):
    page.evaluate("""() => { window.__planner.view.mode = 'month'; window.__planner.render(); }""")
    page.wait_for_timeout(220)
    page.evaluate("""(iso) => {
      const v = window.__planner.view;
      v.monthAnchor = iso.slice(0, 7) + '-01';
      v.dayIso = iso;
      window.__planner.render();
    }""", iso)
    page.wait_for_timeout(400)


def check_month(page, iso, short, full):
    goto_month(page, iso)
    chip = page.evaluate("""(iso) => {
      const el = document.querySelector('.mcell[data-month-day="' + iso + '"] .chip-anniv');
      if (!el) return null;
      const node = el.querySelector('.chip-text');
      return { text: el.textContent.trim(), full: el.getAttribute('title') || '',
               clipped: !!node && node.scrollWidth > node.clientWidth + 0.5,
               bg: getComputedStyle(el).backgroundColor };
    }""", iso)
    assert chip, "%s 월간 칸에 생일 라벨이 없음" % iso
    assert chip["text"] == short, "%s 월간 생일 라벨 문구가 다름: %s" % (iso, chip)
    assert chip["full"] == full, "%s 월간 생일 라벨의 전체 문구가 다름: %s" % (iso, chip)
    assert not chip["clipped"], "%s 월간 생일 라벨이 칸에서 잘림: %s" % (iso, chip)
    assert chip["bg"] == "rgb(254, 243, 199)", "%s 생일 라벨이 노란 파스텔이 아님: %s" % (iso, chip)

    # 마우스를 올리면 전체 이름, 날짜를 누르면 아래 패널에도 전체 이름
    page.click('.mcell[data-month-day="%s"]' % iso)
    page.wait_for_timeout(300)
    panel = page.inner_text("#dayPanelList")
    assert full in panel, "%s 일간 패널에 생일 전체 이름이 없음: %s" % (iso, panel)


def test_month_label(device):
    httpd, base = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            try:
                for iso, short, full in CASES:
                    ctx, page, errors = open_page(browser, base, device)
                    check_month(page, iso, short, full)
                    assert not errors, "콘솔 오류: " + " | ".join(errors[:3])
                    ctx.close()
            finally:
                browser.close()
    finally:
        httpd.shutdown()


def test_week_keeps_full_title():
    """주간 보드는 그대로 🎂 희찬 생일 (사람이 '생일'까지 읽어야 하는 화면)"""
    httpd, base = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            try:
                ctx, page, errors = open_page(browser, base, DESKTOP)
                page.evaluate("""() => {
                  const v = window.__planner.view;
                  v.mode = 'week';
                  v.anchor = '2027-01-18';
                  window.__planner.render();
                }""")
                page.wait_for_timeout(340)
                row = page.evaluate("""() => {
                  const el = document.querySelector('.day[data-day="2027-01-21"] .task-anniv');
                  return el ? el.textContent.replace(/\\s+/g, ' ').trim() : null;
                }""")
                assert row and "🎂 희찬 생일" in row, "주간 생일 줄 제목이 다름: %s" % row
                assert not errors, "콘솔 오류: " + " | ".join(errors[:3])
                ctx.close()
            finally:
                browser.close()
    finally:
        httpd.shutdown()


def test_widget_gets_short_title():
    """홈 화면 위젯은 APK 수정 없이, 웹이 넘기는 제목만 짧아집니다."""
    httpd, base = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            try:
                ctx, page, errors = open_page(browser, base, MOBILE, bridge=True)
                page.wait_for_timeout(900)   # 위젯 동기화 디바운스
                calls = page.evaluate("() => (window.__widgetCalls || []).slice()")
                assert calls, "위젯으로 넘어간 데이터가 없음"
                payload = json.loads(calls[-1])
                for iso, short, full in CASES:
                    titles = [it["t"] for it in payload["days"].get(iso, [])]
                    if not titles:
                        continue          # 지금 보이는 3개월 범위 밖이면 넘어가지 않습니다
                    assert short in titles, "%s 위젯 생일 제목이 아님: %s" % (iso, titles)
                    assert full not in titles, "%s 위젯에 긴 생일 제목이 그대로 감: %s" % (iso, titles)
                assert not errors, "콘솔 오류: " + " | ".join(errors[:3])
                ctx.close()
            finally:
                browser.close()
    finally:
        httpd.shutdown()


def main():
    failures = []
    for name, fn in (
        ("month_label_desktop", lambda: test_month_label(DESKTOP)),
        ("month_label_mobile", lambda: test_month_label(MOBILE)),
        ("week_keeps_full_title", test_week_keeps_full_title),
        ("widget_gets_short_title", test_widget_gets_short_title),
    ):
        try:
            fn()
            print("PASS  %s" % name)
        except Exception as e:
            failures.append((name, e))
            print("FAIL  %s\n      %s" % (name, e))
    if failures:
        return 1
    print("\n%d/%d 통과" % (4, 4))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
