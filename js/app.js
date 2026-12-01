/* 우리의 주간 — 화면/상호작용 */
(function () {
  'use strict';

  const S = window.PlannerStore;
  if (!S) { console.error('PlannerStore 를 찾을 수 없어요'); return; }
  const U = S.util;

  const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  const PERSON_LABEL = { kevin: '케빈', heechan: '희찬', both: '같이' };
  const SOMEDAY_META = {
    together: { label: '같이 할 일' },
    place: { label: '가고 싶은 곳' },
    memo: { label: '메모' },
  };
  const MEMO_ICON = '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8.3 1.7l2 2-6 6-2.6.6.6-2.6z"/></svg>';

  const view = {
    anchor: null,
    filter: 'all',
    inline: null,
    inlineBlock: 0,
    sheetId: null,
    sheetPrevTitle: '',
    settingsOpen: false,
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

  function sortTasks(list) {
    return list.slice().sort((a, b) => (a.order - b.order) || String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  function dayList(iso, data) {
    return sortTasks(data.tasks.filter(t => t.date === iso));
  }

  function somedayList(kind, data) {
    return sortTasks(data.tasks.filter(t => !t.date && (t.someday || 'together') === kind));
  }

  function isVisible(t, data) {
    if (data.settings.hideDone && t.done) return false;
    if (view.filter === 'all') return true;
    return t.who === view.filter || t.who === 'both';
  }

  function weekDays() {
    const out = [];
    for (let i = 0; i < 7; i++) out.push(U.addDaysISO(view.anchor, i));
    return out;
  }

  /* ═══════════════ DOM 캐시 ═══════════════ */

  const IDS = [
    'appTitle', 'ddayBadge', 'ddayLabel', 'ddayValue', 'prevWeek', 'nextWeek', 'monthLabel', 'todayBtn',
    'filters', 'syncBtn', 'syncDot', 'syncText', 'settingsBtn', 'demoBanner', 'bannerSetup', 'bannerClose',
    'weekStrip', 'week', 'someday',
    'sheetBackdrop', 'sheet', 'sheetTitle', 'sheetClose', 'sheetTime', 'sheetWho', 'sheetMemo', 'sheetChecks',
    'addCheck', 'quickMoves', 'quickDate', 'quickHint', 'sheetMeta', 'sheetDelete',
    'settingsBackdrop', 'settings', 'settingsClose', 'setTitle', 'setWeekStart', 'setDdayLabel', 'setDdayDate',
    'setHideDone', 'setSyncDot', 'setSyncTitle', 'setSyncDesc', 'syncAccount', 'syncEmail', 'signOutBtn',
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

    renderHeader(data);
    renderFilters();
    renderSync();
    renderBanner();
    renderWeek(data);
    renderSomeday(data);
    renderStrip(data);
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

  function renderMonthLabel() {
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

  function renderFilters() {
    const defs = [['all', '전체'], ['kevin', '케빈'], ['heechan', '희찬'], ['both', '같이']];
    el.filters.innerHTML = defs.map(([key, label]) => {
      const dot = key === 'all' ? '' : '<span class="pill-dot"></span>';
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
        '<span style="color:#A9603F">동기화 연결 실패</span> <span class="banner-sub">· ' + esc(st.error) + '</span>';
    } else {
      el.demoBanner.querySelector('.banner-text').innerHTML =
        '로컬 테스트 모드 <span class="banner-sub">(동기화 연결 전 · 이 기기에만 저장돼요)</span>';
    }
  }

  /* ── 주간 보드 ── */

  function taskRowHTML(t, key) {
    const bits = [];
    if (t.time) bits.push('<span class="task-time">' + esc(t.time) + '</span>');
    bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
    if (t.checklist && t.checklist.length) {
      const done = t.checklist.filter(c => c.done).length;
      bits.push('<span class="task-check-count">' + done + '/' + t.checklist.length + '</span>');
    } else if (t.memo) {
      bits.push('<span class="task-memo-mark" title="메모 있음">' + MEMO_ICON + '</span>');
    }
    return '<li class="task' + (t.done ? ' is-done' : '') + '" role="button" tabindex="0" data-task-id="' + t.id +
      '" data-who="' + t.who + '" aria-label="' + esc(t.title) + (t.done ? ' (완료)' : '') + '">' +
      '<button class="task-check" type="button" data-check="' + t.id + '" aria-label="완료 표시" aria-pressed="' + t.done + '"></button>' +
      bits.join('') + '</li>';
  }

  function inlineHTML(key, placeholder) {
    return '<div class="inline-form" data-inline-form="' + key + '">' +
      '<span class="task-check" aria-hidden="true" style="visibility:hidden"></span>' +
      '<input class="inline-input" data-inline-input type="text" maxlength="120" autocomplete="off" ' +
      'spellcheck="false" enterkeyhint="done" placeholder="' + placeholder + '" aria-label="' + placeholder + '">' +
      '</div>';
  }

  function addRowHTML(key) {
    return '<button class="add-row" type="button" data-add-row="' + key + '" aria-label="할 일 추가">' +
      '<span class="plus">＋</span><span>할 일 추가</span></button>';
  }

  function bodyHTML(key, tasks, placeholder, data) {
    const shown = tasks.filter(t => isVisible(t, data));
    const rows = shown.map(t => taskRowHTML(t, key)).join('');
    const tail = view.inline && view.inline.key === key
      ? inlineHTML(key, placeholder)
      : addRowHTML(key);
    return '<div class="day-body" data-add="' + key + '"><ul class="tasks">' + rows + '</ul>' + tail + '</div>';
  }

  function renderWeek(data) {
    const today = U.todayISO();
    el.week.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const all = dayList(iso, data);
      const shown = all.filter(t => isVisible(t, data));
      const classes = ['day'];
      if (iso === today) classes.push('is-today');
      if (dow === 0 || dow === 6) classes.push('is-weekend');
      const monthTag = '';
      const count = shown.length ? '<span class="day-count">' + shown.length + '</span>' : '';
      return '<article class="' + classes.join(' ') + '" data-day="' + iso + '" data-drop-day="' + iso + '">' +
        '<header class="day-head">' +
          '<span class="day-name">' + DAY_NAMES[dow] + '</span>' +
          '<span class="day-num">' + d.getDate() + '</span>' + monthTag + count +
        '</header>' +
        bodyHTML('day:' + iso, all, '할 일 적고 Enter', data) +
        '</article>';
    }).join('');
  }

  function renderSomeday(data) {
    el.someday.innerHTML = S.SOMEDAY_KEYS.map(kind => {
      const all = somedayList(kind, data);
      const shown = all.filter(t => isVisible(t, data));
      return '<section class="somday-card" data-drop-someday="' + kind + '" data-someday="' + kind + '">' +
        '<header class="somday-head">' +
          '<span class="somday-dot" data-kind="' + kind + '"></span>' +
          '<span class="somday-title">' + SOMEDAY_META[kind].label + '</span>' +
          '<span class="somday-count">' + shown.length + '</span>' +
        '</header>' +
        bodyHTML('someday:' + kind, all, '담아두기', data) +
        '</section>';
    }).join('');
  }

  function renderStrip(data) {
    const today = U.todayISO();
    el.weekStrip.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const count = dayList(iso, data).filter(t => isVisible(t, data)).length;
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
        const card = input.closest('.day, .somday-card');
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
    else partial.someday = key.slice(8);

    view.inline = keepOpen ? { key: key, value: '', needsFocus: true } : null;
    S.addTask(partial);
    render();
  }

  /* ═══════════════ 시트(할 일 상세) ═══════════════ */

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

  function openSheet(id) {
    const t = S.findTask(id);
    if (!t) return;
    view.sheetId = id;
    view.sheetPrevTitle = t.title;
    el.sheetTitle.value = t.title;
    el.sheetTime.value = t.time || '';
    el.sheetMemo.value = t.memo || '';
    Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), b => {
      b.classList.toggle('is-active', b.getAttribute('data-who') === t.who);
    });
    el.quickDate.value = t.date || '';
    renderChecks(t);
    updateSheetMeta();
    updateQuickHint(t);
    showModal(el.sheet, el.sheetBackdrop);
  }

  function closeSheet(skipSave) {
    if (!view.sheetId) return;
    clearTimeout(sheetSaveTimer);
    if (!skipSave) flushSheet();
    view.sheetId = null;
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
    }, 240);
  }

  function updateSheetMeta() {
    const t = view.sheetId ? S.findTask(view.sheetId) : null;
    if (!t) return;
    el.sheetMeta.textContent = t.date
      ? formatDate(t.date) + ' · ' + (t.done ? '완료' : '예정')
      : '언젠가 · ' + (SOMEDAY_META[t.someday || 'together'] || {}).label;
    updateQuickHint(t);
  }

  function updateQuickHint(t) {
    if (!t) return;
    el.quickHint.textContent = t.date ? '지금 ' + formatDate(t.date) : '지금 언젠가 · ' + (SOMEDAY_META[t.someday || 'together'] || {}).label;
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
    fillSyncCard();
    showModal(el.settings, el.settingsBackdrop);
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
      timer: null,
    };
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (drag.tx.type === 'touch' || drag.tx.type === 'pen') {
      drag.tx.timer = setTimeout(function () {
        if (drag.tx && !drag.tx.active) startDrag(drag.tx.startX, drag.tx.startY);
      }, 300);
    }
  }

  function onPointerMove(e) {
    const tx = drag.tx;
    if (!tx) return;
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
      openSheet(tx.id);
      return;
    }
    endDragAt(e.clientX, e.clientY);
  }

  /* 터치는 touchmove 를 직접 막아야 스크롤에 뺏기지 않습니다. */
  function onTouchMove(e) {
    const tx = drag.tx;
    if (!tx) return;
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
    const where = target.place.date ? formatDate(target.place.date) : (SOMEDAY_META[target.place.someday] || {}).label;
    toast('옮겼어요 · ' + where, '실행취소', function () {
      if (prev) S.moveTask(tx.id, prev.date ? { date: prev.date } : { someday: prev.someday || 'together' });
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
    const holder = under.closest('[data-drop-day], [data-drop-someday]');
    if (!holder) return null;

    const place = holder.hasAttribute('data-drop-day')
      ? { date: holder.getAttribute('data-drop-day') }
      : { someday: holder.getAttribute('data-drop-someday') };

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
    /* 주 이동 */
    el.prevWeek.addEventListener('click', () => { view.anchor = U.addDaysISO(view.anchor, -7); render(); });
    el.nextWeek.addEventListener('click', () => { view.anchor = U.addDaysISO(view.anchor, 7); render(); });
    el.todayBtn.addEventListener('click', () => {
      view.anchor = U.startOfWeek(U.todayISO(), S.get().settings.weekStart);
      render();
    });
    el.monthLabel.addEventListener('click', () => {
      view.anchor = U.startOfWeek(U.todayISO(), S.get().settings.weekStart);
      render();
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
        if (row) S.toggleTask(row.getAttribute('data-task-id'));
        return;
      }
      if (e.target.closest('.task')) return;
      if (e.target.closest('.inline-form')) return;
      const addBtn = e.target.closest('[data-add-row]');
      if (addBtn) { startInline(addBtn.getAttribute('data-add-row')); return; }
      const body = e.target.closest('.day-body');
      if (body && body.getAttribute('data-add')) startInline(body.getAttribute('data-add'));
    }
    el.week.addEventListener('click', boardClick);
    el.someday.addEventListener('click', boardClick);

    /* 키보드로 할 일 열기 */
    function boardKey(e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest && e.target.closest('.task');
      if (!row) return;
      e.preventDefault();
      openSheet(row.getAttribute('data-task-id'));
    }
    el.week.addEventListener('keydown', boardKey);
    el.someday.addEventListener('keydown', boardKey);

    /* 요일 스트립 */
    el.weekStrip.addEventListener('click', e => {
      const b = e.target.closest('[data-goto]');
      if (!b) return;
      const target = document.querySelector('.day[data-day="' + b.getAttribute('data-goto') + '"]');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      b.parentNode.querySelectorAll('.ws-day').forEach(n => n.classList.remove('is-active'));
      b.classList.add('is-active');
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
      else if (kind === 'someday') moveSheetTask({ someday: 'together' }, '언젠가로 옮겼어요');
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
      const removed = S.deleteTask(id);
      closeSheet(true);
      if (removed) {
        toast('삭제했어요', '실행취소', () => { S.restoreTask(removed); });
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

  function moveSheetTask(place, message) {
    const id = view.sheetId;
    if (!id) return;
    const from = S.findTask(id);
    const prev = from ? { date: from.date, someday: from.someday } : null;
    S.moveTask(id, place);
    el.quickDate.value = place.date || '';
    updateSheetMeta();
    toast(message, '실행취소', () => {
      if (prev) S.moveTask(id, prev.date ? { date: prev.date } : { someday: prev.someday || 'together' });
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
    view.anchor = U.startOfWeek(U.todayISO(), S.get().settings.weekStart);
    render();
    registerServiceWorker();

    // 테스트/디버깅용 (읽기 위주)
    window.__planner = {
      store: S,
      view: view,
      render: render,
      openSheet: openSheet,
      startInline: startInline,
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
