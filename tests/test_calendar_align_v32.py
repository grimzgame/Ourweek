#!/usr/bin/env python3
"""Ourweek v32 — 월간 탭 ↔ 앨범 탭 달력이 1px도 움직이지 않는지.

실행:
    cd ourweek-work
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_calendar_align_v32.py

확인하는 것 (모바일 390×844)
  · 요일 헤더 7칸의 x/y/너비가 월간과 앨범에서 같다
  · 달력 그리드(#monthGrid ↔ #albumGrid)의 x/y/너비/높이·상하 패딩이 같다
  · 각 주 행의 top·height 가 같다 (5주·6주 달 모두)
  · 각 날짜 숫자의 중심 좌표가 같다 (앨범도 가운데 정렬)
  · 오늘 검은 원(4)의 자리·크기가 같다
  · 달력 아래 구분선('12월 4일' 위 검은 선)의 y 가 같다
  · 사진이 있는 날·장수 뱃지가 있는 날도 행 높이·날짜 자리가 그대로다
  · 웹 빌드 32 / index ?v=32 / sw v32

스크린샷: downloads/ourweek-v32-month-tab.png, downloads/ourweek-v32-album-tab.png
"""
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
from test_album_calendar_v28 import (  # noqa: E402
    TASKS, PHOTOS_MIXED, LOCAL_FIREBASE, MOBILE, seed_script, photo_data_url, check, visible,
)

OUT_DIR = os.path.join(os.path.dirname(ROOT), "downloads")
TOL = 1.0          # '1px 오차 없이' — 1px 미만이면 통과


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


SHOT_JS = r"""
() => {
  const mode = window.__planner.view.mode;
  const album = mode === 'album';
  const R = el => { const r = el.getBoundingClientRect();
    return {x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2),
            cx: +(r.x + r.width / 2).toFixed(2), cy: +(r.y + r.height / 2).toFixed(2),
            bottom: +(r.y + r.height).toFixed(2), right: +(r.x + r.width).toFixed(2)}; };
  const wd = document.querySelector(album ? '#albumWeekdays' : '#monthWeekdays');
  const grid = document.querySelector(album ? '#albumGrid' : '#monthGrid');
  const panel = document.querySelector(album ? '#albumDay' : '#dayPanel');
  const numSel = '.mcell-num';
  const cells = [...grid.children];
  const rows = [];
  cells.forEach(c => {
    const r = R(c);
    const key = Math.round(r.y * 100) / 100;
    const row = rows.find(x => Math.abs(x.top - key) < 0.5);
    if (row) { row.h = Math.max(row.h, r.h); row.n++; }
    else rows.push({top: key, h: r.h, n: 1});
  });
  const cs = getComputedStyle(grid);
  return {
    mode: mode,
    weekdays: [...wd.children].map(R),
    weekdaysBox: R(wd),
    grid: R(grid),
    gridPad: cs.paddingTop + ' ' + cs.paddingRight + ' ' + cs.paddingBottom + ' ' + cs.paddingLeft,
    gridGap: cs.rowGap + ' ' + cs.columnGap,
    rows: rows,
    cellCount: cells.length,
    cells: cells.map(c => ({day: c.getAttribute('data-month-day') || c.getAttribute('data-album-day'),
                            cls: c.className, box: R(c),
                            num: c.querySelector(numSel) ? R(c.querySelector(numSel)) : null,
                            hasPhoto: !!c.querySelector('.acell-photo'),
                            badge: c.querySelector('.acell-badge') ? c.querySelector('.acell-badge').textContent : null})),
    today: (() => { const t = grid.querySelector('.is-today'); if (!t) return null;
      const n = t.querySelector(numSel); const s = getComputedStyle(n);
      return {cell: R(t), num: R(n), bg: s.backgroundColor, radius: s.borderRadius}; })(),
    dividerY: (panel && !panel.hidden) ? +panel.getBoundingClientRect().top.toFixed(2) : null,
    hintY: (() => { const h = document.querySelector(album ? '#albumHint' : '#monthHint');
      return getComputedStyle(h).display === 'none' ? null : +h.getBoundingClientRect().top.toFixed(2); })(),
  };
}
"""


def diffs(a_list, b_list, key=None):
    """같은 순서의 두 값 목록에서 가장 큰 차이."""
    worst, where = 0.0, ""
    for i, (a, b) in enumerate(zip(a_list, b_list)):
        if key:
            a, b = a[key], b[key]
        d = abs(a - b)
        if d > worst:
            worst, where = d, "[%d] %s vs %s" % (i, a, b)
    return worst, where


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    httpd, base = serve()
    ok = True
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(service_workers="block", **MOBILE)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.add_init_script(seed_script(PHOTOS_MIXED))
            page.route("**/firebase-config.js*", lambda r: r.fulfill(
                status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
            page.goto(base, wait_until="networkidle")
            page.wait_for_timeout(700)

            # ── 0) 빌드 ──
            ok &= check("웹 빌드 32", page.evaluate(
                "() => document.querySelector('meta[name=app-build]').getAttribute('content')") == "32")
            ok &= check("index 가 app.js?v=32 로 부름", page.evaluate(
                "() => !!document.querySelector('script[src=\"js/app.js?v=32\"]')"))
            sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
            ok &= check("sw.js v32 캐시", "ourweek-v32" in sw and "./js/app.js?v=32" in sw)

            # ── 1) 2026년 12월 (5주) — 월간 → 앨범 ──
            page.click('[data-view="month"]')
            page.wait_for_timeout(450)
            month = page.evaluate(SHOT_JS)
            ok &= check("월간 달력이 보임", visible(page, "#monthGrid"))
            page.screenshot(path=os.path.join(OUT_DIR, "ourweek-v32-month-tab.png"))
            page.click('[data-view="album"]')
            page.wait_for_timeout(650)
            album = page.evaluate(SHOT_JS)
            page.screenshot(path=os.path.join(OUT_DIR, "ourweek-v32-album-tab.png"))

            ok &= check("앨범 달력이 보임", visible(page, "#albumGrid"))
            ok &= check("두 탭 모두 7×5칸", month["cellCount"] == 35 and album["cellCount"] == 35,
                        "%s / %s" % (month["cellCount"], album["cellCount"]))

            # 요일 헤더 7칸
            worst = 0.0
            for i in range(7):
                for k in ("x", "y", "w", "h", "cx", "cy"):
                    worst = max(worst, abs(month["weekdays"][i][k] - album["weekdays"][i][k]))
            ok &= check("요일 헤더 7칸 x/y/너비 일치 (<1px)", worst < TOL, "최대 차이 %.2fpx" % worst)

            # 그리드 박스·패딩
            gw = max(abs(month["grid"][k] - album["grid"][k]) for k in ("x", "y", "w", "h"))
            ok &= check("달력 그리드 박스 일치 (<1px)", gw < TOL, "최대 차이 %.2fpx" % gw)
            ok &= check("달력 그리드 패딩 같음", month["gridPad"] == album["gridPad"],
                        "%s / %s" % (month["gridPad"], album["gridPad"]))

            # 주 행 top / height
            ok &= check("주 행 개수 같음 (5주)", len(month["rows"]) == len(album["rows"]) == 5,
                        "%s / %s" % (len(month["rows"]), len(album["rows"])))
            rt = max(max(abs(a["top"] - b["top"]), abs(a["h"] - b["h"]))
                     for a, b in zip(month["rows"], album["rows"]))
            ok &= check("각 주 행 top·height 일치 (<1px)", rt < TOL, "최대 차이 %.2fpx" % rt)

            # 칸·날짜 숫자
            cw = 0.0
            for a, b in zip(month["cells"], album["cells"]):
                for k in ("x", "y", "w", "h"):
                    cw = max(cw, abs(a["box"][k] - b["box"][k]))
            ok &= check("칸 35개 위치·크기 일치 (<1px)", cw < TOL, "최대 차이 %.2fpx" % cw)

            worst, where = 0.0, ""
            for a, b in zip(month["cells"], album["cells"]):
                for k in ("cx", "cy", "x", "y", "w", "h"):
                    d = abs(a["num"][k] - b["num"][k])
                    if d > worst:
                        worst, where = d, "%s %s" % (a["day"], k)
            ok &= check("날짜 숫자 35개 자리 일치 (<1px)", worst < TOL,
                        "최대 차이 %.2fpx (%s)" % (worst, where))

            # 가운데 정렬 (앨범도 월간처럼)
            off = max(abs(c["num"]["cx"] - c["box"]["cx"]) for c in album["cells"])
            ok &= check("앨범 날짜 숫자가 칸 가운데 (<1px)", off < TOL, "최대 %.2fpx" % off)

            # 오늘 검은 원
            ok &= check("오늘 검은 원 자리·크기 일치 (<1px)",
                        max(abs(month["today"]["num"][k] - album["today"]["num"][k])
                            for k in ("x", "y", "w", "h", "cx", "cy")) < TOL,
                        "%s / %s" % (month["today"]["num"], album["today"]["num"]))
            ok &= check("오늘 원이 검정·둥근 모양 그대로",
                        album["today"]["bg"] == "rgb(17, 24, 39)" and album["today"]["radius"].startswith("50%"),
                        "%s · %s" % (album["today"]["bg"], album["today"]["radius"]))
            ok &= check("오늘 원 위치도 칸 가운데",
                        abs(album["today"]["num"]["cx"] - album["today"]["cell"]["cx"]) < TOL,
                        "%.2f" % abs(album["today"]["num"]["cx"] - album["today"]["cell"]["cx"]))

            # 달력 아래 구분선
            ok &= check("달력 아래 구분선 y 일치 (<1px)", month["dividerY"] is not None
                        and album["dividerY"] is not None
                        and abs(month["dividerY"] - album["dividerY"]) < TOL,
                        "월간 %s / 앨범 %s" % (month["dividerY"], album["dividerY"]))

            # ── 2) 사진·뱃지가 있는 날도 행 높이·날짜 자리 그대로 ──
            ph = [c for c in album["cells"] if c["hasPhoto"]]
            ok &= check("사진 있는 칸 2개 (12/2 · 12/5)", len(ph) == 2,
                        str([c["day"] for c in ph]))
            row_h = album["rows"][0]["h"]
            ok &= check("사진 있는 칸도 행 높이 그대로", all(abs(c["box"]["h"] - row_h) < TOL for c in ph),
                        "%s vs %s" % ([c["box"]["h"] for c in ph], row_h))
            mcell2 = [c for c in month["cells"] if c["day"] == "2026-12-02"][0]
            acell2 = [c for c in album["cells"] if c["day"] == "2026-12-02"][0]
            ok &= check("사진 있는 12/2 날짜 자리 일치 (<1px)",
                        max(abs(mcell2["num"][k] - acell2["num"][k]) for k in ("cx", "cy", "w", "h")) < TOL,
                        "%s / %s" % (mcell2["num"], acell2["num"]))
            ok &= check("장수 뱃지 2 (레이아웃 밖 배치)", acell2["badge"] == "2", str(acell2["badge"]))
            ok &= check("사진 썸네일이 칸을 꽉 채움", page.evaluate(
                """() => { const c = document.querySelector('[data-album-day="2026-12-02"]');
                     const i = c.querySelector('.acell-photo'); if (!i) return false;
                     const r = i.getBoundingClientRect();
                     return Math.abs(r.width - c.clientWidth) < 1 && Math.abs(r.height - c.clientHeight) < 1; }"""))
            ok &= check("사진 위 날짜는 흰색(가독성)", page.evaluate(
                """() => { const n = document.querySelector('[data-album-day="2026-12-02"] .mcell-num');
                     return getComputedStyle(n).color === 'rgb(255, 255, 255)'; }"""))

            # ── 3) 6주짜리 달 (2027년 5월) ──
            page.evaluate("() => { __planner.view.albumAnchor = '2027-05-01'; __planner.view.albumIso = null; __planner.render(); }")
            page.wait_for_timeout(400)
            album6 = page.evaluate(SHOT_JS)
            page.click('[data-view="month"]')
            page.wait_for_timeout(400)
            page.evaluate("() => { __planner.view.monthAnchor = '2027-05-01'; __planner.view.dayIso = null; __planner.render(); }")
            page.wait_for_timeout(400)
            month6 = page.evaluate(SHOT_JS)
            ok &= check("6주 달도 7×6칸", month6["cellCount"] == 42 and album6["cellCount"] == 42,
                        "%s / %s" % (month6["cellCount"], album6["cellCount"]))
            ok &= check("6주 달 주 행 개수 같음", len(month6["rows"]) == len(album6["rows"]) == 6,
                        "%s / %s" % (len(month6["rows"]), len(album6["rows"])))
            rt6 = max(max(abs(a["top"] - b["top"]), abs(a["h"] - b["h"]))
                      for a, b in zip(month6["rows"], album6["rows"]))
            ok &= check("6주 달 각 주 행 top·height 일치 (<1px)", rt6 < TOL, "최대 차이 %.2fpx" % rt6)
            n6 = 0.0
            for a, b in zip(month6["cells"], album6["cells"]):
                for k in ("cx", "cy"):
                    n6 = max(n6, abs(a["num"][k] - b["num"][k]))
            ok &= check("6주 달 날짜 자리 일치 (<1px)", n6 < TOL, "최대 차이 %.2fpx" % n6)
            ok &= check("6주 달 구분선 y 일치 (<1px)",
                        month6["dividerY"] is not None and album6["dividerY"] is not None
                        and abs(month6["dividerY"] - album6["dividerY"]) < TOL,
                        "월간 %s / 앨범 %s" % (month6["dividerY"], album6["dividerY"]))

            # ── 4) 탭을 여러 번 오가도 그대로 (꿈틀거림 없음) ──
            page.evaluate("() => { __planner.view.monthAnchor = '2026-12-01'; __planner.view.albumAnchor = '2026-12-01'; __planner.view.dayIso = null; __planner.view.albumIso = null; __planner.render(); }")
            page.click('[data-view="month"]')
            page.wait_for_timeout(350)
            first = page.evaluate(SHOT_JS)
            seq_ok = True
            detail = ""
            for i in range(4):
                page.click('[data-view="album"]')
                page.wait_for_timeout(320)
                a_i = page.evaluate(SHOT_JS)
                page.click('[data-view="month"]')
                page.wait_for_timeout(320)
                m_i = page.evaluate(SHOT_JS)
                d = max(abs(m_i["grid"]["y"] - a_i["grid"]["y"]),
                        abs(m_i["grid"]["h"] - a_i["grid"]["h"]),
                        abs((m_i["dividerY"] or 0) - (a_i["dividerY"] or 0)),
                        abs(m_i["cells"][0]["num"]["cy"] - a_i["cells"][0]["num"]["cy"]))
                if d >= TOL:
                    seq_ok = False
                    detail += " %d회: %.2fpx" % (i + 1, d)
            ok &= check("4번 오가도 그리드·구분선·날짜 1px 이내", seq_ok, detail or "최대 차이 <1px")

            ok &= check("스크립트 오류 없음", not errors, "; ".join(errors[:2]))

            ctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
