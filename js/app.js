/* 우리의 주간 — 화면/상호작용 */
(function () {
  'use strict';

  const S = window.PlannerStore;
  if (!S) { console.error('PlannerStore 를 찾을 수 없어요'); return; }
  const U = S.util;

  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  const PERSON_LABEL = { byeongcheon: '병천', heechan: '희찬', both: '같이' };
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
    dayIso: null,
  };

  const el = {};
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

  function isVisible(t, iso) {
    const data = S.get();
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
    'weekStrip', 'week', 'month', 'monthWeekdays', 'monthGrid', 'monthHint', 'memoWrap', 'memo',
    'sheetBackdrop', 'sheet', 'sheetTitle', 'sheetClose', 'sheetTime', 'sheetWho', 'sheetMemo', 'sheetChecks',
    'sheetRoutine', 'routineBox', 'routineFreq', 'routineHint', 'colorHint',
    'addCheck', 'quickMoves', 'quickDate', 'quickHint', 'sheetMeta', 'sheetDelete',
    'dayBackdrop', 'daySheet', 'daySheetTitle', 'daySheetSub', 'daySheetList', 'dayAddInput', 'dayAddBtn',
    'dayAddHint', 'daySheetMeta', 'dayGotoWeek', 'daySheetClose',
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
    const data = S.get();
    if (!data) return;
    if (!view.anchor) view.anchor = U.startOfWeek(U.todayISO(), data.settings.weekStart);
    if (!view.monthAnchor) view.monthAnchor = U.startOfMonth(U.todayISO());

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
    renderMemo(data);
    renderGate();
    if (view.sheetId) updateSheetMeta();
    if (view.dayIso && !el.daySheet.hidden) renderDaySheet();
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
    const defs = [['all', '전체'], ['byeongcheon', '병천'], ['heechan', '희찬'], ['both', '같이']];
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
    const routine = !!t.routine;
    const done = S.isDoneOn(t, iso);
    const bits = [];
    if (routine) bits.push('<span class="task-cadence">' + (ROUTINE_LABEL[t.routine] || '루틴') + '</span>');
    if (t.time) bits.push('<span class="task-time">' + esc(t.time) + '</span>');
    bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
    if (t.checklist && t.checklist.length) {
      const cdone = t.checklist.filter(c => c.done).length;
      bits.push('<span class="task-check-count">' + cdone + '/' + t.checklist.length + '</span>');
    } else if (t.memo) {
      bits.push('<span class="task-memo-mark" title="메모 있음">' + MEMO_ICON + '</span>');
    }
    return '<li class="task' + (done ? ' is-done' : '') + (routine ? ' is-routine' : '') +
      '" role="button" tabindex="0" data-task-id="' + t.id + '" data-occur="' + iso +
      '" data-who="' + t.who + '" data-routine="' + (routine ? 'routine' : 'normal') +
      '" data-drag="' + (routine ? 'off' : 'on') + '"' +
      ' title="' + esc(t.title) + (routine ? ' · ' + routineText(t) : '') + '"' +
      ' aria-label="' + esc(t.title) + (done ? ' (완료)' : '') + (routine ? ' (루틴)' : '') + '">' +
      '<button class="task-check" type="button" data-check="' + t.id + '" aria-label="완료 표시" aria-pressed="' + done + '"></button>' +
      bits.join('') + '</li>';
  }

  function memoRowHTML(t) {
    return '<li class="task memo-line" role="button" tabindex="0" data-task-id="' + t.id + '" data-memo="1" data-who="' + t.who + '"' +
      ' aria-label="' + esc(t.title) + '">' +
      '<span class="memo-bullet" aria-hidden="true"></span>' +
      '<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>' +
      (t.memo ? '<span class="task-memo-mark" title="메모 있음">' + MEMO_ICON + '</span>' : '') +
      '</li>';
  }

  function inlineHTML(key, placeholder) {
    return '<div class="inline-form" data-inline-form="' + key + '">' +
      (key.indexOf('memo') === 0 ? '<span class="memo-bullet" aria-hidden="true"></span>' :
        '<span class="task-check" aria-hidden="true" style="visibility:hidden"></span>') +
      '<input class="inline-input" data-inline-input type="text" maxlength="120" autocomplete="off" ' +
      'spellcheck="false" enterkeyhint="done" placeholder="' + placeholder + '" aria-label="' + placeholder + '">' +
      '</div>';
  }

  function addRowHTML(key, label) {
    return '<button class="add-row" type="button" data-add-row="' + key + '" aria-label="' + label + '">' +
      '<span class="plus">＋</span><span>' + label + '</span></button>';
  }

  function bodyHTML(key, tasks, iso, placeholder, addLabel) {
    const shown = tasks.filter(t => isVisible(t, iso));
    const rows = shown.map(t => rowHTML(t, iso)).join('');
    const tail = view.inline && view.inline.key === key
      ? inlineHTML(key, placeholder)
      : addRowHTML(key, addLabel);
    return '<div class="day-body" data-add="' + key + '"><ul class="tasks">' + rows + '</ul>' + tail + '</div>';
  }

  /* ── 주간 보드 ── */

  function renderWeek(data) {
    const today = U.todayISO();
    el.week.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const all = dayList(iso);
      const shown = all.filter(t => isVisible(t, iso));
      const classes = ['day'];
      if (iso === today) classes.push('is-today');
      if (dow === 0 || dow === 6) classes.push('is-weekend');
      const count = shown.length ? '<span class="day-count">' + shown.length + '</span>' : '';
      return '<article class="' + classes.join(' ') + '" data-day="' + iso + '" data-drop-day="' + iso + '">' +
        '<header class="day-head">' +
          '<span class="day-name">' + DAY_NAMES[dow] + '</span>' +
          '<span class="day-num">' + d.getDate() + '</span>' + count +
        '</header>' +
        bodyHTML('day:' + iso, all, iso, '할 일 적고 Enter', '할 일 추가') +
        '</article>';
    }).join('');
  }

  function renderStrip(data) {
    const today = U.todayISO();
    el.weekStrip.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const count = dayList(iso).filter(t => isVisible(t, iso)).length;
      const cls = ['ws-day'];
      if (iso === today) cls.push('is-today');
      if (count) cls.push('has-tasks');
      return '<button class="' + cls.join(' ') + '" type="button" data-goto="' + iso + '" aria-label="' +
        formatDate(iso) + '">' +
        '<span class="ws-name">' + DAY_NAMES[d.getDay()] + '</span>' +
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
      const all = dayList(iso).filter(t => isVisible(t, iso));
      const cls = ['mcell'];
      if (!inMonth) cls.push('is-out');
      if (iso === today) cls.push('is-today');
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

  /* ── 메모 ── */

  function renderMemo(data) {
    const all = S.memoList().filter(t => isVisible(t, ''));
    const rows = all.map(memoRowHTML).join('');
    const tail = view.inline && view.inline.key === 'memo'
      ? inlineHTML('memo', '메모 적고 Enter')
      : addRowHTML('memo', '메모 추가');
    el.memo.innerHTML = '<div class="memo-body" data-add="memo"><ul class="tasks">' + rows + '</ul>' + tail + '</div>';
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
        const card = input.closest('.day, .memo-panel');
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

    const partial = { title: title, time: time, who: view.filter === 'all' ? 'both' : view.filter };
    if (key.indexOf('day:') === 0) partial.date = key.slice(4);
    else partial.someday = 'memo';

    view.inline = keepOpen ? { key: key, value: '', needsFocus: true } : null;
    S.addTask(partial);
    render();
  }

  /* ═══════════════ 모달 공통 ═══════════════ */

  function showModal(panel, backdrop) {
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
    renderChecks(t);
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
    el.colorHint.innerHTML = '<span class="swatch" data-who="' + who + '" data-routine="' + (routine ? 'routine' : 'normal') + '"></span>' +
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
      el.quickHint.textContent = '루틴이에요 · 날짜를 옮기면 ' + routineText(t) + ' 기준일이 바뀌어요';
      return;
    }
    el.quickHint.textContent = t.date ? '지금 ' + formatDate(t.date) : '지금 메모 · 날짜 없이 담아둠';
  }

  function renderChecks(t) {
    if (!t.checklist.length) {
      el.sheetChecks.innerHTML = '<div class="check-empty">아직 없어요. 필요한 순서를 적어둬요.</div>';
      return;
    }
    el.sheetChecks.innerHTML = t.checklist.map(c =>
      '<div class="check-item' + (c.done ? ' is-done' : '') + '" data-check-id="' + c.id + '">' +
      '<button class="task-check" type="button" data-check-toggle="' + c.id + '" aria-label="체크"><span></span></button>' +
      '<input class="check-text" type="text" data-check-text="' + c.id + '" value="' + esc(c.text) + '" placeholder="항목">' +
      '<button class="check-del" type="button" data-check-del="' + c.id + '" aria-label="삭제">×</button>' +
      '</div>'
    ).join('');
  }

  function currentChecklist() {
    const t = view.sheetId ? S.findTask(view.sheetId) : null;
    return t ? t.checklist.slice() : [];
  }

  /* ═══════════════ 날짜 패널 (월간) ═══════════════ */

  function openDaySheet(iso) {
    view.dayIso = iso;
    renderDaySheet();
    el.dayAddInput.value = '';
    showModal(el.daySheet, el.dayBackdrop);
    setTimeout(() => { try { el.dayAddInput.focus({ preventScroll: true }); } catch (e) {} }, 220);
  }

  function closeDaySheet() {
    view.dayIso = null;
    hideModal(el.daySheet, el.dayBackdrop);
  }

  function renderDaySheet() {
    const iso = view.dayIso;
    if (!iso) return;
    const all = dayList(iso);
    const shown = all.filter(t => isVisible(t, iso));
    const doneCount = all.filter(t => S.isDoneOn(t, iso)).length;
    el.daySheetTitle.textContent = formatDate(iso);
    el.daySheetSub.textContent = all.length ? all.length + '개 · ' + doneCount + '개 완료' : '아직 비어 있어요';
    el.daySheetList.innerHTML = shown.map(t => {
      const done = S.isDoneOn(t, iso);
      const bits = [];
      if (t.routine) bits.push('<span class="task-cadence">' + (ROUTINE_LABEL[t.routine] || '루틴') + '</span>');
      if (t.time) bits.push('<span class="task-time">' + esc(t.time) + '</span>');
      bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
      return '<li class="task task-wide' + (done ? ' is-done' : '') + (t.routine ? ' is-routine' : '') +
        '" data-task-id="' + t.id + '" data-occur="' + iso + '" data-who="' + t.who +
        '" data-routine="' + (t.routine ? 'routine' : 'normal') + '" data-drag="off">' +
        '<button class="task-check" type="button" data-check="' + t.id + '" aria-label="완료 표시" aria-pressed="' + done + '"></button>' +
        bits.join('') + '</li>';
    }).join('') || '<li class="day-empty">이 날은 아직 비어 있어요. 아래에 바로 적어보세요.</li>';

    el.daySheetMeta.textContent = view.filter === 'all' ? '' : PERSON_LABEL[view.filter] + ' 필터';
    el.dayAddHint.textContent = all.some(t => t.routine) ? '루틴 회차도 여기서 함께 보여요' : '';
  }

  function addFromDaySheet() {
    const title = (el.dayAddInput.value || '').trim();
    if (!view.dayIso || !title) return;
    let text = title, time = '';
    const m = text.match(/^(\d{1,2})[:.．](\d{2})\s+(.+)$/);
    if (m) { time = String(m[1]).padStart(2, '0') + ':' + m[2]; text = m[3]; }
    S.addTask({ title: text, time: time, date: view.dayIso, who: view.filter === 'all' ? 'both' : view.filter });
    el.dayAddInput.value = '';
    renderDaySheet();
    try { el.dayAddInput.focus({ preventScroll: true }); } catch (e) {}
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
      ['byeongcheon', 'normal', '병천'],
      ['byeongcheon', 'routine', '병천 루틴'],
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
    if (e.target.closest('.task-check')) return;
    if (view.sheetId) return;
    drag.tx = {
      row: row,
      id: row.getAttribute('data-task-id'),
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      type: e.pointerType || 'mouse',
      active: false,
      noDrag: row.getAttribute('data-drag') === 'off',     // 루틴 회차·메모는 끌지 않아요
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
    const prev = from ? { date: from.date, someday: from.someday } : null;
    cleanupDrag();
    if (!target) return;

    if (target.place.date && from && from.date === target.place.date && !target.beforeId) return;
    if (target.place.someday && from && from.someday === target.place.someday && !from.date && !target.beforeId) return;

    S.moveTask(tx.id, target.place, target.beforeId);
    const where = target.place.date ? formatDate(target.place.date) : '메모';
    toast('옮겼어요 · ' + where, '실행취소', function () {
      if (prev) S.moveTask(tx.id, prev.date ? { date: prev.date } : { someday: 'memo' });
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

  function resolveDrop(x, y) {
    const under = document.elementFromPoint(x, y);
    if (!under || !under.closest) return null;
    const holder = under.closest('[data-drop-day], [data-drop-memo]');
    if (!holder) return null;

    const place = holder.hasAttribute('data-drop-day')
      ? { date: holder.getAttribute('data-drop-day') }
      : { someday: 'memo' };

    let beforeId = null;
    const body = holder.querySelector('.day-body, .memo-body');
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
    el.prevWeek.addEventListener('click', () => stepBack(true));
    el.nextWeek.addEventListener('click', () => stepBack(false));
    el.todayBtn.addEventListener('click', goToday);
    el.monthLabel.addEventListener('click', goToday);

    /* 보기 전환 */
    el.viewTabs.addEventListener('click', e => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      setMode(b.getAttribute('data-view'));
    });

    /* 필터 */
    el.filters.addEventListener('click', e => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      view.filter = btn.getAttribute('data-filter');
      render();
    });

    /* 제목 편집 */
    el.appTitle.addEventListener('input', () => {
      clearTimeout(titleTimer);
      const value = el.appTitle.textContent.trim().slice(0, 24);
      titleTimer = setTimeout(() => { S.updateSettings({ title: value || '우리의 주간' }); }, 260);
    });
    el.appTitle.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); el.appTitle.blur(); }
      if (e.key === 'Escape') { el.appTitle.textContent = S.get().settings.title; el.appTitle.blur(); }
    });
    el.appTitle.addEventListener('blur', () => {
      const value = el.appTitle.textContent.trim().slice(0, 24) || '우리의 주간';
      if (value !== S.get().settings.title) S.updateSettings({ title: value });
      el.appTitle.textContent = value;
    });

    /* 디데이 배지 → 설정 */
    el.ddayBadge.addEventListener('click', () => {
      openSettings();
      setTimeout(() => el.setDdayLabel.focus(), 220);
    });

    /* 동기화 / 설정 */
    el.syncBtn.addEventListener('click', openSettings);
    el.settingsBtn.addEventListener('click', openSettings);
    el.settingsClose.addEventListener('click', closeSettings);
    el.settingsBackdrop.addEventListener('click', closeSettings);
    el.bannerClose.addEventListener('click', () => S.dismissBanner());
    el.bannerSetup.addEventListener('click', openSettings);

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
      const addBtn = e.target.closest('[data-add-row]');
      if (addBtn) { startInline(addBtn.getAttribute('data-add-row')); return; }
      const body = e.target.closest('.day-body, .memo-body');
      if (body && body.getAttribute('data-add')) startInline(body.getAttribute('data-add'));
    }
    el.week.addEventListener('click', boardClick);
    el.memo.addEventListener('click', boardClick);

    /* 키보드로 할 일 열기 */
    function boardKey(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest && e.target.closest('.task');
      if (!row) return;
      e.preventDefault();
      openSheet(row.getAttribute('data-task-id'), row.getAttribute('data-occur') || '');
    }
    el.week.addEventListener('keydown', boardKey);
    el.memo.addEventListener('keydown', boardKey);

    /* 요일 스트립 */
    el.weekStrip.addEventListener('click', e => {
      const b = e.target.closest('[data-goto]');
      if (!b) return;
      const target = document.querySelector('.day[data-day="' + b.getAttribute('data-goto') + '"]');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      b.parentNode.querySelectorAll('.ws-day').forEach(n => n.classList.remove('is-active'));
      b.classList.add('is-active');
    });

    /* 월간: 날짜 누르기 */
    el.monthGrid.addEventListener('click', e => {
      const cell = e.target.closest('[data-month-day]');
      if (!cell) return;
      openDaySheet(cell.getAttribute('data-month-day'));
    });

    /* 날짜 패널 */
    el.daySheetClose.addEventListener('click', closeDaySheet);
    el.dayBackdrop.addEventListener('click', closeDaySheet);
    el.dayAddBtn.addEventListener('click', addFromDaySheet);
    el.dayAddInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); addFromDaySheet(); }
    });
    el.daySheetList.addEventListener('click', e => {
      const checkBtn = e.target.closest('.task-check');
      const row = e.target.closest('.task');
      if (!row) return;
      if (checkBtn) {
        S.toggleOn(row.getAttribute('data-task-id'), row.getAttribute('data-occur'));
        return;
      }
      const id = row.getAttribute('data-task-id');
      const occ = row.getAttribute('data-occur');
      closeDaySheet();
      setTimeout(() => openSheet(id, occ), 120);
    });
    el.dayGotoWeek.addEventListener('click', () => {
      const iso = view.dayIso;
      if (!iso) return;
      closeDaySheet();
      view.anchor = U.startOfWeek(iso, S.get().settings.weekStart);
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
    el.sheetClose.addEventListener('click', () => closeSheet());
    el.sheetBackdrop.addEventListener('click', () => closeSheet());
    el.sheetTitle.addEventListener('input', scheduleSheetSave);
    el.sheetTime.addEventListener('input', scheduleSheetSave);
    el.sheetTime.addEventListener('blur', () => { scheduleSheetSave(); });
    el.sheetMemo.addEventListener('input', scheduleSheetSave);
    el.sheetWho.addEventListener('click', e => {
      const b = e.target.closest('[data-who]');
      if (!b || !view.sheetId) return;
      S.updateTask(view.sheetId, { who: b.getAttribute('data-who') });
      Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), x => x.classList.toggle('is-active', x === b));
      renderColorHint(S.findTask(view.sheetId));
    });

    /* 루틴 */
    el.sheetRoutine.addEventListener('change', () => {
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

    el.routineFreq.addEventListener('click', e => {
      const b = e.target.closest('[data-freq]');
      if (!b || !view.sheetId) return;
      const freq = b.getAttribute('data-freq');
      S.updateTask(view.sheetId, { routine: freq });
      const t = S.findTask(view.sheetId);
      renderRoutineBox(t);
      updateSheetMeta();
    });

    el.addCheck.addEventListener('click', () => {
      if (!view.sheetId) return;
      const list = currentChecklist();
      list.push({ id: U.uid('c'), text: '', done: false });
      S.updateTask(view.sheetId, { checklist: list });
      const t = S.findTask(view.sheetId);
      renderChecks(t);
      const inputs = el.sheetChecks.querySelectorAll('[data-check-text]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });

    el.sheetChecks.addEventListener('click', e => {
      if (!view.sheetId) return;
      const del = e.target.closest('[data-check-del]');
      if (del) {
        const id = del.getAttribute('data-check-del');
        S.updateTask(view.sheetId, { checklist: currentChecklist().filter(c => c.id !== id) });
        renderChecks(S.findTask(view.sheetId));
        return;
      }
      const toggle = e.target.closest('[data-check-toggle]');
      if (toggle) {
        const id = toggle.getAttribute('data-check-toggle');
        const list = currentChecklist().map(c => c.id === id ? { id: c.id, text: c.text, done: !c.done } : c);
        S.updateTask(view.sheetId, { checklist: list });
        renderChecks(S.findTask(view.sheetId));
      }
    });

    let checkTimer = null;
    el.sheetChecks.addEventListener('input', e => {
      if (!e.target.matches('[data-check-text]') || !view.sheetId) return;
      const id = e.target.getAttribute('data-check-text');
      const text = e.target.value;
      clearTimeout(checkTimer);
      checkTimer = setTimeout(() => {
        if (!view.sheetId) return;
        const list = currentChecklist().map(c => c.id === id ? { id: c.id, text: text, done: c.done } : c);
        S.updateTask(view.sheetId, { checklist: list });
      }, 300);
    });

    el.quickMoves.addEventListener('click', e => {
      const btn = e.target.closest('[data-move]');
      if (!btn || !view.sheetId) return;
      const t = S.findTask(view.sheetId);
      if (!t) return;
      const base = t.date || U.todayISO();
      const kind = btn.getAttribute('data-move');
      if (kind === 'tomorrow') moveSheetTask({ date: U.addDaysISO(base, 1) }, '내일로 옮겼어요');
      else if (kind === 'nextweek') moveSheetTask({ date: U.addDaysISO(base, 7) }, '다음 주로 옮겼어요');
      else if (kind === 'someday') moveSheetTask({ someday: 'memo' }, '메모로 옮겼어요');
    });

    el.quickDate.addEventListener('change', () => {
      if (!view.sheetId) return;
      const d = el.quickDate.value;
      if (!d) return;
      moveSheetTask({ date: d }, formatDate(d) + '로 옮겼어요');
    });

    el.sheetDelete.addEventListener('click', () => {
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
    el.setTitle.addEventListener('input', () => saveSettingsSoon(() => ({ title: el.setTitle.value.trim() || '우리의 주간' })));
    el.setDdayLabel.addEventListener('input', () => saveSettingsSoon(() => ({ dday: { label: el.setDdayLabel.value.trim() } })));
    el.setDdayDate.addEventListener('change', () => saveSettingsSoon(() => ({ dday: { date: el.setDdayDate.value } })));
    el.setWeekStart.addEventListener('click', e => {
      const b = e.target.closest('[data-weekstart]');
      if (!b) return;
      const ws = b.getAttribute('data-weekstart');
      Array.prototype.forEach.call(el.setWeekStart.querySelectorAll('button'), x => x.classList.toggle('is-active', x === b));
      S.updateSettings({ weekStart: ws });
      view.anchor = U.startOfWeek(view.anchor, ws);
      view.monthAnchor = U.startOfMonth(view.monthAnchor);
      render();
    });
    el.setHideDone.addEventListener('change', () => S.updateSettings({ hideDone: el.setHideDone.checked }));

    el.resetSample.addEventListener('click', e => {
      if (armButton(e.currentTarget, '정말 되돌릴까요?')) {
        S.resetSample();
        closeSettings();
        toast('샘플 데이터로 되돌렸어요');
      }
    });
    el.clearAll.addEventListener('click', e => {
      if (armButton(e.currentTarget, '정말 다 지울까요?')) {
        S.clearAll();
        closeSettings();
        toast('모두 지웠어요');
      }
    });
    el.signOutBtn.addEventListener('click', () => { closeSettings(); S.signOut(); });

    /* 로그인 게이트 */
    el.googleSignIn.addEventListener('click', async () => {
      el.gateNote.textContent = '로그인 창을 여는 중…';
      if (S.state.auth.allowed === false) { await S.signOut(); }
      await S.signIn();
    });

    /* ESC */
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (view.sheetId) { closeSheet(); return; }
      if (view.dayIso) { closeDaySheet(); return; }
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
    const prev = from ? { date: from.date, someday: from.someday } : null;
    S.moveTask(id, place);
    el.quickDate.value = place.date || '';
    updateSheetMeta();
    toast(message, '실행취소', () => {
      if (prev) S.moveTask(id, prev.date ? { date: prev.date } : { someday: 'memo' });
      updateSheetMeta();
    });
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

  function boot() {
    cacheEls();
    bind();
    S.subscribe(render);
    S.init();
    try {
      const q = new URLSearchParams(location.search).get('view');
      if (q === 'month') view.mode = 'month';
      else if (q === 'week') view.mode = 'week';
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
      openDaySheet: openDaySheet,
      dayList: dayList,
      monthCells: monthCells,
    };
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* 오프라인 캐시는 있으면 좋은 정도 */ });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
