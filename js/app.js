/* 우리의 주간 — 화면/상호작용 */
(function () {
  'use strict';

  const S = window.PlannerStore;
  if (!S) { console.error('PlannerStore 를 찾을 수 없어요'); return; }
  const U = S.util;

  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  // 주간 보드 요일은 영어로 (Monday 30)
  const DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_EN_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const PERSON_LABEL = { kevin: '병천', heechan: '희찬', both: '같이' };
  const ROUTINE_LABEL = { weekly: '매주', monthly: '매달' };
  const MEMO_ICON = '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8.3 1.7l2 2-6 6-2.6.6.6-2.6z"/></svg>';

  const view = {
    mode: 'week',        // 'week' | 'month'
    anchor: null,        // 주간 뷰의 첫 날
    monthAnchor: null,   // 월간 뷰의 1일
    filter: 'all',
    inline: null,
    inlineBlock: 0,
    sheetId: null,
    sheetOcc: '',
    sheetPrevTitle: '',
    settingsOpen: false,
    dayIso: null,      // 월간에서 고른 날짜 (메모 자리에 인라인으로 보여줍니다)
    movePrompt: null,  // 루틴 회차 이동 질문 { id, fromIso, place, fromSheet }
  };

  const el = {};
  const BUILD = '4';
  const SHELL_META = 'meta[name="app-build"]';

  /** 없는 요소(옛 화면)에 리스너를 붙이려다 통째로 죽지 않게 합니다. */
  function on(node, type, fn, opts) {
    if (node && typeof node.addEventListener === 'function') node.addEventListener(type, fn, opts);
  }
  let sheetSaveTimer = null;
  let titleTimer = null;
  let toastTimer = null;

  /* ═══════════════ 유틸 ═══════════════ */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = U.parseISO(iso);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAY_NAMES[d.getDay()] + ')';
  }

  function dayList(iso) {
    return S.tasksOn(iso);
  }

  /* ── 함께한 날 기념일 (D+100, D+200 … / 1주년, 2주년 …) ──
   * 저장하지 않고 그릴 때마다 디데이 설정에서 계산합니다.
   * 설정에서 날짜·이름을 바꾸면 바로 반영됩니다. */
  function anniversaryTasks(iso) {
    const data = S.get();
    const dday = (data && data.settings && data.settings.dday) || {};
    if (!dday.date || !U.isISO(dday.date) || !iso) return [];
    const name = String(dday.label || '').trim() || '함께한 날';
    const start = U.parseISO(dday.date);
    const day = U.parseISO(iso);
    const diff = U.diffDays(dday.date, iso);
    const out = [];
    if (diff > 0 && diff % 100 === 0) {
      const key = 'D+' + diff;
      out.push({ id: 'anniv-d' + diff, virtual: true, badge: '기념일', mark: key, title: '[' + key + '] ' + name, who: 'both' });
    }
    const years = day.getFullYear() - start.getFullYear();
    if (years > 0 && day.getMonth() === start.getMonth() && day.getDate() === start.getDate()) {
      const key = years + '주년';
      out.push({ id: 'anniv-y' + years, virtual: true, badge: '기념일', mark: key, title: '[' + key + '] ' + name, who: 'both' });
    }
    return out;
  }

  /** 그 날 화면에 보일 목록 = 자동 기념일 + 저장된 할 일 */
  function withAnniversaries(iso) {
    return anniversaryTasks(iso).concat(dayList(iso));
  }

  function isVisible(t, iso) {
    const data = S.get();
    if (t.virtual) return view.filter === 'all' || view.filter === 'both';
    if (data.settings.hideDone && S.isDoneOn(t, iso)) return false;
    if (view.filter === 'all') return true;
    return t.who === view.filter || t.who === 'both';
  }

  function weekDays() {
    const out = [];
    for (let i = 0; i < 7; i++) out.push(U.addDaysISO(view.anchor, i));
    return out;
  }

  function routineText(t) {
    if (!t.routine || !t.date) return '';
    const d = U.parseISO(t.date);
    if (t.routine === 'weekly') return '매주 ' + DAY_NAMES[d.getDay()] + '요일';
    return '매달 ' + d.getDate() + '일';
  }

  function whoRoutineLabel(t) {
    const who = PERSON_LABEL[t.who] || '같이';
    return t.routine ? who + ' 루틴' : who;
  }

  /* ═══════════════ DOM 캐시 ═══════════════ */

  const IDS = [
    'appTitle', 'ddayBadge', 'ddayLabel', 'ddayValue', 'prevWeek', 'nextWeek', 'monthLabel', 'todayBtn',
    'viewTabs', 'filters', 'syncBtn', 'syncDot', 'syncText', 'settingsBtn', 'demoBanner', 'bannerSetup', 'bannerClose',
    'weekStrip', 'week', 'month', 'monthWeekdays', 'monthGrid', 'monthHint',
    'sheetBackdrop', 'sheet', 'sheetTitle', 'sheetClose', 'sheetTime', 'sheetWho', 'sheetMemo',
    'sheetRoutine', 'routineBox', 'routineFreq', 'routineHint', 'colorHint',
    'quickMoves', 'quickDate', 'quickHint', 'sheetMeta', 'sheetDelete',
    'dayPanel', 'dayPanelTitle', 'dayPanelSub', 'dayPanelList', 'dayPanelAdd',
    'dayPanelHint', 'dayPanelMeta', 'dayPanelGotoWeek',
    'moveBackdrop', 'moveSheet', 'moveTitle', 'moveContext', 'moveDesc', 'moveException', 'moveExceptionSub',
    'moveSeries', 'moveSeriesSub', 'moveMeta', 'moveClose', 'moveCancel',
    'settingsBackdrop', 'settings', 'settingsClose', 'setTitle', 'setWeekStart', 'setDdayLabel', 'setDdayDate',
    'setHideDone', 'colorLegend', 'setSyncDot', 'setSyncTitle', 'setSyncDesc', 'syncAccount', 'syncEmail', 'signOutBtn',
    'resetSample', 'clearAll',
    'authGate', 'gateTitle', 'gateDesc', 'googleSignIn', 'gateNote',
    'toast', 'toastText', 'toastAction',
  ];

  function cacheEls() {
    IDS.forEach(id => { el[id] = document.getElementById(id); });
  }

  /* ═══════════════ 렌더 ═══════════════ */

  function render() {
    try {
      renderInner();
    } catch (err) {
      // 여기서 예외가 나도 흰 화면으로 두지 않습니다.
      console.error('[planner] 화면을 그리지 못했어요', err);
      showFallbackNotice();
    }
  }

  function renderInner() {
    if (!el.week || !el.viewTabs || !el.filters) { showFallbackNotice(); return; }
    const data = S.get();
    if (!data) return;
    if (!view.anchor) view.anchor = U.startOfWeek(U.todayISO(), data.settings.weekStart);
    if (!view.monthAnchor) view.monthAnchor = U.startOfMonth(U.todayISO());
    if (view.mode === 'month' && !view.dayIso) view.dayIso = U.todayISO();

    renderHeader(data);
    renderFilters();
    renderTabs();
    renderSync();
    renderBanner();
    renderMode();
    if (view.mode === 'week') {
      renderWeek(data);
      renderStrip(data);
    } else {
      renderMonth(data);
    }
    renderDayPanelArea(data);
    renderGate();
    if (view.sheetId) updateSheetMeta();
    restoreInlineFocus();
  }

  function renderHeader(data) {
    if (document.activeElement !== el.appTitle) el.appTitle.textContent = data.settings.title || '우리의 주간';
    document.title = (data.settings.title || '우리의 주간');
    renderDday(data);
    renderMonthLabel();
  }

  function renderDday(data) {
    const dday = data.settings.dday || {};
    if (!dday.date) {
      el.ddayBadge.classList.add('is-hidden');
      el.ddayBadge.hidden = true;
      return;
    }
    el.ddayBadge.hidden = false;
    el.ddayBadge.classList.remove('is-hidden');
    const diff = U.diffDays(U.todayISO(), dday.date);
    let value;
    if (diff === 0) value = 'D-DAY';
    else if (diff > 0) value = 'D-' + diff;
    else value = 'D+' + Math.abs(diff);
    el.ddayLabel.textContent = dday.label || '디데이';
    el.ddayValue.textContent = value;
    el.ddayBadge.title = (dday.label || '디데이') + ' · ' + formatDate(dday.date) + ' (눌러서 변경)';
  }

  function visibleMonthDays() {
    return view.mode === 'month'
      ? { first: view.monthAnchor }
      : { first: view.anchor, last: U.addDaysISO(view.anchor, 6) };
  }

  function renderMonthLabel() {
    if (view.mode === 'month') {
      const d = U.parseISO(view.monthAnchor);
      el.monthLabel.textContent = d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월';
      return;
    }
    const days = weekDays();
    const a = U.parseISO(days[0]);
    const b = U.parseISO(days[6]);
    const ya = a.getFullYear(), yb = b.getFullYear();
    const ma = a.getMonth() + 1, mb = b.getMonth() + 1;
    let text;
    if (ya !== yb) text = ya + '년 ' + ma + '월 – ' + yb + '년 ' + mb + '월';
    else if (ma !== mb) text = ya + '년 ' + ma + '월 – ' + mb + '월';
    else text = ya + '년 ' + ma + '월';
    el.monthLabel.textContent = text;
  }

  function renderTabs() {
    Array.prototype.forEach.call(el.viewTabs.querySelectorAll('[data-view]'), b => {
      const on = b.getAttribute('data-view') === view.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
  }

  function renderMode() {
    const week = view.mode === 'week';
    el.week.hidden = !week;
    el.month.hidden = week;
    el.weekStrip.hidden = !week;
  }

  function renderFilters() {
    const defs = [['all', '전체'], ['kevin', '병천'], ['heechan', '희찬'], ['both', '같이']];
    el.filters.innerHTML = defs.map(([key, label]) => {
      const dot = key === 'all' ? '' : '<span class="pill-dot" data-who="' + key + '" data-routine="normal"></span>';
      return '<button class="pill' + (view.filter === key ? ' is-active' : '') + '" type="button" data-filter="' +
        key + '" aria-pressed="' + (view.filter === key) + '">' + dot + label + '</button>';
    }).join('');
  }

  function renderSync() {
    const st = S.state;
    let label = '로컬', cls = '';
    if (st.mode === 'firebase') {
      if (st.status === 'live') { label = '동기화'; cls = 'is-live'; }
      else if (st.status === 'connecting') { label = '연결 중'; cls = 'is-connecting'; }
      else if (st.status === 'error') { label = '오류'; cls = 'is-error'; }
      else { label = '대기'; }
    }
    el.syncDot.className = 'sync-dot ' + cls;
    el.syncText.textContent = label;
    el.syncBtn.classList.toggle('is-local', st.mode === 'local');
    el.syncBtn.title = st.mode === 'firebase'
      ? 'Firebase ' + label + (st.error ? ' — ' + st.error : '')
      : '로컬 테스트 모드 — 이 기기에만 저장돼요';
  }

  function renderBanner() {
    const st = S.state;
    const show = st.mode === 'local' && !st.bannerDismissed;
    el.demoBanner.hidden = !show;
    if (!show) return;
    if (st.status === 'error' && st.error) {
      el.demoBanner.querySelector('.banner-text').innerHTML =
        '<span class="banner-strong">동기화 연결 실패</span> <span class="banner-sub">· ' + esc(st.error) + '</span>';
    } else {
      el.demoBanner.querySelector('.banner-text').innerHTML =
        '로컬 테스트 모드 <span class="banner-sub">(동기화 연결 전 · 이 기기에만 저장돼요)</span>';
    }
  }

  /* ── 할 일 한 줄 ── */

  function rowHTML(t, iso) {
    if (t.virtual) {
      return '<li class="task task-anniv" role="note" data-who="both" data-routine="normal"' +
        ' data-virtual="1" data-drag="off" title="' + esc(t.title) + '">' +
        '<span class="anniv-pin" aria-hidden="true"></span>' +
        '<span class="anniv-badge">' + esc(t.badge || '기념일') + '</span>' +
        '<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span></li>';
    }
    const routine = !!t.routine;
    const done = S.isDoneOn(t, iso);
    // 시간 → 매주/매달 → 제목
    const bits = [];
    if (t.time) bits.push('<span class="task-time">' + esc(t.time) + '</span>');
    if (routine) bits.push('<span class="task-cadence">' + (ROUTINE_LABEL[t.routine] || '루틴') + '</span>');
    bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
    if (t.memo) {
      bits.push('<span class="task-memo-mark" title="메모 있음">' + MEMO_ICON + '</span>');
    }
    return '<li class="task' + (done ? ' is-done' : '') + (routine ? ' is-routine' : '') +
      '" role="button" tabindex="0" data-task-id="' + t.id + '" data-occur="' + iso +
      '" data-who="' + t.who + '" data-routine="' + (routine ? 'routine' : 'normal') +
      '" data-drag="on"' +
      ' title="' + esc(t.title) + (routine ? ' · ' + routineText(t) : '') + '"' +
      ' aria-label="' + esc(t.title) + (done ? ' (완료)' : '') + (routine ? ' (루틴)' : '') + '">' +
      '<button class="task-check" type="button" data-check="' + t.id + '" aria-label="완료 표시" aria-pressed="' + done + '"></button>' +
      bits.join('') + '</li>';
  }

  function inlineHTML(key, placeholder) {
    return '<div class="inline-form" data-inline-form="' + key + '">' +
      '<span class="task-check" aria-hidden="true" style="visibility:hidden"></span>' +
      '<input class="inline-input" data-inline-input type="text" maxlength="120" autocomplete="off" ' +
      'spellcheck="false" enterkeyhint="done" placeholder="' + placeholder + '" aria-label="' + placeholder + '">' +
      '</div>';
  }

  function bodyHTML(key, tasks, iso, placeholder) {
    const shown = tasks.filter(t => isVisible(t, iso));
    const rows = shown.map(t => rowHTML(t, iso)).join('');
    const tail = view.inline && view.inline.key === key ? inlineHTML(key, placeholder) : '';
    return '<div class="day-body" data-add="' + key + '"><ul class="tasks">' + rows + '</ul>' + tail + '</div>';
  }

  /* ── 주간 보드 ── */

  function renderWeek(data) {
    const today = U.todayISO();
    el.week.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const all = withAnniversaries(iso);
      const shown = all.filter(t => isVisible(t, iso));
      const classes = ['day'];
      if (iso === today) classes.push('is-today');
      if (dow === 0 || dow === 6) classes.push('is-weekend');
      const count = shown.length ? '<span class="day-count">' + shown.length + '</span>' : '';
      /* 개수 유무와 상관없이 + 버튼이 요일 헤더 맨 오른쪽에 붙도록 오른쪽 묶음으로 감쌉니다 */
      return '<article class="' + classes.join(' ') + '" data-day="' + iso + '" data-drop-day="' + iso + '">' +
        '<header class="day-head">' +
          '<span class="day-name">' + DAY_EN[dow] + '</span>' +
          '<span class="day-num">' + d.getDate() + '</span>' +
          '<span class="day-head-end">' + count +
            '<button class="day-add-btn" type="button" data-add-day="' + iso + '" aria-label="' +
              formatDate(iso) + '에 할 일 추가" title="할 일 추가">+</button>' +
          '</span>' +
        '</header>' +
        bodyHTML('day:' + iso, all, iso, '할 일 적고 Enter') +
        '</article>';
    }).join('');
  }

  function renderStrip(data) {
    const today = U.todayISO();
    el.weekStrip.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const count = withAnniversaries(iso).filter(t => isVisible(t, iso)).length;
      const cls = ['ws-day'];
      if (iso === today) cls.push('is-today');
      if (count) cls.push('has-tasks');
      return '<button class="' + cls.join(' ') + '" type="button" data-goto="' + iso + '" aria-label="' +
        formatDate(iso) + '">' +
        '<span class="ws-name">' + DAY_EN_SHORT[d.getDay()] + '</span>' +
        '<span class="ws-num">' + d.getDate() + '</span>' +
        '<span class="ws-dot"></span></button>';
    }).join('');
  }

  /* ── 월간 캘린더 ── */

  function monthCells() {
    const data = S.get();
    const ws = data.settings.weekStart;
    const first = view.monthAnchor;
    const gridStart = U.startOfWeek(first, ws);
    const dim = U.daysInMonth(first);
    const firstDow = U.parseISO(first).getDay();
    const offset = ws === 'sun' ? firstDow : (firstDow + 6) % 7;
    const total = Math.ceil((offset + dim) / 7) * 7;
    const out = [];
    for (let i = 0; i < total; i++) out.push(U.addDaysISO(gridStart, i));
    return out;
  }

  function renderMonth(data) {
    const names = data.settings.weekStart === 'sun'
      ? ['일', '월', '화', '수', '목', '금', '토']
      : ['월', '화', '수', '목', '금', '토', '일'];
    el.monthWeekdays.innerHTML = names.map(n =>
      '<span class="mw-name' + (n === '일' || n === '토' ? ' is-weekend' : '') + '">' + n + '</span>').join('');

    const today = U.todayISO();
    const monthNum = U.parseISO(view.monthAnchor).getMonth();
    el.monthGrid.innerHTML = monthCells().map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const inMonth = d.getMonth() === monthNum;
      const all = withAnniversaries(iso).filter(t => isVisible(t, iso));
      const cls = ['mcell'];
      if (!inMonth) cls.push('is-out');
      if (iso === today) cls.push('is-today');
      if (view.dayIso === iso) cls.push('is-selected');
      if (dow === 0) cls.push('is-sun');
      if (dow === 6) cls.push('is-sat');

      const max = 3;
      const chips = all.slice(0, max).map(t =>
        '<span class="chip" data-who="' + t.who + '" data-routine="' + (t.routine ? 'routine' : 'normal') + '"' +
        ' data-done="' + S.isDoneOn(t, iso) + '">' +
        '<span class="chip-dot" aria-hidden="true"></span>' +
        '<span class="chip-text">' + esc(t.title) + '</span></span>').join('');
      const more = all.length > max ? '<span class="chip-more">+' + (all.length - max) + '</span>' : '';
      const dots = all.slice(0, 4).map(t =>
        '<span class="mdot" data-who="' + t.who + '" data-routine="' + (t.routine ? 'routine' : 'normal') + '"' +
        ' data-done="' + S.isDoneOn(t, iso) + '"></span>').join('');

      return '<button class="' + cls.join(' ') + '" type="button" data-month-day="' + iso + '"' +
        ' aria-label="' + formatDate(iso) + ' · ' + all.length + '개">' +
        '<span class="mcell-top"><span class="mcell-num">' + d.getDate() + '</span>' +
        (all.length ? '<span class="mcell-count">' + all.length + '</span>' : '') + '</span>' +
        '<span class="mcell-chips">' + chips + more + '</span>' +
        '<span class="mcell-dots">' + dots + '</span>' +
        '</button>';
    }).join('');
  }

  function renderGate() {
    const st = S.state;
    if (st.mode !== 'firebase') { el.authGate.hidden = true; return; }
    const need = !st.auth.user || st.auth.allowed === false;
    el.authGate.hidden = !need;
    if (!need) return;
    if (st.auth.allowed === false) {
      el.gateTitle.textContent = '초대된 계정이 아니에요';
      el.gateDesc.textContent = (st.auth.user.email || '') + ' 계정으로는 들어올 수 없어요. 둘만 쓰는 플래너예요.';
      el.googleSignIn.textContent = '다른 계정으로 로그인';
      el.gateNote.textContent = '허용된 이메일은 firebase-config.js 의 allowedEmails 에서 바꿀 수 있어요.';
    } else {
      el.gateTitle.textContent = S.get().settings.title || '우리의 주간';
      el.gateDesc.textContent = '둘만 쓰는 플래너예요. Google 계정으로 들어와 주세요.';
      el.googleSignIn.textContent = 'Google로 계속하기';
      el.gateNote.textContent = st.auth.error || '';
    }
  }

  /* ═══════════════ 인라인 입력 ═══════════════ */

  function startInline(key) {
    if (view.inline) commitInline(false);   // 열려 있던 입력이 있으면 먼저 저장
    view.inline = { key: key, value: '', needsFocus: true };
    render();
  }

  function restoreInlineFocus() {
    if (!view.inline) return;
    const input = document.querySelector('[data-inline-input]');
    if (!input) return;
    input.value = view.inline.value || '';
    if (view.inline.needsFocus) {
      view.inline.needsFocus = false;
      try {
        input.focus({ preventScroll: true });
        const len = input.value.length;
        input.setSelectionRange(len, len);
        const card = input.closest('.day');
        if (card && card.scrollIntoView) {
          const r = card.getBoundingClientRect();
          if (r.top < 0 || r.bottom > window.innerHeight) card.scrollIntoView({ block: 'nearest' });
        }
      } catch (e) { /* 무시 */ }
    }
  }

  function commitInline(keepOpen) {
    const inline = view.inline;
    if (!inline) return;
    const key = inline.key;
    const raw = (inline.value || '').trim();
    view.inlineBlock = Date.now();
    if (!raw) {
      view.inline = null;
      render();
      return;
    }

    let title = raw;
    let time = '';
    const m = raw.match(/^(\d{1,2})[:.．](\d{2})\s+(.+)$/);
    if (m) {
      time = String(m[1]).padStart(2, '0') + ':' + m[2];
      title = m[3];
    }

    if (key.indexOf('day:') !== 0) { view.inline = null; render(); return; }
    const partial = { title: title, time: time, who: view.filter === 'all' ? 'both' : view.filter, date: key.slice(4) };

    view.inline = keepOpen ? { key: key, value: '', needsFocus: true } : null;
    S.addTask(partial);
    render();
  }

  /* ═══════════════ 모달 공통 ═══════════════ */

  /* 모달이 열린 동안 뒤 화면은 완전히 잠급니다.
   * body 를 position:fixed 로 고정하고 스크롤 위치를 저장했다가 닫힐 때 되돌립니다.
   * (모바일 Chrome 에서 시트 뒤 주간/월간이 드래그·스크롤되던 문제) */
  let modalOpenCount = 0;
  let modalLockY = 0;
  let modalLockPad = 0;
  let modalUnlockTimer = 0;

  function lockPageScroll() {
    modalOpenCount += 1;
    clearTimeout(modalUnlockTimer);
    if (modalOpenCount > 1) return;
    modalLockY = window.scrollY || window.pageYOffset || 0;
    modalLockPad = Math.max(0, (window.innerWidth || 0) - document.documentElement.clientWidth);
    document.documentElement.classList.add('modal-open');
    document.body.classList.add('modal-open');
    document.body.style.top = (-modalLockY) + 'px';
    if (modalLockPad) document.body.style.paddingRight = modalLockPad + 'px';
  }

  function unlockPageScroll(delay) {
    modalOpenCount = Math.max(0, modalOpenCount - 1);
    if (modalOpenCount) return;
    clearTimeout(modalUnlockTimer);
    modalUnlockTimer = setTimeout(() => {
      if (modalOpenCount) return;
      document.documentElement.classList.remove('modal-open');
      document.body.classList.remove('modal-open');
      document.body.style.top = '';
      document.body.style.paddingRight = '';
      window.scrollTo(0, modalLockY);
    }, delay || 0);
  }

  /** 백드롭 위에서는 손가락을 밀어도 뒤 화면이 움직이지 않게 합니다. */
  function blockBackdropScroll(backdrop) {
    if (!backdrop) return;
    const stop = e => { if (e.cancelable) e.preventDefault(); };
    backdrop.addEventListener('touchmove', stop, { passive: false });
    backdrop.addEventListener('wheel', stop, { passive: false });
  }

  function showModal(panel, backdrop) {
    lockPageScroll();
    backdrop.hidden = false;
    panel.hidden = false;
    requestAnimationFrame(() => {
      backdrop.classList.add('is-open');
      panel.classList.add('is-open');
    });
  }

  function hideModal(panel, backdrop) {
    panel.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    unlockPageScroll(190);
    setTimeout(() => {
      if (!panel.classList.contains('is-open')) { panel.hidden = true; backdrop.hidden = true; }
    }, 190);
  }

  /* ═══════════════ 시트(할 일 상세) ═══════════════ */

  function openSheet(id, occIso) {
    const t = S.findTask(id);
    if (!t) return;
    view.sheetId = id;
    view.sheetOcc = occIso || t.date || '';
    view.sheetPrevTitle = t.title;
    el.sheetTitle.value = t.title;
    el.sheetTime.value = t.time || '';
    el.sheetMemo.value = t.memo || '';
    Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), b => {
      b.classList.toggle('is-active', b.getAttribute('data-who') === t.who);
    });
    el.quickDate.value = t.date || '';
    el.sheetRoutine.checked = !!t.routine;
    renderRoutineBox(t);
    updateSheetMeta();
    updateQuickHint(t);
    showModal(el.sheet, el.sheetBackdrop);
  }

  function renderRoutineBox(t) {
    const on = !!(t && t.routine);
    el.routineBox.hidden = !on;
    el.sheetWho.setAttribute('data-routine', on ? 'routine' : 'normal');
    if (on) {
      Array.prototype.forEach.call(el.routineFreq.querySelectorAll('[data-freq]'), b => {
        const active = b.getAttribute('data-freq') === t.routine;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      el.routineHint.textContent = t.date
        ? routineText(t) + ' · ' + formatDate(t.date) + '부터 반복해요'
        : ROUTINE_LABEL[t.routine] + ' 반복해요';
    }
    renderColorHint(t);
  }

  function renderColorHint(t) {
    if (!t) { el.colorHint.textContent = ''; return; }
    const who = t.who || 'both';
    const routine = !!t.routine;
    el.colorHint.innerHTML = '<span class="swatch swatch-bar" data-who="' + who + '" data-routine="' + (routine ? 'routine' : 'normal') + '"></span>' +
      '<span class="color-hint-text">' + whoRoutineLabel(t) + (routine ? ' · ' + (ROUTINE_LABEL[t.routine] || '') + ' 반복' : '') + '</span>';
  }

  function closeSheet(skipSave) {
    if (!view.sheetId) return;
    clearTimeout(sheetSaveTimer);
    if (!skipSave) flushSheet();
    view.sheetId = null;
    view.sheetOcc = '';
    hideModal(el.sheet, el.sheetBackdrop);
  }

  function flushSheet() {
    const id = view.sheetId;
    if (!id) return;
    const t = S.findTask(id);
    if (!t) return;
    const title = el.sheetTitle.value.trim();
    S.updateTask(id, {
      title: title || view.sheetPrevTitle || t.title,
      time: el.sheetTime.value.trim(),
      memo: el.sheetMemo.value,
    });
    if (!title) el.sheetTitle.value = view.sheetPrevTitle || t.title;
  }

  function scheduleSheetSave() {
    clearTimeout(sheetSaveTimer);
    sheetSaveTimer = setTimeout(() => {
      if (!view.sheetId) return;
      const t = S.findTask(view.sheetId);
      if (!t) return;
      const title = el.sheetTitle.value.trim();
      const patch = { time: el.sheetTime.value.trim(), memo: el.sheetMemo.value };
      if (title) patch.title = title;
      S.updateTask(view.sheetId, patch);
      updateSheetMeta();
    }, 240);
  }

  function updateSheetMeta() {
    const t = view.sheetId ? S.findTask(view.sheetId) : null;
    if (!t) return;
    if (t.routine) {
      const occ = view.sheetOcc && view.sheetOcc !== t.date ? ' · ' + formatDate(view.sheetOcc) + ' 회차' : '';
      const done = view.sheetOcc ? (S.isDoneOn(t, view.sheetOcc) ? '완료' : '예정') : '';
      el.sheetMeta.textContent = whoRoutineLabel(t) + ' · ' + routineText(t) + occ + (done ? ' · ' + done : '');
    } else {
      el.sheetMeta.textContent = t.date
        ? formatDate(t.date) + ' · ' + (t.done ? '완료' : '예정')
        : '메모 · 날짜 없이 담아둠';
    }
    updateQuickHint(t);
  }

  function updateQuickHint(t) {
    if (!t) return;
    if (t.routine) {
      el.quickHint.textContent = '루틴이에요 · 옮기면 이 날만 / 모든 루틴 중에 골라요';
      return;
    }
    el.quickHint.textContent = t.date ? '지금 ' + formatDate(t.date) : '지금 메모 · 날짜 없이 담아둠';
  }

  /* ═══════════════ 날짜 패널 (월간 · 메모 자리에 인라인으로) ═══════════════ */

  function selectDay(iso) {
    if (!U.isISO(iso)) return;
    view.dayIso = iso;
    render();
    if (!el.dayPanel) return;
    requestAnimationFrame(() => {
      try { el.dayPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    });
  }

  /** 월간에서는 달력 아래에 그날 일정이 늘 펼쳐져 있습니다. */
  function renderDayPanelArea(data) {
    if (!el.dayPanel) return;
    const show = view.mode === 'month' && !!view.dayIso;
    el.dayPanel.hidden = !show;
    if (!show) return;
    renderDayPanel();
  }

  function renderDayPanel() {
    const iso = view.dayIso;
    if (!iso) return;
    const all = withAnniversaries(iso);
    const shown = all.filter(t => isVisible(t, iso));
    const doneCount = all.filter(t => S.isDoneOn(t, iso)).length;
    el.dayPanelTitle.textContent = formatDate(iso);
    el.dayPanelSub.textContent = all.length ? all.length + '개 · ' + doneCount + '개 완료' : '아직 비어 있어요';
    const dayKey = 'day:' + iso;
    const opening = !!(view.inline && view.inline.key === dayKey);
    const rowsHtml = shown.map(t => {
      if (t.virtual) {
        return '<li class="task task-wide task-anniv" role="note" data-who="both" data-routine="normal"' +
          ' data-virtual="1" data-drag="off">' +
          '<span class="anniv-pin" aria-hidden="true"></span>' +
          '<span class="anniv-badge">' + esc(t.badge || '기념일') + '</span>' +
          '<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span></li>';
      }
      const done = S.isDoneOn(t, iso);
      const bits = [];
      if (t.time) bits.push('<span class="task-time">' + esc(t.time) + '</span>');
      if (t.routine) bits.push('<span class="task-cadence">' + (ROUTINE_LABEL[t.routine] || '루틴') + '</span>');
      bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
      return '<li class="task task-wide' + (done ? ' is-done' : '') + (t.routine ? ' is-routine' : '') +
        '" role="button" tabindex="0" data-task-id="' + t.id + '" data-occur="' + iso + '" data-who="' + t.who +
        '" data-routine="' + (t.routine ? 'routine' : 'normal') + '" data-drag="off">' +
        '<button class="task-check" type="button" data-check="' + t.id + '" aria-label="완료 표시" aria-pressed="' + done + '"></button>' +
        bits.join('') + '</li>';
    }).join('');
    el.dayPanelList.innerHTML = rowsHtml +
      (opening ? inlineHTML(dayKey, '할 일 적고 Enter')
               : (shown.length ? '' : '<li class="day-empty">이 날은 아직 비어 있어요. ＋ 를 눌러 적어보세요.</li>'));

    el.dayPanelMeta.textContent = view.filter === 'all' ? '' : PERSON_LABEL[view.filter] + ' 필터';
    el.dayPanelHint.textContent = all.some(t => t.routine) ? '루틴 회차도 여기서 함께 보여요' : '';
  }


  /* ═══════════════ 설정 ═══════════════ */

  function openSettings() {
    const d = S.get();
    view.settingsOpen = true;
    el.setTitle.value = d.settings.title || '';
    el.setDdayLabel.value = d.settings.dday.label || '';
    el.setDdayDate.value = d.settings.dday.date || '';
    el.setHideDone.checked = !!d.settings.hideDone;
    Array.prototype.forEach.call(el.setWeekStart.querySelectorAll('button'), b => {
      b.classList.toggle('is-active', b.getAttribute('data-weekstart') === d.settings.weekStart);
    });
    renderLegend();
    fillSyncCard();
    showModal(el.settings, el.settingsBackdrop);
  }

  function renderLegend() {
    const rows = [
      ['kevin', 'normal', '병천'],
      ['kevin', 'routine', '병천 루틴'],
      ['heechan', 'normal', '희찬'],
      ['heechan', 'routine', '희찬 루틴'],
      ['both', 'normal', '같이'],
      ['both', 'routine', '같이 루틴'],
    ];
    el.colorLegend.innerHTML = rows.map(([who, routine, label]) =>
      '<span class="legend-item"><span class="swatch" data-who="' + who + '" data-routine="' + routine + '"></span>' +
      '<span class="legend-text">' + label + '</span></span>').join('');
  }

  function closeSettings() {
    view.settingsOpen = false;
    hideModal(el.settings, el.settingsBackdrop);
  }

  function fillSyncCard() {
    const st = S.state;
    if (st.mode === 'firebase') {
      el.setSyncDot.className = 'sync-dot ' + (st.status === 'live' ? 'is-live' : st.status === 'error' ? 'is-error' : 'is-connecting');
      el.setSyncTitle.textContent = st.status === 'live' ? '동기화 연결됨' : st.status === 'error' ? '동기화 오류' : '연결 중…';
      el.setSyncDesc.textContent = st.error ? st.error : '둘의 폰이 실시간으로 맞춰지고 있어요.';
      if (st.auth.user) {
        el.syncAccount.hidden = false;
        el.syncEmail.textContent = st.auth.user.email;
      } else {
        el.syncAccount.hidden = true;
      }
    } else {
      el.setSyncDot.className = 'sync-dot';
      el.setSyncTitle.textContent = '로컬 테스트 모드';
      el.setSyncDesc.textContent = '지금은 이 브라우저에만 저장돼요. Firebase를 연결하면 둘의 폰이 실시간으로 맞춰져요.';
      el.syncAccount.hidden = true;
    }
  }

  /* ═══════════════ 토스트 ═══════════════ */

  function toast(message, actionLabel, action) {
    clearTimeout(toastTimer);
    el.toastText.textContent = message;
    if (actionLabel && action) {
      el.toastAction.hidden = false;
      el.toastAction.textContent = actionLabel;
      el.toastAction.onclick = function () {
        hideToast();
        action();
      };
    } else {
      el.toastAction.hidden = true;
      el.toastAction.onclick = null;
    }
    el.toast.hidden = false;
    requestAnimationFrame(() => el.toast.classList.add('is-open'));
    toastTimer = setTimeout(hideToast, actionLabel ? 5200 : 2600);
  }

  function hideToast() {
    el.toast.classList.remove('is-open');
    setTimeout(() => { if (!el.toast.classList.contains('is-open')) el.toast.hidden = true; }, 200);
  }

  /* ═══════════════ 드래그 & 드롭 ═══════════════ */

  const drag = {
    tx: null, ghost: null, grabX: 0, grabY: 0,
    lastX: 0, lastY: 0, target: null, raf: null,
  };

  function onPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return;
    if (!e.target.closest) return;
    const row = e.target.closest('.task');
    if (!row) return;
    if (row.closest('.sheet')) return;                        // 시트 안의 줄은 자체 핸들러가 처리
    if (row.getAttribute('data-virtual')) return;             // 기념일 줄은 끌거나 열지 않아요
    if (e.target.closest('.task-check')) return;
    if (view.sheetId) return;
    drag.tx = {
      row: row,
      id: row.getAttribute('data-task-id'),
      occ: row.getAttribute('data-occur') || '',
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      type: e.pointerType || 'mouse',
      active: false,
      noDrag: row.getAttribute('data-drag') === 'off',     // 시트·날짜 패널 안의 줄은 끌지 않아요
      timer: null,
    };
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (drag.tx.noDrag) return;
    if (drag.tx.type === 'touch' || drag.tx.type === 'pen') {
      drag.tx.timer = setTimeout(function () {
        if (drag.tx && !drag.tx.active) startDrag(drag.tx.startX, drag.tx.startY);
      }, 300);
    }
  }

  function onPointerMove(e) {
    const tx = drag.tx;
    if (!tx || tx.noDrag) return;
    const dx = e.clientX - tx.startX;
    const dy = e.clientY - tx.startY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    if (!tx.active) {
      if (tx.type === 'touch' || tx.type === 'pen') {
        if (dist > 12) { clearTimeout(tx.timer); drag.tx = null; }  // 스크롤로 판단
        return;
      }
      if (dist > 5) startDrag(tx.startX, tx.startY);
      if (!tx.active) return;
    }

    if (e.cancelable) e.preventDefault();
    moveGhost(e.clientX, e.clientY);
    highlightTarget(e.clientX, e.clientY);
  }

  function onPointerUp(e) {
    const tx = drag.tx;
    if (!tx) return;
    clearTimeout(tx.timer);

    if (!tx.active) {
      drag.tx = null;
      const row = tx.row;
      const occ = row.getAttribute('data-occur') || '';
      openSheet(tx.id, occ);
      return;
    }
    endDragAt(e.clientX, e.clientY);
  }

  /* 터치는 touchmove 를 직접 막아야 스크롤에 뺏기지 않습니다. */
  function onTouchMove(e) {
    const tx = drag.tx;
    if (!tx || tx.noDrag) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    if (!tx.active) {
      const dx = t.clientX - tx.startX;
      const dy = t.clientY - tx.startY;
      if (Math.sqrt(dx * dx + dy * dy) > 12) { clearTimeout(tx.timer); drag.tx = null; }
      return;
    }
    if (e.cancelable) e.preventDefault();
    drag.lastX = t.clientX;
    drag.lastY = t.clientY;
    moveGhost(t.clientX, t.clientY);
    highlightTarget(t.clientX, t.clientY);
  }

  function onTouchEnd(e) {
    const tx = drag.tx;
    if (!tx) return;
    clearTimeout(tx.timer);
    if (!tx.active) return;   // 탭이면 pointerup 이 상세를 엽니다
    if (e.cancelable) e.preventDefault();
    endDragAt(drag.lastX, drag.lastY);
  }

  function endDragAt(x, y) {
    const tx = drag.tx;
    if (!tx) return;
    const target = resolveDrop(x, y);
    const from = S.findTask(tx.id);
    const occIso = tx.occ || (from && from.date) || '';
    const prev = from ? { date: from.date } : null;
    cleanupDrag();
    if (!target) return;

    // 루틴 회차: 같은 날이면 그대로, 다른 날로 가면 어떻게 옮길지 물어봅니다
    if (from && from.routine) {
      if (target.place.date && target.place.date === occIso) return;
      openMovePrompt(from.id, occIso, target.place, false);
      return;
    }

    if (target.place.date && from && from.date === target.place.date && !target.beforeId) return;

    S.moveTask(tx.id, target.place, target.beforeId);
    toast('옮겼어요 · ' + formatDate(target.place.date), '실행취소', function () {
      if (prev && prev.date) S.moveTask(tx.id, { date: prev.date });
    });
  }

  function onPointerCancel() {
    if (drag.tx && drag.tx.active) return;  // 터치는 touchend 에서 마무리
    cleanupDrag();
  }

  function startDrag(x, y) {
    const tx = drag.tx;
    if (!tx) return;
    const row = tx.row;
    const rect = row.getBoundingClientRect();
    tx.active = true;
    drag.grabX = Math.max(8, Math.min(rect.width - 8, x - rect.left));
    drag.grabY = Math.max(6, Math.min(rect.height - 6, y - rect.top));

    const ghost = row.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.classList.remove('is-dragging');
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.left = (x - drag.grabX) + 'px';
    ghost.style.top = (y - drag.grabY) + 'px';
    Array.prototype.forEach.call(ghost.querySelectorAll('button'), b => { b.disabled = true; b.tabIndex = -1; });
    document.body.appendChild(ghost);
    drag.ghost = ghost;
    row.classList.add('is-dragging');
    document.body.classList.add('dragging');

    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }
    startAutoScroll();
  }

  function moveGhost(x, y) {
    if (!drag.ghost) return;
    drag.ghost.style.left = (x - drag.grabX) + 'px';
    drag.ghost.style.top = (y - drag.grabY) + 'px';
  }

  /** 카드 사이 여백에 떨어뜨려도 가까운 날짜로 보냅니다. */
  function nearestDay(x, y) {
    const days = Array.prototype.slice.call(document.querySelectorAll('.day[data-drop-day]'));
    let best = null, bestDist = Infinity;
    days.forEach(d => {
      const r = d.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : (x > r.right ? x - r.right : 0);
      const dy = y < r.top ? r.top - y : (y > r.bottom ? y - r.bottom : 0);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < bestDist) { bestDist = dist; best = d; }
    });
    return bestDist <= 24 ? best : null;
  }

  function resolveDrop(x, y) {
    const under = document.elementFromPoint(x, y);
    if (!under || !under.closest) return null;
    const holder = under.closest('[data-drop-day]') || nearestDay(x, y);
    if (!holder) return null;

    const place = { date: holder.getAttribute('data-drop-day') };

    let beforeId = null;
    const body = holder.querySelector('.day-body');
    if (body) {
      const rows = Array.prototype.slice.call(body.querySelectorAll('.task'));
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (r.classList.contains('is-dragging')) continue;
        if (r.getAttribute('data-task-id') === (drag.tx && drag.tx.id)) continue;
        const rect = r.getBoundingClientRect();
        if (y < rect.top + rect.height / 2) { beforeId = r.getAttribute('data-task-id'); break; }
      }
    }
    return { place: place, beforeId: beforeId, holder: holder };
  }

  function highlightTarget(x, y) {
    const res = resolveDrop(x, y);
    const holder = res ? res.holder : null;
    if (drag.target && drag.target !== holder) drag.target.classList.remove('is-drop-target');
    if (holder) holder.classList.add('is-drop-target');
    drag.target = holder;
  }

  function startAutoScroll() {
    if (drag.raf) return;
    const tick = function () {
      if (!drag.tx || !drag.tx.active) { drag.raf = null; return; }
      const y = drag.lastY;
      const edge = 64;
      const vh = window.innerHeight;
      let dy = 0;
      if (y < edge) dy = -Math.ceil((edge - y) / 5);
      else if (y > vh - edge) dy = Math.ceil((y - (vh - edge)) / 5);
      if (dy) {
        window.scrollBy(0, dy);
        highlightTarget(drag.lastX, drag.lastY);
      }
      drag.raf = requestAnimationFrame(tick);
    };
    drag.raf = requestAnimationFrame(tick);
  }

  function cleanupDrag() {
    if (drag.tx) clearTimeout(drag.tx.timer);
    if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
    if (drag.target) drag.target.classList.remove('is-drop-target');
    document.querySelectorAll('.task.is-dragging').forEach(n => n.classList.remove('is-dragging'));
    document.body.classList.remove('dragging');
    if (drag.raf) { cancelAnimationFrame(drag.raf); drag.raf = null; }
    drag.tx = null;
    drag.ghost = null;
    drag.target = null;
  }

  /* ═══════════════ 이벤트 연결 ═══════════════ */

  function bind() {
    /* 이전/다음 (주간·월간 공통) */
    on(el.prevWeek, 'click', () => stepBack(true));
    on(el.nextWeek, 'click', () => stepBack(false));
    on(el.todayBtn, 'click', goToday);
    on(el.monthLabel, 'click', goToday);

    /* 보기 전환 */
    on(el.viewTabs, 'click', e => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      setMode(b.getAttribute('data-view'));
    });

    /* 필터 */
    on(el.filters, 'click', e => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      view.filter = btn.getAttribute('data-filter');
      render();
    });

    /* 제목 편집 */
    on(el.appTitle, 'input', () => {
      clearTimeout(titleTimer);
      const value = el.appTitle.textContent.trim().slice(0, 24);
      titleTimer = setTimeout(() => { S.updateSettings({ title: value || '우리의 주간' }); }, 260);
    });
    on(el.appTitle, 'keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); el.appTitle.blur(); }
      if (e.key === 'Escape') { el.appTitle.textContent = S.get().settings.title; el.appTitle.blur(); }
    });
    on(el.appTitle, 'blur', () => {
      const value = el.appTitle.textContent.trim().slice(0, 24) || '우리의 주간';
      if (value !== S.get().settings.title) S.updateSettings({ title: value });
      el.appTitle.textContent = value;
    });

    /* 디데이 배지 → 설정 */
    on(el.ddayBadge, 'click', () => {
      openSettings();
      setTimeout(() => el.setDdayLabel.focus(), 220);
    });

    /* 동기화 / 설정 */
    on(el.syncBtn, 'click', openSettings);
    on(el.settingsBtn, 'click', openSettings);
    on(el.settingsClose, 'click', closeSettings);
    on(el.settingsBackdrop, 'click', closeSettings);
    on(el.bannerClose, 'click', () => S.dismissBanner());
    on(el.bannerSetup, 'click', openSettings);

    /* 보드 클릭 (체크 / 추가) */
    function boardClick(e) {
      const checkBtn = e.target.closest('.task-check');
      if (checkBtn) {
        const row = checkBtn.closest('.task');
        if (row) {
          const occ = row.getAttribute('data-occur') || '';
          S.toggleOn(row.getAttribute('data-task-id'), occ);
        }
        return;
      }
      if (e.target.closest('.task')) return;
      if (e.target.closest('.inline-form')) return;
      const addDay = e.target.closest('[data-add-day]');
      if (addDay) {
        startInline('day:' + addDay.getAttribute('data-add-day'));
        return;
      }
      const addBtn = e.target.closest('[data-add-row]');
      if (addBtn) { startInline(addBtn.getAttribute('data-add-row')); return; }
      const body = e.target.closest('.day-body');
      if (body && body.getAttribute('data-add')) startInline(body.getAttribute('data-add'));
    }
    on(el.week, 'click', boardClick);

    /* 키보드로 할 일 열기 */
    function boardKey(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest && e.target.closest('.task');
      if (!row || row.getAttribute('data-virtual')) return;
      e.preventDefault();
      openSheet(row.getAttribute('data-task-id'), row.getAttribute('data-occur') || '');
    }
    on(el.week, 'keydown', boardKey);

    /* 요일 스트립 */
    on(el.weekStrip, 'click', e => {
      const b = e.target.closest('[data-goto]');
      if (!b) return;
      const target = document.querySelector('.day[data-day="' + b.getAttribute('data-goto') + '"]');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      b.parentNode.querySelectorAll('.ws-day').forEach(n => n.classList.remove('is-active'));
      b.classList.add('is-active');
    });

    /* 월간: 날짜 누르기 → 메모 자리에 그날 일정 */
    on(el.monthGrid, 'click', e => {
      const cell = e.target.closest('[data-month-day]');
      if (!cell) return;
      selectDay(cell.getAttribute('data-month-day'));
    });

    /* 인라인 날짜 패널 — 주간 보드와 똑같은 방식(+ 버튼 / 빈 자리 → 인라인 입력) */
    function startDayPanelInline() {
      if (view.mode !== 'month' || !view.dayIso) return;
      startInline('day:' + view.dayIso);
    }
    on(el.dayPanelAdd, 'click', e => { e.preventDefault(); startDayPanelInline(); });
    on(el.dayPanelList, 'click', e => {
      const checkBtn = e.target.closest('.task-check');
      const row = e.target.closest('.task');
      if (!row) {
        if (e.target.closest('.inline-form')) return;
        startDayPanelInline();
        return;
      }
      if (row.getAttribute('data-virtual')) return;
      if (checkBtn) {
        S.toggleOn(row.getAttribute('data-task-id'), row.getAttribute('data-occur'));
        return;
      }
      openSheet(row.getAttribute('data-task-id'), row.getAttribute('data-occur'));
    });
    on(el.dayPanelList, 'keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest && e.target.closest('.task');
      if (!row) return;
      if (e.target.closest('.task-check')) return;
      e.preventDefault();
      openSheet(row.getAttribute('data-task-id'), row.getAttribute('data-occur'));
    });
    on(el.dayPanelGotoWeek, 'click', () => {
      const iso = view.dayIso;
      if (!iso) return;
      view.anchor = U.startOfWeek(iso, S.get().settings.weekStart);
      view.dayIso = null;
      setMode('week');
      setTimeout(() => {
        const target = document.querySelector('.day[data-day="' + iso + '"]');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    });

    /* 인라인 입력 */
    document.addEventListener('input', e => {
      if (e.target.matches && e.target.matches('[data-inline-input]') && view.inline) {
        view.inline.value = e.target.value;
      }
    });
    document.addEventListener('keydown', e => {
      if (e.target.matches && e.target.matches('[data-inline-input]')) {
        if (e.key === 'Enter') { e.preventDefault(); commitInline(true); }
        else if (e.key === 'Escape') { e.preventDefault(); view.inline = null; render(); }
      }
    });
    document.addEventListener('blur', e => {
      if (!e.target.matches || !e.target.matches('[data-inline-input]')) return;
      if (Date.now() - view.inlineBlock < 320) return;
      const current = view.inline;
      setTimeout(() => {
        if (view.inline && view.inline === current) commitInline(false);
      }, 90);
    }, true);

    /* 드래그 */
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('touchcancel', function () { cleanupDrag(); }, { passive: true });
    document.addEventListener('contextmenu', e => {
      if (drag.tx && drag.tx.active) e.preventDefault();
    });

    /* 시트 */
    [el.sheetBackdrop, el.moveBackdrop, el.settingsBackdrop].forEach(blockBackdropScroll);
    on(el.sheetClose, 'click', () => closeSheet());
    on(el.sheetBackdrop, 'click', () => closeSheet());
    on(el.sheetTitle, 'input', scheduleSheetSave);
    on(el.sheetTime, 'input', scheduleSheetSave);
    on(el.sheetTime, 'blur', () => { scheduleSheetSave(); });
    on(el.sheetMemo, 'input', scheduleSheetSave);
    on(el.sheetWho, 'click', e => {
      const b = e.target.closest('[data-who]');
      if (!b || !view.sheetId) return;
      S.updateTask(view.sheetId, { who: b.getAttribute('data-who') });
      Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), x => x.classList.toggle('is-active', x === b));
      renderColorHint(S.findTask(view.sheetId));
    });

    /* 루틴 */
    on(el.sheetRoutine, 'change', () => {
      if (!view.sheetId) return;
      const t = S.findTask(view.sheetId);
      if (!t) return;
      if (el.sheetRoutine.checked) {
        const patch = { routine: 'weekly' };
        if (!t.date) patch.date = U.todayISO();   // 메모에 있던 항목이면 오늘부터 루틴
        S.updateTask(view.sheetId, patch);
        const now = S.findTask(view.sheetId);
        view.sheetOcc = now.date;
        el.quickDate.value = now.date || '';
        renderRoutineBox(now);
        updateSheetMeta();
        try { el.routineFreq.querySelector('[data-freq="weekly"]').focus({ preventScroll: true }); } catch (e) {}
        toast('매주 반복으로 바꿨어요 · 매달로 바꿀 수 있어요');
      } else {
        S.updateTask(view.sheetId, { routine: null });
        const now = S.findTask(view.sheetId);
        renderRoutineBox(now);
        updateSheetMeta();
      }
    });

    on(el.routineFreq, 'click', e => {
      const b = e.target.closest('[data-freq]');
      if (!b || !view.sheetId) return;
      const freq = b.getAttribute('data-freq');
      S.updateTask(view.sheetId, { routine: freq });
      const t = S.findTask(view.sheetId);
      renderRoutineBox(t);
      updateSheetMeta();
    });

    on(el.quickMoves, 'click', e => {
      const btn = e.target.closest('[data-move]');
      if (!btn || !view.sheetId) return;
      const t = S.findTask(view.sheetId);
      if (!t) return;
      const base = t.date || U.todayISO();
      const kind = btn.getAttribute('data-move');
      if (kind === 'tomorrow') moveSheetTask({ date: U.addDaysISO(base, 1) }, '내일로 옮겼어요');
      else if (kind === 'nextweek') moveSheetTask({ date: U.addDaysISO(base, 7) }, '다음 주로 옮겼어요');
    });

    on(el.quickDate, 'change', () => {
      if (!view.sheetId) return;
      const d = el.quickDate.value;
      if (!d) return;
      moveSheetTask({ date: d }, formatDate(d) + '로 옮겼어요');
    });

    /* 루틴 회차 이동 질문 */
    on(el.moveClose, 'click', closeMovePrompt);
    on(el.moveCancel, 'click', closeMovePrompt);
    on(el.moveBackdrop, 'click', closeMovePrompt);
    on(el.moveException, 'click', () => applyMovePrompt('exception'));
    on(el.moveSeries, 'click', () => applyMovePrompt('series'));

    on(el.sheetDelete, 'click', () => {
      if (!view.sheetId) return;
      const id = view.sheetId;
      const t = S.findTask(id);
      const wasRoutine = !!(t && t.routine);
      const removed = S.deleteTask(id);
      closeSheet(true);
      if (removed) {
        toast(wasRoutine ? '루틴을 삭제했어요' : '삭제했어요', '실행취소', () => { S.restoreTask(removed); });
      }
    });

    /* 설정 필드 */
    let settingTimer = null;
    function saveSettingsSoon(patch) {
      clearTimeout(settingTimer);
      settingTimer = setTimeout(() => S.updateSettings(patch()), 250);
    }
    on(el.setTitle, 'input', () => saveSettingsSoon(() => ({ title: el.setTitle.value.trim() || '우리의 주간' })));
    on(el.setDdayLabel, 'input', () => saveSettingsSoon(() => ({ dday: { label: el.setDdayLabel.value.trim() } })));
    on(el.setDdayDate, 'change', () => saveSettingsSoon(() => ({ dday: { date: el.setDdayDate.value } })));
    on(el.setWeekStart, 'click', e => {
      const b = e.target.closest('[data-weekstart]');
      if (!b) return;
      const ws = b.getAttribute('data-weekstart');
      Array.prototype.forEach.call(el.setWeekStart.querySelectorAll('button'), x => x.classList.toggle('is-active', x === b));
      S.updateSettings({ weekStart: ws });
      view.anchor = U.startOfWeek(view.anchor, ws);
      view.monthAnchor = U.startOfMonth(view.monthAnchor);
      render();
    });
    on(el.setHideDone, 'change', () => S.updateSettings({ hideDone: el.setHideDone.checked }));

    on(el.resetSample, 'click', e => {
      if (armButton(e.currentTarget, '정말 되돌릴까요?')) {
        S.resetSample();
        closeSettings();
        toast('샘플 데이터로 되돌렸어요');
      }
    });
    on(el.clearAll, 'click', e => {
      if (armButton(e.currentTarget, '정말 다 지울까요?')) {
        S.clearAll();
        closeSettings();
        toast('모두 지웠어요');
      }
    });
    on(el.signOutBtn, 'click', () => { closeSettings(); S.signOut(); });

    /* 로그인 게이트 */
    on(el.googleSignIn, 'click', async () => {
      el.gateNote.textContent = '로그인 창을 여는 중…';
      if (S.state.auth.allowed === false) { await S.signOut(); }
      await S.signIn();
    });

    /* ESC */
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (view.movePrompt) { closeMovePrompt(); return; }
      if (view.sheetId) { closeSheet(); return; }
      if (view.settingsOpen) { closeSettings(); return; }
      if (view.inline) { view.inline = null; render(); }
    });

    /* 로컬 모드 다른 탭 동기화 */
    window.addEventListener('storage', e => {
      if (e.key !== 'couple-planner.v1' || S.state.mode !== 'local') return;
      try {
        const data = JSON.parse(e.newValue);
        if (data && data.tasks) { S.replaceAll(data); }
      } catch (err) { /* 무시 */ }
    });
  }

  /* ═══════════════ 이동/전환 ═══════════════ */

  function stepBack(back) {
    if (view.mode === 'month') {
      view.monthAnchor = U.startOfMonth(U.addMonthsISO(view.monthAnchor, back ? -1 : 1));
      render();
      return;
    }
    view.anchor = U.addDaysISO(view.anchor, back ? -7 : 7);
    render();
  }

  function goToday() {
    const data = S.get();
    if (view.mode === 'month') view.monthAnchor = U.startOfMonth(U.todayISO());
    view.anchor = U.startOfWeek(U.todayISO(), data.settings.weekStart);
    render();
  }

  function setMode(mode) {
    if (mode !== 'week' && mode !== 'month') return;
    view.mode = mode;
    if (mode === 'month' && !view.dayIso) view.dayIso = U.todayISO();
    if (mode === 'month') {
      const today = U.todayISO();
      const weekEnd = U.addDaysISO(view.anchor, 6);
      const inWeek = view.anchor && today >= view.anchor && today <= weekEnd;
      view.monthAnchor = U.startOfMonth(inWeek ? today : (view.anchor || today));
    }
    render();
  }

  function moveSheetTask(place, message) {
    const id = view.sheetId;
    if (!id) return;
    const from = S.findTask(id);
    if (!from) return;

    // 루틴은 이 날만 / 전체 중에 고르게 합니다
    if (from.routine && from.date) {
      const occ = view.sheetOcc || from.date;
      if (place.date && place.date === occ) return;
      openMovePrompt(id, occ, place, true);
      return;
    }

    const prev = { date: from.date };
    S.moveTask(id, place);
    el.quickDate.value = place.date || '';
    updateSheetMeta();
    toast(message, '실행취소', () => {
      if (prev.date) S.moveTask(id, { date: prev.date });
      updateSheetMeta();
    });
  }

  /* ═══════════════ 루틴 회차 이동 질문 ═══════════════ */

  function seriesTargetText(t, fromIso, toIso) {
    const offset = U.diffDays(fromIso, toIso);
    const d = U.parseISO(U.addDaysISO(t.date, offset));
    if (t.routine === 'weekly') return '매주 ' + DAY_NAMES[d.getDay()] + '요일로 모두 옮겨요';
    return '매달 ' + d.getDate() + '일로 모두 옮겨요';
  }

  function openMovePrompt(id, fromIso, place, fromSheet) {
    const t = S.findTask(id);
    if (!t || !t.routine || !fromIso) return;
    if (place.date && place.date === fromIso) return;
    view.movePrompt = { id: id, fromIso: fromIso, place: place, fromSheet: !!fromSheet };
    const toText = place.date ? formatDate(place.date) : '메모';
    el.moveContext.textContent = formatDate(fromIso) + '  →  ' + toText;
    el.moveDesc.textContent = routineText(t) + ' 루틴';
    el.moveMeta.textContent = '옮길 방법을 골라주세요';
    el.moveExceptionSub.textContent = '이 날 회차만 옮기고 ' + formatDate(fromIso) + '는 비워둬요';
    if (place.date) {
      el.moveSeries.hidden = false;
      el.moveSeriesSub.textContent = seriesTargetText(t, fromIso, place.date);
    } else {
      el.moveSeries.hidden = true;
    }
    showModal(el.moveSheet, el.moveBackdrop);
  }

  function closeMovePrompt() {
    view.movePrompt = null;
    hideModal(el.moveSheet, el.moveBackdrop);
  }

  function applyMovePrompt(mode) {
    const p = view.movePrompt;
    if (!p) return;
    const result = S.moveRoutineOccurrence(p.id, p.fromIso, p.place, mode);
    const fromSheet = p.fromSheet;
    closeMovePrompt();
    if (!result) return;
    if (fromSheet && view.sheetId === p.id) {
      flushSheet();
      closeSheet(true);
    }
    const where = p.place.date ? formatDate(p.place.date) : '메모';
    toast(
      mode === 'series' ? '루틴 전체를 ' + where + '로 옮겼어요' : where + '로 이 날만 옮겼어요',
      '실행취소',
      function () { S.undoRoutineMove(p.id, result); }
    );
  }

  function armButton(btn, armedText) {
    if (btn.getAttribute('data-armed') === '1') {
      btn.removeAttribute('data-armed');
      btn.textContent = btn.getAttribute('data-label') || btn.textContent;
      return true;
    }
    btn.setAttribute('data-label', btn.textContent);
    btn.setAttribute('data-armed', '1');
    btn.textContent = armedText;
    setTimeout(() => {
      if (btn.getAttribute('data-armed') === '1') {
        btn.removeAttribute('data-armed');
        btn.textContent = btn.getAttribute('data-label');
      }
    }, 3200);
    return false;
  }

  /* ═══════════════ 시작 ═══════════════ */

  /* 옛 화면(캐시) + 새 스크립트가 섞이면 흰 화면 대신 안내를 띄웁니다. */
  function showFallbackNotice() {
    if (document.getElementById('shellFallback')) return;
    const box = document.createElement('div');
    box.id = 'shellFallback';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:24px;z-index:9999;background:#fff;' +
      'border:1.5px solid #111827;border-radius:0;padding:18px 18px 16px;box-shadow:0 10px 30px rgba(17,24,39,.14);' +
      'font-family:inherit;color:#111827;line-height:1.5;';
    box.innerHTML = '<strong style="display:block;font-size:15px;margin-bottom:6px">화면을 새로 불러올게요</strong>' +
      '<p style="margin:0 0 12px;font-size:13px;color:#4b5563">예전 버전 화면이 남아 있어서 지금 화면을 그릴 수 없어요. 아래 버튼을 한 번 눌러주세요.</p>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '새로 고침';
    btn.style.cssText = 'width:100%;padding:12px;background:#111827;color:#fff;border:0;font-size:14px;font-weight:700;cursor:pointer;';
    btn.addEventListener('click', () => { location.replace(location.pathname + '?build=' + BUILD + '&t=' + Date.now()); });
    box.appendChild(btn);
    (document.body || document.documentElement).appendChild(box);
  }

  function shellVersionOk() {
    const meta = document.querySelector(SHELL_META);
    return !!meta && meta.getAttribute('content') === BUILD;
  }

  function healShell() {
    const KEY = 'planner.shell-heal';
    let tries = 0;
    try { tries = Number(sessionStorage.getItem(KEY) || '0'); } catch (e) {}
    if (tries < 1) {
      try { sessionStorage.setItem(KEY, String(tries + 1)); } catch (e) {}
      location.replace(location.pathname + '?build=' + BUILD + '&t=' + Date.now());
      return;
    }
    showFallbackNotice();
  }

  function boot() {
    cacheEls();
    // 껍데기(index.html)와 이 스크립트가 다른 버전이면: 화면을 그릴 수 있을 때는
    // 그대로 그려서 쓰게 하고, 아예 그릴 수 없을 때만 새로 불러옵니다.
    const versionOk = shellVersionOk();
    const usable = !!(el.week && el.viewTabs && el.filters);
    if (!versionOk && !usable) { healShell(); return; }
    if (versionOk) { try { sessionStorage.removeItem('planner.shell-heal'); } catch (e) {} }
    bind();
    S.subscribe(render);
    S.init();
    try {
      const q = new URLSearchParams(location.search).get('view');
      if (q === 'month') view.mode = 'month';
      else if (q === 'week') view.mode = 'week';
      if (view.mode === 'month') view.dayIso = U.todayISO();
    } catch (e) { /* 무시 */ }
    view.anchor = U.startOfWeek(U.todayISO(), S.get().settings.weekStart);
    view.monthAnchor = U.startOfMonth(U.todayISO());
    render();
    registerServiceWorker();

    // 테스트/디버깅용 (읽기 위주)
    window.__planner = {
      store: S,
      view: view,
      render: render,
      openSheet: openSheet,
      startInline: startInline,
      setMode: setMode,
      selectDay: selectDay,
      dayList: dayList,
      monthCells: monthCells,
    };
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // 새 워커가 화면을 인계하면 한 번만 다시 불러 새 껍데기로 맞춥니다.
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('sw.js', { updateViaCache: 'none' })
        .catch(() => { /* 오프라인 캐시는 있으면 좋은 정도 */ });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
