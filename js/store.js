/* 우리의 주간 — 데이터 계층
 * 로컬(localStorage) ↔ Firebase(Firestore) 두 가지 모드를 같은 API 로 씁니다.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'couple-planner.v1';
  const BANNER_KEY = 'couple-planner.banner-dismissed';
  const CLIENT_ID = Math.random().toString(36).slice(2);
  const SOMEDAY_KEYS = ['together', 'place', 'memo'];
  const WHO = ['kevin', 'heechan', 'both'];

  /* ── 날짜 유틸 ── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  }
  function todayISO() { return toISO(new Date()); }
  function addDaysISO(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  function diffDays(fromISO, toISOStr) {
    const a = parseISO(fromISO), b = parseISO(toISOStr);
    return Math.round((b - a) / 86400000);
  }
  function startOfWeek(iso, weekStart) {
    const d = parseISO(iso);
    const day = d.getDay(); // 0=일
    const offset = weekStart === 'sun' ? day : (day + 6) % 7;
    d.setDate(d.getDate() - offset);
    return toISO(d);
  }

  function uid(prefix) {
    return (prefix || 't') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  /* ── 기본값 / 정규화 ── */
  const DEFAULT_SETTINGS = {
    title: '우리의 주간',
    weekStart: 'mon',
    hideDone: false,
    dday: { label: '', date: '' },
  };

  function normalize(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const settings = Object.assign({}, DEFAULT_SETTINGS, data.settings || {});
    settings.dday = Object.assign({ label: '', date: '' }, (data.settings && data.settings.dday) || {});
    if (settings.weekStart !== 'sun') settings.weekStart = 'mon';
    settings.hideDone = !!settings.hideDone;
    if (!data.settings || !data.settings.title) settings.title = DEFAULT_SETTINGS.title;

    const list = Array.isArray(data.tasks) ? data.tasks : [];
    const tasks = list.filter(t => t && typeof t === 'object' && t.id).map(t => ({
      id: String(t.id),
      title: String(t.title == null ? '' : t.title).slice(0, 300),
      time: typeof t.time === 'string' ? t.time.slice(0, 16) : '',
      who: WHO.indexOf(t.who) >= 0 ? t.who : 'both',
      memo: typeof t.memo === 'string' ? t.memo.slice(0, 4000) : '',
      checklist: Array.isArray(t.checklist)
        ? t.checklist.filter(c => c && typeof c === 'object').map(c => ({
            id: String(c.id || uid('c')),
            text: String(c.text == null ? '' : c.text).slice(0, 200),
            done: !!c.done,
          }))
        : [],
      done: !!t.done,
      date: /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : null,
      someday: SOMEDAY_KEYS.indexOf(t.someday) >= 0 ? t.someday : null,
      order: typeof t.order === 'number' && isFinite(t.order) ? t.order : 0,
      createdAt: t.createdAt || new Date().toISOString(),
      updatedAt: t.updatedAt || t.createdAt || new Date().toISOString(),
    }));

    return { version: 1, settings: settings, tasks: tasks };
  }

  /* ── 샘플 데이터 (이번 주 기준으로 생성) ── */
  function buildSample() {
    const today = todayISO();
    const weekStart = startOfWeek(today, 'mon');
    const mon = weekStart;
    const todayIdx = Math.max(0, Math.min(6, diffDays(weekStart, today)));
    const d = n => addDaysISO(mon, n);
    const now = new Date().toISOString();
    let seq = 0;
    function task(o) {
      seq += 1;
      return Object.assign({
        id: uid('t'), title: '', time: '', who: 'both', memo: '', checklist: [],
        done: false, date: null, someday: null, order: seq, createdAt: now, updatedAt: now,
      }, o);
    }

    // 이번 주가 지나가도 샘플이 "살아 있게" 보이도록, 오늘 기준 상대 위치로 배치
    const rel = n => {
      let idx = todayIdx + n;
      if (idx < 0) idx = 0;
      if (idx > 6) idx = 6;
      return d(idx);
    };

    return normalize({
      settings: {
        title: '우리의 주간',
        weekStart: 'mon',
        hideDone: false,
        dday: { label: '우리 여행', date: addDaysISO(today, 21) },
      },
      tasks: [
        task({ title: '아침에 같이 산책', who: 'both', time: '08:00', done: true, date: rel(-1) }),
        task({ title: '저녁 김치찌개 끓이기', who: 'heechan', time: '19:00', date: rel(0) }),
        task({ title: '헬스장 40분', who: 'kevin', time: '21:00', date: rel(0) }),
        task({ title: '퇴근하고 카페 데이트', who: 'both', time: '20:00', memo: '집 근처 조용한 곳으로', date: rel(1) }),
        task({ title: '포켓몬 카드 정리', who: 'kevin', date: rel(1), checklist: [
          { id: uid('c'), text: '싱글카드 분류', done: true },
          { id: uid('c'), text: '번개장터에 올릴 것 골라두기', done: false },
        ] }),
        task({ title: '넷플릭스 볼 거 고르기', who: 'both', done: true, date: rel(-1) }),
        task({ title: '친구들 모임', who: 'kevin', time: '21:00', date: rel(2) }),
        task({ title: '주말 데이트 — 전시 보기', who: 'both', time: '14:00', memo: '표 예매해두기', date: rel(3), checklist: [
          { id: uid('c'), text: '예매하기', done: true },
          { id: uid('c'), text: '가는 길 확인', done: false },
        ] }),
        task({ title: '집 청소', who: 'both', date: rel(4) }),
        task({ title: '제주도 여행 계획 짜기', who: 'both', someday: 'together' }),
        task({ title: '커플 요리 클래스 알아보기', who: 'heechan', someday: 'together' }),
        task({ title: '성수동 카페 투어', who: 'both', someday: 'place' }),
        task({ title: '남산 야경 보러 가기', who: 'both', someday: 'place' }),
        task({ title: '희찬 생일 선물 아이디어', who: 'kevin', someday: 'memo' }),
        task({ title: '집들이 메뉴 후보', who: 'both', someday: 'memo' }),
      ],
    });
  }

  /* ── 상태 ── */
  const state = {
    data: null,
    mode: 'local',        // 'local' | 'firebase'
    status: 'local',      // 'local' | 'connecting' | 'live' | 'error'
    auth: { ready: true, user: null, allowed: null, error: null },
    error: null,
    bannerDismissed: false,
  };

  let listeners = [];
  let bc = null;
  let fb = null;          // firebase handles
  let writeTimer = null;
  let emiting = false;

  function emit() {
    if (emiting) return;
    emiting = true;
    const snapshot = get();
    listeners.slice().forEach(fn => { try { fn(snapshot, state); } catch (e) { console.error(e); } });
    emiting = false;
  }

  function get() { return state.data; }

  function subscribe(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(f => f !== fn); };
  }

  /* ── 로컬 저장 ── */
  function readLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tasks)) return normalize(parsed);
    } catch (e) { console.warn('localStorage 읽기 실패', e); }
    return null;
  }

  function writeLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
      if (bc) bc.postMessage({ type: 'sync', from: CLIENT_ID, data: state.data });
    } catch (e) { console.warn('localStorage 쓰기 실패', e); }
  }

  function persist() {
    if (state.mode === 'firebase' && fb && fb.docRef && state.auth.allowed) {
      clearTimeout(writeTimer);
      writeTimer = setTimeout(pushRemote, 260);
    } else {
      writeLocal();
    }
  }

  function touch() { emit(); persist(); }

  /* ── Firebase ── */
  async function pushRemote() {
    if (!fb || !fb.docRef) return;
    try {
      await fb.setDoc(fb.docRef, {
        tasks: state.data.tasks,
        settings: state.data.settings,
        updatedAt: fb.serverTimestamp(),
        updatedBy: (state.auth.user && state.auth.user.uid) || null,
      }, { merge: true });
    } catch (e) {
      console.warn('동기화 실패', e);
      state.status = 'error';
      state.error = String(e && e.message || e);
      emit();
    }
  }

  async function initFirebase(cfg) {
    state.mode = 'firebase';
    state.status = 'connecting';
    emit();
    try {
      const v = '10.12.2';
      const base = 'https://www.gstatic.com/firebasejs/' + v + '/';
      const [appMod, authMod, fsMod] = await Promise.all([
        import(base + 'firebase-app.js'),
        import(base + 'firebase-auth.js'),
        import(base + 'firebase-firestore.js'),
      ]);
      const app = appMod.initializeApp(cfg);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      const provider = new authMod.GoogleAuthProvider();
      try { await authMod.setPersistence(auth, authMod.browserLocalPersistence); } catch (e) { /* 무시 */ }

      fb = {
        app: app, auth: auth, db: db, provider: provider,
        docRef: fsMod.doc(db, 'planners', cfg.roomId || 'our-week'),
        setDoc: fsMod.setDoc,
        onSnapshot: fsMod.onSnapshot,
        serverTimestamp: fsMod.serverTimestamp,
        onAuthStateChanged: authMod.onAuthStateChanged,
        signInWithPopup: authMod.signInWithPopup,
        signOut: authMod.signOut,
        allowedEmails: (cfg.allowedEmails || []).map(e => String(e).trim().toLowerCase()).filter(Boolean),
        unsubDoc: null,
      };

      fb.onAuthStateChanged(auth, user => {
        if (!user) {
          state.auth = { ready: true, user: null, allowed: null, error: null };
          state.status = 'connecting';
          if (fb.unsubDoc) { fb.unsubDoc(); fb.unsubDoc = null; }
          emit();
          return;
        }
        const email = String(user.email || '').toLowerCase();
        const allowed = fb.allowedEmails.length === 0 ? true : fb.allowedEmails.indexOf(email) >= 0;
        state.auth = {
          ready: true,
          user: { uid: user.uid, email: email, name: user.displayName || email, photo: user.photoURL || '' },
          allowed: allowed,
          error: allowed ? null : '허용되지 않은 계정이에요.',
        };
        emit();
        if (!allowed) {
          if (fb.unsubDoc) { fb.unsubDoc(); fb.unsubDoc = null; }
          state.status = 'error';
          emit();
          return;
        }
        startSync();
      });
    } catch (e) {
      console.warn('Firebase 초기화 실패 — 로컬 모드로 동작합니다', e);
      state.mode = 'local';
      state.status = 'error';
      state.error = 'Firebase 연결에 실패해서 이 기기 저장 모드로 동작 중이에요.';
      state.auth = { ready: true, user: null, allowed: null, error: null };
      if (!state.data) state.data = readLocal() || buildSample();
      emit();
    }
  }

  function startSync() {
    if (!fb || fb.unsubDoc) return;
    state.status = 'connecting';
    emit();
    fb.unsubDoc = fb.onSnapshot(fb.docRef, snap => {
      if (snap.metadata && snap.metadata.hasPendingWrites) return;
      if (snap.exists()) {
        const remote = normalize(snap.data());
        state.data = remote;
        state.status = 'live';
        state.error = null;
        emit();
      } else {
        state.status = 'live';
        emit();
        pushRemote();
      }
    }, err => {
      console.warn('실시간 동기화 오류', err);
      state.status = 'error';
      state.error = String(err && err.message || err);
      emit();
    });
  }

  async function signIn() {
    if (!fb) return;
    state.auth.error = null;
    try {
      await fb.signInWithPopup(fb.auth, fb.provider);
    } catch (e) {
      const code = String(e && e.code || '');
      if (code.indexOf('popup-closed') >= 0 || code.indexOf('cancelled') >= 0) {
        state.auth.error = '로그인이 취소됐어요.';
      } else if (code.indexOf('popup-blocked') >= 0 || code.indexOf('operation-not-supported') >= 0) {
        state.auth.error = '팝업이 막혔어요. 브라우저에서 팝업을 허용한 뒤 다시 시도해 주세요.';
      } else if (code.indexOf('unauthorized-domain') >= 0) {
        state.auth.error = '이 도메인이 Firebase에 등록되어 있지 않아요. (Authentication > Settings > 승인된 도메인)';
      } else {
        state.auth.error = '로그인에 실패했어요: ' + (e && e.message ? e.message : code);
      }
      emit();
    }
  }

  async function signOutUser() {
    if (!fb) return;
    try { await fb.signOut(fb.auth); } catch (e) { console.warn(e); }
    if (fb.unsubDoc) { fb.unsubDoc(); fb.unsubDoc = null; }
    state.auth = { ready: true, user: null, allowed: null, error: null };
    state.status = 'connecting';
    if (state.mode === 'local') { /* noop */ }
    emit();
  }

  /* ── 컨테이너/정렬 ── */
  function containerKey(t) {
    if (t.date) return 'day:' + t.date;
    if (SOMEDAY_KEYS.indexOf(t.someday) >= 0) return 'someday:' + t.someday;
    return 'someday:together';
  }

  function listFor(key) {
    return state.data.tasks
      .filter(t => containerKey(t) === key)
      .sort((a, b) => (a.order - b.order) || String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  function nextOrder(key) {
    const list = listFor(key);
    if (!list.length) return 1;
    return list[list.length - 1].order + 1;
  }

  /* ── 변경 API ── */
  function addTask(partial) {
    const now = new Date().toISOString();
    const t = {
      id: uid('t'),
      title: '',
      time: '',
      who: 'both',
      memo: '',
      checklist: [],
      done: false,
      date: null,
      someday: null,
      order: 0,
      createdAt: now,
      updatedAt: now,
    };
    Object.assign(t, partial || {});
    t.title = String(t.title || '').trim();
    if (!t.title) return null;
    if (t.date) t.someday = null;
    else if (!t.someday) t.someday = 'together';
    const key = containerKey(t);
    t.order = typeof partial.order === 'number' ? partial.order : nextOrder(key);
    state.data.tasks.push(t);
    touch();
    return t;
  }

  function findTask(id) {
    return state.data.tasks.filter(t => t.id === id)[0] || null;
  }

  function updateTask(id, patch) {
    const t = findTask(id);
    if (!t) return null;
    Object.keys(patch || {}).forEach(k => {
      if (k === 'title') t.title = String(patch.title || '').slice(0, 300);
      else if (k === 'checklist') t.checklist = (patch.checklist || []).map(c => ({
        id: c.id || uid('c'), text: String(c.text || '').slice(0, 200), done: !!c.done,
      }));
      else if (k === 'who') { if (WHO.indexOf(patch.who) >= 0) t.who = patch.who; }
      else if (k === 'done') t.done = !!patch.done;
      else if (k === 'date' || k === 'someday' || k === 'time' || k === 'memo') t[k] = patch[k];
    });
    t.updatedAt = new Date().toISOString();
    touch();
    return t;
  }

  function toggleTask(id) {
    const t = findTask(id);
    if (!t) return;
    t.done = !t.done;
    t.updatedAt = new Date().toISOString();
    touch();
  }

  function deleteTask(id) {
    const idx = state.data.tasks.findIndex(t => t.id === id);
    if (idx < 0) return null;
    const removed = state.data.tasks[idx];
    state.data.tasks.splice(idx, 1);
    touch();
    return removed;
  }

  function restoreTask(task) {
    if (!task) return;
    state.data.tasks.push(task);
    touch();
  }

  /**
   * 다른 날/언젠가로 옮깁니다.
   * target: { date: 'YYYY-MM-DD' } 또는 { someday: 'together'|'place'|'memo' }
   * beforeId: 그 칸에서 이 할 일 앞에 놓기 (없으면 맨 뒤)
   */
  function moveTask(id, target, beforeId) {
    const t = findTask(id);
    if (!t) return null;
    const targetKey = target.date ? 'day:' + target.date : 'someday:' + (target.someday || 'together');

    const others = listFor(targetKey).filter(x => x.id !== id);
    let order;
    const at = beforeId ? others.findIndex(x => x.id === beforeId) : -1;
    if (at > 0) {
      order = (others[at - 1].order + others[at].order) / 2;
    } else if (at === 0) {
      order = others[0].order - 1;
    } else {
      order = others.length ? others[others.length - 1].order + 1 : 1;
    }

    if (target.date) { t.date = target.date; t.someday = null; }
    else { t.date = null; t.someday = target.someday || 'together'; }
    t.order = order;
    t.updatedAt = new Date().toISOString();
    touch();
    return t;
  }

  function updateSettings(patch) {
    const next = Object.assign({}, patch || {});
    delete next.dday;
    Object.assign(state.data.settings, next);
    if (patch && patch.dday) {
      state.data.settings.dday = Object.assign({}, state.data.settings.dday, patch.dday);
    }
    state.data = normalize(state.data);
    touch();
  }

  function replaceAll(data) {
    state.data = normalize(data);
    touch();
  }

  function resetSample() { replaceAll(buildSample()); }
  function clearAll() {
    const s = state.data.settings;
    replaceAll({ settings: s, tasks: [] });
  }

  function dismissBanner() {
    state.bannerDismissed = true;
    try { localStorage.setItem(BANNER_KEY, '1'); } catch (e) {}
    emit();
  }

  /* ── 초기화 ── */
  function init() {
    try { state.bannerDismissed = localStorage.getItem(BANNER_KEY) === '1'; } catch (e) {}

    try {
      if ('BroadcastChannel' in window) {
        bc = new BroadcastChannel('couple-planner');
        bc.onmessage = ev => {
          const msg = ev.data || {};
          if (msg.type === 'sync' && msg.from !== CLIENT_ID && msg.data) {
            state.data = normalize(msg.data);
            emit();
          }
        };
      }
    } catch (e) { /* 무시 */ }

    state.data = readLocal();
    if (!state.data) {
      state.data = buildSample();
      writeLocal();
    }

    const cfg = window.PLANNER_FIREBASE_CONFIG || {};
    const configured = !!(cfg.apiKey && cfg.projectId && cfg.appId);
    if (configured) {
      initFirebase(cfg);
    } else {
      state.mode = 'local';
      state.status = 'local';
      emit();
    }
    return state;
  }

  window.PlannerStore = {
    init: init,
    subscribe: subscribe,
    get: get,
    state: state,
    addTask: addTask,
    updateTask: updateTask,
    toggleTask: toggleTask,
    deleteTask: deleteTask,
    restoreTask: restoreTask,
    moveTask: moveTask,
    updateSettings: updateSettings,
    replaceAll: replaceAll,
    resetSample: resetSample,
    clearAll: clearAll,
    dismissBanner: dismissBanner,
    signIn: signIn,
    signOut: signOutUser,
    findTask: findTask,
    listFor: listFor,
    containerKey: containerKey,
    buildSample: buildSample,
    util: {
      todayISO: todayISO,
      toISO: toISO,
      parseISO: parseISO,
      addDaysISO: addDaysISO,
      diffDays: diffDays,
      startOfWeek: startOfWeek,
      uid: uid,
    },
    SOMEDAY_KEYS: SOMEDAY_KEYS,
  };
})();
