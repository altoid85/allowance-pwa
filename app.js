/**
 * app.js — 용돈기입장 PWA 메인 로직
 *
 * - 사용자별 카드 그리드(2열) + 선택된 사용자의 날짜별 내역(누적 잔액 자동 계산)
 * - 내역 추가/수정/삭제 바텀 시트 (현재 잔고 자동 미리보기, 인라인 삭제 확인)
 * - 설정: 사용자 관리, PIN 잠금(SHA-256), 생체인식(WebAuthn), 동기화 상태, JSON 백업
 * - 데이터 저장/실시간 동기화는 firebase-sync.js (Firebase 또는 로컬 데모 모드)
 */

import { LedgerStore, MEMBER_PALETTE, signedAmountOf, isFirebaseConfigured } from './firebase-sync.js';
import { ledgerId } from './firebase-config.js';
import * as Security from './security.js';

/* ============================================================
   상수 · 아이콘 · 도우미
   ============================================================ */

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const LOCK_AFTER_HIDDEN_MS = 30000;

const HISTORY_PERIODS = [
  { key: '1m', label: '1개월', months: 1 },
  { key: '3m', label: '3개월', months: 3 },
  { key: '6m', label: '6개월', months: 6 },
  { key: 'all', label: '전체기간', months: null },
];

const wonFmt = new Intl.NumberFormat('ko-KR');

const ICON = {
  income: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 20h14"/></svg>',
  expense: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="M7 8.5l5-5 5 5"/><path d="M5 20h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  checkSm: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  fingerprint: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.5c-3.9 0-7 3-7 6.9 0 1.3.2 2.4.5 3.4"/><path d="M12 7.3c-2.4 0-4.3 1.9-4.3 4.3 0 2.9.6 5 1.6 6.9"/><path d="M9.8 12c0-1.3 1-2.3 2.2-2.3 1.3 0 2.2 1 2.2 2.3 0 2.4-.3 5-1.4 7.3"/><path d="M16.5 14.6c-.1 2-.5 3.7-1.2 5.3"/><path d="M19 11.4c0-3.9-3.1-6.9-7-6.9"/><path d="M14.7 16.4c-.1 1.4-.4 2.6-.8 3.8"/></svg>',
  backspace: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9.5L4 12l5.5-6z"/><path d="M10.5 9.5l5 5M15.5 9.5l-5 5"/></svg>',
  userPlus: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="8.5" r="3.5"/><path d="M3.5 20c.6-3.2 3.2-5 6.5-5 1.2 0 2.3.2 3.3.7"/><path d="M18 14v6M15 17h6"/></svg>',
  emptyWallet: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18"/><path d="M16 15h2"/></svg>',
};

function el(id) { return document.getElementById(id); }

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initialOf(name) {
  const s = String(name || '').trim();
  return s ? Array.from(s)[0] : '?';
}

function pad2(n) { return String(n).padStart(2, '0'); }

function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function todayStr() { return toDateStr(new Date()); }

/** dateStr에서 달 단위로 이동하되, 해당 달에 없는 날짜는 말일로 맞춤 (예: 5/31 - 3개월 → 2/28~29) */
function addMonthsClamped(dateStr, months) {
  const d = parseDateStr(dateStr);
  if (!d) return dateStr;
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), lastDay));
  return toDateStr(target);
}

function parseDateStr(s) {
  const parts = String(s || '').split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatDateHeader(s) {
  const d = parseDateStr(s);
  if (!d) return String(s || '');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

function formatDigits(digits) {
  if (!digits) return '';
  return wonFmt.format(Number(digits));
}

function formatWon(n) {
  const num = Math.trunc(Number(n) || 0);
  const abs = Math.abs(num);
  return `${num < 0 ? '-' : ''}${wonFmt.format(abs)}원`;
}

function signedWonText(n) {
  const num = Math.trunc(Number(n) || 0);
  if (num > 0) return `+${wonFmt.format(num)}원`;
  if (num < 0) return `-${wonFmt.format(Math.abs(num))}원`;
  return '0원';
}

/* ============================================================
   상태
   ============================================================ */

const state = {
  members: [],
  transactions: [],
  selectedMemberId: null,
  pendingSelectId: null,
  ledger: { balances: new Map(), running: new Map(), byMember: new Map() },
  view: 'home',              // 'home' | 'history' | 'settings'
  historyFilter: { period: '3m', customStart: '', customEnd: '', type: 'all' },
  filterDraft: null,
  storeMode: 'local',
  storeStatus: 'local',
  storeDetail: '',
  storeFallback: false,
  bioChecked: false,
  bioSupported: false,

  // 내역 시트
  editingTxId: null,
  txType: 'expense',
  txAmountDigits: '',
  txMemberId: null,

  // 사용자 시트
  editingMemberId: null,
  userColor: MEMBER_PALETTE[0],

  // 설정
  confirmDeleteMemberId: null,
  pendingImport: null,
};

const SYNC_BADGE_LABEL = {
  local: '로컬 데모 모드',
  connecting: '연결 중…',
  connected: '실시간 동기화 중',
  error: '동기화 오류',
};

let store = null;

/* ============================================================
   잔액/누적 계산
   ============================================================ */

function compareChronological(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const ac = Number(a.createdAt) || 0;
  const bc = Number(b.createdAt) || 0;
  if (ac !== bc) return ac - bc;
  return String(a.id).localeCompare(String(b.id));
}

/** 멤버별 잔액 · 거래별 누적 잔액(날짜+생성순) · 멤버별 시간순 내역 */
function computeLedger(members, transactions) {
  const balances = new Map();
  const running = new Map();
  const byMember = new Map();

  for (const m of members) {
    balances.set(m.id, 0);
    byMember.set(m.id, []);
  }

  const sorted = [...transactions].sort(compareChronological);
  for (const tx of sorted) {
    if (!balances.has(tx.memberId)) continue; // 삭제된 사용자의 고아 내역은 무시
    const next = balances.get(tx.memberId) + signedAmountOf(tx);
    balances.set(tx.memberId, next);
    running.set(tx.id, next);
    byMember.get(tx.memberId).push(tx);
  }

  return { balances, running, byMember };
}

function groupByDateDesc(entriesDesc) {
  const groups = [];
  let cur = null;
  for (const tx of entriesDesc) {
    if (!cur || cur.date !== tx.date) {
      cur = { date: tx.date, items: [] };
      groups.push(cur);
    }
    cur.items.push(tx);
  }
  return groups;
}

/* ============================================================
   내역(상세 조회) 기간·유형 필터
   ============================================================ */

function getMemberEntries(memberId) {
  return state.ledger.byMember.get(memberId) || [];
}

/** 선택한 사용자의 가장 이른 기록 날짜(YYYY-MM-DD). 기록이 없으면 null */
function earliestRecordDate(memberId) {
  const entries = getMemberEntries(memberId);
  let min = null;
  for (const tx of entries) {
    if (!tx.date) continue;
    if (!min || tx.date < min) min = tx.date;
  }
  return min;
}

/** 빠른 기간(1개월·3개월·6개월)의 시작일·오늘 범위. 'all'·'custom'은 null */
function periodRange(periodKey) {
  const def = HISTORY_PERIODS.find((p) => p.key === periodKey);
  if (!def || def.months == null) return null;
  const today = todayStr();
  return { start: addMonthsClamped(today, -def.months), end: today };
}

function historyPeriodLabel(filter) {
  if (filter.period === 'custom') {
    const fmt = (s) => String(s || '').replace(/-/g, '.');
    return `${fmt(filter.customStart)} ~ ${fmt(filter.customEnd)}`;
  }
  if (filter.period === 'all') return '전체기간';
  const def = HISTORY_PERIODS.find((p) => p.key === filter.period);
  return `최근 ${def ? def.label : '3개월'}`;
}

function historyTypeLabel(type) {
  if (type === 'income') return '수입만';
  if (type === 'expense') return '지출만';
  return '전체 유형';
}

/** 선택한 사용자 내역에 기간·유형 필터를 적용해 최신순 배열로 반환 */
function filterHistoryEntries(memberId, filter) {
  const entries = getMemberEntries(memberId);
  let start = null;
  let end = null;
  if (filter.period === 'custom') {
    start = filter.customStart || null;
    end = filter.customEnd || null;
  } else if (filter.period !== 'all') {
    const range = periodRange(filter.period);
    if (range) { start = range.start; end = range.end; }
  }
  return entries.filter((tx) => {
    if (start && tx.date < start) return false;
    if (end && tx.date > end) return false;
    if (filter.type === 'income' && tx.type !== 'income') return false;
    if (filter.type === 'expense' && tx.type !== 'expense') return false;
    return true;
  }).reverse();
}

function summarizeEntries(entries) {
  let income = 0;
  let expense = 0;
  for (const tx of entries) {
    const amt = Math.trunc(Number(tx.amount) || 0);
    if (tx.type === 'income') income += amt;
    else expense += amt;
  }
  return { income, expense, net: income - expense };
}

/* ============================================================
   데이터 이벤트
   ============================================================ */

function handleData(data) {
  state.members = Array.isArray(data.members) ? data.members : [];
  state.transactions = Array.isArray(data.transactions) ? data.transactions : [];

  if (state.pendingSelectId) {
    if (state.members.some((m) => m.id === state.pendingSelectId)) {
      state.selectedMemberId = state.pendingSelectId;
      state.pendingSelectId = null;
    }
  }
  if (!state.members.some((m) => m.id === state.selectedMemberId)) {
    state.selectedMemberId = state.members.length ? state.members[0].id : null;
  }

  state.ledger = computeLedger(state.members, state.transactions);
  render();
}

function handleStatus(status, mode, detail) {
  state.storeStatus = status;
  state.storeMode = mode;
  state.storeDetail = detail || '';
  state.storeFallback = mode === 'local' && !!detail;
  renderSyncBadge();
  renderSyncSettings();
}

/* ============================================================
   렌더링
   ============================================================ */

function render() {
  renderHeader();
  renderMemberGrid();
  renderLedger();
  renderHistory();
  renderSettings();
  renderNav();
  updateFab();
  renderSyncBadge();
  renderSyncSettings();
}

function renderHeader() {
  const view = state.view;
  const isHome = view === 'home';
  el('btn-back').hidden = isHome;
  el('btn-quick-add-user').hidden = !isHome;
  el('sync-badge').hidden = !isHome;
  const titleText = isHome ? '용돈기입장' : view === 'history' ? '내역 조회' : '설정 및 관리';
  el('topbar-title').textContent = titleText;
  el('topbar-title').classList.toggle('topbar-title--sub', !isHome);
  el('main-home').hidden = !isHome;
  el('main-history').hidden = view !== 'history';
  el('main-settings').hidden = view !== 'settings';
}

function renderNav() {
  el('nav-home').setAttribute('aria-current', state.view === 'home' ? 'page' : 'false');
  el('nav-history').setAttribute('aria-current', state.view === 'history' ? 'page' : 'false');
  el('nav-settings').setAttribute('aria-current', state.view === 'settings' ? 'page' : 'false');
}

function updateFab() {
  el('fab').hidden = state.view !== 'home';
}

function renderSyncBadge() {
  const badge = el('sync-badge');
  badge.dataset.status = state.storeStatus;
  el('sync-badge-text').textContent = SYNC_BADGE_LABEL[state.storeStatus] || SYNC_BADGE_LABEL.local;
}

function renderMemberGrid() {
  const grid = el('member-grid');
  const count = state.members.length;
  const selectedMember = state.members.find((m) => m.id === state.selectedMemberId) || null;

  // 빈 칸 없는 그리드: 1명이면 한 칸 전체, 홀수(3명 이상)면 선택된 카드를 맨 위 전체 폭으로 강조
  const singleLayout = count === 1;
  const oddLayout = count > 1 && count % 2 === 1;
  grid.classList.toggle('member-grid--single', singleLayout);
  grid.classList.toggle('member-grid--odd', oddLayout);

  let ordered = state.members;
  if (oddLayout && selectedMember) {
    ordered = [selectedMember, ...state.members.filter((m) => m.id !== selectedMember.id)];
  }

  grid.innerHTML = ordered.map((m) => {
    const bal = state.ledger.balances.get(m.id) ?? 0;
    const selected = m.id === state.selectedMemberId;
    const balText = formatWon(bal);
    const longClass = balText.length > 9 ? ' is-long' : '';
    const negClass = bal < 0 ? ' is-negative' : '';
    return `
      <button type="button" class="member-card${selected ? ' is-selected' : ''}"
        data-member-id="${esc(m.id)}" aria-pressed="${selected}"
        aria-label="${esc(m.name)} 잔액 ${balText}${selected ? ', 선택됨' : ''}">
        <span class="member-card-top">
          <span class="avatar" style="background:${esc(m.color)}" aria-hidden="true">${esc(initialOf(m.name))}</span>
          <span class="member-name">${esc(m.name)}</span>
        </span>
        <span class="member-balance${longClass}${negClass}">${balText}</span>
        ${selected ? '<span class="member-selected-badge">선택됨</span>' : ''}
      </button>`;
  }).join('');
}

function txRowHtml(tx, running) {
  const isIncome = tx.type === 'income';
  const amountText = `${isIncome ? '+' : '-'}${wonFmt.format(Math.abs(Number(tx.amount) || 0))}원`;
  return `
    <button type="button" class="tx-row" data-tx-id="${esc(tx.id)}"
      aria-label="${esc(tx.description)}, ${amountText}, 잔액 ${formatWon(running)}. 눌러서 수정">
      <span class="tx-icon ${isIncome ? 'income' : 'expense'}" aria-hidden="true">${isIncome ? ICON.income : ICON.expense}</span>
      <span class="tx-main"><span class="tx-desc">${esc(tx.description)}</span></span>
      <span class="tx-right">
        <span class="tx-amount ${isIncome ? 'income' : 'expense'}">${amountText}</span>
        <span class="tx-running">잔액 ${formatWon(running)}</span>
      </span>
    </button>`;
}

function renderLedger() {
  const titleEl = el('ledger-title');
  const subEl = el('ledger-sub');
  const listEl = el('tx-list');
  const member = state.members.find((m) => m.id === state.selectedMemberId);

  if (!member) {
    titleEl.textContent = '최근 내역';
    subEl.textContent = '';
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ICON.userPlus}</div>
        <p class="empty-title">아직 사용자가 없어요</p>
        <p class="empty-desc">상단의 <b>사용자 추가</b> 버튼을 눌러<br>첫 사용자를 추가해 보세요</p>
      </div>`;
    return;
  }

  titleEl.textContent = `${member.name}님의 최근 내역`;
  const entries = state.ledger.byMember.get(member.id) || [];
  subEl.textContent = entries.length ? `총 ${entries.length}건` : '';

  if (!entries.length) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ICON.emptyWallet}</div>
        <p class="empty-title">${esc(member.name)} 님의 내역이 아직 없어요</p>
        <p class="empty-desc">아래 <b>+</b> 버튼으로<br>첫 기록을 남겨 보세요</p>
      </div>`;
    return;
  }

  const desc = [...entries].reverse(); // 최신 날짜·최신 기록이 위로
  const groups = groupByDateDesc(desc);
  listEl.innerHTML = groups.map((g) => `
    <section class="date-group">
      <h3 class="date-label">${esc(formatDateHeader(g.date))}</h3>
      <div class="date-card">
        ${g.items.map((tx) => txRowHtml(tx, state.ledger.running.get(tx.id) ?? 0)).join('')}
      </div>
    </section>`).join('');
}

/* ============================================================
   내역(상세 조회) 탭
   ============================================================ */

function renderHistory() {
  const chipsEl = el('history-member-chips');
  const toolbar = el('history-toolbar');
  const summaryEl = el('history-summary');
  const listEl = el('history-list');
  const filter = state.historyFilter;
  const member = state.members.find((m) => m.id === state.selectedMemberId) || null;

  if (!state.members.length) {
    chipsEl.innerHTML = '';
    toolbar.hidden = true;
    summaryEl.hidden = true;
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ICON.userPlus}</div>
        <p class="empty-title">아직 사용자가 없어요</p>
        <p class="empty-desc">홈 화면 상단의 <b>사용자 추가</b> 버튼을 눌러<br>첫 사용자를 추가해 보세요</p>
      </div>`;
    return;
  }

  toolbar.hidden = false;
  summaryEl.hidden = false;

  chipsEl.innerHTML = state.members.map((m) => {
    const selected = m.id === state.selectedMemberId;
    return `<button type="button" class="member-chip" data-member-id="${esc(m.id)}" aria-pressed="${selected}">${esc(m.name)}</button>`;
  }).join('');

  const periodChip = el('chip-history-period');
  periodChip.classList.add('is-active');
  periodChip.innerHTML = `<span class="chip-icon" aria-hidden="true">${ICON.check}</span><span>${esc(historyPeriodLabel(filter))}</span>`;
  const typeChip = el('chip-history-type');
  typeChip.textContent = historyTypeLabel(filter.type);
  typeChip.classList.toggle('is-active', filter.type !== 'all');

  if (!member) {
    summaryEl.hidden = true;
    listEl.innerHTML = '';
    return;
  }

  const entries = filterHistoryEntries(member.id, filter);
  const sum = summarizeEntries(entries);

  el('history-summary-title').textContent = `${member.name}님의 내역 요약`;
  el('history-sum-income').textContent = `+${wonFmt.format(sum.income)}원`;
  el('history-sum-expense').textContent = `-${wonFmt.format(sum.expense)}원`;
  const netEl = el('history-sum-net');
  netEl.textContent = signedWonText(sum.net);
  netEl.classList.remove('income', 'expense', 'neutral');
  netEl.classList.add(sum.net > 0 ? 'income' : sum.net < 0 ? 'expense' : 'neutral');

  if (!entries.length) {
    const hasAny = getMemberEntries(member.id).length > 0;
    listEl.innerHTML = hasAny
      ? `
      <div class="empty-state">
        <div class="empty-icon">${ICON.emptyWallet}</div>
        <p class="empty-title">조건에 맞는 내역이 없어요</p>
        <p class="empty-desc">조회 기간이나 유형 필터를 바꿔 보세요</p>
      </div>`
      : `
      <div class="empty-state">
        <div class="empty-icon">${ICON.emptyWallet}</div>
        <p class="empty-title">${esc(member.name)}님의 내역이 아직 없어요</p>
        <p class="empty-desc">홈 화면의 <b>+</b> 버튼으로<br>첫 기록을 남겨 보세요</p>
      </div>`;
    return;
  }

  const groups = groupByDateDesc(entries); // 이미 최신순
  listEl.innerHTML = groups.map((g) => `
    <section class="date-group">
      <h3 class="date-label">${esc(formatDateHeader(g.date))}</h3>
      <div class="date-card">
        ${g.items.map((tx) => txRowHtml(tx, state.ledger.running.get(tx.id) ?? 0)).join('')}
      </div>
    </section>`).join('');
}

/* ---------- 조회 필터 바텀 시트 ---------- */

function buildFilterDraft() {
  const member = state.members.find((m) => m.id === state.selectedMemberId) || null;
  const f = state.historyFilter;
  const today = todayStr();
  let start = '';
  let end = '';
  if (f.period === 'custom') {
    start = f.customStart;
    end = f.customEnd;
  } else if (f.period === 'all') {
    start = member ? (earliestRecordDate(member.id) || '') : '';
    end = today;
  } else {
    const range = periodRange(f.period);
    if (range) { start = range.start; end = range.end; }
  }
  return { period: f.period, start, end, type: f.type };
}

function openFilterSheet() {
  if (!state.members.some((m) => m.id === state.selectedMemberId)) {
    showToast('먼저 사용자를 추가해주세요');
    return;
  }
  state.filterDraft = buildFilterDraft();
  renderFilterSheet();
  el('filter-backdrop').hidden = false;
  syncScrollLock();
}

function closeFilterSheet() {
  el('filter-backdrop').hidden = true;
  state.filterDraft = null;
  syncScrollLock();
}

function renderFilterSheet() {
  const draft = state.filterDraft;
  if (!draft) return;
  const member = state.members.find((m) => m.id === state.selectedMemberId) || null;

  el('filter-period-chips').innerHTML = HISTORY_PERIODS.map((p) => `
    <button type="button" class="period-chip" data-period="${p.key}" aria-pressed="${draft.period === p.key}">${p.label}</button>`).join('');

  el('filter-start').value = draft.start || '';
  el('filter-end').value = draft.end || '';

  const earliest = member ? earliestRecordDate(member.id) : null;
  const earliestEl = el('filter-earliest');
  earliestEl.classList.toggle('is-empty', !earliest);
  el('filter-earliest-text').textContent = earliest ? `최초 기록: ${earliest}` : '아직 기록 없음';

  el('filter-type-seg').querySelectorAll('[data-type-filter]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.typeFilter === draft.type));
  });
  el('filter-error').textContent = '';
}

function onFilterPeriodPick(periodKey) {
  const draft = state.filterDraft;
  if (!draft) return;
  const member = state.members.find((m) => m.id === state.selectedMemberId) || null;
  draft.period = periodKey;
  const today = todayStr();
  if (periodKey === 'all') {
    draft.start = member ? (earliestRecordDate(member.id) || '') : '';
    draft.end = today;
  } else {
    const range = periodRange(periodKey);
    if (range) { draft.start = range.start; draft.end = range.end; }
  }
  renderFilterSheet();
}

function onFilterDateEdited() {
  const draft = state.filterDraft;
  if (!draft) return;
  draft.start = el('filter-start').value;
  draft.end = el('filter-end').value;
  if (draft.period !== 'custom') {
    draft.period = 'custom';
    el('filter-period-chips').querySelectorAll('[data-period]').forEach((btn) => {
      btn.setAttribute('aria-pressed', 'false');
    });
  }
  el('filter-error').textContent = '';
}

function onFilterTypePick(typeKey) {
  const draft = state.filterDraft;
  if (!draft) return;
  draft.type = typeKey;
  el('filter-type-seg').querySelectorAll('[data-type-filter]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.typeFilter === typeKey));
  });
}

function applyFilterDraft() {
  const draft = state.filterDraft;
  if (!draft) return;
  if (draft.period === 'custom') {
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (!draft.start || !draft.end) {
      el('filter-error').textContent = '시작일과 종료일을 모두 선택해주세요.';
      return;
    }
    if (!dateRe.test(draft.start) || !dateRe.test(draft.end) || !parseDateStr(draft.start) || !parseDateStr(draft.end)) {
      el('filter-error').textContent = '날짜를 올바르게 선택해주세요.';
      return;
    }
    if (draft.start > draft.end) {
      el('filter-error').textContent = '시작일이 종료일보다 늦어요.';
      return;
    }
  }
  state.historyFilter = {
    period: draft.period,
    customStart: draft.period === 'custom' ? draft.start : '',
    customEnd: draft.period === 'custom' ? draft.end : '',
    type: draft.type,
  };
  closeFilterSheet();
  render();
}

function renderSettings() {
  renderUserList();
  renderSecuritySettings();
  renderSyncSettings();
  renderImportConfirm();
}

function renderUserList() {
  const list = el('settings-user-list');
  if (!state.members.length) {
    list.innerHTML = '<p class="settings-empty">아직 사용자가 없어요. 아래 버튼으로 추가해 보세요.</p>';
    return;
  }
  list.innerHTML = state.members.map((m) => {
    const txCount = state.transactions.filter((t) => t.memberId === m.id).length;
    const confirming = state.confirmDeleteMemberId === m.id;
    return `
      <div class="user-row" data-member-id="${esc(m.id)}">
        <div class="user-row-main">
          <span class="avatar" style="background:${esc(m.color)}" aria-hidden="true">${esc(initialOf(m.name))}</span>
          <span class="user-row-name-wrap">
            <span class="user-row-name">${esc(m.name)}</span>
            <span class="user-row-count">내역 ${txCount}건</span>
          </span>
          <span class="user-row-actions">
            <button type="button" class="icon-btn icon-btn-sm" data-action="edit-member" aria-label="${esc(m.name)} 정보 수정">${ICON.edit}</button>
            <button type="button" class="icon-btn icon-btn-sm danger" data-action="delete-member" aria-label="${esc(m.name)} 삭제">${ICON.trash}</button>
          </span>
        </div>
        ${confirming ? `
        <div class="row-confirm" role="alertdialog" aria-label="${esc(m.name)} 삭제 확인">
          <p class="row-confirm-text">${esc(m.name)} 님을 삭제할까요?${txCount ? ` <span>내역 ${txCount}건도 함께 삭제돼요.</span>` : ''}</p>
          <div class="row-confirm-actions">
            <button type="button" class="btn btn-sm btn-neutral" data-action="cancel-delete-member">취소</button>
            <button type="button" class="btn btn-sm btn-danger" data-action="confirm-delete-member">삭제</button>
          </div>
        </div>` : ''}
      </div>`;
  }).join('');
}

function renderSecuritySettings() {
  const sec = Security.getSecurityState();
  el('switch-lock').setAttribute('aria-checked', String(sec.lockEnabled));
  el('switch-bio').setAttribute('aria-checked', String(sec.biometricEnabled));
  el('pin-change-row').hidden = !sec.lockEnabled;
  el('lock-desc').textContent = sec.lockEnabled
    ? '4자리 비밀번호로 앱을 보호하고 있어요'
    : '4자리 PIN으로 앱 실행을 잠가요';

  const bioDesc = el('bio-status');
  if (!state.bioChecked) {
    bioDesc.textContent = '이 기기의 생체인식 지원 여부를 확인하고 있어요…';
  } else if (!state.bioSupported) {
    bioDesc.textContent = '이 기기·브라우저에서는 생체인식을 지원하지 않아요 (비밀번호로 잠금)';
  } else if (sec.biometricEnabled) {
    bioDesc.textContent = '이 기기의 지문·얼굴로 잠금을 풀 수 있어요';
  } else {
    bioDesc.textContent = '이 기기에서 지문·얼굴 인증을 사용할 수 있어요';
  }
}

function renderSyncSettings() {
  const status = state.storeStatus;
  const dot = el('sync-mode-dot');
  dot.dataset.status = status;
  const label = el('sync-mode-text');
  const detail = el('sync-detail');

  if (status === 'connected') {
    label.textContent = 'Firebase 실시간 연결됨';
    detail.textContent = '가족 폰과 실시간으로 동기화되고 있어요. 어느 기기에서 바꾸든 모든 폰에 바로 반영돼요.';
  } else if (status === 'connecting') {
    label.textContent = 'Firebase에 연결 중…';
    detail.textContent = '실시간 동기화를 준비하고 있어요.';
  } else if (status === 'error') {
    label.textContent = '동기화 오류 — 연결을 확인해주세요';
    detail.textContent = state.storeDetail || '네트워크 또는 firebase-config.js 설정을 확인해주세요.';
  } else if (state.storeFallback) {
    label.textContent = 'Firebase 연결 실패 — 로컬 모드로 동작 중';
    detail.textContent = state.storeDetail || '이 기기에만 저장되고 있어요. 네트워크를 확인한 뒤 새로고침해주세요.';
  } else {
    label.textContent = '로컬 데모 모드 — Firebase 설정 필요';
    detail.textContent = '이 기기에만 저장돼요. Firebase를 연결하면 가족 폰끼리 실시간으로 함께 볼 수 있어요.';
  }
  el('ledger-group-text').textContent = `공유 그룹 ID: ${ledgerId}`;
}

function renderImportConfirm() {
  const box = el('import-confirm');
  if (!state.pendingImport) {
    box.hidden = true;
    return;
  }
  const { members, transactions } = state.pendingImport;
  el('import-confirm-text').textContent =
    `가져온 데이터로 현재 기록을 덮어쓸까요? (사용자 ${members.length}명 · 내역 ${transactions.length}건)`;
  box.hidden = false;
}

/* ============================================================
   뷰 전환 · 토스트 · 스크롤 잠금
   ============================================================ */

function setView(view) {
  state.view = view === 'settings' || view === 'history' ? view : 'home';
  render();
  window.scrollTo({ top: 0 });
}

let toastTimer = null;
function showToast(message) {
  const t = el('toast');
  t.textContent = message;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

function syncScrollLock() {
  const overlays = ['tx-backdrop', 'user-backdrop', 'filter-backdrop', 'pin-modal', 'lock-screen'];
  const anyOpen = overlays.some((id) => el(id) && !el(id).hidden);
  document.documentElement.classList.toggle('no-scroll', anyOpen);
  document.body.classList.toggle('no-scroll', anyOpen);
}

/* ============================================================
   내역 추가/수정 바텀 시트
   ============================================================ */

function openTxSheet(txId) {
  if (!state.members.length) {
    showToast('먼저 사용자를 추가해주세요');
    return;
  }
  const tx = txId ? state.transactions.find((t) => t.id === txId) : null;
  if (txId && !tx) return;

  state.editingTxId = tx ? tx.id : null;
  state.txType = tx ? tx.type : 'expense';
  state.txAmountDigits = tx ? String(Math.trunc(Number(tx.amount) || 0)) : '';
  state.txMemberId = tx
    ? tx.memberId
    : (state.selectedMemberId || state.members[0].id);

  el('tx-sheet-title').textContent = tx ? '내역 수정' : '내역 추가';
  el('tx-date').value = tx ? tx.date : todayStr();
  el('tx-desc').value = tx ? tx.description : '';
  el('tx-desc').placeholder = state.txType === 'income' ? '예) 용돈 입금, 심부름 보상' : '예) 편의점 간식, 카페 커피';
  el('tx-amount').value = state.txAmountDigits ? formatDigits(state.txAmountDigits) : '';
  el('tx-delete').hidden = !tx;
  el('tx-actions').hidden = false;
  el('tx-delete-confirm').hidden = true;
  el('tx-error').textContent = '';

  updateTxTypeUI();
  renderTxChips();
  updateTxPreview();

  el('tx-backdrop').hidden = false;
  syncScrollLock();
}

function closeTxSheet() {
  el('tx-backdrop').hidden = true;
  el('tx-delete-confirm').hidden = true;
  el('tx-actions').hidden = false;
  state.editingTxId = null;
  syncScrollLock();
}

function updateTxTypeUI() {
  const isIncome = state.txType === 'income';
  el('seg-income').setAttribute('aria-pressed', String(isIncome));
  el('seg-expense').setAttribute('aria-pressed', String(!isIncome));
}

function renderTxChips() {
  el('tx-member-chips').innerHTML = state.members.map((m) => {
    const selected = m.id === state.txMemberId;
    return `
      <button type="button" class="chip" data-member-id="${esc(m.id)}" aria-pressed="${selected}">
        <span class="avatar" style="background:${esc(m.color)}" aria-hidden="true">${esc(initialOf(m.name))}</span>${esc(m.name)}
      </button>`;
  }).join('');
}

/** 선택한 작성자의 "이 내역을 반영한 뒤의 현재 잔고" 미리보기 (수정 중이면 기존 금액을 빼고 새 금액을 더함) */
function computePreviewBalance() {
  const memberId = state.txMemberId;
  if (!memberId) return 0;
  const current = state.ledger.balances.get(memberId) ?? 0;
  let base = current;
  if (state.editingTxId) {
    const oldTx = state.transactions.find((t) => t.id === state.editingTxId);
    if (oldTx && oldTx.memberId === memberId) base = current - signedAmountOf(oldTx);
  }
  const amount = parseInt(state.txAmountDigits || '0', 10) || 0;
  return base + (state.txType === 'income' ? amount : -amount);
}

function updateTxPreview() {
  const preview = computePreviewBalance();
  const valueEl = el('tx-preview-value');
  valueEl.textContent = formatWon(preview);
  valueEl.classList.toggle('is-negative', preview < 0);
}

function handleTxAmountInput(input) {
  const rawBeforeCaret = input.value.slice(0, input.selectionStart ?? input.value.length);
  const digitsBefore = rawBeforeCaret.replace(/\D/g, '').length;

  let digits = input.value.replace(/\D/g, '');
  if (digits.length > 12) digits = digits.slice(0, 12);
  if (digits.length > 1) digits = digits.replace(/^0+(?=\d)/, '');
  state.txAmountDigits = digits;

  const formatted = digits ? wonFmt.format(Number(digits)) : '';
  input.value = formatted;

  // 커서 위치 복원 (숫자 개수를 기준으로)
  if (document.activeElement === input) {
    let pos = 0;
    if (digitsBefore > 0) {
      let seen = 0;
      while (pos < formatted.length && seen < digitsBefore) {
        if (/\d/.test(formatted[pos])) seen += 1;
        pos += 1;
      }
    }
    try { input.setSelectionRange(pos, pos); } catch { /* ignore */ }
  }

  el('tx-error').textContent = '';
  updateTxPreview();
}

async function submitTxForm() {
  const date = el('tx-date').value;
  const amount = parseInt(state.txAmountDigits || '0', 10) || 0;
  const memberId = state.txMemberId;
  const descRaw = el('tx-desc').value.trim();

  if (!memberId || !state.members.some((m) => m.id === memberId)) {
    el('tx-error').textContent = '작성자를 선택해주세요.';
    return;
  }
  if (!date || !parseDateStr(date)) {
    el('tx-error').textContent = '날짜를 올바르게 선택해주세요.';
    return;
  }
  if (!(amount > 0)) {
    el('tx-error').textContent = '금액을 1원 이상 입력해주세요.';
    el('tx-amount').focus();
    return;
  }

  const description = (descRaw || (state.txType === 'income' ? '입금' : '지출')).slice(0, 40);
  const payload = { memberId, date, type: state.txType, amount, description };
  const editingId = state.editingTxId;
  const saveBtn = el('tx-save');
  saveBtn.disabled = true;

  try {
    if (editingId) await store.updateTransaction(editingId, payload);
    else await store.addTransaction(payload);
    state.selectedMemberId = memberId;
    closeTxSheet();
    showToast(editingId ? '내역을 수정했어요' : '내역을 저장했어요');
  } catch (err) {
    console.error('[app] 내역 저장 실패', err);
    el('tx-error').textContent = '저장에 실패했어요. 연결을 확인하고 다시 시도해주세요.';
  } finally {
    saveBtn.disabled = false;
  }
}

async function confirmDeleteTx() {
  const id = state.editingTxId;
  if (!id) return;
  const btn = el('tx-delete-confirm-btn');
  btn.disabled = true;
  try {
    await store.deleteTransaction(id);
    closeTxSheet();
    showToast('내역을 삭제했어요');
  } catch (err) {
    console.error('[app] 내역 삭제 실패', err);
    el('tx-delete-confirm').hidden = true;
    el('tx-actions').hidden = false;
    el('tx-error').textContent = '삭제에 실패했어요. 연결을 확인하고 다시 시도해주세요.';
  } finally {
    btn.disabled = false;
  }
}

/* ============================================================
   사용자 추가/수정 바텀 시트
   ============================================================ */

function pickNextColor() {
  const used = new Set(state.members.map((m) => (m.color || '').toUpperCase()));
  const free = MEMBER_PALETTE.find((c) => !used.has(c.toUpperCase()));
  return free || MEMBER_PALETTE[state.members.length % MEMBER_PALETTE.length];
}

function openUserSheet(memberId) {
  const member = memberId ? state.members.find((m) => m.id === memberId) : null;
  if (memberId && !member) return;

  state.editingMemberId = member ? member.id : null;
  state.userColor = member ? member.color : pickNextColor();

  el('user-sheet-title').textContent = member ? '사용자 정보 수정' : '사용자 추가';
  el('user-name').value = member ? member.name : '';
  el('user-error').textContent = '';

  renderUserColorSwatches();
  updateUserPreview();

  el('user-backdrop').hidden = false;
  syncScrollLock();
}

function closeUserSheet() {
  el('user-backdrop').hidden = true;
  state.editingMemberId = null;
  syncScrollLock();
}

function renderUserColorSwatches() {
  el('user-colors').innerHTML = MEMBER_PALETTE.map((color, i) => {
    const selected = color.toUpperCase() === String(state.userColor).toUpperCase();
    return `
      <button type="button" class="swatch" data-color="${esc(color)}" aria-pressed="${selected}" aria-label="아바타 색상 ${i + 1}">
        <span class="swatch-dot" style="background:${esc(color)}">${ICON.checkSm}</span>
      </button>`;
  }).join('');
}

function updateUserPreview() {
  const name = el('user-name').value.trim();
  const preview = el('user-preview');
  preview.textContent = initialOf(name);
  preview.style.background = state.userColor;
}

async function submitUserForm() {
  const name = el('user-name').value.trim();
  if (!name) {
    el('user-error').textContent = '이름을 입력해주세요.';
    el('user-name').focus();
    return;
  }
  const color = state.userColor;
  const editingId = state.editingMemberId;
  const saveBtn = el('user-save');
  saveBtn.disabled = true;

  try {
    if (editingId) {
      await store.updateMember(editingId, { name, color });
      closeUserSheet();
      showToast('사용자 정보를 수정했어요');
    } else {
      const created = await store.addMember({ name, color });
      state.pendingSelectId = created.id;
      state.selectedMemberId = created.id;
      closeUserSheet();
      showToast(`${name} 님을 추가했어요`);
      if (state.members.some((m) => m.id === created.id)) {
        state.pendingSelectId = null;
        render();
      }
    }
  } catch (err) {
    console.error('[app] 사용자 저장 실패', err);
    el('user-error').textContent = '저장에 실패했어요. 연결을 확인하고 다시 시도해주세요.';
  } finally {
    saveBtn.disabled = false;
  }
}

async function confirmDeleteMember(id) {
  const member = state.members.find((m) => m.id === id);
  try {
    await store.deleteMember(id);
    state.confirmDeleteMemberId = null;
    render();
    showToast(`${member ? member.name : ''} 님을 삭제했어요`.trim());
  } catch (err) {
    console.error('[app] 사용자 삭제 실패', err);
    state.confirmDeleteMemberId = null;
    renderUserList();
    showToast('삭제에 실패했어요. 연결을 확인해주세요.');
  }
}

/* ============================================================
   PIN 모달 (비밀번호 설정 / 확인)
   ============================================================ */

const pinModal = {
  active: false,
  mode: 'set',       // 'set' | 'verify'
  step: 'first',     // set: 'first' | 'confirm'
  digits: '',
  firstPin: '',
  processing: false,
  onSuccess: null,
  onCancel: null,
};

function buildKeypadHtml(bioEnabled) {
  const digitsHtml = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
    .map((d) => `<button type="button" class="key" data-key="${d}" aria-label="${d}">${d}</button>`)
    .join('');
  const bioHtml = bioEnabled
    ? `<button type="button" class="key key-bio" data-key="bio" aria-label="생체인식으로 잠금 해제">${ICON.fingerprint}<span>생체인증</span></button>`
    : '<span class="key-placeholder" aria-hidden="true"></span>';
  const zero = '<button type="button" class="key" data-key="0" aria-label="0">0</button>';
  const back = `<button type="button" class="key key-back" data-key="back" aria-label="지우기">${ICON.backspace}</button>`;
  return digitsHtml + bioHtml + zero + back;
}

function renderLockKeypad() {
  const sec = Security.getSecurityState();
  el('lock-keypad').innerHTML = buildKeypadHtml(sec.biometricEnabled);
}

function renderPinModalKeypad() {
  el('pin-keypad').innerHTML = buildKeypadHtml(false);
}

function openPinModal({ mode, title, onSuccess, onCancel }) {
  pinModal.active = true;
  pinModal.mode = mode === 'verify' ? 'verify' : 'set';
  pinModal.step = pinModal.mode === 'verify' ? 'verify' : 'first';
  pinModal.digits = '';
  pinModal.firstPin = '';
  pinModal.processing = false;
  pinModal.onSuccess = onSuccess || null;
  pinModal.onCancel = onCancel || null;

  el('pin-modal-title').textContent = title || (pinModal.mode === 'verify' ? '비밀번호 확인' : '비밀번호 설정');
  el('pin-modal-error').textContent = '';
  el('pin-modal-dots').classList.remove('shake');
  renderPinModalKeypad();
  updatePinModalUI();

  el('pin-modal').hidden = false;
  syncScrollLock();
}

function updatePinModalUI() {
  const sub = el('pin-modal-subtitle');
  if (pinModal.mode === 'verify') sub.textContent = '현재 비밀번호를 입력해주세요';
  else if (pinModal.step === 'first') sub.textContent = '새 4자리 비밀번호를 입력해주세요';
  else sub.textContent = '확인을 위해 한 번 더 입력해주세요';
  el('pin-modal-dots').querySelectorAll('.pin-dot').forEach((dot, i) => {
    dot.classList.toggle('filled', i < pinModal.digits.length);
  });
}

function finishPinModal(success, pin) {
  const cb = pinModal.onSuccess;
  pinModal.active = false;
  pinModal.processing = false;
  pinModal.onSuccess = null;
  pinModal.onCancel = null;
  el('pin-modal').hidden = true;
  syncScrollLock();
  if (success && cb) cb(pin);
}

function closePinModal(canceled) {
  const cancelCb = pinModal.onCancel;
  pinModal.active = false;
  pinModal.processing = false;
  pinModal.onSuccess = null;
  pinModal.onCancel = null;
  el('pin-modal').hidden = true;
  syncScrollLock();
  if (canceled && cancelCb) cancelCb();
}

function pinModalKeyPress(key) {
  if (!pinModal.active) return;
  if (key === 'back') {
    if (pinModal.processing) return;
    pinModal.digits = pinModal.digits.slice(0, -1);
    updatePinModalUI();
    return;
  }
  if (!/^\d$/.test(key)) return;
  if (pinModal.processing || pinModal.digits.length >= 4) return;
  pinModal.digits += key;
  el('pin-modal-error').textContent = '';
  updatePinModalUI();
  if (pinModal.digits.length === 4) {
    pinModal.processing = true;
    const entered = pinModal.digits;
    setTimeout(() => { processPinModalEntry(entered); }, 140);
  }
}

function wrongPinModal(message) {
  el('pin-modal-error').textContent = message;
  const dots = el('pin-modal-dots');
  dots.classList.remove('shake');
  void dots.offsetWidth;
  dots.classList.add('shake');
  setTimeout(() => {
    if (!pinModal.active) return;
    pinModal.digits = '';
    pinModal.processing = false;
    updatePinModalUI();
  }, 360);
}

async function processPinModalEntry(entered) {
  if (!pinModal.active) return;
  if (pinModal.mode === 'verify') {
    const ok = await Security.verifyPin(entered);
    if (!pinModal.active) return;
    if (ok) finishPinModal(true, entered);
    else wrongPinModal('비밀번호가 일치하지 않아요');
    return;
  }

  if (pinModal.step === 'first') {
    pinModal.firstPin = entered;
    pinModal.step = 'confirm';
    pinModal.digits = '';
    pinModal.processing = false;
    updatePinModalUI();
  } else if (entered === pinModal.firstPin) {
    finishPinModal(true, entered);
  } else {
    pinModal.step = 'first';
    pinModal.firstPin = '';
    wrongPinModal('비밀번호가 서로 달라요. 처음부터 다시 입력해주세요');
  }
}

/* ============================================================
   잠금 화면
   ============================================================ */

const lockState = { locked: false, digits: '', busy: false };

function updateLockDots() {
  el('lock-dots').querySelectorAll('.pin-dot').forEach((dot, i) => {
    dot.classList.toggle('filled', i < lockState.digits.length);
  });
}

function showLockScreen() {
  // 열려 있던 시트/모달은 닫아 개인 정보가 잠금 화면 뒤에 남지 않게 함
  if (pinModal.active) closePinModal(true);
  if (!el('tx-backdrop').hidden) closeTxSheet();
  if (!el('user-backdrop').hidden) closeUserSheet();
  if (!el('filter-backdrop').hidden) closeFilterSheet();
  el('import-confirm').hidden = true;
  state.pendingImport = null;

  lockState.locked = true;
  lockState.digits = '';
  lockState.busy = false;
  el('lock-error').textContent = '';
  el('lock-subtitle').textContent = '비밀번호를 입력해주세요';
  el('lock-dots').classList.remove('shake');
  renderLockKeypad();
  updateLockDots();
  el('lock-screen').hidden = false;
  syncScrollLock();
}

function hideLockScreen() {
  lockState.locked = false;
  lockState.digits = '';
  lockState.busy = false;
  el('lock-screen').hidden = true;
  syncScrollLock();
}

async function lockKeyPress(key) {
  if (!lockState.locked || lockState.busy) return;

  if (key === 'bio') { handleBiometricUnlock(); return; }

  if (key === 'back') {
    if (lockState.digits.length >= 4) return;
    lockState.digits = lockState.digits.slice(0, -1);
    el('lock-error').textContent = '';
    updateLockDots();
    return;
  }
  if (!/^\d$/.test(key)) return;
  if (lockState.digits.length >= 4) return;

  lockState.digits += key;
  el('lock-error').textContent = '';
  updateLockDots();

  if (lockState.digits.length === 4) {
    const entered = lockState.digits;
    lockState.busy = true;
    const ok = await Security.verifyPin(entered);
    if (!lockState.locked) return;
    lockState.busy = false;
    if (ok) {
      hideLockScreen();
    } else {
      el('lock-error').textContent = '비밀번호가 일치하지 않아요';
      const dots = el('lock-dots');
      dots.classList.remove('shake');
      void dots.offsetWidth;
      dots.classList.add('shake');
      setTimeout(() => {
        if (!lockState.locked) return;
        lockState.digits = '';
        updateLockDots();
      }, 360);
    }
  }
}

async function handleBiometricUnlock() {
  if (!lockState.locked || lockState.busy) return;
  lockState.busy = true;
  el('lock-error').textContent = '';
  const ok = await Security.verifyBiometric();
  lockState.busy = false;
  if (!lockState.locked) return;
  if (ok) {
    hideLockScreen();
  } else {
    el('lock-error').textContent = state.bioSupported === false
      ? '이 기기에서는 생체인식을 사용할 수 없어요. 비밀번호를 입력해주세요'
      : '생체인식을 확인하지 못했어요. 비밀번호를 입력해주세요';
  }
}

/* ============================================================
   보안 설정 토글 / 비밀번호 변경
   ============================================================ */

function refreshSecurityViews() {
  renderSecuritySettings();
  renderLockKeypad();
}

function toggleLockSetting() {
  const sec = Security.getSecurityState();
  if (!sec.lockEnabled) {
    if (Security.hasPin()) {
      Security.setLockEnabled(true);
      refreshSecurityViews();
      showToast('비밀번호 잠금을 켰어요');
      return;
    }
    openPinModal({
      mode: 'set',
      title: '비밀번호 설정',
      onSuccess: async (pin) => {
        await Security.setPin(pin);
        Security.setLockEnabled(true);
        refreshSecurityViews();
        showToast('비밀번호 잠금을 켰어요');
      },
      onCancel: () => renderSecuritySettings(),
    });
  } else {
    openPinModal({
      mode: 'verify',
      title: '비밀번호 확인',
      onSuccess: () => {
        Security.setLockEnabled(false);
        refreshSecurityViews();
        showToast('비밀번호 잠금을 껐어요');
      },
      onCancel: () => renderSecuritySettings(),
    });
  }
}

function changePinFlow() {
  openPinModal({
    mode: 'verify',
    title: '현재 비밀번호 확인',
    onSuccess: () => {
      openPinModal({
        mode: 'set',
        title: '새 비밀번호 설정',
        onSuccess: async (pin) => {
          await Security.setPin(pin);
          showToast('비밀번호를 변경했어요');
        },
      });
    },
  });
}

async function toggleBioSetting() {
  const sec = Security.getSecurityState();
  if (!sec.biometricEnabled) {
    if (!sec.lockEnabled) {
      showToast('먼저 비밀번호 잠금을 켜주세요');
      renderSecuritySettings();
      return;
    }
    if (!state.bioSupported) {
      showToast('이 기기에서는 생체인식을 사용할 수 없어요');
      renderSecuritySettings();
      return;
    }
    try {
      await Security.registerBiometric();
      refreshSecurityViews();
      showToast('생체인식을 등록했어요');
    } catch (err) {
      renderSecuritySettings();
      showToast(err && err.code === 'canceled' ? '생체인식 등록을 취소했어요' : '생체인식을 등록하지 못했어요');
    }
    return;
  }

  openPinModal({
    mode: 'verify',
    title: '비밀번호 확인',
    onSuccess: () => {
      Security.disableBiometric();
      refreshSecurityViews();
      showToast('생체인식을 껐어요');
    },
    onCancel: () => renderSecuritySettings(),
  });
}

/* ============================================================
   JSON 백업 내보내기 / 가져오기
   ============================================================ */

function exportBackup() {
  const payload = {
    app: '용돈기입장',
    version: 1,
    exportedAt: new Date().toISOString(),
    ledgerId,
    members: state.members,
    transactions: state.transactions,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `용돈기입장_백업_${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast('백업 파일을 저장했어요');
}

function sanitizeBackup(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.members) || !Array.isArray(raw.transactions)) {
    throw new Error('invalid backup');
  }
  const stamp = Date.now();

  const members = raw.members
    .filter((m) => m && typeof m === 'object')
    .map((m, i) => ({
      id: typeof m.id === 'string' && m.id ? m.id.slice(0, 80) : `member_${stamp.toString(36)}_${i}`,
      name: String(m.name ?? '이름 없음').trim().slice(0, 12) || '이름 없음',
      color: /^#[0-9a-fA-F]{6}$/.test(String(m.color)) ? m.color : MEMBER_PALETTE[i % MEMBER_PALETTE.length],
      order: Number.isFinite(Number(m.order)) ? Number(m.order) : i,
      createdAt: Number.isFinite(Number(m.createdAt)) ? Number(m.createdAt) : stamp + i,
    }));

  const memberIds = new Set(members.map((m) => m.id));
  const transactions = raw.transactions
    .filter((t) => t && typeof t === 'object' && memberIds.has(t.memberId))
    .map((t, i) => ({
      id: typeof t.id === 'string' && t.id ? t.id.slice(0, 80) : `tx_${stamp.toString(36)}_${i}`,
      memberId: t.memberId,
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(t.date)) ? t.date : todayStr(),
      type: t.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, Math.trunc(Number(t.amount) || 0)),
      description: String(t.description ?? '').slice(0, 40) || (t.type === 'income' ? '입금' : '지출'),
      createdAt: Number.isFinite(Number(t.createdAt)) ? Number(t.createdAt) : stamp + i,
      updatedAt: Number.isFinite(Number(t.updatedAt)) ? Number(t.updatedAt) : stamp + i,
    }));

  return { members, transactions };
}

async function handleImportFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    state.pendingImport = sanitizeBackup(parsed);
    renderImportConfirm();
  } catch (err) {
    console.warn('[app] 백업 파일을 읽을 수 없음', err);
    state.pendingImport = null;
    renderImportConfirm();
    showToast('백업 파일을 읽을 수 없어요. 이 앱에서 내보낸 JSON 파일인지 확인해주세요');
  }
}

async function applyImport() {
  if (!state.pendingImport) return;
  const data = state.pendingImport;
  const applyBtn = el('import-confirm-apply');
  applyBtn.disabled = true;
  try {
    await store.replaceAll(data);
    state.pendingImport = null;
    state.confirmDeleteMemberId = null;
    render();
    showToast(`백업 데이터를 가져왔어요 (사용자 ${data.members.length}명 · 내역 ${data.transactions.length}건)`);
  } catch (err) {
    console.error('[app] 백업 가져오기 실패', err);
    showToast('가져오기에 실패했어요. 연결을 확인하고 다시 시도해주세요');
  } finally {
    applyBtn.disabled = false;
  }
}

/* ============================================================
   이벤트 연결
   ============================================================ */

function bindEvents() {
  // 헤더 / 탭
  el('btn-quick-add-user').addEventListener('click', () => openUserSheet(null));
  el('btn-back').addEventListener('click', () => setView('home'));
  el('nav-home').addEventListener('click', () => setView('home'));
  el('nav-history').addEventListener('click', () => setView('history'));
  el('nav-settings').addEventListener('click', () => setView('settings'));

  // 홈: 사용자 카드 / 상세 보기 / 내역 행 / FAB
  el('member-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-member-id]');
    if (card) {
      state.selectedMemberId = card.dataset.memberId;
      render();
    }
  });

  el('btn-ledger-more').addEventListener('click', () => setView('history'));

  el('tx-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-tx-id]');
    if (row) openTxSheet(row.dataset.txId);
  });

  el('fab').addEventListener('click', () => openTxSheet(null));

  // 내역(상세 조회) 탭: 사용자 칩 / 필터 칩 / 목록 행
  el('history-member-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-member-id]');
    if (!chip) return;
    const id = chip.dataset.memberId;
    if (!state.members.some((m) => m.id === id)) return;
    state.selectedMemberId = id;
    render();
  });

  el('chip-history-period').addEventListener('click', openFilterSheet);
  el('chip-history-type').addEventListener('click', openFilterSheet);
  el('btn-filter-open').addEventListener('click', openFilterSheet);

  el('history-list').addEventListener('click', (e) => {
    const row = e.target.closest('[data-tx-id]');
    if (row) openTxSheet(row.dataset.txId);
  });

  // 조회 필터 시트
  el('filter-close').addEventListener('click', closeFilterSheet);
  el('filter-backdrop').addEventListener('click', (e) => { if (e.target === el('filter-backdrop')) closeFilterSheet(); });
  el('filter-period-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-period]');
    if (btn) onFilterPeriodPick(btn.dataset.period);
  });
  el('filter-start').addEventListener('input', onFilterDateEdited);
  el('filter-end').addEventListener('input', onFilterDateEdited);
  el('filter-start').addEventListener('change', onFilterDateEdited);
  el('filter-end').addEventListener('change', onFilterDateEdited);
  el('filter-type-seg').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-type-filter]');
    if (btn) onFilterTypePick(btn.dataset.typeFilter);
  });
  el('filter-apply').addEventListener('click', applyFilterDraft);

  // 내역 시트
  el('tx-close').addEventListener('click', closeTxSheet);
  el('tx-backdrop').addEventListener('click', (e) => { if (e.target === el('tx-backdrop')) closeTxSheet(); });

  el('seg-income').addEventListener('click', () => {
    state.txType = 'income';
    el('tx-desc').placeholder = '예) 용돈 입금, 심부름 보상';
    updateTxTypeUI();
    updateTxPreview();
  });
  el('seg-expense').addEventListener('click', () => {
    state.txType = 'expense';
    el('tx-desc').placeholder = '예) 편의점 간식, 카페 커피';
    updateTxTypeUI();
    updateTxPreview();
  });

  el('tx-amount').addEventListener('input', (e) => handleTxAmountInput(e.target));
  el('tx-desc').addEventListener('input', () => { el('tx-error').textContent = ''; });

  el('tx-member-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-member-id]');
    if (!chip) return;
    state.txMemberId = chip.dataset.memberId;
    renderTxChips();
    updateTxPreview();
  });

  el('tx-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submitTxForm();
  });

  el('tx-delete').addEventListener('click', () => {
    el('tx-actions').hidden = true;
    el('tx-delete-confirm').hidden = false;
  });
  el('tx-delete-cancel').addEventListener('click', () => {
    el('tx-delete-confirm').hidden = true;
    el('tx-actions').hidden = false;
  });
  el('tx-delete-confirm-btn').addEventListener('click', confirmDeleteTx);

  // 사용자 시트
  el('user-close').addEventListener('click', closeUserSheet);
  el('user-cancel').addEventListener('click', closeUserSheet);
  el('user-backdrop').addEventListener('click', (e) => { if (e.target === el('user-backdrop')) closeUserSheet(); });
  el('user-name').addEventListener('input', () => {
    el('user-error').textContent = '';
    updateUserPreview();
  });
  el('user-colors').addEventListener('click', (e) => {
    const swatch = e.target.closest('[data-color]');
    if (!swatch) return;
    state.userColor = swatch.dataset.color;
    renderUserColorSwatches();
    updateUserPreview();
  });
  el('user-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submitUserForm();
  });

  // 설정: 사용자 관리
  el('btn-settings-add-user').addEventListener('click', () => openUserSheet(null));

  el('settings-user-list').addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;
    const row = actionBtn.closest('[data-member-id]');
    if (!row) return;
    const id = row.dataset.memberId;
    const action = actionBtn.dataset.action;

    if (action === 'edit-member') {
      openUserSheet(id);
    } else if (action === 'delete-member') {
      if (state.members.length <= 1) {
        showToast('사용자가 최소 1명은 있어야 해요');
        return;
      }
      state.confirmDeleteMemberId = state.confirmDeleteMemberId === id ? null : id;
      renderUserList();
    } else if (action === 'cancel-delete-member') {
      state.confirmDeleteMemberId = null;
      renderUserList();
    } else if (action === 'confirm-delete-member') {
      confirmDeleteMember(id);
    }
  });

  // 설정: 보안
  el('switch-lock').addEventListener('click', toggleLockSetting);
  el('switch-bio').addEventListener('click', toggleBioSetting);
  el('btn-change-pin').addEventListener('click', changePinFlow);

  // 설정: 백업
  el('btn-export').addEventListener('click', exportBackup);
  el('btn-import').addEventListener('click', () => {
    el('file-import').value = '';
    el('file-import').click();
  });
  el('file-import').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    handleImportFile(file);
  });
  el('import-confirm-cancel').addEventListener('click', () => {
    state.pendingImport = null;
    renderImportConfirm();
  });
  el('import-confirm-apply').addEventListener('click', applyImport);

  // PIN 모달
  el('pin-keypad').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-key]');
    if (btn) pinModalKeyPress(btn.dataset.key);
  });
  el('pin-modal-cancel').addEventListener('click', () => closePinModal(true));
  el('pin-modal').addEventListener('click', (e) => {
    if (e.target === el('pin-modal')) closePinModal(true);
  });

  // 잠금 화면 키패드
  el('lock-keypad').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-key]');
    if (btn) lockKeyPress(btn.dataset.key);
  });

  // Esc: 열려 있는 것부터 차례로 닫기
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (pinModal.active) { closePinModal(true); return; }
    if (!el('filter-backdrop').hidden) { closeFilterSheet(); return; }
    if (!el('user-backdrop').hidden) { closeUserSheet(); return; }
    if (!el('tx-backdrop').hidden) { closeTxSheet(); return; }
    if (state.pendingImport) { state.pendingImport = null; renderImportConfirm(); }
  });

  // 백그라운드에 30초 이상 있다가 돌아오면 다시 잠금
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    if (!hiddenAt) return;
    const elapsed = Date.now() - hiddenAt;
    hiddenAt = 0;
    if (elapsed >= LOCK_AFTER_HIDDEN_MS && Security.isLockEnabled() && !lockState.locked) {
      showLockScreen();
    }
  });
}

/* ============================================================
   서비스 워커 · 초기화
   ============================================================ */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const localHost = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!(window.isSecureContext || location.protocol === 'https:' || localHost)) return;
  navigator.serviceWorker.register('./sw.js').catch((err) => {
    console.warn('[app] 서비스 워커 등록 실패(앱은 정상 동작)', err);
  });
}

async function init() {
  store = new LedgerStore({ onData: handleData, onStatus: handleStatus });

  renderLockKeypad();
  renderPinModalKeypad();
  bindEvents();

  // 첫 페인트 (데이터 로드 전 기본 상태)
  if (isFirebaseConfigured()) {
    state.storeStatus = 'connecting';
    state.storeMode = 'firebase';
  }
  render();

  // 생체인식 지원 여부 확인
  Security.isBiometricSupported().then((supported) => {
    state.bioChecked = true;
    state.bioSupported = supported;
    renderSecuritySettings();
  });

  // 잠금이 켜져 있으면 앱 실행 시 바로 잠금 화면
  if (Security.isLockEnabled()) {
    showLockScreen();
  }

  await store.start();
  registerServiceWorker();
}

document.addEventListener('DOMContentLoaded', init, { once: true });
if (document.readyState !== 'loading') {
  document.removeEventListener('DOMContentLoaded', init);
  init();
}
