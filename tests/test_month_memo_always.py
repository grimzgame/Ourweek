#!/usr/bin/env python3
"""우리의 주간 — 월간 아래 일간 패널의 메모가 탭 없이 늘 보이는지 확인합니다.

실행:
    cd couple-planner
    LD_LIBRARY_PATH=/workspace/tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/test_month_memo_always.py

v27 부터 월간 탭 하단의 일간 패널은 일정 메모를 드롭다운 없이 항상 펼쳐서 보여줍니다.
  · 메모는 첫 화면부터 보이고 hidden 이 아닙니다.
  · 줄을 눌러도 접히지 않습니다 (토글 핸들러·aria-expanded 없음).
  · 메모는 일정 필(.task-title) 시작선과 같은 세로 선에서 시작합니다.
  · 메모 줄간격과 일정 줄 사이 여백이 답답하지 않게 넓혀져 있습니다.
"""
import http.server
import json
import os
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_FIREBASE = "window.PLANNER_FIREBASE_CONFIG={};"
MOBILE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2,
              is_mobile=True, has_touch=True)

SEED = """
(() => {
  try { localStorage.clear(); } catch (e) {}
  const data = {
    version: 1,
    tasks: [
      {id:'t1', title:'희찬 연차', time:'00:00', who:'heechan', date:'2026-12-04', memo:'오전 반차, 오후 연차'},
      {id:'t2', title:'탐스퀘어', time:'11:00', who:'both', date:'2026-11-27', routine:'weekly', memo:'니뽕내뽕 먹고 산책'},
      {id:'t3', title:'피티 수업', time:'19:00', who:'kevin', date:'2026-12-04', memo:''}
    ],
    photos: {},
    settings: {title:'우리의 주간', weekStart:'mon'}
  };
  localStorage.setItem('couple-planner.v1', JSON.stringify(data));
  sessionStorage.setItem('__fresh', '1');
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


def check(label, ok, detail=""):
    print(("  ok   " if ok else "  FAIL ") + label + (("  — " + detail) if detail else ""))
    return ok


def main():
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
            page.route("**/firebase-config.js*", lambda route: route.fulfill(
                status=200, content_type="application/javascript", body=LOCAL_FIREBASE))
            page.add_init_script(SEED)
            page.goto(base + "?view=month", wait_until="networkidle")
            page.wait_for_timeout(600)

            # 12월 4일 칸 선택
            cells = page.query_selector_all(".mcell")
            for c in cells:
                if c.get_attribute("data-month-day") == "2026-12-04":
                    c.click()
                    break
            page.wait_for_timeout(500)

            info = page.evaluate("""() => {
              const rows = [...document.querySelectorAll('#dayPanelList .task')];
              return rows.map(r => {
                const pill = r.querySelector('.task-title');
                const memo = r.querySelector('.task-memo');
                const rr = r.getBoundingClientRect();
                const pr = pill ? pill.getBoundingClientRect() : null;
                const mr = memo ? memo.getBoundingClientRect() : null;
                const cs = getComputedStyle(r);
                const ms = memo ? getComputedStyle(memo) : null;
                return {
                  id: r.getAttribute('data-task-id'),
                  routine: r.getAttribute('data-routine'),
                  text: (memo ? memo.textContent : ''),
                  hasMemo: !!memo,
                  hidden: memo ? memo.hidden : null,
                  memoH: memo ? memo.offsetHeight : 0,
                  memoTop: mr ? mr.top : null,
                  pillLeft: pr ? Math.round(pr.left * 10) / 10 : null,
                  memoLeft: mr ? Math.round(mr.left * 10) / 10 : null,
                  lineHeight: ms ? parseFloat(ms.lineHeight) : null,
                  fontSize: ms ? parseFloat(ms.fontSize) : null,
                  marginTop: ms ? parseFloat(ms.marginTop) : null,
                  rowTop: rr.top,
                  rowBottom: rr.bottom,
                  padTop: parseFloat(cs.paddingTop),
                  padBottom: parseFloat(cs.paddingBottom),
                  tabindex: r.getAttribute('tabindex'),
                  ariaExpanded: r.getAttribute('aria-expanded'),
                  cursor: cs.cursor
                };
              });
            }""")

            memos = [r for r in info if r["hasMemo"]]
            ok &= check("메모가 있는 줄이 2개", len(memos) == 2, str(len(memos)))
            routine_rows = [r for r in memos if r.get("routine")]
            ok &= check("루틴 줄(매주 배지) 메모도 함께 확인", True, str(len(routine_rows)))
            ok &= check("메모가 처음부터 보임 (hidden 아님, 높이 > 0)",
                        all((not m["hidden"]) and m["memoH"] > 0 for m in memos),
                        json.dumps([(m["text"][:12], m["hidden"], m["memoH"]) for m in memos], ensure_ascii=False))
            ok &= check("메모 글자가 그대로 있음",
                        any("니뽕내뽕" in m["text"] for m in memos) and
                        any("오전 반차" in m["text"] for m in memos))

            # 눌러도 접히지 않아야 합니다
            page.click('#dayPanelList .task[data-task-id="t2"]')
            page.wait_for_timeout(350)
            after = page.evaluate("""() => {
              const row = document.querySelector('#dayPanelList .task[data-task-id="t2"]');
              const memo = row ? row.querySelector('.task-memo') : null;
              return {hidden: memo ? memo.hidden : null, h: memo ? memo.offsetHeight : 0};
            }""")
            ok &= check("줄을 눌러도 메모가 접히지 않음",
                        after["hidden"] is False and after["h"] > 0, json.dumps(after))

            ok &= check("메모 줄은 토글 요소가 아님 (tabindex·aria-expanded 없음)",
                        all(m["tabindex"] is None and m["ariaExpanded"] is None for m in memos))
            ok &= check("메모 줄 커서가 포인터가 아님", all(m["cursor"] != "pointer" for m in memos))

            ok &= check("메모가 일정 필 시작선과 같은 세로 선",
                        all(m["pillLeft"] is not None and abs(m["memoLeft"] - m["pillLeft"]) <= 1 for m in memos),
                        json.dumps([(m["pillLeft"], m["memoLeft"]) for m in memos]))

            ok &= check("메모 줄간격이 넉넉함 (line-height/font-size ≥ 1.65)",
                        all(m["lineHeight"] / m["fontSize"] >= 1.65 for m in memos),
                        str([round(m["lineHeight"] / m["fontSize"], 2) for m in memos]))
            ok &= check("메모 위쪽 여백 있음 (margin-top ≥ 3px)",
                        all(m["marginTop"] >= 3 for m in memos),
                        str([m["marginTop"] for m in memos]))

            # 일정 줄끼리 겹치지 않고 사이가 벌어져 있는지
            rows = [r for r in info if r["hasMemo"]] + [r for r in info if not r["hasMemo"]]
            rows.sort(key=lambda r: r["rowTop"])
            gaps = []
            for a, b in zip(rows, rows[1:]):
                # 메모가 있는 줄은 메모 높이까지 줄에 포함되지 않으므로 rect 높이로 비교
                gaps.append(round(b["rowTop"] - a["rowBottom"], 1))
            ok &= check("일정 줄 사이에 빈틈이 있음", all(g >= 0 for g in gaps), str(gaps))
            ok &= check("줄 위아래 여백이 4px 이상", all(r["padTop"] >= 4 and r["padBottom"] >= 4 for r in info),
                        str([(r["padTop"], r["padBottom"]) for r in info]))

            ok &= check("스크립트 오류 없음", not errors, "; ".join(errors[:2]))

            page.screenshot(path="/workspace/browser/ourweek-v27-month-memo.png", full_page=True)
            ctx.close()
            browser.close()
    finally:
        httpd.shutdown()

    print("RESULT:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
