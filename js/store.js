/* 우리의 주간 — 데이터 계층
 * 로컬(localStorage) ↔ Firebase(Firestore) 두 가지 모드를 같은 API 로 씁니다.
 *
 * 루틴(반복) 모델
 *   t.date               : 루틴의 시작일(기준일)
 *   t.routine            : null | 'weekly' | 'monthly'
 *   t.completedDates[]   : 루틴이 실제로 완료된 날짜들 (그 날짜의 회차만 완료)
 *   일반 할 일은 기존처럼 t.done 하나로 완료를 표시합니다.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'couple-planner.v1';
  const PHOTOS_KEY = 'couple-planner.photos.v1';
  const BANNER_KEY = 'couple-planner.banner-dismissed';
  const CLIENT_ID = Math.random().toString(36).slice(2);
  const SOMEDAY_KEYS = ['memo'];
  // 화면에는 '병천'으로 보이지만 저장 id 는 예전 그대로 kevin 을 씁니다.
  // (예전 버전 앱이 열려 있는 기기에서 저장해도 담당이 '같이'로 덮이지 않게)
  const WHO = ['kevin', 'heechan', 'both'];
  const WHO_ALIAS = { byeongcheon: 'kevin' };
  const ROUTINE_TYPES = ['weekly', 'monthly'];

  /* 안드로이드 앱(WebView 껍데기) 안에서 열렸는지 — 앱이 넣어 주는 다리(OurweekBridge)로 압니다.
   * WebView 안에서는 팝업 로그인(window.open + window.opener)이 이어지지 않아
   * 로그인 창이 빈 채로 뜨거나 아무 일도 일어나지 않습니다.
   * 그래서 앱에서는 페이지 전체가 구글로 갔다가 돌아오는 signInWithRedirect 를 씁니다. */
  function inAndroidApp() {
    try { return !!window.OurweekBridge; } catch (e) { return false; }
  }

  /* ── 날짜 유틸 ── */
  function pad(n) { return String(n).padStart(2, '0'); }
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  }
  function isISO(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function todayISO() { return toISO(new Date()); }
  function addDaysISO(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  function addMonthsISO(iso, n) {
    const d = parseISO(iso);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, dim));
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
  function startOfMonth(iso) {
    const d = parseISO(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01';
  }
  function dayOfMonth(iso) { return Number(String(iso).slice(8, 10)); }
  function daysInMonth(iso) {
    const d = parseISO(iso);
    return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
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

  function normalizeWho(who) {
    if (WHO_ALIAS[who]) who = WHO_ALIAS[who];
    return WHO.indexOf(who) >= 0 ? who : 'both';
  }

  function normalize(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const settings = Object.assign({}, DEFAULT_SETTINGS, data.settings || {});
    settings.dday = Object.assign({ label: '', date: '' }, (data.settings && data.settings.dday) || {});
    if (settings.weekStart !== 'sun') settings.weekStart = 'mon';
    settings.hideDone = !!settings.hideDone;
    if (!data.settings || !data.settings.title) settings.title = DEFAULT_SETTINGS.title;

    const list = Array.isArray(data.tasks) ? data.tasks : [];
    const tasks = list.filter(t => t && typeof t === 'object' && t.id).map(t => {
      const date = isISO(t.date) ? t.date : null;
      let routine = ROUTINE_TYPES.indexOf(t.routine) >= 0 ? t.routine : null;
      if (!date) routine = null;   // 루틴은 기준일이 있어야 성립
      return {
        id: String(t.id),
        title: String(t.title == null ? '' : t.title).slice(0, 300),
        time: typeof t.time === 'string' ? t.time.slice(0, 16) : '',
        who: normalizeWho(t.who),
        memo: typeof t.memo === 'string' ? t.memo.slice(0, 4000) : '',
        checklist: Array.isArray(t.checklist)
          ? t.checklist.filter(c => c && typeof c === 'object').map(c => ({
              id: String(c.id || uid('c')),
              text: String(c.text == null ? '' : c.text).slice(0, 200),
              done: !!c.done,
            }))
          : [],
        done: routine ? false : !!t.done,
        date: date,
        // 이전 버전의 3칸(같이 할 일/가고 싶은 곳/메모)은 하나의 메모로 합칩니다.
        someday: !date && (t.someday || t.somedayKey) ? 'memo' : null,
        routine: routine,
        completedDates: routine
          ? (Array.isArray(t.completedDates) ? t.completedDates.filter(isISO) : [])
          : [],
        // 이 날만 예외로 옮긴 회차는 여기에 담아 건너뜁니다.
        excludedDates: routine
          ? Array.from(new Set(Array.isArray(t.excludedDates) ? t.excludedDates.filter(isISO) : [])).sort()
          : [],
        // '이 날 이후 루틴 삭제' 로 정한 마지막 회차 (이 날까지만 반복)
        untilDate: routine && isISO(t.untilDate) ? t.untilDate : null,
        order: typeof t.order === 'number' && isFinite(t.order) ? t.order : 0,
        createdAt: t.createdAt || new Date().toISOString(),
        updatedAt: t.updatedAt || t.createdAt || new Date().toISOString(),
      };
    });

    return { version: 2, settings: settings, tasks: tasks };
  }

  /* ── 루틴 계산 ── */

  /** 이 루틴이 iso 날짜에 나타나는가? */
  function occursOn(t, iso) {
    if (!t || !t.routine || !t.date || !isISO(iso)) return false;
    if (iso < t.date) return false;
    if (t.untilDate && isISO(t.untilDate) && iso > t.untilDate) return false;
    if ((t.excludedDates || []).indexOf(iso) >= 0) return false;
    if (t.routine === 'weekly') {
      return parseISO(t.date).getDay() === parseISO(iso).getDay();
    }
    // 매달: 기준일과 같은 날. 그 달에 없는 날(29·30·31)은 그 달 마지막 날에.
    const anchorDay = dayOfMonth(t.date);
    return dayOfMonth(iso) === Math.min(anchorDay, daysInMonth(iso));
  }

  /** '19:00' / '9:00' / '19:00~20:00' → 분 단위 숫자 (없으면 null) */
  function timeMinutes(t) {
    const m = String((t && t.time) || '').match(/(\d{1,2})\s*[:.．]\s*(\d{2})/);
    if (!m) return null;
    const h = Math.min(23, Number(m[1]));
    const mi = Math.min(59, Number(m[2]));
    return h * 60 + mi;
  }

  /* 정렬 규칙: 시간이 있는 일정은 빠른 시각 순으로 위에, 시간이 없는 일정은 뒤에.
   * 같은 조건이면 손으로 정한 순서(order) → 만든 순서. */
  function sortTasks(list) {
    return list.slice().sort((a, b) => {
      const at = timeMinutes(a);
      const bt = timeMinutes(b);
      if (at != null && bt == null) return -1;
      if (at == null && bt != null) return 1;
      if (at != null && bt != null && at !== bt) return at - bt;
      return (a.order - b.order) || String(a.createdAt).localeCompare(String(b.createdAt));
    });
  }

  function isDoneOn(t, iso) {
    if (!t) return false;
    if (t.routine) return (t.completedDates || []).indexOf(iso) >= 0;
    return !!t.done;
  }

  /* ── 대한민국 공휴일 (2025~2028) ──
   * 음력 설날·추석·부처님오신날과 대체공휴일, 임시공휴일, 선거일까지 포함합니다.
   * 2026년부터 노동절(5/1)과 제헌절(7/17)이 공휴일로 지정된 것도 반영했습니다.
   * (공휴일에 관한 법률 · 관공서의 공휴일에 관한 규정 기준, 달력에 빨간 날로 표시) */
  const HOLIDAYS = {
    '2025-01-01': '신정',
    '2025-01-27': '임시공휴일',
    '2025-01-28': '설날 연휴',
    '2025-01-29': '설날',
    '2025-01-30': '설날 연휴',
    '2025-03-01': '삼일절',
    '2025-03-03': '삼일절 대체',
    '2025-05-05': '부처님오신날·어린이날',
    '2025-05-06': '부처님오신날 대체·어린이날 대체',
    '2025-06-03': '대통령 선거일',
    '2025-06-06': '현충일',
    '2025-08-15': '광복절',
    '2025-10-03': '개천절',
    '2025-10-05': '추석 연휴',
    '2025-10-06': '추석',
    '2025-10-07': '추석 연휴',
    '2025-10-08': '추석 대체',
    '2025-10-09': '한글날',
    '2025-12-25': '성탄절',
    '2026-01-01': '신정',
    '2026-02-16': '설날 연휴',
    '2026-02-17': '설날',
    '2026-02-18': '설날 연휴',
    '2026-03-01': '삼일절',
    '2026-03-02': '삼일절 대체',
    '2026-05-01': '노동절',
    '2026-05-05': '어린이날',
    '2026-05-24': '부처님오신날',
    '2026-05-25': '부처님오신날 대체',
    '2026-06-03': '지방선거일',
    '2026-06-06': '현충일',
    '2026-07-17': '제헌절',
    '2026-08-15': '광복절',
    '2026-08-17': '광복절 대체',
    '2026-09-24': '추석 연휴',
    '2026-09-25': '추석',
    '2026-09-26': '추석 연휴',
    '2026-10-03': '개천절',
    '2026-10-05': '개천절 대체',
    '2026-10-09': '한글날',
    '2026-12-25': '성탄절',
    '2027-01-01': '신정',
    '2027-02-06': '설날 연휴',
    '2027-02-07': '설날',
    '2027-02-08': '설날 연휴',
    '2027-02-09': '설날 대체',
    '2027-03-01': '삼일절',
    '2027-05-01': '노동절',
    '2027-05-03': '노동절 대체',
    '2027-05-05': '어린이날',
    '2027-05-13': '부처님오신날',
    '2027-06-06': '현충일',
    '2027-07-17': '제헌절',
    '2027-07-19': '제헌절 대체',
    '2027-08-15': '광복절',
    '2027-08-16': '광복절 대체',
    '2027-09-14': '추석 연휴',
    '2027-09-15': '추석',
    '2027-09-16': '추석 연휴',
    '2027-10-03': '개천절',
    '2027-10-04': '개천절 대체',
    '2027-10-09': '한글날',
    '2027-10-11': '한글날 대체',
    '2027-12-25': '성탄절',
    '2027-12-27': '성탄절 대체',
    '2028-01-01': '신정',
    '2028-01-26': '설날 연휴',
    '2028-01-27': '설날',
    '2028-01-28': '설날 연휴',
    '2028-03-01': '삼일절',
    '2028-04-12': '국회의원 선거일',
    '2028-05-01': '노동절',
    '2028-05-02': '부처님오신날',
    '2028-05-05': '어린이날',
    '2028-06-06': '현충일',
    '2028-07-17': '제헌절',
    '2028-08-15': '광복절',
    '2028-10-02': '추석 연휴',
    '2028-10-03': '개천절·추석',
    '2028-10-04': '추석 연휴',
    '2028-10-05': '추석 대체',
    '2028-10-09': '한글날',
    '2028-12-25': '성탄절',
  };

  function holidayFor(iso) {
    return HOLIDAYS[String(iso || '')] || '';
  }

  function isHoliday(iso) { return !!holidayFor(iso); }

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
        done: false, date: null, someday: null, routine: null, completedDates: [], excludedDates: [], order: seq,
        createdAt: now, updatedAt: now,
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
        // 일반 일정
        task({ title: '아침에 같이 산책', who: 'both', time: '08:00', done: true, date: rel(-1) }),
        task({ title: '저녁 김치찌개 끓이기', who: 'heechan', time: '19:00', date: rel(0) }),
        task({ title: '헬스장 40분', who: 'kevin', time: '21:00', date: rel(0) }),
        task({ title: '퇴근하고 카페 데이트', who: 'both', time: '20:00', memo: '집 근처 조용한 곳으로', date: rel(1) }),
        task({ title: '포켓몬 카드 정리', who: 'kevin', date: rel(1) }),
        task({ title: '넷플릭스 볼 거 고르기', who: 'both', done: true, date: rel(-1) }),
        task({ title: '친구들 모임', who: 'kevin', time: '21:00', date: rel(2) }),
        task({ title: '주말 데이트 — 전시 보기', who: 'both', time: '14:00', memo: '표 예매해두기', date: rel(3) }),

        // 루틴 (매주 / 매달) — 6가지 색을 한 화면에서 볼 수 있게
        task({ title: '헬스장 가기', who: 'kevin', time: '07:00', date: rel(-1), routine: 'weekly',
               completedDates: [rel(-1)] }),
        task({ title: '요가 · 스트레칭', who: 'heechan', time: '19:30', date: rel(-2), routine: 'weekly' }),
        task({ title: '집 청소', who: 'both', time: '10:00', date: d(0).slice(0, 8) + '01', routine: 'monthly' }),
        task({ title: '주간 회고 쓰기', who: 'heechan', date: rel(-1), routine: 'weekly',
               completedDates: [rel(-1)] }),
      ],
    });
  }

  /* ── 상태 ── */
  const state = {
    data: null,
    photos: {},           // 'YYYY-MM-DD' → { imageDataUrl, caption, updatedAt }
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
  /* Firestore 첫 스냅샷을 받기 전에는 절대 원격을 덮어쓰지 않습니다 (샘플 데이터로 DB 가 날아가는 사고 방지) */
  let remoteLoaded = false;
  /* 마지막으로 서버에서 확인한 일정 수 — 이 기기가 비어 있을 때 원격을 지우지 않기 위한 비교용 */
  let lastRemoteTasks = 0;
  /* 손으로 고친 저장인지 (일부러 다 지운 경우는 원격에 반영해야 하므로 구분합니다) */
  let userEdited = false;
  /* 이 기기에 남겨 두는 마지막 정상 사본 (원격이 비어 버렸을 때 복구 근거) */
  const BACKUP_KEY = 'couple-planner.backup.v1';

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

  /* ── 사진 (하루 여러 장) ──
   * Firestore: planners/{roomId}/photos/{photoId}
   *   메인 문서(planners/{roomId})에 사진을 몰아넣으면 1MB 제한에 걸리므로 사진마다 문서를 나눕니다.
   *   photoId 는 'YYYY-MM-DD-<무작위>' 라서, 문서 id 범위로 한 달치만 읽는 조회가 그대로 됩니다.
   *   (예전 v27 이하의 '하루 한 장' 문서는 id 가 날짜뿐입니다 — 그 문서를 첫 번째 사진으로 읽습니다.)
   * 로컬 모드: couple-planner.photos.v1 (같은 모양의 객체 하나)
   *   예전 모양({ 'YYYY-MM-DD': { imageDataUrl, caption } })도 그대로 읽습니다.
   */
  function newPhotoId(iso) {
    return String(iso).slice(0, 10) + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function normalizePhoto(raw, id, fallbackIso) {
    if (!raw || typeof raw !== 'object') return null;
    const image = typeof raw.imageDataUrl === 'string' ? raw.imageDataUrl : '';
    if (!image) return null;
    const iso = isISO(raw.iso) ? raw.iso : (isISO(fallbackIso) ? fallbackIso : (isISO(id) ? id : ''));
    if (!iso) return null;
    return {
      id: String(raw.id || id || iso),
      iso: iso,
      imageDataUrl: image,
      caption: String(raw.caption == null ? '' : raw.caption).slice(0, 80),
      createdAt: raw.createdAt || raw.updatedAt || '',
      updatedAt: raw.updatedAt || raw.createdAt || '',
      // 대표 사진 표시: 고른 시각(ms). 그날 사진 중 이 값이 가장 큰 사진이 달력 칸 썸네일이 됩니다.
      // 0/없음 = 한 번도 대표로 고르지 않음 → 그날 첫 사진이 대표.
      coverAt: Math.max(0, Number(raw.coverAt) || 0),
      // 꾹 눌러 옮긴 순서(작을수록 앞). null/없음 = 아직 순서를 정하지 않은 사진 (예전 사진·다른 기기에서 담은 사진).
      order: photoOrderValue(raw.order),
    };
  }

  /** 사진의 정한 순서 값 — 없거나 숫자가 아니면 null. */
  function photoOrderValue(raw) {
    if (raw == null || raw === '') return null;
    const n = Number(raw);
    return isFinite(n) ? n : null;
  }

  function orderOf(photo) {
    return photoOrderValue(photo && photo.order);
  }

  /**
   * 그날 사진의 순서: 꾹 눌러 정한 순서(order) 오름차순 → 정한 적 없는 사진은
   * 예전(날짜 하나 = 사진 하나) 사진이 먼저, 그다음 담은 순서(createdAt).
   */
  function comparePhotos(a, b) {
    const oa = orderOf(a), ob = orderOf(b);
    if (oa !== null && ob !== null) {
      if (oa !== ob) return oa - ob;
    } else if (oa !== null) {
      return -1;                     // 순서를 정해 둔 사진이 앞으로
    } else if (ob !== null) {
      return 1;
    }
    const legacyA = a.id === a.iso ? 0 : 1;
    const legacyB = b.id === b.iso ? 0 : 1;
    if (legacyA !== legacyB) return legacyA - legacyB;
    const ca = a.createdAt || '', cb = b.createdAt || '';
    if (ca !== cb) return ca < cb ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  /** 로컬에 저장된 photos 값을 id → 사진 으로 풀어냅니다 (예전 모양 호환). */
  function normalizePhotoMap(parsed) {
    const out = {};
    Object.keys(parsed || {}).forEach(key => {
      const p = normalizePhoto(parsed[key], key, isISO(key) ? key : '');
      if (p) out[p.id] = p;
    });
    return out;
  }

  function readPhotosLocal() {
    try {
      const raw = localStorage.getItem(PHOTOS_KEY);
      if (!raw) return {};
      return normalizePhotoMap(JSON.parse(raw));
    } catch (e) {
      console.warn('사진 읽기 실패', e);
      return {};
    }
  }

  function writePhotosLocal() {
    try {
      localStorage.setItem(PHOTOS_KEY, JSON.stringify(state.photos));
      if (bc) bc.postMessage({ type: 'photos', from: CLIENT_ID, photos: state.photos });
    } catch (e) {
      console.warn('사진 저장 실패 (기기 저장 공간이 부족할 수 있어요)', e);
      state.error = '사진을 이 기기에 저장하지 못했어요. 공간을 비운 뒤 다시 시도해 주세요.';
      emit();
    }
  }

  /** 그 날짜의 사진 전부 (예전 한 장 사진이 먼저, 그다음 담은 순서). */
  function photosFor(iso) {
    if (!isISO(iso)) return [];
    return Object.keys(state.photos)
      .map(function (id) { return state.photos[id]; })
      .filter(function (p) { return p && p.iso === iso; })
      .sort(comparePhotos);
  }

  /** 그날 사진 중 '대표로 설정'한 사진 (coverAt 이 가장 큰 것). 없으면 첫 사진. */
  function coverIn(list) {
    let best = null;
    (list || []).forEach(function (p) {
      const at = Math.max(0, Number(p && p.coverAt) || 0);
      if (!at) return;
      if (!best || at > Math.max(0, Number(best.coverAt) || 0)) best = p;
    });
    return best;
  }

  /** 그 날짜의 대표 사진 (달력 칸 썸네일이 쓰는 한 장). */
  function photoFor(iso) {
    const list = photosFor(iso);
    if (!list.length) return null;
    return coverIn(list) || list[0];
  }

  /** 이 사진이 그날의 대표 사진인가. */
  function isCover(id) {
    const photo = state.photos[id];
    if (!photo) return false;
    const cover = photoFor(photo.iso);
    return !!cover && cover.id === photo.id;
  }

  /**
   * 사진 한 장을 그날의 대표 사진으로 지정합니다.
   * 사진 문서에 coverAt(고른 시각)만 적어 두고, 읽을 때 가장 큰 값을 고릅니다.
   * (다른 사진을 건드리지 않아 두 기기에서 동시에 바꿔도 마지막에 고른 쪽이 이깁니다.
   *  Firestore 규칙은 사진 문서 쓰기를 그대로 허용하므로 규칙 변경이 필요 없습니다.)
   */
  function setCoverPhoto(id) {
    const prev = state.photos[id];
    if (!prev) return null;
    const top = photosFor(prev.iso).reduce(function (m, p) {
      return Math.max(m, Number(p && p.coverAt) || 0);
    }, 0);
    const at = Math.max(Date.now(), top + 1);   // 같은 ms 에 두 번 눌러도 순서가 남게
    const next = Object.assign({}, prev, { coverAt: at, updatedAt: new Date().toISOString() });
    state.photos[id] = next;
    pushPhoto(next, false);
    emit();
    return next;
  }

  function photoById(id) {
    return state.photos[id] || null;
  }

  /** 그 달(YYYY-MM)의 사진만 골라냅니다. */
  function photosInMonth(monthIso) {
    const prefix = String(monthIso || '').slice(0, 7);
    const out = {};
    Object.keys(state.photos).forEach(function (id) {
      const p = state.photos[id];
      if (p && p.iso.slice(0, 7) === prefix) out[id] = p;
    });
    return out;
  }

  function photoDocRef(id) {
    if (!fb || !fb.db || !fb.roomId) return null;
    return fb.doc(fb.db, 'planners', fb.roomId, 'photos', id);
  }

  function pushPhoto(photo, isNew) {
    if (state.mode === 'firebase' && state.auth.allowed) {
      const ref = photoDocRef(photo.id);
      if (ref) {
        const doc = {
          iso: photo.iso,
          imageDataUrl: photo.imageDataUrl,
          caption: photo.caption || '',
          createdAt: photo.createdAt || '',
          coverAt: Math.max(0, Number(photo.coverAt) || 0),
          updatedAt: fb.serverTimestamp(),
          updatedBy: (state.auth.user && state.auth.user.uid) || null,
        };
        // 순서를 정한 사진만 order 를 적습니다 (예전 사진 문서에 0 을 덮어쓰지 않게)
        const ord = orderOf(photo);
        if (ord !== null) doc.order = ord;
        fb.setDoc(ref, doc, { merge: true }).catch(function (e) {
          console.warn('사진 동기화 실패', e);
          state.error = '사진을 서버에 저장하지 못했어요.';
          emit();
        });
      }
    } else {
      writePhotosLocal();
    }
    if (isNew) emit();
  }

  /** 사진 한 장 담기 → 담긴 사진을 돌려줍니다. */
  function addPhoto(iso, patch) {
    if (!isISO(iso)) return null;
    const image = patch && patch.imageDataUrl != null ? String(patch.imageDataUrl) : '';
    if (!image) return null;
    const now = new Date().toISOString();
    // 그날 사진의 순서를 한 번이라도 정해 두었으면, 새 사진은 맨 뒤에 붙입니다.
    let maxOrder = null;
    photosFor(iso).forEach(function (p) {
      const o = orderOf(p);
      if (o !== null && (maxOrder === null || o > maxOrder)) maxOrder = o;
    });
    const wanted = photoOrderValue(patch && patch.order);   // 삭제 취소로 되살릴 때는 원래 자리로
    const photo = {
      id: newPhotoId(iso),
      iso: iso,
      imageDataUrl: image,
      caption: String((patch && patch.caption) == null ? '' : patch.caption).slice(0, 80),
      createdAt: now,
      updatedAt: now,
      coverAt: Math.max(0, Number(patch && patch.coverAt) || 0),   // 삭제 취소로 되살릴 때 대표 자리도 되돌립니다
      order: wanted !== null ? wanted : (maxOrder === null ? null : maxOrder + 1),
    };
    state.photos[photo.id] = photo;
    pushPhoto(photo, true);
    return photo;
  }

  /** 사진 하나의 기록(한 줄 메모)을 고칩니다. */
  function updatePhoto(id, patch) {
    const prev = state.photos[id];
    if (!prev) return null;
    const next = Object.assign({}, prev, patch || {}, { updatedAt: new Date().toISOString() });
    if (patch && patch.caption != null) next.caption = String(patch.caption).slice(0, 80);
    state.photos[id] = next;
    pushPhoto(next, false);
    emit();
    return next;
  }

  /** 예전 함수 이름 유지 — 그 날짜의 대표 사진을 바꾸거나(없으면) 새로 담습니다. */
  function setPhoto(iso, patch) {
    if (!isISO(iso)) return null;
    const first = photoFor(iso);
    if (!first) return addPhoto(iso, patch);
    const image = patch && patch.imageDataUrl != null ? String(patch.imageDataUrl) : first.imageDataUrl;
    if (!image) return deletePhotoById(first.id);
    const caption = patch && patch.caption != null ? String(patch.caption) : first.caption;
    return updatePhoto(first.id, { imageDataUrl: image, caption: caption });
  }

  /**
   * 그날 사진의 순서를 바꿉니다 (사진을 꾹 눌러 끌어 놓았을 때).
   * 넘겨받은 id 순서대로 order=0,1,2… 를 적어 서버에 저장하고, 바뀌기 전 순서를 돌려줍니다.
   * 모든 사진에 order 를 적으므로 두 기기에서 같은 순서로 보입니다.
   */
  function reorderPhotos(iso, orderedIds) {
    if (!isISO(iso) || !Array.isArray(orderedIds)) return null;
    const before = photosFor(iso).map(function (p) { return p.id; });
    if (before.length < 2) return before;
    const now = new Date().toISOString();
    let at = 0;
    orderedIds.forEach(function (id) {
      const prev = state.photos[id];
      if (!prev || prev.iso !== iso) return;
      if (orderOf(prev) === at) { at++; return; }        // 이미 그 자리면 쓰지 않습니다
      const next = Object.assign({}, prev, { order: at, updatedAt: now });
      state.photos[id] = next;
      pushPhoto(next, false);
      at++;
    });
    emit();
    return before;
  }

  /** 사진 한 장 삭제 (그 날짜의 다른 사진은 그대로). */
  function deletePhotoById(id) {
    const prev = state.photos[id] || null;
    if (prev) delete state.photos[id];
    if (state.mode === 'firebase' && state.auth.allowed) {
      const ref = photoDocRef(id);
      if (ref) fb.deleteDoc(ref).catch(function (e) { console.warn('사진 삭제 실패', e); });
    } else {
      writePhotosLocal();
    }
    emit();
    return prev;
  }

  /** 그 날짜의 사진을 모두 삭제합니다. */
  function deletePhoto(iso) {
    if (!isISO(iso)) return null;
    const list = photosFor(iso);
    list.forEach(function (p) { deletePhotoById(p.id); });
    return list.length ? list[0] : null;
  }

  /** 앨범 달력이 보여줄 달의 사진을 불러옵니다 (Firebase 모드에서만 실제 동작). */
  function loadPhotos(monthIso) {
    if (!isISO(monthIso)) return;
    if (state.mode !== 'firebase' || !fb || !fb.db || !state.auth.allowed) return;
    const month = String(monthIso).slice(0, 7);
    const first = month + '-01';
    // 다음 달 1일 — '2026-12-04-abcd' 처럼 날짜 뒤에 꼬리가 붙은 문서도 빠짐없이 들어오게
    const after = (function () {
      const d = parseISO(first);
      const y = d.getFullYear(), m = d.getMonth();   // 0 = 1월
      return m === 11 ? (y + 1) + '-01-01' : y + '-' + ('0' + (m + 2)).slice(-2) + '-01';
    })();
    if (fb.photoMonth === month) return;
    if (fb.unsubPhotos) { try { fb.unsubPhotos(); } catch (e) {} fb.unsubPhotos = null; }
    fb.photoMonth = month;
    try {
      const q = fb.query(
        fb.collection(fb.db, 'planners', fb.roomId, 'photos'),
        fb.where(fb.documentId(), '>=', first),
        fb.where(fb.documentId(), '<', after)
      );
      fb.unsubPhotos = fb.onSnapshot(q, snap => {
        Object.keys(state.photos).forEach(function (id) {
          if (state.photos[id] && state.photos[id].iso.slice(0, 7) === month) delete state.photos[id];
        });
        snap.forEach(d => {
          const p = normalizePhoto(d.data() || {}, d.id);
          if (p) state.photos[p.id] = p;
        });
        emit();
      }, err => {
        console.warn('사진 불러오기 실패', err);
      });
    } catch (e) {
      console.warn('사진 구독 실패', e);
    }
  }

  /** 저장된 사진을 날짜 최신순으로 [{ id, iso, imageDataUrl, caption, updatedAt }] 로 돌려줍니다. */
  function photosNewest() {
    return Object.keys(state.photos)
      .map(function (id) { return state.photos[id]; })
      .filter(function (p) { return p && isISO(p.iso); })
      .sort(function (a, b) {
        if (a.iso !== b.iso) return a.iso < b.iso ? 1 : -1;
        return comparePhotos(a, b);
      });
  }

  /** 앨범이 전체 사진을 모아 볼 때 (달과 상관없이) — Firebase 모드에서는 전체 구독. */
  function loadAllPhotos() {
    if (state.mode === 'firebase' && fb && fb.db && state.auth.allowed && fb.photoMonth !== 'all') {
      if (fb.unsubPhotos) { try { fb.unsubPhotos(); } catch (e) {} fb.unsubPhotos = null; }
      fb.photoMonth = 'all';
      try {
        fb.unsubPhotos = fb.onSnapshot(
          fb.collection(fb.db, 'planners', fb.roomId, 'photos'),
          snap => {
            const next = {};
            snap.forEach(d => {
              const p = normalizePhoto(d.data() || {}, d.id);
              if (p) next[p.id] = p;
            });
            state.photos = next;
            emit();
          },
          err => { console.warn('앨범 사진 불러오기 실패', err); }
        );
      } catch (e) {
        console.warn('앨범 사진 구독 실패', e);
      }
    }
    return photosNewest();
  }

  /** 다른 탭·기기에서 사진이 바뀌었을 때 이 기기 저장소를 다시 읽습니다. */
  function reloadPhotosLocal() {
    state.photos = readPhotosLocal();
    emit();
  }

  function persist() {
    if (state.mode === 'firebase' && fb && fb.docRef && state.auth.allowed) {
      clearTimeout(writeTimer);
      writeTimer = setTimeout(pushRemote, 260);
    } else {
      writeLocal();
    }
  }

  function touch() { userEdited = true; emit(); persist(); }

  /* ── Firebase ── */
  async function pushRemote() {
    if (!fb || !fb.docRef) return;
    // 원격 문서를 한 번이라도 읽어오기 전의 쓰기는 버립니다.
    if (!remoteLoaded) return;
    // 안전장치: 서버에 일정이 있는데 이 기기 상태만 비어 있고, 사용자가 직접 고친 것도 아니라면
    // (로그인 직후 빈 화면·캐시만 있는 상태 등) 원격을 덮어쓰지 않습니다.
    // 한 건씩 지우다 마지막까지 지운 경우는 touch() 를 거치므로 그대로 저장됩니다.
    const taskCount = (state.data && Array.isArray(state.data.tasks)) ? state.data.tasks.length : 0;
    if (taskCount === 0 && lastRemoteTasks > 0 && !userEdited) {
      console.warn('빈 상태로 원격 일정을 덮어쓰지 않았습니다 (서버 ' + lastRemoteTasks + '건 유지)');
      return;
    }
    try {
      await fb.setDoc(fb.docRef, {
        tasks: state.data.tasks,
        settings: state.data.settings,
        updatedAt: fb.serverTimestamp(),
        updatedBy: (state.auth.user && state.auth.user.uid) || null,
      }, { merge: true });
      userEdited = false;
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
        roomId: cfg.roomId || 'our-week',
        docRef: fsMod.doc(db, 'planners', cfg.roomId || 'our-week'),
        setDoc: fsMod.setDoc,
        deleteDoc: fsMod.deleteDoc,
        doc: fsMod.doc,
        collection: fsMod.collection,
        query: fsMod.query,
        where: fsMod.where,
        documentId: fsMod.documentId,
        onSnapshot: fsMod.onSnapshot,
        serverTimestamp: fsMod.serverTimestamp,
        onAuthStateChanged: authMod.onAuthStateChanged,
        signInWithPopup: authMod.signInWithPopup,
        signInWithRedirect: authMod.signInWithRedirect,
        getRedirectResult: authMod.getRedirectResult,
        signOut: authMod.signOut,
        allowedEmails: (cfg.allowedEmails || []).map(e => String(e).trim().toLowerCase()).filter(Boolean),
        unsubDoc: null,
        unsubPhotos: null,
        photoMonth: null,
      };

      fb.onAuthStateChanged(auth, user => {
        if (!user) {
          // 로그인 결과를 읽다가 난 오류(예: 승인되지 않은 도메인)는 지우지 않고 남겨 둡니다.
          // (구글에서 돌아온 직후 이 콜백이 나중에 와서 방금 뜬 안내를 지우는 일이 있습니다)
          state.auth = { ready: true, user: null, allowed: null, error: state.auth.error || null };
          state.status = 'connecting';
          if (fb.unsubDoc) { fb.unsubDoc(); fb.unsubDoc = null; }
          if (fb.unsubPhotos) { fb.unsubPhotos(); fb.unsubPhotos = null; }
          fb.photoMonth = null;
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
          remoteLoaded = false;
          if (fb.unsubDoc) { fb.unsubDoc(); fb.unsubDoc = null; }
          if (fb.unsubPhotos) { fb.unsubPhotos(); fb.unsubPhotos = null; }
          fb.photoMonth = null;
          state.status = 'error';
          emit();
          return;
        }
        startSync();
      });

      /* 앱(WebView)에서는 구글 로그인 화면으로 페이지가 갔다가 돌아옵니다.
       * 돌아온 결과를 여기서 받아야 로그인 게이트가 사라지고 일정이 열립니다.
       * (브라우저에서 팝업으로 로그인한 경우에는 이 값이 비어 있어 그냥 지나갑니다.) */
      try {
        Promise.resolve(fb.getRedirectResult(auth)).then(result => {
          if (result && result.user) {
            state.auth.error = null;
            emit();
          }
        }).catch(e => {
          const code = String(e && e.code || '');
          if (code === 'auth/no-auth-event' || code === 'auth/cancelled-popup-request') return;
          console.warn('돌아온 로그인 결과를 읽지 못했습니다', e);
          state.auth.error = signInErrorText(e);
          emit();
        });
      } catch (e) {
        console.warn('돌아온 로그인 결과를 읽지 못했습니다', e);
      }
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
      const fromCache = !!(snap.metadata && snap.metadata.fromCache);
      if (snap.exists()) {
        // 첫 스냅샷을 받은 뒤부터 원격 쓰기를 허용합니다.
        remoteLoaded = true;
        const remote = normalize(snap.data());
        lastRemoteTasks = remote.tasks.length;
        state.data = remote;
        state.status = 'live';
        state.error = null;
        emit();
        // 다음 사고에 대비해 마지막 정상 사본을 이 기기에 남겨 둡니다 (빈 사본으로는 덮지 않음).
        if (remote.tasks.length) {
          try {
            localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data: remote }));
          } catch (e) { /* 저장 공간이 없으면 넘어갑니다 */ }
        }
      } else if (fromCache) {
        // 캐시가 '문서 없음'이라고 답한 것은 서버 확인이 아닙니다.
        // 이때 이 기기의 빈 상태를 올리면 서버 일정이 통째로 지워지므로, 서버 답을 기다립니다.
        state.status = 'connecting';
        emit();
      } else {
        // 서버에도 문서가 없다고 확인된 경우에만, 이 기기에 실제로 쓴 일정이 있을 때만 새로 만듭니다.
        remoteLoaded = true;
        state.status = 'live';
        emit();
        if (state.data && state.data.tasks.length) pushRemote();
      }
    }, err => {
      console.warn('실시간 동기화 오류', err);
      state.status = 'error';
      state.error = String(err && err.message || err);
      emit();
    });
  }

  /** 로그인 오류를 화면에 보여줄 짧은 문장으로 바꿉니다. */
  function signInErrorText(e) {
    const code = String(e && e.code || '');
    if (code.indexOf('popup-closed') >= 0 || code.indexOf('cancelled') >= 0) return '로그인이 취소됐어요.';
    if (code.indexOf('popup-blocked') >= 0) return '로그인 창이 막혔어요. 다시 한 번 눌러 주세요.';
    if (code.indexOf('operation-not-supported') >= 0 || code.indexOf('web-storage-unsupported') >= 0)
      return '이 화면에서는 로그인 창을 열 수 없어요. 잠시 뒤 다시 시도해 주세요.';
    if (code.indexOf('unauthorized-domain') >= 0)
      return '이 도메인이 Firebase에 등록되어 있지 않아요. (Authentication > Settings > 승인된 도메인)';
    if (code.indexOf('network-request-failed') >= 0) return '인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    if (code.indexOf('disallowed-useragent') >= 0 || code.indexOf('access-denied') >= 0)
      return '앱 안의 로그인 창을 구글이 막았어요. 잠시 뒤 다시 시도해 주세요.';
    return '로그인에 실패했어요: ' + (e && e.message ? e.message : code);
  }

  /** 로그인 — 앱(WebView)에서는 페이지 이동(리다이렉트), 브라우저에서는 팝업. */
  async function signIn() {
    if (!fb) return;
    state.auth.error = null;

    if (inAndroidApp() && typeof fb.signInWithRedirect === 'function') {
      try {
        // 구글 로그인 화면으로 페이지가 넘어갑니다. 돌아오면 위의 getRedirectResult 가
        // 사용자를 채우고 onAuthStateChanged 가 이어서 동기화합니다.
        await fb.signInWithRedirect(fb.auth, fb.provider);
        return;
      } catch (e) {
        // 앱 안에서는 팝업이 이어지지 않으므로 다시 팝업으로 시도하지 않고 이유만 알려 줍니다.
        console.warn('리다이렉트 로그인 실패', e);
        state.auth.error = signInErrorText(e);
        emit();
        return;
      }
    }

    try {
      await fb.signInWithPopup(fb.auth, fb.provider);
    } catch (e) {
      state.auth.error = signInErrorText(e);
      emit();
    }
  }

  async function signOutUser() {
    if (!fb) return;
    try { await fb.signOut(fb.auth); } catch (e) { console.warn(e); }
    remoteLoaded = false;
    lastRemoteTasks = 0;
    userEdited = false;
    if (fb.unsubDoc) { fb.unsubDoc(); fb.unsubDoc = null; }
    if (fb.unsubPhotos) { fb.unsubPhotos(); fb.unsubPhotos = null; }
    fb.photoMonth = null;
    state.auth = { ready: true, user: null, allowed: null, error: null };
    state.status = 'connecting';
    if (state.mode === 'local') { /* noop */ }
    emit();
  }

  /* ── 컨테이너/정렬 ── */
  function containerKey(t) {
    if (t.date) return 'day:' + t.date;
    if (SOMEDAY_KEYS.indexOf(t.someday) >= 0) return 'someday:' + t.someday;
    return 'someday:memo';
  }

  function listFor(key) {
    return sortTasks(state.data.tasks.filter(t => containerKey(t) === key));
  }

  function nextOrder(key) {
    const list = listFor(key);
    if (!list.length) return 1;
    return list[list.length - 1].order + 1;
  }

  /** 그 날짜에 보이는 할 일들 — 일반 일정 + 루틴 회차 */
  function tasksOn(iso) {
    if (!state.data) return [];
    return sortTasks(state.data.tasks.filter(t => {
      if (t.routine) return occursOn(t, iso);   // 예외로 뺀 날짜는 회차에서 빠집니다
      return t.date === iso;
    }));
  }

  function memoList() {
    if (!state.data) return [];
    return sortTasks(state.data.tasks.filter(t => !t.date && t.someday === 'memo'));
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
      routine: null,
      completedDates: [],
      excludedDates: [],
      order: 0,
      createdAt: now,
      updatedAt: now,
    };
    Object.assign(t, partial || {});
    t.title = String(t.title || '').trim();
    if (!t.title) return null;
    t.who = normalizeWho(t.who);
    if (t.date) t.someday = null;
    else t.someday = 'memo';
    if (!t.date || ROUTINE_TYPES.indexOf(t.routine) < 0) { t.routine = null; t.completedDates = []; t.excludedDates = []; }
    else { t.done = false; t.completedDates = []; t.excludedDates = []; }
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
      else if (k === 'who') t.who = normalizeWho(patch.who);
      else if (k === 'done') t.done = !!patch.done;
      else if (k === 'routine') {
        if (patch.routine === undefined || patch.routine === null || patch.routine === false) {
          t.routine = null;
          t.completedDates = [];
          t.excludedDates = [];
        } else if (ROUTINE_TYPES.indexOf(patch.routine) >= 0) {
          t.routine = patch.routine;
          if (!Array.isArray(t.completedDates)) t.completedDates = [];
          t.done = false;
        }
      }
      else if (k === 'date') {
        t.date = isISO(patch.date) ? patch.date : null;
        t.someday = t.date ? null : 'memo';
        if (!t.date) { t.routine = null; t.completedDates = []; t.excludedDates = []; }
      }
      else if (k === 'excludedDates') {
        t.excludedDates = Array.from(new Set((Array.isArray(patch.excludedDates) ? patch.excludedDates : []).filter(isISO))).sort();
      }
      else if (k === 'completedDates') {
        t.completedDates = Array.isArray(patch.completedDates) ? patch.completedDates.filter(isISO).sort() : [];
      }
      else if (k === 'untilDate') {
        t.untilDate = isISO(patch.untilDate) ? patch.untilDate : null;
      }
      else if (k === 'order') {
        t.order = typeof patch.order === 'number' && isFinite(patch.order) ? patch.order : t.order;
      }
      else if (k === 'someday' || k === 'time' || k === 'memo') t[k] = patch[k];
    });
    t.updatedAt = new Date().toISOString();
    touch();
    return t;
  }

  function toggleTask(id) {
    const t = findTask(id);
    if (!t) return;
    if (t.routine) {
      const iso = t.date && t.date > todayISO() ? t.date : todayISO();
      return toggleOn(id, iso);
    }
    t.done = !t.done;
    t.updatedAt = new Date().toISOString();
    touch();
  }

  /** 특정 날짜(회차)의 완료만 바꿉니다. */
  function setDoneOn(id, iso, done) {
    const t = findTask(id);
    if (!t) return null;
    if (t.routine) {
      const set = (t.completedDates || []).filter(d => d !== iso);
      if (done) set.push(iso);
      t.completedDates = set.sort();
    } else {
      t.done = !!done;
    }
    t.updatedAt = new Date().toISOString();
    touch();
    return t;
  }

  function toggleOn(id, iso) {
    const t = findTask(id);
    if (!t) return null;
    return setDoneOn(id, iso, !isDoneOn(t, iso));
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
   * 다른 날/메모로 옮깁니다.
   * target: { date: 'YYYY-MM-DD' } 또는 { someday: 'memo' }
   * beforeId: 그 칸에서 이 할 일 앞에 놓기 (없으면 맨 뒤)
   */
  function moveTask(id, target, beforeId) {
    const t = findTask(id);
    if (!t) return null;
    const targetKey = target.date ? 'day:' + target.date : 'someday:memo';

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

    if (target.date) {
      t.date = target.date;
      t.someday = null;
    } else {
      t.date = null;
      t.someday = 'memo';
      t.routine = null;            // 메모로 가면 반복은 풀립니다
      t.completedDates = [];
      t.excludedDates = [];
    }
    t.order = order;
    t.updatedAt = new Date().toISOString();
    touch();
    return t;
  }

  /**
   * 루틴 회차를 옮깁니다.
   * mode='exception' : fromIso 회차만 예외로 빼고(excludedDates) 도착지에 일반 할 일/메모를 만듭니다.
   * mode='series'    : 루틴 전체를 같은 날짜 간격만큼 밀어서 도착 요일(매달은 그 날짜)로 옮깁니다.
   * 반환값은 실행취소에 쓰는 정보입니다.
   */
  function moveRoutineOccurrence(id, fromIso, place, mode) {
    const t = findTask(id);
    if (!t || !t.routine || !isISO(fromIso)) return null;
    const toIso = place && isISO(place.date) ? place.date : null;
    const toMemo = !toIso;
    if (!toMemo && toIso === fromIso) return null;

    const prev = {
      date: t.date,
      excludedDates: (t.excludedDates || []).slice(),
      completedDates: (t.completedDates || []).slice(),
      order: t.order,
    };

    if (mode === 'series' && toIso) {
      const offset = diffDays(fromIso, toIso);
      if (!offset) return null;
      t.date = addDaysISO(t.date, offset);
      t.excludedDates = Array.from(new Set(prev.excludedDates.map(d => addDaysISO(d, offset)))).sort();
      const done = prev.completedDates.filter(d => d !== fromIso);
      if (prev.completedDates.indexOf(fromIso) >= 0) done.push(toIso);
      t.completedDates = Array.from(new Set(done)).sort();
      t.order = nextOrder('day:' + t.date);
      t.updatedAt = new Date().toISOString();
      touch();
      return { mode: 'series', id: id, fromIso: fromIso, toIso: toIso, copyId: null, prev: prev };
    }

    // 이 날만 예외로 옮기기
    const wasDone = isDoneOn(t, fromIso);
    const nowIso = new Date().toISOString();
    const copy = {
      id: uid('t'),
      title: t.title,
      time: t.time,
      who: t.who,
      memo: t.memo,
      checklist: (t.checklist || []).map(c => ({ id: uid('c'), text: c.text, done: !!c.done })),
      done: toMemo ? false : wasDone,
      date: toIso,
      someday: toMemo ? 'memo' : null,
      routine: null,
      completedDates: [],
      excludedDates: [],
      order: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    copy.order = nextOrder(containerKey(copy));
    t.excludedDates = Array.from(new Set((t.excludedDates || []).concat([fromIso]))).sort();
    state.data.tasks.push(copy);
    t.updatedAt = nowIso;
    touch();
    return { mode: 'exception', id: id, fromIso: fromIso, toIso: toIso, copyId: copy.id, prev: prev };
  }

  function undoRoutineMove(id, result) {
    if (!result) return null;
    if (result.copyId) deleteTask(result.copyId);
    return updateTask(id, {
      date: result.prev.date,
      excludedDates: result.prev.excludedDates,
      completedDates: result.prev.completedDates,
      order: result.prev.order,
    });
  }

  /**
   * 루틴 회차 하루만 삭제합니다.
   * 그 날짜를 excludedDates 에 넣어 회차만 사라지고, 매주/매달 루틴은 그대로 남습니다.
   * 반환값은 실행취소(undoRoutineOccurrenceDelete)에 쓰는 정보입니다.
   */
  function deleteRoutineOccurrence(id, iso) {
    const t = findTask(id);
    if (!t || !t.routine || !isISO(iso)) return null;
    const prev = {
      excludedDates: (t.excludedDates || []).slice(),
      completedDates: (t.completedDates || []).slice(),
    };
    t.excludedDates = Array.from(new Set((t.excludedDates || []).concat([iso]))).sort();
    t.completedDates = (t.completedDates || []).filter(d => d !== iso);
    t.updatedAt = new Date().toISOString();
    touch();
    return { id: id, iso: iso, prev: prev };
  }

  function undoRoutineOccurrenceDelete(id, result) {
    if (!result) return null;
    return updateTask(id, {
      excludedDates: result.prev.excludedDates,
      completedDates: result.prev.completedDates,
    });
  }

  /**
   * '이 날 이후 루틴 삭제'
   * occDate 부터 반복을 멈춥니다 (마지막 회차 = occDate 하루 전).
   * 지난 회차(완료·예외 기록)는 그대로 남기고, occDate 이후 기록만 정리합니다.
   * occDate 가 첫 날이면 지울 과거가 없으니 전체 삭제와 같게 처리합니다.
   */
  function deleteRoutineFrom(id, occDate) {
    const t = findTask(id);
    if (!t || !t.routine || !isISO(occDate)) return null;
    if (occDate <= t.date) {
      const removed = deleteTask(id);
      return removed ? { id: id, iso: occDate, all: true, removed: removed } : null;
    }
    const prev = {
      untilDate: t.untilDate || null,
      completedDates: (t.completedDates || []).slice(),
      excludedDates: (t.excludedDates || []).slice(),
    };
    t.untilDate = addDaysISO(occDate, -1);
    t.completedDates = (t.completedDates || []).filter(d => d < occDate);
    t.excludedDates = (t.excludedDates || []).filter(d => d < occDate);
    t.updatedAt = new Date().toISOString();
    touch();
    return { id: id, iso: occDate, all: false, prev: prev };
  }

  function undoRoutineFromDelete(id, result) {
    if (!result) return null;
    if (result.all) { restoreTask(result.removed); return findTask(id) || null; }
    return updateTask(id, {
      untilDate: result.prev.untilDate,
      completedDates: result.prev.completedDates,
      excludedDates: result.prev.excludedDates,
    });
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
    Object.keys(state.photos).forEach(id => deletePhotoById(id));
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
          if (msg.type === 'photos' && msg.from !== CLIENT_ID && msg.photos) {
            state.photos = msg.photos;
            emit();
          }
        };
      }
    } catch (e) { /* 무시 */ }

    const cfg = window.PLANNER_FIREBASE_CONFIG || {};
    const configured = !!(cfg.apiKey && cfg.projectId && cfg.appId);

    state.data = readLocal();
    if (!state.data) {
      if (configured) {
        // 동기화 모드: 샘플로 채우지 않고 빈 상태에서 첫 스냅샷을 기다립니다.
        // (샘플 → Firestore 덮어쓰기 사고 방지)
        state.data = normalize({ settings: DEFAULT_SETTINGS, tasks: [] });
      } else {
        state.data = buildSample();
        writeLocal();
      }
    }
    state.photos = readPhotosLocal();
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
    toggleOn: toggleOn,
    setDoneOn: setDoneOn,
    deleteTask: deleteTask,
    restoreTask: restoreTask,
    moveTask: moveTask,
    moveRoutineOccurrence: moveRoutineOccurrence,
    undoRoutineMove: undoRoutineMove,
    deleteRoutineOccurrence: deleteRoutineOccurrence,
    undoRoutineOccurrenceDelete: undoRoutineOccurrenceDelete,
    deleteRoutineFrom: deleteRoutineFrom,
    undoRoutineFromDelete: undoRoutineFromDelete,
    updateSettings: updateSettings,
    photoFor: photoFor,
    photosFor: photosFor,
    photoById: photoById,
    photosInMonth: photosInMonth,
    addPhoto: addPhoto,
    updatePhoto: updatePhoto,
    setCoverPhoto: setCoverPhoto,
    reorderPhotos: reorderPhotos,
    isCover: isCover,
    setPhoto: setPhoto,
    deletePhoto: deletePhoto,
    deletePhotoById: deletePhotoById,
    loadPhotos: loadPhotos,
    loadAllPhotos: loadAllPhotos,
    reloadPhotosLocal: reloadPhotosLocal,
    photosNewest: photosNewest,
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
    occursOn: occursOn,
    isDoneOn: isDoneOn,
    holidayFor: holidayFor,
    isHoliday: isHoliday,
    HOLIDAYS: HOLIDAYS,
    tasksOn: tasksOn,
    memoList: memoList,
    util: {
      todayISO: todayISO,
      toISO: toISO,
      parseISO: parseISO,
      isISO: isISO,
      addDaysISO: addDaysISO,
      addMonthsISO: addMonthsISO,
      diffDays: diffDays,
      startOfWeek: startOfWeek,
      startOfMonth: startOfMonth,
      daysInMonth: daysInMonth,
      uid: uid,
    },
    SOMEDAY_KEYS: SOMEDAY_KEYS,
    WHO: WHO,
    ROUTINE_TYPES: ROUTINE_TYPES,
  };
})();
