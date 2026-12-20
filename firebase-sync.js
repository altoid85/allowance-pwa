/**
 * firebase-sync.js — 데이터 저장/실시간 동기화 계층
 *
 * - firebase-config.js 에 실제 Firebase 설정이 들어 있으면:
 *     Firebase SDK(v10 modular, CDN)를 동적으로 불러와 Firestore와 실시간(onSnapshot) 동기화합니다.
 * - 아직 설정이 없으면 (apiKey가 "YOUR_"로 시작):
 *     localStorage 기반 "로컬 데모 모드"로 동작합니다. (이 기기에서만 저장, 첫 실행 시 샘플 데이터)
 *
 * Firestore 데이터 모델
 *   ledgers/{ledgerId}/members/{memberId}
 *     { name: string, color: string, order: number, createdAt: number }
 *   ledgers/{ledgerId}/transactions/{txId}
 *     { memberId: string, date: 'YYYY-MM-DD', type: 'income' | 'expense',
 *       amount: integer, description: string, createdAt: number, updatedAt: number }
 */

import { firebaseConfig, ledgerId, FIREBASE_SDK_VERSION } from './firebase-config.js';

const LOCAL_DATA_KEY = 'allowance-pwa:data:v1';

export const MEMBER_PALETTE = [
  '#00B87C', '#3182F6', '#F04452', '#F59E0B',
  '#8B5CF6', '#EC4899', '#14B8A6', '#6366F1',
];

/** 실제 Firebase 설정이 입력되었는지 확인합니다. */
export function isFirebaseConfigured() {
  const c = firebaseConfig || {};
  const placeholder = (v) => !v || String(v).trim() === '' || String(v).trim().startsWith('YOUR_');
  return !placeholder(c.apiKey) && !placeholder(c.projectId) && !placeholder(c.appId);
}

/** 수입은 +, 지출은 - 로 바꾼 부호 있는 금액 */
export function signedAmountOf(tx) {
  const amt = Math.trunc(Number(tx && tx.amount) || 0);
  return tx && tx.type === 'income' ? amt : -amt;
}

function newId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 첫 로컬 데모 실행 때만 보여 주는 샘플 데이터 (석원 125,400원 / 민수 42,000원 / 영희 88,500원) */
function buildSampleData() {
  const now = new Date();
  const day = (offset, hour = 9, minute = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute, 0, 0);
  // 오늘 기록은 "지금보다 몇 분 전"으로 만들어 항상 새로 입력하는 기록이 맨 위에 오도록 함
  // (자정 직후에는 오늘이 유지되도록 분을 줄여서 계산)
  const minutesSinceMidnight = now.getHours() * 60 + now.getMinutes();
  const agoToday = (preferred) => new Date(now.getTime() - Math.max(1, Math.min(preferred, minutesSinceMidnight - 1)) * 60000);

  const members = [
    { id: 'member_seokwon', name: '석원', color: '#00B87C', order: 0, createdAt: day(-6, 8, 0).getTime() },
    { id: 'member_minsu', name: '민수', color: '#3182F6', order: 1, createdAt: day(-6, 8, 1).getTime() },
    { id: 'member_yeonghui', name: '영희', color: '#EC4899', order: 2, createdAt: day(-6, 8, 2).getTime() },
  ];

  const mkAt = (id, memberId, d, type, amount, description) => ({
    id,
    memberId,
    date: toDateStr(d),
    type,
    amount,
    description,
    createdAt: d.getTime(),
    updatedAt: d.getTime(),
  });
  const mk = (id, memberId, offset, hour, minute, type, amount, description) =>
    mkAt(id, memberId, day(offset, hour, minute), type, amount, description);

  const transactions = [
    // 석원: 150,000 - 3,200 - 4,500 - 8,500 + 10,000 - 12,400 - 6,000 = 125,400
    mk('tx_s1', 'member_seokwon', -4, 9, 0, 'income', 150000, '용돈 입금'),
    mk('tx_s2', 'member_seokwon', -3, 15, 10, 'expense', 3200, '편의점 간식'),
    mk('tx_s3', 'member_seokwon', -2, 10, 30, 'expense', 4500, '카페 커피'),
    mk('tx_s4', 'member_seokwon', -2, 17, 45, 'expense', 8500, '문구점'),
    mk('tx_s5', 'member_seokwon', -1, 11, 0, 'income', 10000, '심부름 보상'),
    mk('tx_s6', 'member_seokwon', -1, 19, 20, 'expense', 12400, '영화 관람'),
    mkAt('tx_s7', 'member_seokwon', agoToday(75), 'expense', 6000, '분식집'),
    // 민수: 50,000 - 3,500 - 4,500 = 42,000
    mk('tx_m1', 'member_minsu', -5, 9, 5, 'income', 50000, '용돈 입금'),
    mk('tx_m2', 'member_minsu', -3, 16, 0, 'expense', 3500, '간식'),
    mk('tx_m3', 'member_minsu', -1, 8, 20, 'expense', 4500, '버스 카드 충전'),
    // 영희: 100,000 - 5,500 - 2,000 + 6,000 - 4,000 - 6,000 = 88,500
    mk('tx_y1', 'member_yeonghui', -6, 9, 10, 'income', 100000, '용돈 입금'),
    mk('tx_y2', 'member_yeonghui', -4, 14, 0, 'expense', 5500, '문구점'),
    mk('tx_y3', 'member_yeonghui', -2, 13, 20, 'expense', 2000, '아이스크림'),
    mk('tx_y4', 'member_yeonghui', -1, 10, 0, 'income', 6000, '착한 일 보상'),
    mk('tx_y5', 'member_yeonghui', -1, 18, 0, 'expense', 4000, '쿠키'),
    mkAt('tx_y6', 'member_yeonghui', agoToday(40), 'expense', 6000, '버블티'),
  ];

  return { members, transactions };
}

export class LedgerStore {
  /**
   * @param {{ onData?: (state: {members: Array, transactions: Array}) => void,
   *           onStatus?: (status: string, mode: string, detail?: string) => void }} handlers
   */
  constructor({ onData, onStatus } = {}) {
    this.onData = onData || (() => {});
    this.onStatus = onStatus || (() => {});
    this.mode = 'local';           // 'local' | 'firebase'
    this.status = 'local';         // 'local' | 'connecting' | 'connected' | 'error'
    this.errorDetail = '';
    this.members = [];
    this.transactions = [];
    this._db = null;
    this._fs = null;
    this._unsubs = [];

    window.addEventListener('storage', (e) => {
      if (this.mode === 'local' && e.key === LOCAL_DATA_KEY && e.newValue) {
        try {
          const data = JSON.parse(e.newValue);
          if (Array.isArray(data.members) && Array.isArray(data.transactions)) {
            this.members = data.members;
            this.transactions = data.transactions;
            this._emit();
          }
        } catch { /* ignore malformed cross-tab updates */ }
      }
    });
  }

  get state() {
    return { members: this.members, transactions: this.transactions };
  }

  /* ====================== 시작 / 구독 ====================== */

  async start() {
    if (isFirebaseConfigured()) {
      this.mode = 'firebase';
      this._setStatus('connecting');
      try {
        await this._initFirebase();
        this._subscribeFirebase();
        return;
      } catch (err) {
        console.error('[firebase-sync] Firebase 초기화 실패 — 로컬 데모 모드로 전환합니다.', err);
        this.mode = 'local';
        this.errorDetail = 'Firebase 연결에 실패해 이 기기의 로컬 데모 모드로 동작 중이에요.';
        this._loadLocal(true);
        this._setStatus('local');
        this._emit();
        return;
      }
    }
    this.mode = 'local';
    this._loadLocal(true);
    this._setStatus('local');
    this._emit();
  }

  dispose() {
    this._unsubs.forEach((unsub) => { try { unsub(); } catch { /* noop */ } });
    this._unsubs = [];
  }

  async _initFirebase() {
    const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
    const [appMod, fsMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-firestore.js`),
    ]);
    const app = appMod.getApps && appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
    this._db = fsMod.getFirestore(app);
    this._fs = fsMod;
  }

  _subscribeFirebase() {
    const fs = this._fs;
    const db = this._db;
    let membersLoaded = false;
    let txLoaded = false;
    const maybeConnected = () => {
      if (membersLoaded && txLoaded) this._setStatus('connected');
    };

    this._unsubs.push(fs.onSnapshot(
      fs.collection(db, 'ledgers', ledgerId, 'members'),
      (snap) => {
        this.members = snap.docs
          .map((doc) => this._docToMember(doc.id, doc.data()))
          .sort((a, b) => (a.order - b.order) || (a.createdAt - b.createdAt));
        membersLoaded = true;
        maybeConnected();
        this._emit();
      },
      (err) => this._handleSnapshotError(err),
    ));

    this._unsubs.push(fs.onSnapshot(
      fs.collection(db, 'ledgers', ledgerId, 'transactions'),
      (snap) => {
        this.transactions = snap.docs.map((doc) => this._docToTx(doc.id, doc.data()));
        txLoaded = true;
        maybeConnected();
        this._emit();
      },
      (err) => this._handleSnapshotError(err),
    ));
  }

  _handleSnapshotError(err) {
    console.error('[firebase-sync] Firestore 구독 오류', err);
    if (err && err.code === 'permission-denied') {
      this.errorDetail = 'Firestore 보안 규칙에서 접근이 거부됐어요. firestore.rules를 배포했는지 확인해주세요.';
    } else {
      this.errorDetail = 'Firebase 연결을 확인해주세요. (네트워크 또는 firebase-config.js 설정)';
    }
    this._setStatus('error');
  }

  /* ====================== 로컬 데모 저장소 ====================== */

  _loadLocal(seedIfMissing = true) {
    try {
      const raw = localStorage.getItem(LOCAL_DATA_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.members) && Array.isArray(data.transactions)) {
          this.members = data.members;
          this.transactions = data.transactions;
          return;
        }
      }
    } catch (err) {
      console.warn('[firebase-sync] 로컬 데이터를 읽지 못했습니다. 샘플 데이터로 다시 시작합니다.', err);
    }
    if (!seedIfMissing) {
      this.members = [];
      this.transactions = [];
      return;
    }
    const sample = buildSampleData();
    this.members = sample.members;
    this.transactions = sample.transactions;
    this._saveLocal();
  }

  _saveLocal() {
    try {
      localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify({
        members: this.members,
        transactions: this.transactions,
      }));
    } catch (err) {
      console.error('[firebase-sync] 로컬 저장 실패', err);
    }
  }

  _emit() {
    this.onData({ members: this.members, transactions: this.transactions });
  }

  _setStatus(status) {
    this.status = status;
    this.onStatus(status, this.mode, this.errorDetail);
  }

  /* ====================== Firestore 도우미 ====================== */

  _memberRef(id) {
    return this._fs.doc(this._db, 'ledgers', ledgerId, 'members', id);
  }

  _txRef(id) {
    return this._fs.doc(this._db, 'ledgers', ledgerId, 'transactions', id);
  }

  _docToMember(id, d) {
    return {
      id,
      name: String(d.name ?? ''),
      color: typeof d.color === 'string' && d.color ? d.color : MEMBER_PALETTE[0],
      order: Number.isFinite(Number(d.order)) ? Number(d.order) : 0,
      createdAt: Number.isFinite(Number(d.createdAt)) ? Number(d.createdAt) : 0,
    };
  }

  _docToTx(id, d) {
    return {
      id,
      memberId: String(d.memberId ?? ''),
      date: typeof d.date === 'string' ? d.date : '',
      type: d.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, Math.trunc(Number(d.amount) || 0)),
      description: String(d.description ?? ''),
      createdAt: Number.isFinite(Number(d.createdAt)) ? Number(d.createdAt) : 0,
      updatedAt: Number.isFinite(Number(d.updatedAt)) ? Number(d.updatedAt) : 0,
    };
  }

  _memberDoc(member) {
    return { name: member.name, color: member.color, order: member.order, createdAt: member.createdAt };
  }

  _txDoc(tx) {
    return {
      memberId: tx.memberId,
      date: tx.date,
      type: tx.type,
      amount: tx.amount,
      description: tx.description,
      createdAt: tx.createdAt,
      updatedAt: tx.updatedAt,
    };
  }

  /** Firestore writeBatch를 400개 단위로 나눠 커밋합니다. */
  async _commitOps(ops) {
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = this._fs.writeBatch(this._db);
      for (const op of ops.slice(i, i + CHUNK)) {
        const ref = op.collection === 'members' ? this._memberRef(op.id) : this._txRef(op.id);
        if (op.type === 'delete') batch.delete(ref);
        else batch.set(ref, op.data);
      }
      await batch.commit();
    }
  }

  /* ====================== 사용자(멤버) ====================== */

  async addMember(input) {
    const now = Date.now();
    const name = String((input && input.name) || '').trim().slice(0, 12) || '이름 없음';
    const color = (input && input.color) || MEMBER_PALETTE[this.members.length % MEMBER_PALETTE.length];
    const nextOrder = this.members.reduce((max, m) => Math.max(max, Number(m.order) || 0), -1) + 1;
    const member = { id: newId('member'), name, color, order: nextOrder, createdAt: now };

    if (this.mode === 'firebase') {
      await this._fs.setDoc(this._memberRef(member.id), this._memberDoc(member));
    } else {
      this.members = [...this.members, member];
      this._saveLocal();
      this._emit();
    }
    return member;
  }

  async updateMember(id, patch) {
    const existing = this.members.find((m) => m.id === id);
    if (!existing) throw new Error('사용자를 찾을 수 없어요');
    const next = {
      ...existing,
      name: patch && patch.name !== undefined
        ? (String(patch.name).trim().slice(0, 12) || existing.name)
        : existing.name,
      color: (patch && patch.color) || existing.color,
    };
    if (this.mode === 'firebase') {
      await this._fs.updateDoc(this._memberRef(id), { name: next.name, color: next.color });
    } else {
      this.members = this.members.map((m) => (m.id === id ? next : m));
      this._saveLocal();
      this._emit();
    }
    return next;
  }

  async deleteMember(id) {
    const txIds = this.transactions.filter((t) => t.memberId === id).map((t) => t.id);
    if (this.mode === 'firebase') {
      const ops = [
        { type: 'delete', collection: 'members', id },
        ...txIds.map((txId) => ({ type: 'delete', collection: 'transactions', id: txId })),
      ];
      await this._commitOps(ops);
    } else {
      this.members = this.members.filter((m) => m.id !== id);
      this.transactions = this.transactions.filter((t) => t.memberId !== id);
      this._saveLocal();
      this._emit();
    }
  }

  /* ====================== 거래 내역 ====================== */

  async addTransaction(input) {
    const now = Date.now();
    const tx = {
      id: newId('tx'),
      memberId: String(input.memberId || ''),
      date: String(input.date || ''),
      type: input.type === 'income' ? 'income' : 'expense',
      amount: Math.max(0, Math.trunc(Number(input.amount) || 0)),
      description: String(input.description || '').trim().slice(0, 40),
      createdAt: now,
      updatedAt: now,
    };
    if (this.mode === 'firebase') {
      await this._fs.setDoc(this._txRef(tx.id), this._txDoc(tx));
    } else {
      this.transactions = [...this.transactions, tx];
      this._saveLocal();
      this._emit();
    }
    return tx;
  }

  async updateTransaction(id, patch) {
    const existing = this.transactions.find((t) => t.id === id);
    if (!existing) throw new Error('내역을 찾을 수 없어요');
    const next = {
      ...existing,
      memberId: patch.memberId !== undefined ? String(patch.memberId) : existing.memberId,
      date: patch.date !== undefined ? String(patch.date) : existing.date,
      type: patch.type !== undefined ? (patch.type === 'income' ? 'income' : 'expense') : existing.type,
      amount: patch.amount !== undefined ? Math.max(0, Math.trunc(Number(patch.amount) || 0)) : existing.amount,
      description: patch.description !== undefined ? String(patch.description || '').trim().slice(0, 40) : existing.description,
      updatedAt: Date.now(),
    };
    if (this.mode === 'firebase') {
      await this._fs.updateDoc(this._txRef(id), {
        memberId: next.memberId,
        date: next.date,
        type: next.type,
        amount: next.amount,
        description: next.description,
        updatedAt: next.updatedAt,
      });
    } else {
      this.transactions = this.transactions.map((t) => (t.id === id ? next : t));
      this._saveLocal();
      this._emit();
    }
    return next;
  }

  async deleteTransaction(id) {
    if (this.mode === 'firebase') {
      await this._fs.deleteDoc(this._txRef(id));
    } else {
      this.transactions = this.transactions.filter((t) => t.id !== id);
      this._saveLocal();
      this._emit();
    }
  }

  /* ====================== 백업 가져오기 (모든 데이터 교체) ====================== */

  async replaceAll({ members, transactions }) {
    if (this.mode === 'firebase') {
      const oldMemberIds = this.members.map((m) => m.id);
      const oldTxIds = this.transactions.map((t) => t.id);
      const newMemberIds = new Set(members.map((m) => m.id));
      const newTxIds = new Set(transactions.map((t) => t.id));
      const ops = [];
      oldMemberIds.filter((id) => !newMemberIds.has(id)).forEach((id) => {
        ops.push({ type: 'delete', collection: 'members', id });
      });
      oldTxIds.filter((id) => !newTxIds.has(id)).forEach((id) => {
        ops.push({ type: 'delete', collection: 'transactions', id });
      });
      members.forEach((m) => ops.push({ type: 'set', collection: 'members', id: m.id, data: this._memberDoc(m) }));
      transactions.forEach((t) => ops.push({ type: 'set', collection: 'transactions', id: t.id, data: this._txDoc(t) }));
      await this._commitOps(ops);
    } else {
      this.members = members;
      this.transactions = transactions;
      this._saveLocal();
      this._emit();
    }
  }
}
