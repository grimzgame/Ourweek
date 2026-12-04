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

  const view = {
    mode: 'week',        // 'week' | 'month' | 'album'
    anchor: null,        // 주간 뷰의 첫 날
    monthAnchor: null,   // 월간 뷰의 1일
    albumAnchor: null,   // 앨범 달력의 1일
    albumIso: null,      // 앨범에서 고른 날짜
    filter: 'all',
    sheetId: null,
    sheetNew: null,     // 새 일정 시트 { date, routine }
    sheetOcc: '',
    sheetPrevTitle: '',
    settingsOpen: false,
    dayIso: null,      // 월간에서 고른 날짜 (아래 패널에 사진·일정을 보여줍니다)
    movePrompt: null,  // 루틴 회차 이동 질문 { id, fromIso, place, fromSheet }
    deletePrompt: null, // 루틴 삭제 질문 { id, occIso }
    photoIso: null,    // 사진을 넣으려는 날짜
    cropOpen: false,
    viewerPhotoId: null,   // 크게 보고 있는 사진
    viewerList: [],        // 크게 볼 때 넘겨볼 그 날짜의 사진들
  };

  const el = {};
  const BUILD = '33';
  const SHELL_META = 'meta[name="app-build"]';

  /** 없는 요소(옛 화면)에 리스너를 붙이려다 통째로 죽지 않게 합니다. */
  function on(node, type, fn, opts) {
    if (node && typeof node.addEventListener === 'function') node.addEventListener(type, fn, opts);
  }

  /**
   * 모바일 전용 보강: 시트의 ×·삭제처럼 "한 번 누르면 끝"인 버튼은
   * click 이 삼켜지는 경우(키보드 닫힘, 시트가 미끄러져 올라오는 중의 탭,
   * 안드로이드 크롬의 더블탭 확대)에도 손가락을 떼는 순간 한 번 실행합니다.
   * click 이 정상적으로 오면 click 쪽만 실행되고, pointerup 쪽은 같은 탭으로 보고
   * 건너뜁니다(450ms).
   */
  function bindTap(node, handler) {
    if (!node) return;
    let last = 0;
    let touchDown = false;
    function fire() {
      const now = Date.now();
      if (now - last < 450) return;
      // 주/달을 쓸어 넘긴 직후의 누르기는 무시합니다
      if (now - monthSwipe.firedAt < 400) return;
      last = now;
      handler();
    }
    on(node, 'pointerdown', e => {
      touchDown = e.pointerType === 'touch' || e.pointerType === 'pen';
    });
    on(node, 'pointercancel', () => { touchDown = false; });
    on(node, 'click', fire);
    on(node, 'pointerup', e => {
      if (!touchDown) return;
      touchDown = false;
      if (e.pointerType && e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      // click 이 올 시간(약 100ms)을 조금 기다렸다가, 안 왔을 때만 실행합니다.
      setTimeout(fire, 160);
    });
  }
  let sheetSaveTimer = null;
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

  /* ── 디데이 기념일 (💛 D+100, 💛 D+200 … / 1주년도 💛 D+365) ──
   * 저장하지 않고 그릴 때마다 디데이 설정에서 계산합니다. 디데이 날짜를 바꾸면 바로 반영됩니다.
   * 이름표(라벨)와 대괄호는 붙이지 않고, 노란 하트 + 날짜만 보여줍니다. */
  function anniversaryTasks(iso) {
    const data = S.get();
    const dday = (data && data.settings && data.settings.dday) || {};
    if (!dday.date || !U.isISO(dday.date) || !iso) return [];
    const start = U.parseISO(dday.date);
    const day = U.parseISO(iso);
    const diff = U.diffDays(dday.date, iso);
    const out = [];
    const add = (id, key) => out.push({
      id: id, virtual: true, badge: '기념일', mark: key,
      title: '💛 ' + key, who: 'both'
    });
    if (diff > 0 && diff % 100 === 0) add('anniv-d' + diff, 'D+' + diff);
    const years = day.getFullYear() - start.getFullYear();
    if (diff > 0 && years > 0 && day.getMonth() === start.getMonth() && day.getDate() === start.getDate() && !out.length) {
      add('anniv-y' + years, 'D+' + diff);
    }
    return out;
  }

  /** 그 날 화면에 보일 목록 = 시스템 생일 + 디데이 기념일 + 저장된 할 일 */
  function withAnniversaries(iso) {
    return birthdayTasks(iso).concat(anniversaryTasks(iso)).concat(dayList(iso));
  }

  /* ── 시스템 기본 생일 (매년 반복 · 저장하지 않음) ── */
  const SYSTEM_BIRTHDAYS = [
    { month: 1, day: 21, id: 'birth-heechan', title: '🎂 희찬 생일', short: '🎂 희찬', badge: '생일' },
    { month: 9, day: 24, id: 'birth-kevin', title: '🎂 병천 생일', short: '🎂 병천', badge: '생일' },
  ];

  /* short = 좁은 월간 달력 칸·홈 화면 위젯에서 쓰는 짧은 이름 (🎂 희찬)
   * title 은 주간 보드와 월간 아래 일간 패널에서 그대로 🎂 희찬 생일 로 보입니다. */
  function birthdayTasks(iso) {
    if (!iso) return [];
    const d = U.parseISO(iso);
    return SYSTEM_BIRTHDAYS
      .filter(b => d.getMonth() + 1 === b.month && d.getDate() === b.day)
      .map(b => ({
        id: b.id, virtual: true, badge: b.badge, mark: b.badge,
        title: b.title, short: b.short || b.title, who: 'both'
      }));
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

  /* ═══════════════ 안드로이드 홈 화면 위젯 데이터 ═══════════════
   * 안드로이드 앱(WebView 껍데기)이 window.OurweekBridge 를 넣어 줄 때만 동작합니다.
   * 이번 달 앞뒤 달의 일정·공휴일·디데이를 가벼운 JSON 으로 넘기면 위젯이 홈 화면에 그립니다.
   * 일반 웹 브라우저에서는 이 함수가 아무 것도 하지 않으므로 화면·동작에 영향이 없습니다. */

  const WIDGET_SYNC_DELAY = 600;   // render() 가 연달아 불릴 때 마지막 한 번만 넘깁니다
  let widgetTimer = 0;
  let widgetLastJson = '';

  function widgetBridge() {
    const b = window.OurweekBridge;
    return b && typeof b.syncWidgetData === 'function' ? b : null;
  }

  /** 위젯에 넣을 일정 한 줄 — 키를 짧게 써서 JSON 을 가볍게 유지합니다
   * 생일처럼 short 가 있는 시스템 항목은 위젯 칸에 맞게 짧은 이름(🎂 희찬)으로 넘깁니다. */
  function widgetEntry(t, iso) {
    const title = String((t && (t.short || t.title)) || '').trim();
    if (!title) return null;
    return {
      t: title.slice(0, 40),
      w: t.who === 'kevin' || t.who === 'heechan' ? t.who : 'both',
      u: String(t.time || ''),
      d: S.isDoneOn(t, iso) ? 1 : 0,
      v: t.virtual ? 1 : 0,
      // r: 루틴(매주·매달)이면 1 — 위젯이 본 앱처럼 필 색을 루틴 색으로 바꿉니다 (v29)
      r: t.routine ? 1 : 0
    };
  }

  function widgetDday(data) {
    const dday = (data.settings && data.settings.dday) || {};
    if (!dday.date || !U.isISO(dday.date)) return '';
    const diff = U.diffDays(U.todayISO(), dday.date);
    const value = diff === 0 ? 'D-DAY' : (diff > 0 ? 'D-' + diff : 'D+' + Math.abs(diff));
    return '💛 ' + value;
  }

  /** 지난달 1일이 있는 주부터 다음달 마지막 주까지 — 날짜별 일정·공휴일·디데이 */
  function buildWidgetData() {
    const data = S.get();
    if (!data) return null;
    const today = U.todayISO();
    const ws = data.settings.weekStart === 'sun' ? 'sun' : 'mon';
    const thisMonth = U.startOfMonth(today);
    const months = [
      U.addMonthsISO(thisMonth, -1),
      thisMonth,
      U.addMonthsISO(thisMonth, 1)
    ];
    const gridStart = U.startOfWeek(months[0], ws);
    const gridEnd = U.addDaysISO(U.startOfWeek(U.addMonthsISO(months[2], 1), ws), -1);

    const days = {};
    const holidays = {};
    let iso = gridStart;
    for (let guard = 0; guard < 100 && iso <= gridEnd; guard++) {
      const list = withAnniversaries(iso).map(t => widgetEntry(t, iso)).filter(Boolean);
      if (list.length) days[iso] = list;
      const holiday = S.holidayFor(iso);
      if (holiday) holidays[iso] = String(holiday).slice(0, 24);
      iso = U.addDaysISO(iso, 1);
    }

    return {
      v: 1,
      build: BUILD,
      today: today,
      weekStart: ws,
      dday: widgetDday(data),
      months: months.map(m => m.slice(0, 7)),
      days: days,
      holidays: holidays
    };
  }

  function syncWidget(force) {
    const bridge = widgetBridge();
    if (!bridge) return;
    let json = '';
    try {
      const payload = buildWidgetData();
      if (!payload) return;
      json = JSON.stringify(payload);
    } catch (err) {
      console.warn('[planner] 위젯 데이터를 만들지 못했어요', err);
      return;
    }
    if (!force && json === widgetLastJson) return;   // 바뀐 게 없으면 다시 넘기지 않습니다
    widgetLastJson = json;
    try {
      bridge.syncWidgetData(json);
    } catch (err) {
      console.warn('[planner] 위젯에 일정을 넘기지 못했어요', err);
    }
  }

  function scheduleWidgetSync(delay) {
    if (!widgetBridge()) return;
    clearTimeout(widgetTimer);
    widgetTimer = setTimeout(() => syncWidget(false), delay == null ? WIDGET_SYNC_DELAY : delay);
  }

  /* ═══════════════ DOM 캐시 ═══════════════ */

  const IDS = [
    'topbar', 'album', 'mainHint', 'albumWeekdays', 'albumGrid', 'albumHint',
    'albumDay', 'albumDayTitle', 'albumDaySub', 'albumDayGrid', 'albumAddBtn',
    'jumpBackdrop', 'jumpSheet', 'jumpClose', 'jumpPrevYear', 'jumpNextYear',
    'jumpYearLabel', 'jumpGrid', 'jumpMeta',
    'viewerBackdrop', 'viewer', 'viewerTitle', 'viewerFrame', 'viewerText', 'viewerMeta',
    'viewerPrev', 'viewerNext', 'viewerClose', 'viewerCover',
    'appTitle', 'ddayBadge', 'ddayLabel', 'ddayValue', 'prevWeek', 'nextWeek', 'monthLabel',
    'viewTabs', 'syncBtn', 'syncDot', 'syncText', 'settingsBtn', 'demoBanner', 'bannerSetup', 'bannerClose',
    'weekStrip', 'week', 'month', 'monthWeekdays', 'monthGrid', 'monthHint',
    'sheetBackdrop', 'sheet', 'sheetTitle', 'sheetClose', 'sheetTime', 'sheetWho', 'sheetMemo',
    'sheetWeekly', 'sheetMonthly', 'routineChecks', 'colorHint',
    'quickMoves', 'quickDate', 'quickHint', 'sheetMeta', 'sheetDelete', 'sheetSave', 'sheetMoveField',
    'dayPanel', 'dayPanelTitle', 'dayPanelSub', 'dayPanelList',
    'dayPanelHint', 'dayPanelMeta', 'dayPanelGotoWeek',
    'photoInput', 'cropBackdrop', 'cropSheet', 'cropClose', 'cropStage', 'cropCanvas',
    'cropZoom', 'cropMeta', 'cropCancel', 'cropApply',
    'moveBackdrop', 'moveSheet', 'moveTitle', 'moveContext', 'moveDesc', 'moveException', 'moveExceptionSub',
    'moveSeries', 'moveSeriesSub', 'moveMeta', 'moveClose', 'moveCancel',
    'deleteBackdrop', 'deleteSheet', 'deleteContext', 'deleteDesc', 'deleteOccurrence', 'deleteOccurrenceSub',
    'deleteFrom', 'deleteFromSub',
    'deleteSeries', 'deleteSeriesSub', 'deleteMeta', 'deleteClose', 'deleteCancel',
    'settingsBackdrop', 'settings', 'settingsClose', 'setTitle', 'setWeekStart', 'setDdayLabel', 'setDdayDate',
    'setHideDone', 'colorLegend', 'setSyncDot', 'setSyncTitle', 'setSyncDesc', 'syncAccount', 'syncEmail', 'signOutBtn',
    'clearAll',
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
    if (!el.week || !el.viewTabs) { showFallbackNotice(); return; }
    const data = S.get();
    if (!data) return;
    if (!view.anchor) view.anchor = U.startOfWeek(U.todayISO(), data.settings.weekStart);
    if (!view.monthAnchor) view.monthAnchor = U.startOfMonth(U.todayISO());
    if (!view.albumAnchor) view.albumAnchor = view.monthAnchor || U.startOfMonth(U.todayISO());
    if (view.mode === 'month' && !view.dayIso) view.dayIso = U.todayISO();
    if (view.mode === 'album' && !view.albumIso) view.albumIso = U.todayISO();

    renderHeader(data);
    renderTabs();
    renderSync();
    renderBanner();
    renderMode();
    if (view.mode === 'week') {
      renderWeek(data);
      renderStrip(data);
    } else if (view.mode === 'month') {
      renderMonth(data);
    } else {
      renderAlbum(data);
    }
    renderDayPanelArea(data);
    renderGate();
    if (view.sheetId) updateSheetMeta();
    scheduleWidgetSync();   // 안드로이드 앱에서만: 홈 화면 위젯에 지금 화면의 일정을 넘깁니다
  }

  function renderHeader(data) {
    el.appTitle.textContent = data.settings.title || '우리의 주간';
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
    el.ddayLabel.textContent = '';
    el.ddayValue.textContent = '💛 ' + value;
    el.ddayBadge.title = (dday.label || '디데이') + ' · ' + formatDate(dday.date) + ' (눌러서 변경)';
  }

  function visibleMonthDays() {
    return view.mode === 'month'
      ? { first: view.monthAnchor }
      : { first: view.anchor, last: U.addDaysISO(view.anchor, 6) };
  }

  function renderMonthLabel() {
    if (view.mode === 'album') {
      const ad = U.parseISO(view.albumAnchor || view.monthAnchor || U.todayISO());
      el.monthLabel.textContent = ad.getFullYear() + '년 ' + (ad.getMonth() + 1) + '월';
      return;
    }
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
    const month = view.mode === 'month';
    const album = view.mode === 'album';
    el.week.hidden = !week;
    el.month.hidden = !month;
    el.album.hidden = !album;
    el.weekStrip.hidden = !week;
    /* 앨범도 달력이므로 연·월 이동(‹ 2026년 12월 ›)을 그대로 씁니다. 플래너 안내 글자만 숨김 */
    if (el.mainHint) el.mainHint.hidden = album;
    if (el.monthHint) el.monthHint.hidden = album;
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
    // 시간이 없는 줄도 같은 폭의 빈 자리를 두어 필이 같은 세로 선에서 시작합니다.
    bits.push(t.time
      ? '<span class="task-time">' + esc(t.time) + '</span>'
      : '<span class="task-time is-empty" aria-hidden="true"></span>');
    if (routine) bits.push('<span class="task-cadence">' + (ROUTINE_LABEL[t.routine] || '루틴') + '</span>');
    bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
    return '<li class="task' + (done ? ' is-done' : '') + (routine ? ' is-routine' : '') +
      '" role="button" tabindex="0" data-task-id="' + t.id + '" data-occur="' + iso +
      '" data-who="' + t.who + '" data-routine="' + (routine ? 'routine' : 'normal') +
      '" data-drag="on"' +
      ' title="' + esc(t.title) + (routine ? ' · ' + routineText(t) : '') + '"' +
      ' aria-label="' + esc(t.title) + (done ? ' (완료)' : '') + (routine ? ' (루틴)' : '') + '">' +
      '<button class="task-check" type="button" data-check="' + t.id + '" aria-label="완료 표시" aria-pressed="' + done + '"></button>' +
      bits.join('') + '</li>';
  }

  function bodyHTML(key, tasks, iso) {
    const shown = tasks.filter(t => isVisible(t, iso));
    const rows = shown.map(t => rowHTML(t, iso)).join('');
    return '<div class="day-body" data-add="' + key + '"><ul class="tasks">' + rows + '</ul></div>';
  }

  /* ── 주간 보드 ── */

  function renderWeek(data) {
    const today = U.todayISO();
    el.week.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const all = withAnniversaries(iso);
      const shown = all.filter(t => isVisible(t, iso));
      const holiday = S.holidayFor(iso);
      const classes = ['day'];
      if (iso === today) classes.push('is-today');
      if (dow === 6) classes.push('is-sat');
      if (dow === 0) classes.push('is-sun');
      if (dow === 0 || dow === 6) classes.push('is-weekend');
      if (holiday) classes.push('is-holiday');
      const count = shown.length ? '<span class="day-count">' + shown.length + '</span>' : '';
      const holidayTag = holiday ? '<span class="day-holiday" title="' + esc(holiday) + '">' + esc(holiday) + '</span>' : '';
      /* 개수 유무와 상관없이 + 버튼이 요일 헤더 맨 오른쪽에 붙도록 오른쪽 묶음으로 감쌉니다 */
      return '<article class="' + classes.join(' ') + '" data-day="' + iso + '" data-drop-day="' + iso + '">' +
        '<header class="day-head">' +
          '<span class="day-name" aria-label="' + DAY_EN[dow] + '">' + DAY_EN_SHORT[dow] + '</span>' +
          '<span class="day-num">' + d.getDate() + '</span>' + holidayTag +
          '<span class="day-head-end">' + count +
            '<button class="day-add-btn" type="button" data-add-day="' + iso + '" aria-label="' +
              formatDate(iso) + '에 할 일 추가" title="할 일 추가">+</button>' +
          '</span>' +
        '</header>' +
        bodyHTML('day:' + iso, all, iso) +
        '</article>';
    }).join('');
  }

  function renderStrip(data) {
    const today = U.todayISO();
    el.weekStrip.innerHTML = weekDays().map(iso => {
      const d = U.parseISO(iso);
      const count = withAnniversaries(iso).filter(t => isVisible(t, iso)).length;
      const dow = d.getDay();
      const holiday = S.holidayFor(iso);
      const cls = ['ws-day'];
      if (iso === today) cls.push('is-today');
      if (count) cls.push('has-tasks');
      if (dow === 6) cls.push('is-sat');
      if (dow === 0) cls.push('is-sun');
      if (holiday) cls.push('is-holiday');
      return '<button class="' + cls.join(' ') + '" type="button" data-goto="' + iso + '" aria-label="' +
        formatDate(iso) + '">' +
        '<span class="ws-name">' + DAY_EN_SHORT[d.getDay()] + '</span>' +
        '<span class="ws-num">' + d.getDate() + '</span></button>';
    }).join('');
  }

  /* ── 월간 캘린더 ── */

  function monthCells() {
    const data = S.get();
    return monthCellsFor(view.monthAnchor, data.settings.weekStart);
  }

  /** 그 달 1일이 든 주부터 마지막 날이 든 주까지의 날짜 목록 */
  function monthCellsFor(first, weekStart) {
    const ws = weekStart;
    const gridStart = U.startOfWeek(first, ws);
    const dim = U.daysInMonth(first);
    const firstDow = U.parseISO(first).getDay();
    const offset = ws === 'sun' ? firstDow : (firstDow + 6) % 7;
    const total = Math.ceil((offset + dim) / 7) * 7;
    const out = [];
    for (let i = 0; i < total; i++) out.push(U.addDaysISO(gridStart, i));
    return out;
  }

  /* 월간 미니 라벨: 칸에 들어가는 글자 수만큼만 남기고 나머지는 조용히 자릅니다.
   * (text-overflow: clip 만으로는 마지막 글자가 반쯤 잘려 지저분해집니다) */
  function fitChipTexts(root) {
    if (!root) return;
    root.querySelectorAll('.chip-text').forEach(node => {
      const full = node.dataset.full || node.textContent;
      node.dataset.full = full;
      if (!full) return;
      // 숨겨진 화면(주간 보기)에서는 폭을 잴 수 없으니 건너뜁니다.
      if (!node.clientWidth) return;
      node.textContent = full;
      if (node.scrollWidth <= node.clientWidth + 0.5) return;
      // 이모지(💛)가 반으로 잘리지 않도록 글자 단위(코드 포인트)로 자릅니다.
      const chars = Array.from(full);
      let lo = 0, hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        node.textContent = chars.slice(0, mid).join('');
        if (node.scrollWidth <= node.clientWidth + 0.5) lo = mid; else hi = mid - 1;
      }
      node.textContent = chars.slice(0, Math.max(1, lo)).join('');
      const chip = node.closest('.chip');
      if (chip) chip.title = chip.title || full;
    });
  }

  function renderMonth(data) {
    const names = data.settings.weekStart === 'sun'
      ? ['일', '월', '화', '수', '목', '금', '토']
      : ['월', '화', '수', '목', '금', '토', '일'];
    el.monthWeekdays.innerHTML = names.map(n =>
      '<span class="mw-name' + (n === '일' || n === '토' ? ' is-weekend' : '') + '">' + n + '</span>').join('');

    const today = U.todayISO();
    const monthNum = U.parseISO(view.monthAnchor).getMonth();
    const compact = window.matchMedia && window.matchMedia('(max-width: 1180px)').matches;
    const max = compact ? 2 : 3;
    el.monthGrid.innerHTML = monthCells().map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const inMonth = d.getMonth() === monthNum;
      const all = withAnniversaries(iso).filter(t => isVisible(t, iso));
      const holiday = S.holidayFor(iso);
      const cls = ['mcell'];
      if (!inMonth) cls.push('is-out');
      if (iso === today) cls.push('is-today');
      if (view.dayIso === iso) cls.push('is-selected');
      if (dow === 0) cls.push('is-sun');
      if (dow === 6) cls.push('is-sat');
      if (holiday) cls.push('is-holiday');

      // 월간 칸은 좁아서 생일은 '🎂 희찬' 처럼 짧게 (마우스를 올리면 전체 문구)
      const chips = all.slice(0, max).map(t =>
        '<span class="chip' + (t.virtual ? ' chip-anniv' : '') + '" data-who="' + t.who + '" data-routine="' + (t.routine ? 'routine' : 'normal') + '"' +
        ' data-done="' + S.isDoneOn(t, iso) + '"' +
        (t.short && t.short !== t.title ? ' title="' + esc(t.title) + '"' : '') + '>' +
        '<span class="chip-text">' + esc(t.short || t.title) + '</span></span>').join('');
      const more = all.length > max ? '<span class="chip-more">+' + (all.length - max) + '</span>' : '';

      return '<button class="' + cls.join(' ') + '" type="button" data-month-day="' + iso + '"' +
        ' aria-label="' + formatDate(iso) + (holiday ? ' · ' + esc(holiday) : '') + ' · 일정 ' + all.length + '개">' +
        '<span class="mcell-top"><span class="mcell-num">' + d.getDate() + '</span>' +
        (all.length ? '<span class="mcell-count">' + all.length + '</span>' : '') + '</span>' +
        (holiday ? '<span class="mcell-holiday">' + esc(holiday) + '</span>' : '') +
        '<span class="mcell-chips">' + chips + more + '</span>' +
        '</button>';
    }).join('');
    // 바로 잰 값이 아직 레이아웃 전일 수 있어 한 프레임 뒤 한 번 더 맞춥니다.
    fitChipTexts(el.monthGrid);
    requestAnimationFrame(() => fitChipTexts(el.monthGrid));
  }

  /* ═══════════════ 앨범 (사진 달력 · 날짜별 여러 장) ═══════════════ */

  const ALBUM_CAMERA = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"' +
    ' stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="12" cy="12.5" r="3.2"/>' +
    '<path d="M8 5l1.4-2h5.2L16 5"/></svg>';

  function renderAlbumWeekdays(data) {
    if (!el.albumWeekdays) return;
    const names = data.settings.weekStart === 'sun'
      ? ['일', '월', '화', '수', '목', '금', '토']
      : ['월', '화', '수', '목', '금', '토', '일'];
    el.albumWeekdays.innerHTML = names.map(n =>
      '<span class="mw-name' + (n === '일' || n === '토' ? ' is-weekend' : '') + '">' + n + '</span>').join('');
  }

  /** 앨범 = 사진 달력. 날짜 칸에는 그날 대표 사진과 장수 뱃지, 아래에는 고른 날의 사진 전부. */
  function renderAlbum(data) {
    if (!el.album || !el.albumGrid) return;
    if (!view.albumAnchor) view.albumAnchor = view.monthAnchor || U.startOfMonth(U.todayISO());
    // 그 달 사진만 불러옵니다 (Firebase 모드에서 달을 넘길 때 다시 구독)
    S.loadPhotos(view.albumAnchor);

    renderAlbumWeekdays(data);

    const today = U.todayISO();
    const monthNum = U.parseISO(view.albumAnchor).getMonth();
    let monthCount = 0;

    el.albumGrid.innerHTML = monthCellsFor(view.albumAnchor, data.settings.weekStart).map(iso => {
      const d = U.parseISO(iso);
      const dow = d.getDay();
      const inMonth = d.getMonth() === monthNum;
      const photos = S.photosFor(iso);
      const holiday = S.holidayFor(iso);
      if (inMonth) monthCount += photos.length;
      const cover = S.photoFor(iso);   // '대표로 설정'한 사진 (없으면 그날 첫 사진)
      // 월간과 같은 칸(.mcell)으로 그립니다 — 사진만 한 겹 얹어 크기·날짜 자리가 같습니다.
      const cls = ['mcell', 'acell'];
      if (!inMonth) cls.push('is-out');
      if (iso === today) cls.push('is-today');
      if (view.albumIso === iso) cls.push('is-selected');
      if (dow === 0) cls.push('is-sun');
      if (dow === 6) cls.push('is-sat');
      if (holiday) cls.push('is-holiday');
      if (photos.length) cls.push('has-photo');

      return '<button class="' + cls.join(' ') + '" type="button" data-album-day="' + iso + '"' +
        ' aria-label="' + formatDate(iso) + (holiday ? ' · ' + esc(holiday) : '') + ' · 사진 ' + photos.length + '장">' +
        (cover ? '<img class="acell-photo" src="' + cover.imageDataUrl + '" alt="" loading="lazy" />' : '') +
        '<span class="mcell-top"><span class="mcell-num">' + d.getDate() + '</span></span>' +
        (photos.length > 1 ? '<span class="acell-badge">' + photos.length + '</span>' : '') +
      '</button>';
    }).join('');

    if (el.albumHint) {
      el.albumHint.textContent = monthCount
        ? '이 달 사진 ' + monthCount + '장 · 날짜를 누르면 그날 사진이 아래에 펼쳐져요'
        : '아직 담긴 사진이 없어요 · 날짜를 눌러 여러 장을 한 번에 담아보세요';
    }

    renderAlbumDay();
  }

  function renderAlbumDay() {
    if (!el.albumDay) return;
    const iso = view.albumIso;
    if (!U.isISO(iso)) { el.albumDay.hidden = true; return; }
    el.albumDay.hidden = false;
    const photos = S.photosFor(iso);
    const cover = S.photoFor(iso);
    el.albumDayTitle.textContent = formatDate(iso);
    el.albumDaySub.textContent = photos.length
      ? (photos.length > 1 ? photos.length + '장 · 꾹 눌러 순서 변경' : photos.length + '장')
      : '';

    if (!photos.length) {
      el.albumDayGrid.innerHTML =
        '<button class="aphoto-empty" type="button" data-photo-add="' + iso + '">' +
          '<span class="aphoto-empty-mark" aria-hidden="true">' + ALBUM_CAMERA + '</span>' +
          '<span class="aphoto-empty-text"><strong>이 날 담긴 사진이 없어요</strong>' +
            '<span>사진 여러 장을 한 번에 담을 수 있어요</span></span>' +
          '<span class="aphoto-empty-plus" aria-hidden="true">＋</span>' +
        '</button>';
      return;
    }

    el.albumDayGrid.innerHTML = photos.map((p, i) => {
      const cap = String(p.caption || '').trim();
      const isCover = !!cover && cover.id === p.id;
      return '<figure class="aphoto' + (isCover ? ' is-cover' : '') + '" data-photo-id="' + p.id + '">' +
        '<button class="aphoto-open" type="button" data-photo-open="' + p.id + '"' +
          ' aria-label="' + esc(formatDate(iso) + (cap ? ' · ' + cap : '') + (isCover ? ' · 대표 사진' : '') + ' 사진 크게 보기 (' + (i + 1) + '/' + photos.length + ')') + '"' +
          (photos.length > 1 ? ' title="꾹 눌러 옮기면 순서가 바뀝니다"' : '') + '>' +
          '<img src="' + p.imageDataUrl + '" alt="" loading="lazy" draggable="false" />' +
        '</button>' +
        (isCover ? '<span class="aphoto-cover" aria-hidden="true">대표</span>' : '') +
        '<button class="aphoto-del" type="button" data-photo-del="' + p.id + '" aria-label="사진 삭제" title="사진 삭제">×</button>' +
      '</figure>';
    }).join('');
  }

  /** 앨범에서 날짜를 고릅니다 (다른 달이면 달력도 그 달로). */
  function selectAlbumDay(iso) {
    if (!U.isISO(iso)) return;
    if (String(iso).slice(0, 7) !== String(view.albumAnchor || '').slice(0, 7)) {
      view.albumAnchor = U.startOfMonth(iso);
    }
    view.mode = 'album';
    view.albumIso = iso;
    render();
    if (!el.albumDay) return;
    requestAnimationFrame(() => {
      try { el.albumDay.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    });
  }

  /* ── 앨범 사진 크게 보기 (그 날짜의 사진을 넘겨 볼 수 있게) ── */

  function openViewer(photoId) {
    const photo = S.photoById(photoId);
    if (!photo) return;
    view.viewerList = S.photosFor(photo.iso).map(p => p.id);
    if (view.viewerList.indexOf(photoId) < 0) view.viewerList = [photoId];
    view.viewerPhotoId = photoId;
    showViewerPhoto();
    showModal(el.viewer, el.viewerBackdrop);
  }

  function showViewerPhoto() {
    const id = view.viewerPhotoId;
    const photo = id ? S.photoById(id) : null;
    if (!photo) { closeViewer(); return; }
    const list = view.viewerList && view.viewerList.length ? view.viewerList : [id];
    const at = Math.max(0, list.indexOf(id));
    const dateLabel = formatDate(photo.iso);
    el.viewerTitle.textContent = dateLabel;
    el.viewerFrame.innerHTML = '<img src="' + photo.imageDataUrl + '" alt="' + esc(dateLabel) + ' 사진" />';
    const cap = String(photo.caption || '').trim();
    el.viewerText.innerHTML = cap
      ? '<span class="viewer-cap-label">한 줄 기록</span><p class="viewer-caption">' + esc(cap) + '</p>'
      : '';
    if (el.viewerMeta) el.viewerMeta.textContent = list.length > 1 ? (at + 1) + ' / ' + list.length : '';
    if (el.viewerPrev) el.viewerPrev.disabled = list.length < 2;
    if (el.viewerNext) el.viewerNext.disabled = list.length < 2;
    // 이 사진을 그날의 대표(달력 칸 썸네일)로 지정하는 버튼
    const isCover = S.isCover(photo.id);
    if (el.viewerCover) {
      el.viewerCover.disabled = isCover;
      el.viewerCover.textContent = isCover ? '✓ 대표 사진' : '대표로 설정';
      el.viewerCover.setAttribute('aria-label', isCover
        ? '이 사진이 그날의 대표 사진이에요'
        : '이 사진을 그날의 대표 사진으로 설정');
      el.viewerCover.classList.toggle('is-cover', isCover);
    }
  }

  /** 크게 보던 사진을 그날의 대표 사진으로 바꿉니다 (달력 칸 썸네일 · 서버에 바로 저장). */
  function setViewerPhotoAsCover() {
    const id = view.viewerPhotoId;
    const photo = id ? S.photoById(id) : null;
    if (!photo) return;
    if (S.isCover(photo.id)) return;
    const before = S.photoFor(photo.iso);
    S.setCoverPhoto(photo.id);
    showViewerPhoto();
    toast('대표 사진으로 바꿨어요', '되돌리기', function () {
      if (before && S.photoById(before.id)) S.setCoverPhoto(before.id);
      if (view.viewerPhotoId) showViewerPhoto();
    });
  }

  function stepViewer(delta) {
    const list = view.viewerList || [];
    if (list.length < 2) return;
    const at = list.indexOf(view.viewerPhotoId);
    view.viewerPhotoId = list[(at + delta + list.length) % list.length];
    showViewerPhoto();
  }

  /* 크게 보기에서 좌우로 밀어 넘기기 — 그 날짜(viewerList) 안에서만 움직입니다. */
  const VIEWER_SWIPE_MIN = 40;                                  // 이보다 덜 움직이면 누르기
  const viewerSwipe = { tracking: false, x: 0, y: 0 };

  function viewerSwipeStart(x, y) {
    if (!view.viewerPhotoId) return;
    viewerSwipe.tracking = true;
    viewerSwipe.x = x;
    viewerSwipe.y = y;
  }

  function viewerSwipeEnd(x, y) {
    if (!viewerSwipe.tracking) return;
    viewerSwipe.tracking = false;
    const dx = x - viewerSwipe.x;
    const dy = y - viewerSwipe.y;
    if (Math.abs(dx) < VIEWER_SWIPE_MIN) return;                // 살짝 움직인 건 누르기
    if (Math.abs(dx) <= Math.abs(dy)) return;                   // 세로로 민 건 스크롤
    stepViewerBySwipe(dx < 0 ? 1 : -1);                         // 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전
  }

  /** 버튼과 달리 첫 장·마지막 장에서는 넘어가지 않고 그대로 멈춥니다. */
  function stepViewerBySwipe(delta) {
    const list = view.viewerList || [];
    if (list.length < 2) return;
    const at = list.indexOf(view.viewerPhotoId);
    if (at < 0) return;
    const to = at + delta;
    if (to < 0 || to >= list.length) return;                    // 끝 — 다른 날짜 사진으로도 가지 않습니다
    view.viewerPhotoId = list[to];
    showViewerPhoto();
  }

  function closeViewer() {
    view.viewerPhotoId = null;
    view.viewerList = [];
    hideModal(el.viewer, el.viewerBackdrop);
  }

  /* ── 앨범: 사진을 꾹 눌러 자리 바꾸기 (그날 사진 순서를 서버에 저장) ── */

  const PHOTO_PRESS_MS = 330;       // 꾹 누르고 이만큼 지나면 드래그 모드
  const PHOTO_PRESS_DRIFT = 10;     // 손가락이 이보다 움직이면 스크롤로 보고 취소
  const PHOTO_MOUSE_DRIFT = 5;      // 마우스는 살짝 끌면 바로 드래그 모드

  const photoDrag = {
    tx: null,          // 누르고 있는 사진 { id, iso, row, startX, startY, type, timer, active }
    ghost: null,       // 손가락을 따라다니는 사진 사본
    grabX: 0, grabY: 0,
    firedAt: 0,        // 드래그가 끝난 시각 — 그 직후의 누르기가 뷰어를 열지 않게
  };

  function photoDragCancel() {
    if (photoDrag.tx) clearTimeout(photoDrag.tx.timer);
    photoDrag.tx = null;
  }

  /** 누른 곳이 그날 사진 목록의 사진인가 (삭제 버튼은 그대로 두기). */
  function photoRowFrom(target) {
    if (!target || !target.closest) return null;
    if (target.closest('.aphoto-del')) return null;
    const row = target.closest('#albumDayGrid .aphoto');
    return row && row.getAttribute('data-photo-id') ? row : null;
  }

  function photoPressDown(e) {
    if (e.button !== undefined && e.button > 0) return;
    if (document.documentElement.classList.contains('modal-open')) return;
    if (photoDrag.tx) {
      if (photoDrag.tx.active) return;    // 다른 손가락으로 끌고 있는 중
      photoDragCancel();                  // 남아 있던 누르기 정리
    }
    const row = photoRowFrom(e.target);
    if (!row) return;
    const iso = view.albumIso;
    if (!U.isISO(iso) || S.photosFor(iso).length < 2) return;    // 한 장뿐이면 옮길 자리가 없어요
    photoDrag.tx = {
      row: row,
      id: row.getAttribute('data-photo-id'),
      iso: iso,
      startX: e.clientX, startY: e.clientY,
      lastX: e.clientX, lastY: e.clientY,
      type: e.pointerType || 'mouse',
      active: false,
      timer: null,
    };
    // 손가락은 꾹 누른 뒤에, 마우스는 조금 끌면 드래그 모드로 들어갑니다
    const tx = photoDrag.tx;
    if (tx.type === 'touch' || tx.type === 'pen') {
      tx.timer = setTimeout(function () {
        if (photoDrag.tx === tx && !tx.active) startPhotoDrag(tx.startX, tx.startY);
      }, PHOTO_PRESS_MS);
    }
  }

  /** 드래그 모드 진입 — 살짝 들린 사본이 손가락을 따라다니고 원래 자리는 비워 둡니다. */
  function startPhotoDrag(x, y) {
    const tx = photoDrag.tx;
    if (!tx || !tx.row || !tx.row.parentNode) { photoDragCancel(); return; }
    const row = tx.row;
    const rect = row.getBoundingClientRect();
    if (!rect.width || !rect.height) { photoDragCancel(); return; }
    tx.active = true;
    photoDrag.grabX = Math.max(6, Math.min(rect.width - 6, x - rect.left));
    photoDrag.grabY = Math.max(6, Math.min(rect.height - 6, y - rect.top));
    const ghost = row.cloneNode(true);
    ghost.classList.add('aphoto-ghost');
    ghost.removeAttribute('data-photo-id');
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.left = (x - photoDrag.grabX) + 'px';
    ghost.style.top = (y - photoDrag.grabY) + 'px';
    Array.prototype.forEach.call(ghost.querySelectorAll('button'), b => { b.disabled = true; b.tabIndex = -1; });
    document.body.appendChild(ghost);
    photoDrag.ghost = ghost;
    row.classList.add('is-photo-dragging');
    document.body.classList.add('reordering-photos');
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (err) { /* 무시 */ } }
    movePhotoGhost(x, y);
  }

  function movePhotoGhost(x, y) {
    if (!photoDrag.ghost) return;
    photoDrag.ghost.style.left = (x - photoDrag.grabX) + 'px';
    photoDrag.ghost.style.top = (y - photoDrag.grabY) + 'px';
  }

  /** 손가락 위치에 맞춰 그 사진을 목록 안에서 미리 옮겨 둡니다 (놓기 전 미리 보기). */
  function placePhotoAt(x, y) {
    const tx = photoDrag.tx;
    if (!tx || !tx.active || !tx.row) return;
    const row = tx.row;
    const grid = row.parentNode;
    if (!grid) return;
    const items = Array.prototype.slice.call(grid.children)
      .filter(n => n !== row && n.classList && n.classList.contains('aphoto'));
    let before = null;
    for (let i = 0; i < items.length; i++) {
      const r = items[i].getBoundingClientRect();
      if (y < r.top) { before = items[i]; break; }                       // 그 줄보다 위
      if (y <= r.bottom && x < r.left + r.width / 2) { before = items[i]; break; }  // 그 칸의 왼쪽 절반
    }
    if (before) {
      if (row.nextSibling !== before) grid.insertBefore(row, before);
    } else if (grid.lastElementChild !== row) {
      grid.appendChild(row);
    }
  }

  /** 놓으면 그 자리 순서를 서버에 저장하고, 되돌리기를 띄웁니다. */
  function endPhotoDrag(x, y) {
    const tx = photoDrag.tx;
    if (!tx) return;
    clearTimeout(tx.timer);
    if (!tx.active) { photoDrag.tx = null; return; }    // 짧은 누르기 → click 이 뷰어를 엽니다
    placePhotoAt(x, y);
    const row = tx.row;
    const grid = row ? row.parentNode : null;
    const ids = grid
      ? Array.prototype.slice.call(grid.querySelectorAll('.aphoto'))
          .map(n => n.getAttribute('data-photo-id')).filter(Boolean)
      : [];
    const iso = tx.iso;
    const ghost = photoDrag.ghost;
    photoDrag.ghost = null;
    if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
    if (row) row.classList.remove('is-photo-dragging');
    document.body.classList.remove('reordering-photos');
    photoDrag.tx = null;
    photoDrag.firedAt = Date.now();                     // touchend 뒤 따라오는 click 은 무시
    if (ids.length < 2) return;
    const before = S.reorderPhotos(iso, ids);
    if (before && before.join('|') !== ids.join('|')) {
      toast('사진 순서를 바꿨어요', '되돌리기', function () { S.reorderPhotos(iso, before); });
    }
  }

  function photoPressMove(e) {
    const tx = photoDrag.tx;
    if (!tx) return;
    tx.lastX = e.clientX;
    tx.lastY = e.clientY;
    if (!tx.active) {
      const dx = e.clientX - tx.startX, dy = e.clientY - tx.startY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (tx.type === 'touch' || tx.type === 'pen') {
        if (dist > PHOTO_PRESS_DRIFT) photoDragCancel();            // 스크롤로 판단 — 기존 스크롤에 맡깁니다
        return;
      }
      if (dist <= PHOTO_MOUSE_DRIFT) return;
      startPhotoDrag(tx.startX, tx.startY);
      if (!tx.active) return;
    }
    if (e.cancelable && e.pointerType !== 'touch') e.preventDefault();
    movePhotoGhost(e.clientX, e.clientY);
    placePhotoAt(e.clientX, e.clientY);
  }

  function photoPressUp(e) {
    if (!photoDrag.tx) return;
    if (e && e.clientX != null) { photoDrag.tx.lastX = e.clientX; photoDrag.tx.lastY = e.clientY; }
    endPhotoDrag(e ? e.clientX : 0, e ? e.clientY : 0);
  }

  function photoPressCancel() {
    const tx = photoDrag.tx;
    if (tx && tx.active) { endPhotoDrag(tx.lastX, tx.lastY); return; }
    photoDragCancel();
  }

  /* 터치는 touchmove 를 직접 막아야 드래그 중에 화면이 스크롤되지 않습니다. */
  function photoTouchMove(e) {
    const tx = photoDrag.tx;
    if (!tx) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    tx.lastX = t.clientX;
    tx.lastY = t.clientY;
    if (!tx.active) {
      const dx = t.clientX - tx.startX, dy = t.clientY - tx.startY;
      if (Math.sqrt(dx * dx + dy * dy) > PHOTO_PRESS_DRIFT) photoDragCancel();
      return;
    }
    if (e.cancelable) e.preventDefault();
    movePhotoGhost(t.clientX, t.clientY);
    placePhotoAt(t.clientX, t.clientY);
  }

  function photoTouchEnd(e) {
    const tx = photoDrag.tx;
    if (!tx) return;
    if (!tx.active) { photoDragCancel(); return; }      // 탭 — click 이 뷰어를 엽니다
    if (e.cancelable) e.preventDefault();
    endPhotoDrag(tx.lastX, tx.lastY);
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

  /* (인라인 입력은 없앴습니다 — ＋ 를 누르면 상세와 같은 새 일정 시트가 열립니다.) */

  /* ═══════════════ 모달 공통 ═══════════════ */

  /* 모달이 열린 동안 뒤 화면은 완전히 잠급니다.
   * body 를 position:fixed 로 고정하고 스크롤 위치를 저장했다가 닫힐 때 되돌립니다.
   * (모바일 Chrome 에서 시트 뒤 주간/월간이 드래그·스크롤되던 문제) */
  let modalOpenCount = 0;
  let modalLockY = 0;
  let modalLockPad = 0;
  let modalUnlockTimer = 0;
  let lastModalOpenedAt = 0;

  /* 시트가 화면 아래에 붙어 있으면 키보드가 올라왔을 때 아래쪽(삭제 버튼)이 가립니다.
   * 안드로이드 크롬은 키보드가 떠도 '보이는 화면(visualViewport)'만 줄어들기 때문에
   * 시트를 보이는 화면의 아래 끝까지 올리고 높이도 그 만큼만 씁니다. */
  function syncViewport() {
    const vv = window.visualViewport;
    const root = document.documentElement;
    if (!vv || !root) return;
    const innerH = window.innerHeight || 0;
    const h = Math.round(vv.height || innerH || 0);
    const bottom = Math.max(0, Math.round(innerH - (vv.offsetTop || 0) - h));
    root.style.setProperty('--vv-h', h + 'px');
    root.style.setProperty('--vv-bottom', bottom + 'px');
    root.classList.toggle('keyboard-open', bottom > 90);
  }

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
    // 이미 열려 있는 시트를 다시 열어도 잠금 횟수가 어긋나지 않게 합니다.
    const alreadyOpen = panel.classList.contains('is-open');
    lastModalOpenedAt = Date.now();
    syncViewport();
    if (!alreadyOpen) lockPageScroll();
    backdrop.hidden = false;
    panel.hidden = false;
    requestAnimationFrame(() => {
      backdrop.classList.add('is-open');
      panel.classList.add('is-open');
    });
  }

  function hideModal(panel, backdrop) {
    const wasOpen = panel.classList.contains('is-open');
    panel.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    if (wasOpen) unlockPageScroll(190);
    setTimeout(syncViewport, 0);
    setTimeout(() => {
      if (!panel.classList.contains('is-open')) { panel.hidden = true; backdrop.hidden = true; }
    }, 190);
  }

  /* ═══════════════ 시트(할 일 상세) ═══════════════ */

  /* ── 시간 칸: 숫자만 쳐도 가운데 콜론이 저절로 들어갑니다 ──
   *   19   → 19
   *   193  → 19:3
   *   1930 → 19:30      (붙여넣기 1900 · 19:00 도 같은 결과)
   *   '19:' 에서 지우면 콜론에 막히지 않고 1 → 빈 칸 으로 이어집니다.
   */
  function digitsOnly(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }

  /** 콜론 앞뒤 숫자를 각각 살려 ':' 자리를 다시 잡습니다. */
  function autoColonTime(value) {
    const raw = String(value == null ? '' : value).trim();
    const at = raw.indexOf(':');
    if (at >= 0) {
      return digitsOnly(raw.slice(0, at)).slice(0, 2) + ':' + digitsOnly(raw.slice(at + 1)).slice(0, 2);
    }
    const digits = digitsOnly(raw).slice(0, 4);
    return digits.length <= 2 ? digits : digits.slice(0, 2) + ':' + digits.slice(2);
  }

  /** 커서를 '숫자 몇 개째 뒤'로 돌려놓습니다 (포맷이 바뀌어도 커서가 튀지 않게). */
  function caretAfterDigits(text, count) {
    if (!(count > 0)) return 0;
    let seen = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charAt(i);
      if (c >= '0' && c <= '9') {
        seen += 1;
        if (seen === count) return i + 1;
      }
    }
    return text.length;
  }

  function handleSheetTimeInput() {
    const input = el.sheetTime;
    if (!input) return;
    const raw = input.value;
    const next = autoColonTime(raw);
    if (next !== raw) {
      const caret = typeof input.selectionStart === 'number' ? input.selectionStart : raw.length;
      const typed = digitsOnly(raw.slice(0, caret)).length;
      input.value = next;
      const pos = caretAfterDigits(next, Math.min(typed, digitsOnly(next).length));
      try { input.setSelectionRange(pos, pos); } catch (e) {}
    }
    scheduleSheetSave();
  }

  /** '19:' 에서 Backspace → '1' (콜론에 막히지 않고 한 글자 더 지웁니다) */
  function handleSheetTimeKeydown(e) {
    if (e.key !== 'Backspace') return;
    const input = el.sheetTime;
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start == null || start !== end || start < 2) return;
    const value = input.value;
    if (value.charAt(start - 1) !== ':') return;
    if (!/[0-9]/.test(value.charAt(start - 2))) return;
    e.preventDefault();
    input.value = value.slice(0, start - 2) + value.slice(start);
    const pos = Math.max(0, start - 2);
    try { input.setSelectionRange(pos, pos); } catch (err) {}
    scheduleSheetSave();
  }

  /** blur·저장 때 두 자리로 맞춥니다: 19:3 → 19:30, 9:3 → 09:30, 19: → 19:00, 9 → 09:00 */
  function finalizeSheetTime() {
    const input = el.sheetTime;
    if (!input) return '';
    const raw = String(input.value || '').trim();
    const base = raw.indexOf(':') < 0 ? autoColonTime(raw) : raw;   // 콜론 없이 들어온 값도 한 번 거릅니다
    let next = base;
    const m = base.match(/^(\d{1,2})\s*[:.]\s*(\d{0,2})$/);
    if (m) {
      const digits = m[1] + m[2];
      let hh = Number(m[1]);
      let mm = Number(m[2] || '0');
      // '930' 처럼 세 자리로 친 값이 시(時)가 될 수 없으면 H:MM 으로 읽습니다. (93:0 → 9:30)
      if (hh > 23 && digits.length === 3) { hh = Number(digits.slice(0, 1)); mm = Number(digits.slice(1)); }
      // 분이 한 자리면 뒤를 채워요 (19:3 은 '19:30' 을 치다 만 것)
      next = ('0' + hh).slice(-2) + ':' + (String(mm) + '0').slice(0, 2);
    } else if (/^\d{1,2}$/.test(raw)) {
      next = ('0' + Number(raw)).slice(-2) + ':00';
    }
    if (next !== input.value) input.value = next;
    return next;
  }

  function openSheet(id, occIso) {
    const t = S.findTask(id);
    if (!t) return;
    view.sheetNew = null;
    view.sheetId = id;
    el.sheetDelete.hidden = false;
    el.sheetSave.hidden = true;
    el.sheetMoveField.hidden = false;
    view.sheetOcc = occIso || t.date || '';
    view.sheetPrevTitle = t.title;
    el.sheetTitle.value = t.title;
    el.sheetTime.value = t.time || '';
    el.sheetMemo.value = t.memo || '';
    Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), b => {
      b.classList.toggle('is-active', b.getAttribute('data-who') === t.who);
    });
    el.quickDate.value = t.date || '';
    renderRoutineChecks(t);
    updateSheetMeta();
    updateQuickHint(t);
    showModal(el.sheet, el.sheetBackdrop);
  }

  /** ＋ / 빈 영역 → 상세와 같은 형태의 '새 일정' 시트 */
  function openAddSheet(iso) {
    if (!U.isISO(iso)) return;
    const who = view.filter === 'all' ? 'both' : view.filter;
    view.sheetId = null;
    view.sheetOcc = iso;
    view.sheetPrevTitle = '';
    view.sheetNew = { date: iso, routine: null, who: who };
    el.sheetTitle.value = '';
    el.sheetTime.value = '';
    el.sheetMemo.value = '';
    el.quickDate.value = '';
    Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), b => {
      b.classList.toggle('is-active', b.getAttribute('data-who') === who);
    });
    el.sheetDelete.hidden = true;
    el.sheetSave.hidden = false;
    el.sheetMoveField.hidden = true;
    renderRoutineChecks({ routine: null, who: who, date: iso });
    updateSheetMeta();
    showModal(el.sheet, el.sheetBackdrop);
    setTimeout(() => {
      try { el.sheetTitle.focus({ preventScroll: true }); } catch (e) {}
    }, 230);
  }

  /** 새 일정 등록 — 제목이 비어 있으면 추가하지 않습니다. */
  function saveNewSheet() {
    if (!view.sheetNew) return;
    const title = el.sheetTitle.value.trim();
    if (!title) {
      try { el.sheetTitle.focus({ preventScroll: true }); } catch (e) {}
      toast('할 일을 적어주세요');
      return;
    }
    const activeWho = el.sheetWho.querySelector('button.is-active');
    const who = activeWho ? activeWho.getAttribute('data-who') : 'both';
    const routine = el.sheetWeekly.checked ? 'weekly' : (el.sheetMonthly.checked ? 'monthly' : null);
    const t = S.addTask({
      title: title,
      time: finalizeSheetTime(),
      who: who,
      memo: el.sheetMemo.value,
      date: view.sheetNew.date,
    });
    if (!t) return;
    if (routine) S.updateTask(t.id, { routine: routine });
    closeSheet(true);
    toast('추가!', '취소', function () { S.deleteTask(t.id); });
  }

  /** 매주·매달 체크 상태와 색 힌트를 현재 일정에 맞춥니다. */
  function renderRoutineChecks(t) {
    const freq = (t && t.routine) || '';
    el.sheetWeekly.checked = freq === 'weekly';
    el.sheetMonthly.checked = freq === 'monthly';
    el.routineChecks.setAttribute('data-who', (t && t.who) || 'both');
    el.sheetWho.setAttribute('data-routine', freq ? 'routine' : 'normal');
    renderColorHint(t);
  }

  /** 매주·매달 체크 → 루틴 주기 적용 (null 이면 일반 일정으로) */
  function applyRoutineChoice(freq) {
    if (view.sheetNew) {
      view.sheetNew.routine = freq;
      renderRoutineChecks({ routine: freq, who: view.sheetNew.who, date: view.sheetNew.date });
      return;
    }
    if (!view.sheetId) return;
    const t = S.findTask(view.sheetId);
    if (!t) return;
    if (!freq) {
      S.updateTask(view.sheetId, { routine: null });
      renderRoutineChecks(S.findTask(view.sheetId));
      updateSheetMeta();
      return;
    }
    const was = t.routine || null;
    const patch = { routine: freq };
    if (!t.date) patch.date = U.todayISO();   // 메모에 있던 항목이면 오늘부터 루틴
    S.updateTask(view.sheetId, patch);
    const now = S.findTask(view.sheetId);
    view.sheetOcc = now.date;
    el.quickDate.value = now.date || '';
    renderRoutineChecks(now);
    updateSheetMeta();
    if (was !== freq) toast(ROUTINE_LABEL[freq] + ' 반복!');
  }

  function renderColorHint(t) {
    if (!t) { el.colorHint.textContent = ''; return; }
    const who = t.who || 'both';
    const routine = !!t.routine;
    el.colorHint.innerHTML = '<span class="swatch swatch-bar" data-who="' + who + '" data-routine="' + (routine ? 'routine' : 'normal') + '"></span>' +
      '<span class="color-hint-text">' + (PERSON_LABEL[who] || '같이') + '</span>';
  }

  function closeSheet(skipSave) {
    if (!view.sheetId && !view.sheetNew) return;
    // 키보드가 올라온 채로 닫으면 화면이 늦게 제자리로 돌아오므로 먼저 접습니다.
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function') active.blur();
    clearTimeout(sheetSaveTimer);
    if (!view.sheetNew && !skipSave) flushSheet();
    view.sheetId = null;
    view.sheetOcc = '';
    view.sheetNew = null;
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
      time: finalizeSheetTime(),
      memo: el.sheetMemo.value,
    });
    if (!title) el.sheetTitle.value = view.sheetPrevTitle || t.title;
  }

  function scheduleSheetSave() {
    if (view.sheetNew) return;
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
    if (view.sheetNew) {
      el.sheetMeta.textContent = formatDate(view.sheetNew.date) + ' · 새 일정';
      return;
    }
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
      el.quickHint.textContent = '루틴이에요 · 날짜를 고르면 이 날만 / 모든 루틴 중에 골라요';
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
    const holiday = S.holidayFor(iso);
    el.dayPanelTitle.textContent = formatDate(iso);
    el.dayPanelSub.innerHTML = (holiday ? '<span class="day-holiday-inline">' + esc(holiday) + '</span>' : '') +
      (all.length ? all.length + '개 · ' + doneCount + '개 완료' : '아직 비어 있어요');

    /* 월간은 보기 전용: 체크·추가 없이 컬러 라벨로만 보여줍니다. */
    const rowsHtml = shown.map(t => {
      if (t.virtual) {
        return '<li class="task task-wide task-anniv" role="note" data-who="both" data-routine="normal"' +
          ' data-virtual="1" data-drag="off">' +
          '<span class="anniv-badge">' + esc(t.badge || '기념일') + '</span>' +
          '<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span></li>';
      }
      const done = S.isDoneOn(t, iso);
      const bits = [];
      bits.push(t.time
        ? '<span class="task-time">' + esc(t.time) + '</span>'
        : '<span class="task-time is-empty" aria-hidden="true"></span>');
      if (t.routine) bits.push('<span class="task-cadence">' + (ROUTINE_LABEL[t.routine] || '루틴') + '</span>');
      bits.push('<span class="task-title"><span class="task-text">' + esc(t.title) + '</span></span>');
      /* 주간에서 남긴 메모는 접지 않고 그 줄 아래에 늘 보이게 합니다. */
      const memo = (t.memo || '').trim();
      return '<li class="task task-wide' + (done ? ' is-done' : '') + (t.routine ? ' is-routine' : '') +
        (memo ? ' has-memo' : '') +
        '" role="note" data-task-id="' + t.id + '" data-occur="' + iso + '" data-who="' + t.who +
        '" data-routine="' + (t.routine ? 'routine' : 'normal') + '" data-drag="off">' +
        bits.join('') +
        (memo ? '<div class="task-memo">' + esc(memo) + '</div>' : '') +
        '</li>';
    }).join('');
    el.dayPanelList.innerHTML = rowsHtml || '<li class="day-empty">이 날은 아직 비어 있어요.</li>';

    /* 메모는 그 줄 일정 필(.task-title)과 같은 세로 선에서 시작합니다.
       (루틴 줄은 '매주' 배지만큼 필이 오른쪽에 있으니 줄마다 실제 위치를 재서 맞춥니다) */
    alignDayMemos();

    el.dayPanelMeta.textContent = view.filter === 'all' ? '' : PERSON_LABEL[view.filter] + ' 필터';
    el.dayPanelHint.textContent = '일정은 주간에서 추가하고 고칠 수 있어요';
  }

  function alignDayMemos() {
    if (!el.dayPanelList) return;
    const rows = el.dayPanelList.querySelectorAll('.task.has-memo');
    Array.prototype.forEach.call(rows, function (row) {
      const pill = row.querySelector('.task-title');
      const memo = row.querySelector('.task-memo');
      if (!pill || !memo) return;
      const rr = row.getBoundingClientRect();
      const pr = pill.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(row).paddingLeft) || 0;
      const left = Math.max(0, Math.round((pr.left - rr.left - pad) * 10) / 10);
      memo.style.marginLeft = left + 'px';
      memo.style.flexBasis = 'calc(100% - ' + left + 'px)';
    });
  }

  /* ── 사진 담기 (한 장은 자르기, 여러 장은 한 번에) ── */

  /** 사진 고르기 → 여러 장이면 각각 정사각으로 담고, 한 장이면 자르기 시트로. */
  function pickPhoto(iso) {
    if (!el.photoInput) return;
    view.photoIso = iso || view.albumIso || U.todayISO();
    const input = el.photoInput;
    // 안드로이드 WebView 는 앞서 고른 값이 남아 있으면 'change' 를 다시 쏘지 않습니다.
    // 누르기 전에 비워 두면 같은 사진을 다시 골라도(여러 장 포함) 매번 담깁니다.
    try { input.value = ''; } catch (e) {}
    try { input.setAttribute('multiple', ''); } catch (e) {}   // 여러 장 선택 유지 (앱 WebView 포함)
    input.click();
  }

  const crop = { iso: '', img: null, zoom: 1, ox: 0, oy: 0, drag: null };

  function readImageFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error('image')); };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () { reject(new Error('read')); };
      reader.readAsDataURL(file);
    });
  }

  /** 가운데를 정사각으로 잘라 720px · JPEG 로 담습니다 (여러 장 담을 때 쓰는 기본값). */
  function squareDataUrl(img) {
    if (!img || !img.width || !img.height) return '';
    const attempts = [[720, 0.82], [720, 0.72], [640, 0.76], [560, 0.72]];
    let best = '';
    const side = Math.min(img.width, img.height);
    for (let i = 0; i < attempts.length; i++) {
      const out = attempts[i][0];
      const quality = attempts[i][1];
      const cv = document.createElement('canvas');
      cv.width = out; cv.height = out;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out, out);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
      best = cv.toDataURL('image/jpeg', quality);
      if (best.length <= 140 * 1024) break;
    }
    return best;
  }

  function addPhotoFiles(iso, files) {
    const total = files.length;
    const added = [];
    toast('사진 담는 중… 0/' + total);
    (async function () {
      for (let i = 0; i < total; i++) {
        try {
          const img = await readImageFile(files[i]);
          const url = squareDataUrl(img);
          if (url) {
            const p = S.addPhoto(iso, { imageDataUrl: url });
            if (p) added.push(p.id);
          }
        } catch (err) {
          // 열지 못한 파일은 건너뜁니다 (HEIC 등 브라우저가 못 읽는 사진)
        }
        if (i + 1 < total) toast('사진 담는 중… ' + (i + 1) + '/' + total);
      }
      if (!added.length) { toast('사진을 담지 못했어요'); return; }
      view.albumIso = iso;
      view.albumAnchor = U.startOfMonth(iso);
      render();
      toast('사진 ' + added.length + '장 추가!', '취소', function () {
        added.forEach(function (id) { S.deletePhotoById(id); });
      });
    })();
  }

  function onPhotoChosen(e) {
    const input = e.target;
    const picked = Array.prototype.slice.call((input && input.files) || []);
    // File 객체를 먼저 붙잡은 뒤 입력값을 비웁니다 — 다음에 같은 사진을 골라도 change 가 옵니다.
    setTimeout(function () { try { input.value = ''; } catch (err) {} }, 0);
    if (!picked.length) return;
    const iso = view.photoIso || view.albumIso || U.todayISO();
    // 안드로이드 WebView 는 content:// 로 온 사진의 type 을 비워 보낼 때가 있어,
    // 타입이 없으면 일단 받아 줍니다 (열지 못하는 파일은 addPhotoFiles 에서 건너뜁니다).
    const files = picked.filter(function (f) {
      const type = String(f.type || '');
      return !type || /^image\//i.test(type);
    });
    if (!files.length) { toast('사진 파일만 넣을 수 있어요'); return; }
    if (files.length === 1) {
      readImageFile(files[0]).then(function (img) { openCrop(iso, img); })
        .catch(function () { toast('이 사진은 열지 못했어요'); });
      return;
    }
    addPhotoFiles(iso, files);
  }

  function openCrop(iso, img) {
    crop.iso = iso;
    crop.img = img;
    crop.zoom = 1;
    crop.ox = 0;
    crop.oy = 0;
    crop.drag = null;
    view.cropOpen = true;
    if (el.cropZoom) el.cropZoom.value = '1';
    if (el.cropMeta) el.cropMeta.textContent = '끌어서 위치 · 슬라이더로 확대';
    showModal(el.cropSheet, el.cropBackdrop);
    requestAnimationFrame(() => { cropDraw(); });
    setTimeout(cropDraw, 220);
  }

  function cropSize() {
    const cv = el.cropCanvas;
    if (!cv) return 0;
    return cv.clientWidth || Math.min(320, (window.innerWidth || 390) - 96);
  }

  function cropDraw() {
    const cv = el.cropCanvas;
    if (!cv || !crop.img) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = cropSize();
    if (!size) return;
    const px = Math.max(1, Math.round(size * dpr));
    if (cv.width !== px) { cv.width = px; cv.height = px; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, size, size);
    const base = Math.max(size / crop.img.width, size / crop.img.height);
    const scale = base * crop.zoom;
    const w = crop.img.width * scale;
    const h = crop.img.height * scale;
    const maxX = Math.max(0, (w - size) / 2);
    const maxY = Math.max(0, (h - size) / 2);
    crop.ox = Math.min(maxX, Math.max(-maxX, crop.ox));
    crop.oy = Math.min(maxY, Math.max(-maxY, crop.oy));
    ctx.drawImage(crop.img, size / 2 - w / 2 + crop.ox, size / 2 - h / 2 + crop.oy, w, h);
  }

  function cropMoveTo(x, y) {
    if (!crop.drag) return;
    crop.ox = crop.drag.ox + (x - crop.drag.x);
    crop.oy = crop.drag.oy + (y - crop.drag.y);
    cropDraw();
  }

  /** 자른 사진을 720px 정사각 · JPEG 로 저장하고, 100KB 를 넘으면 조금씩 줄입니다. */
  function cropExport() {
    const img = crop.img;
    if (!img) return '';
    const size = cropSize() || 320;
    const attempts = [[720, 0.82], [720, 0.72], [640, 0.76], [560, 0.72]];
    let best = '';
    for (let i = 0; i < attempts.length; i++) {
      const out = attempts[i][0];
      const quality = attempts[i][1];
      const cv = document.createElement('canvas');
      cv.width = out; cv.height = out;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, out, out);
      const base = Math.max(out / img.width, out / img.height);
      const scale = base * crop.zoom;
      const w = img.width * scale;
      const h = img.height * scale;
      const ox = crop.ox * (out / size);
      const oy = crop.oy * (out / size);
      ctx.drawImage(img, out / 2 - w / 2 + ox, out / 2 - h / 2 + oy, w, h);
      best = cv.toDataURL('image/jpeg', quality);
      if (best.length <= 140 * 1024) break;   // base64 기준 ≈ 원본 100KB
    }
    return best;
  }

  function closeCrop() {
    view.cropOpen = false;
    crop.img = null;
    crop.drag = null;
    hideModal(el.cropSheet, el.cropBackdrop);
  }

  function applyCrop() {
    const iso = crop.iso;
    const url = cropExport();
    if (!iso || !url) { closeCrop(); return; }
    const photo = S.addPhoto(iso, { imageDataUrl: url });
    closeCrop();
    if (!photo) { toast('사진을 담지 못했어요'); return; }
    view.albumIso = iso;
    view.albumAnchor = U.startOfMonth(iso);
    render();
    toast('사진 추가!', '취소', function () { S.deletePhotoById(photo.id); });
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
    if (row.closest('.day-inline')) return;                   // 월간 패널은 보기 전용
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
    toast('옮겼어요', '취소', function () {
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
    bindMonthJump();

    /* 보기 전환 */
    on(el.viewTabs, 'click', e => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      setMode(b.getAttribute('data-view'));
    });

    /* 앨범: 날짜 칸 → 그날 사진 · 사진 → 크게 보기 · ＋ → 여러 장 담기 · × → 삭제 */
    on(el.album, 'click', e => {
      // 좌우로 쓸어 넘긴 직후나 사진을 꾹 눌러 옮긴 직후의 누르기는 무시합니다
      if (Date.now() - monthSwipe.firedAt < 400) return;
      if (Date.now() - photoDrag.firedAt < 450) return;
      const add = e.target.closest('[data-photo-add]');
      if (add) { pickPhoto(add.getAttribute('data-photo-add') || view.albumIso); return; }
      const del = e.target.closest('[data-photo-del]');
      if (del) {
        if (!armButton(del, '삭제?')) return;
        const id = del.getAttribute('data-photo-del');
        const prev = S.photoById(id);
        if (!prev) return;
        S.deletePhotoById(id);
        toast('사진 삭제!', '취소', function () {
          S.addPhoto(prev.iso, { imageDataUrl: prev.imageDataUrl, caption: prev.caption, coverAt: prev.coverAt, order: prev.order });
        });
        return;
      }
      const open = e.target.closest('[data-photo-open]');
      if (open) { openViewer(open.getAttribute('data-photo-open')); return; }
      const cell = e.target.closest('[data-album-day]');
      if (cell) selectAlbumDay(cell.getAttribute('data-album-day'));
    });
    bindTap(el.albumAddBtn, () => pickPhoto(view.albumIso || U.todayISO()));

    /* 앨범 사진을 꾹 눌러 순서 바꾸기 — 손가락·마우스 모두 (화면 전체에서 따라갑니다) */
    if (el.albumDayGrid) {
      // 꾹 누를 때 브라우저 메뉴·글자 선택이 끼어들지 않게
      on(el.albumDayGrid, 'contextmenu', e => { if (photoRowFrom(e.target)) e.preventDefault(); });
    }

    /* 앨범 사진 크게 보기 */
    bindTap(el.viewerClose, closeViewer);
    on(el.viewerBackdrop, 'click', () => {
      if (Date.now() - lastModalOpenedAt < 400) return;
      closeViewer();
    });
    bindTap(el.viewerPrev, () => stepViewer(-1));
    bindTap(el.viewerNext, () => stepViewer(1));
    bindTap(el.viewerCover, setViewerPhotoAsCover);

    /* 크게 보기 카드(사진·기록·빈 곳) 안에서 좌우로 밀면 이전/다음 사진 */
    on(el.viewer, 'touchstart', e => {
      if (e.target.closest && e.target.closest('button')) { viewerSwipe.tracking = false; return; }
      if (!e.touches || e.touches.length !== 1) { viewerSwipe.tracking = false; return; }
      viewerSwipeStart(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    on(el.viewer, 'touchmove', e => {
      if (!viewerSwipe.tracking || !e.cancelable) return;
      const t = e.touches && e.touches[0];
      if (!t) return;
      // 가로로 미는 중에는 세로 스크롤에 뺏기지 않게 막습니다
      if (Math.abs(t.clientX - viewerSwipe.x) > Math.abs(t.clientY - viewerSwipe.y)) e.preventDefault();
    }, { passive: false });
    on(el.viewer, 'touchend', e => {
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) { viewerSwipe.tracking = false; return; }
      viewerSwipeEnd(t.clientX, t.clientY);
    }, { passive: true });
    on(el.viewer, 'touchcancel', () => { viewerSwipe.tracking = false; }, { passive: true });
    /* 마우스로 끌어도 됩니다 */
    on(el.viewer, 'pointerdown', e => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest && e.target.closest('button')) return;
      viewerSwipeStart(e.clientX, e.clientY);
    });
    on(el.viewer, 'pointerup', e => {
      if (e.pointerType === 'touch') return;
      viewerSwipeEnd(e.clientX, e.clientY);
    });
    on(el.viewer, 'pointercancel', () => { viewerSwipe.tracking = false; });

    /* 연·월 바로 가기 (날짜 글자를 길게 누르면) */
    bindTap(el.jumpClose, closeJump);
    on(el.jumpBackdrop, 'click', () => {
      if (Date.now() - lastModalOpenedAt < 400) return;
      closeJump();
    });
    on(el.jumpPrevYear, 'click', () => shiftJumpYear(-1));
    on(el.jumpNextYear, 'click', () => shiftJumpYear(1));
    on(el.jumpGrid, 'click', e => {
      const b = e.target.closest('[data-jump-month]');
      if (!b) return;
      jumpToMonth(b.getAttribute('data-jump-month'));
    });

    /* 제목은 설정(⚙️) 안에서만 바꿉니다 — 상단 제목은 누르면 편집되지 않습니다 */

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
      const addDay = e.target.closest('[data-add-day]');
      if (addDay) {
        openAddSheet(addDay.getAttribute('data-add-day'));
        return;
      }
      const body = e.target.closest('.day-body');
      if (body && body.getAttribute('data-add')) {
        const key = body.getAttribute('data-add');
        if (key.indexOf('day:') === 0) openAddSheet(key.slice(4));
      }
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

    /* 월간: 날짜 누르기 → 아래 패널에 그날 일정 */
    on(el.monthGrid, 'click', e => {
      // 좌우로 쓸어 넘긴 직후의 누르기는 무시합니다 (달 넘기기 vs 날짜 고르기)
      if (Date.now() - monthSwipe.firedAt < 400) return;
      const cell = e.target.closest('[data-month-day]');
      if (!cell) return;
      selectDay(cell.getAttribute('data-month-day'));
    });

    /* 주간·월간·앨범: 좌우로 쓸어 넘겨 다음 주/달 · 이전 주/달 */
    bindSwipes();

    /* 사진 자르기 */
    on(el.photoInput, 'change', onPhotoChosen);
    on(el.cropZoom, 'input', () => {
      crop.zoom = Math.max(1, Number(el.cropZoom.value) || 1);
      cropDraw();
    });
    on(el.cropClose, 'click', closeCrop);
    on(el.cropCancel, 'click', closeCrop);
    on(el.cropBackdrop, 'click', closeCrop);
    on(el.cropApply, 'click', applyCrop);
    on(el.cropCanvas, 'pointerdown', e => {
      if (!crop.img) return;
      e.preventDefault();
      crop.drag = { x: e.clientX, y: e.clientY, ox: crop.ox, oy: crop.oy, id: e.pointerId };
      try { el.cropCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    on(el.cropCanvas, 'pointermove', e => {
      if (!crop.drag || crop.drag.id !== e.pointerId) return;
      e.preventDefault();
      cropMoveTo(e.clientX, e.clientY);
    });
    on(el.cropCanvas, 'pointerup', () => { crop.drag = null; });
    on(el.cropCanvas, 'pointercancel', () => { crop.drag = null; });
    on(el.cropCanvas, 'touchmove', e => { if (crop.drag && e.cancelable) e.preventDefault(); }, { passive: false });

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

    /* 드래그 */
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    /* 앨범 사진 꾹 눌러 옮기기 — 끌고 있는 동안 사진이 손가락을 따라가야 해서 화면 전체에서 받습니다 */
    document.addEventListener('pointerdown', photoPressDown);
    document.addEventListener('pointermove', photoPressMove, { passive: false });
    document.addEventListener('pointerup', photoPressUp);
    document.addEventListener('pointercancel', photoPressCancel);
    document.addEventListener('touchmove', photoTouchMove, { passive: false });
    document.addEventListener('touchend', photoTouchEnd, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('touchcancel', function () { cleanupDrag(); }, { passive: true });
    document.addEventListener('contextmenu', e => {
      if (drag.tx && drag.tx.active) e.preventDefault();
    });

    /* 보이는 화면(키보드) 크기 추적 */
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
    }

    /* 시트 */
    [el.sheetBackdrop, el.moveBackdrop, el.deleteBackdrop, el.settingsBackdrop,
      el.jumpBackdrop, el.viewerBackdrop].forEach(blockBackdropScroll);
    blockBackdropScroll(el.cropBackdrop);
    bindTap(el.sheetClose, () => closeSheet());
    // 열리자마자 같은 탭의 click 이 배경에 닿아 시트가 바로 닫히지 않게 잠깐 무시합니다.
    on(el.sheetBackdrop, 'click', () => {
      if (Date.now() - lastModalOpenedAt < 400) return;
      closeSheet();
    });
    on(el.sheetTitle, 'input', scheduleSheetSave);
    on(el.sheetTime, 'input', handleSheetTimeInput);
    bindTap(el.sheetSave, saveNewSheet);
    on(el.sheetTitle, 'keydown', e => {
      if (e.key === 'Enter' && view.sheetNew) { e.preventDefault(); saveNewSheet(); }
    });
    on(el.sheetTime, 'keydown', e => {
      if (e.key === 'Enter' && view.sheetNew) { e.preventDefault(); saveNewSheet(); return; }
      handleSheetTimeKeydown(e);
    });
    on(el.sheetTime, 'blur', () => { finalizeSheetTime(); scheduleSheetSave(); });
    on(el.sheetMemo, 'input', scheduleSheetSave);
    on(el.sheetWho, 'click', e => {
      const b = e.target.closest('[data-who]');
      if (!b) return;
      const who = b.getAttribute('data-who');
      Array.prototype.forEach.call(el.sheetWho.querySelectorAll('button'), x => x.classList.toggle('is-active', x === b));
      if (view.sheetNew) {
        view.sheetNew.who = who;
        renderRoutineChecks({ who: who, routine: view.sheetNew.routine, date: view.sheetNew.date });
        return;
      }
      if (!view.sheetId) return;
      S.updateTask(view.sheetId, { who: who });
      renderRoutineChecks(S.findTask(view.sheetId));
    });

    /* 루틴 — 시간 옆 매주 / 매달 체크 (서로 배타적, 다시 누르면 해제) */
    [el.sheetWeekly, el.sheetMonthly].forEach(box => {
      on(box, 'change', () => {
        if (box.checked) {
          if (box === el.sheetWeekly) el.sheetMonthly.checked = false;
          else el.sheetWeekly.checked = false;
          applyRoutineChoice(box === el.sheetWeekly ? 'weekly' : 'monthly');
        } else {
          applyRoutineChoice(null);
        }
      });
    });

    on(el.quickDate, 'change', () => {
      if (!view.sheetId) return;
      const d = el.quickDate.value;
      if (!d) return;
      moveSheetTask({ date: d }, '옮겼어요');
    });

    /* 루틴 회차 이동 질문 */
    bindTap(el.moveClose, closeMovePrompt);
    bindTap(el.moveCancel, closeMovePrompt);
    on(el.moveBackdrop, 'click', () => {
      if (Date.now() - lastModalOpenedAt < 400) return;
      closeMovePrompt();
    });
    bindTap(el.moveException, () => applyMovePrompt('exception'));
    bindTap(el.moveSeries, () => applyMovePrompt('series'));

    /* 루틴 삭제 질문 */
    bindTap(el.deleteClose, closeDeletePrompt);
    bindTap(el.deleteCancel, closeDeletePrompt);
    on(el.deleteBackdrop, 'click', () => {
      if (Date.now() - lastModalOpenedAt < 400) return;
      closeDeletePrompt();
    });
    bindTap(el.deleteOccurrence, () => applyDeletePrompt('occurrence'));
    bindTap(el.deleteFrom, () => applyDeletePrompt('from'));
    bindTap(el.deleteSeries, () => applyDeletePrompt('series'));

    bindTap(el.sheetDelete, () => {
      if (!view.sheetId) return;
      const id = view.sheetId;
      const t = S.findTask(id);
      if (!t) return;
      // 루틴은 이 날 회차만 지울지, 루틴 전체를 지울지 먼저 묻습니다.
      if (t.routine) {
        openDeletePrompt(id, view.sheetOcc || t.date);
        return;
      }
      const removed = S.deleteTask(id);
      closeSheet(true);
      if (removed) {
        toast('삭제!', '취소', () => { S.restoreTask(removed); });
      }
    });

    /* 설정 필드 */
    let settingTimer = null;
    function saveSettingsSoon(patch) {
      clearTimeout(settingTimer);
      settingTimer = setTimeout(() => S.updateSettings(patch()), 250);
    }
    on(el.setTitle, 'input', () => {
      const value = el.setTitle.value.trim().slice(0, 24) || '우리의 주간';
      // 상단 제목·탭 제목에 바로 반영하고, 저장은 잠깐 모았다가 합니다.
      el.appTitle.textContent = value;
      document.title = value;
      saveSettingsSoon(() => ({ title: value }));
    });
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

    on(el.clearAll, 'click', () => {
      if (!window.confirm('일정을 전부 지울까요? 둘의 플래너에서 모두 사라집니다.')) return;
      S.clearAll();
      closeSettings();
      toast('전체 삭제!');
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
      if (el.viewer && el.viewer.classList.contains('is-open')) { closeViewer(); return; }
      if (el.jumpSheet && el.jumpSheet.classList.contains('is-open')) { closeJump(); return; }
      if (view.cropOpen) { closeCrop(); return; }
      if (view.deletePrompt) { closeDeletePrompt(); return; }
      if (view.movePrompt) { closeMovePrompt(); return; }
      if (view.sheetId) { closeSheet(); return; }
      if (view.settingsOpen) { closeSettings(); return; }
    });

    /* 로컬 모드 다른 탭 동기화 */
    window.addEventListener('storage', e => {
      if (e.key === 'couple-planner.photos.v1') {
        try { S.reloadPhotosLocal(); } catch (err) { /* 무시 */ }
        return;
      }
      if (e.key !== 'couple-planner.v1' || S.state.mode !== 'local') return;
      try {
        const data = JSON.parse(e.newValue);
        if (data && data.tasks) { S.replaceAll(data); }
      } catch (err) { /* 무시 */ }
    });
  }

  /* ═══════════════ 쓸어 넘겨 이전/다음 ═══════════════ */

  /* 손가락으로 좌우로 쓸면 주/달을 넘깁니다.
   * 세로 스크롤·날짜 누르기·일정 드래그와 겹치지 않게 가로로 충분히(50px)
   * 움직였고 세로보다 뚜렷이 가로일 때(1.35배)만 넘깁니다. 두 손가락은 무시합니다. */
  const monthSwipe = { x: 0, y: 0, tracking: false, firedAt: 0 };

  function swipeBlocked(kind) {
    if (kind === 'month' && view.mode !== 'month') return true;
    if (kind === 'week' && view.mode !== 'week') return true;
    if (kind === 'album' && view.mode !== 'album') return true;
    // 길게 눌러 일정을 옮기는 중에는 넘기지 않습니다
    // (누르고 있기만 하는 중(drag.tx)은 아직 드래그가 아니므로 허용 —
    //  손가락이 가로로 움직이면 드래그 대기 자체가 취소됩니다)
    if (drag.ghost) return true;
    if (document.body.classList.contains('dragging')) return true;
    // 사진을 꾹 눌러 옮기는 중에도 넘기지 않습니다 (누르기만 하는 중에는 허용 — 움직이면 누르기가 취소됩니다)
    if (photoDrag.ghost) return true;
    // 시트·모달이 떠 있을 때도 넘기지 않습니다
    if (document.documentElement.classList.contains('modal-open')) return true;
    if (view.sheetId || view.deletePrompt || view.movePrompt || view.settingsOpen || view.cropOpen) return true;
    if (view.viewerPhotoId) return true;
    return false;
  }

  function bindSwipe(zone, kind) {
    if (!zone) return;
    zone.addEventListener('touchstart', e => {
      monthSwipe.tracking = false;
      if (swipeBlocked(kind)) return;
      if (!e.touches || e.touches.length !== 1) return;   // 다중 터치 무시
      monthSwipe.x = e.touches[0].clientX;
      monthSwipe.y = e.touches[0].clientY;
      monthSwipe.tracking = true;
    }, { passive: true });
    zone.addEventListener('touchcancel', () => { monthSwipe.tracking = false; }, { passive: true });
    zone.addEventListener('touchend', e => {
      const was = monthSwipe.tracking;
      monthSwipe.tracking = false;
      if (!was || swipeBlocked(kind)) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - monthSwipe.x;
      const dy = t.clientY - monthSwipe.y;
      if (Math.abs(dx) < 50) return;                      // 살짝 움직인 건 누르기
      if (Math.abs(dx) <= Math.abs(dy) * 1.35) return;    // 세로 스크롤
      monthSwipe.firedAt = Date.now();
      stepBack(dx > 0);                                   // 오른쪽으로 밀면 이전, 왼쪽으로 밀면 다음
    }, { passive: true });
  }

  function bindSwipes() {
    bindSwipe(el.month, 'month');
    bindSwipe(el.week, 'week');
    bindSwipe(el.album, 'album');
  }

  /* ═══════════════ 이동/전환 ═══════════════ */

  /* ═══════════════ 날짜 글자: 짧게 누르면 오늘 · 길게 누르면 연·월 점프 ═══════════════ */

  const MONTH_LONG_PRESS_MS = 450;
  const jump = { year: 0 };
  let monthPressTimer = 0;
  let monthPressAt = null;
  let monthPressLongAt = 0;

  /** 지금 보고 있는 달 — 주간이 두 달에 걸치면 오늘이 든 달, 아니면 그 주의 첫 달 */
  function viewingMonthISO() {
    if (view.mode === 'album') return view.albumAnchor || U.startOfMonth(U.todayISO());
    if (view.mode === 'month') return view.monthAnchor;
    if (view.mode !== 'week' || !view.anchor) return U.startOfMonth(U.todayISO());
    const today = U.todayISO();
    const weekEnd = U.addDaysISO(view.anchor, 6);
    const inWeek = today >= view.anchor && today <= weekEnd;
    return U.startOfMonth(inWeek ? today : view.anchor);
  }

  function renderJumpGrid() {
    const todayMonth = U.startOfMonth(U.todayISO());
    const viewing = viewingMonthISO();
    el.jumpYearLabel.textContent = jump.year + '년';
    let html = '';
    for (let m = 1; m <= 12; m++) {
      const iso = jump.year + '-' + (m < 10 ? '0' + m : String(m)) + '-01';
      const cls = ['jump-month'];
      const isViewing = iso === viewing;
      const isThis = iso === todayMonth;
      if (isViewing) cls.push('is-viewing');
      if (isThis) cls.push('is-this');
      html += '<button class="' + cls.join(' ') + '" type="button" data-jump-month="' + iso + '"' +
        ' aria-pressed="' + (isViewing ? 'true' : 'false') + '"' +
        ' aria-label="' + jump.year + '년 ' + m + '월' +
        (isViewing ? ' · 지금 보는 달' : '') + (isThis ? ' · 이번 달' : '') + '">' + m + '월</button>';
    }
    el.jumpGrid.innerHTML = html;
  }

  function openJump() {
    jump.year = U.parseISO(viewingMonthISO()).getFullYear();
    renderJumpGrid();
    showModal(el.jumpSheet, el.jumpBackdrop);
  }

  function closeJump() {
    hideModal(el.jumpSheet, el.jumpBackdrop);
  }

  function shiftJumpYear(delta) {
    const next = jump.year + delta;
    if (next < 1900 || next > 2199) return;
    jump.year = next;
    renderJumpGrid();
  }

  /** 고른 달로 바로 이동 — 주간이면 그 달 1일이 든 주, 월간·앨범이면 그 달과 1일. */
  function jumpToMonth(iso) {
    if (!U.isISO(iso)) return;
    if (view.mode === 'album') {
      view.albumAnchor = U.startOfMonth(iso);
      view.albumIso = iso;
    } else if (view.mode === 'month') {
      view.monthAnchor = U.startOfMonth(iso);
      view.dayIso = iso;
    } else {
      view.mode = 'week';
      view.anchor = U.startOfWeek(iso, S.get().settings.weekStart);
    }
    closeJump();
    render();
  }

  /** 날짜 글자 — 짧은 누르기(오늘)와 길게 누르기(연·월 점프)를 구분합니다. */
  function bindMonthJump() {
    const node = el.monthLabel;
    if (!node) return;
    const cancel = () => { clearTimeout(monthPressTimer); monthPressTimer = 0; monthPressAt = null; };

    on(node, 'pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      monthPressAt = { x: e.clientX, y: e.clientY };
      clearTimeout(monthPressTimer);
      monthPressTimer = setTimeout(() => {
        monthPressTimer = 0;
        monthPressLongAt = Date.now();
        try { if (navigator.vibrate) navigator.vibrate(10); } catch (err) { /* 무시 */ }
        openJump();
      }, MONTH_LONG_PRESS_MS);
    });
    on(node, 'pointermove', e => {
      if (!monthPressTimer || !monthPressAt) return;
      if (Math.abs(e.clientX - monthPressAt.x) > 10 || Math.abs(e.clientY - monthPressAt.y) > 10) cancel();
    });
    on(node, 'pointerup', cancel);
    on(node, 'pointerleave', cancel);
    on(node, 'pointercancel', cancel);
    // 모바일에서 길게 누를 때 뜨는 복사·사전 팝업을 막습니다
    on(node, 'contextmenu', e => {
      if (monthPressTimer || Date.now() - monthPressLongAt < 1200) e.preventDefault();
    });
    on(node, 'click', e => {
      cancel();
      // 길게 눌러 점프 창을 연 직후 손을 떼며 오는 click 은 무시합니다 (오늘로 튀지 않게)
      if (Date.now() - monthPressLongAt < 900) { e.preventDefault(); return; }
      goToday();
    });
  }

  function stepBack(back) {
    if (view.mode === 'album') {
      view.albumAnchor = U.startOfMonth(U.addMonthsISO(view.albumAnchor, back ? -1 : 1));
      render();
      return;
    }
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
    const iso = U.todayISO();
    if (view.mode === 'album') {
      view.albumAnchor = U.startOfMonth(iso);
      view.albumIso = iso;
    }
    if (view.mode === 'month') {
      view.monthAnchor = U.startOfMonth(iso);
      /* 월간은 아래 일간 패널까지 오늘로 맞춥니다 (날짜 글자를 누르면 오늘로) */
      view.dayIso = iso;
    }
    view.anchor = U.startOfWeek(iso, data.settings.weekStart);
    render();
  }

  function setMode(mode) {
    if (mode !== 'week' && mode !== 'month' && mode !== 'album') return;
    view.mode = mode;
    if (mode === 'month' && !view.dayIso) view.dayIso = U.todayISO();
    if (mode === 'month') {
      const today = U.todayISO();
      const weekEnd = U.addDaysISO(view.anchor, 6);
      const inWeek = view.anchor && today >= view.anchor && today <= weekEnd;
      view.monthAnchor = U.startOfMonth(inWeek ? today : (view.anchor || today));
    }
    if (mode === 'album') {
      const today = U.todayISO();
      const weekEnd = U.addDaysISO(view.anchor, 6);
      const inWeek = view.anchor && today >= view.anchor && today <= weekEnd;
      const base = inWeek ? today : (view.anchor || today);
      if (!view.albumAnchor) view.albumAnchor = U.startOfMonth(base);
      if (!view.albumIso) view.albumIso = today;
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
    toast(message, '취소', () => {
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
    toast(
      mode === 'series' ? '전체 루틴 옮겼어요' : '이 날만 옮겼어요',
      '취소',
      function () { S.undoRoutineMove(p.id, result); }
    );
  }

  /* ═══════════════ 루틴 삭제 질문 (이 날만 / 전체 루틴) ═══════════════ */

  function openDeletePrompt(id, occIso) {
    const t = S.findTask(id);
    if (!t || !t.routine) return;
    const occ = U.isISO(occIso) ? occIso : t.date;
    view.deletePrompt = { id: id, occIso: occ };
    // 키보드가 올라온 채로 질문이 뜨지 않게 먼저 접습니다.
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function') active.blur();
    el.deleteContext.textContent = formatDate(occ) + ' · ' + whoRoutineLabel(t) + ' · ' + routineText(t);
    el.deleteDesc.textContent = '이 날 회차만 지울지, 이 날부터 멈출지, 루틴 자체를 지울지 골라주세요';
    el.deleteOccurrenceSub.textContent = '이 날 회차만 빼고 ' + routineText(t) + ' 루틴은 그대로 둬요';
    el.deleteFromSub.textContent = formatDate(occ) + '부터 반복을 멈춰요 (지난 기록은 그대로)';
    el.deleteSeriesSub.textContent = routineText(t) + ' 루틴을 모두 지워요';
    showModal(el.deleteSheet, el.deleteBackdrop);
  }

  function closeDeletePrompt() {
    view.deletePrompt = null;
    hideModal(el.deleteSheet, el.deleteBackdrop);
  }

  function applyDeletePrompt(mode) {
    const p = view.deletePrompt;
    if (!p) return;
    view.deletePrompt = null;
    hideModal(el.deleteSheet, el.deleteBackdrop);
    if (view.sheetId === p.id) closeSheet(true);

    if (mode === 'occurrence') {
      const result = S.deleteRoutineOccurrence(p.id, p.occIso);
      if (result) {
        toast('이 날만 삭제!', '취소', function () {
          S.undoRoutineOccurrenceDelete(p.id, result);
        });
      }
      return;
    }

    if (mode === 'from') {
      const result = S.deleteRoutineFrom(p.id, p.occIso);
      if (result) {
        toast(result.all ? '전체 루틴 삭제!' : '이 날 이후 삭제!', '취소', function () {
          S.undoRoutineFromDelete(p.id, result);
        });
      }
      return;
    }

    const removed = S.deleteTask(p.id);
    if (removed) {
      toast('전체 루틴 삭제!', '취소', function () { S.restoreTask(removed); });
    }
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
    const usable = !!(el.week && el.viewTabs);
    if (!versionOk && !usable) { healShell(); return; }
    if (versionOk) { try { sessionStorage.removeItem('planner.shell-heal'); } catch (e) {} }
    bind();
    S.subscribe(render);
    S.init();
    try {
      const params = new URLSearchParams(location.search);
      // 앱 위젯은 ?view=month 로, 그 밖의 링크는 ?tab=month 로도 열 수 있습니다
      const q = params.get('view') || params.get('tab');
      if (q === 'month') view.mode = 'month';
      else if (q === 'album') view.mode = 'album';
      else if (q === 'week') view.mode = 'week';
      // 한 번 읽었으면 주소에서 지워, 새로 고쳐도 보던 화면 그대로 두게 합니다
      if (params.has('view') || params.has('tab')) {
        try {
          params.delete('view');
          params.delete('tab');
          const qs = params.toString();
          history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
        } catch (e) { /* 무시 */ }
      }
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
      openAddSheet: openAddSheet,
      saveNewSheet: saveNewSheet,
      setMode: setMode,
      // 안드로이드 위젯을 눌러 들어왔을 때 (MainActivity.openTab)
      openMonth: function () { setMode('month'); },
      openAlbum: function () { setMode('album'); },
      selectDay: selectDay,
      selectAlbumDay: selectAlbumDay,
      dayList: dayList,
      monthCells: monthCells,
      albumCells: function () { return monthCellsFor(view.albumAnchor, S.get().settings.weekStart); },
      pickPhoto: pickPhoto,
      cropState: crop,
      openJump: openJump,
      jumpToMonth: jumpToMonth,
      openViewer: openViewer,
      buildWidgetData: buildWidgetData,
      syncWidget: function () { return syncWidget(true); },
    };

    // 앱으로 돌아올 때(자정을 넘겼을 수 있음) 위젯을 한 번 더 맞춥니다.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') scheduleWidgetSync(300);
    });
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
    // 월간 칸 폭이 정해지는 순간(탭 전환·회전·폭 변경)마다 글자 수를 다시 맞춥니다.
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        if (view.mode === 'month') fitChipTexts(el.monthGrid);
      });
      ro.observe(el.monthGrid);
    }

    let fitTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(() => {
        if (view.mode === 'month') { fitChipTexts(el.monthGrid); alignDayMemos(); }
      }, 120);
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
