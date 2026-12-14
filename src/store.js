// 로컬 우선 저장소: IndexedDB에 저장하고, 원하면 GitHub 비공개 레포로 동기화합니다.
// 모든 항목은 { id, createdAt, updatedAt, deleted? } 를 가지며, 동기화는 항목별 updatedAt 최신값 우선입니다.
import { uid, today } from './ui.js';

export const KINDS_OF_DATA = ['notes', 'docs', 'projects', 'canvases', 'goals', 'days'];
const STORES = [...KINDS_OF_DATA, 'blobs', 'meta'];
const DB_NAME = 'monggle';

let idb = null;
const mem = Object.fromEntries(STORES.map((s) => [s, new Map()]));
const listeners = new Set();

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function tx(store, mode, fn) {
  if (!idb) return Promise.resolve();
  return new Promise((res, rej) => {
    const t = idb.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
}

export async function init() {
  try {
    idb = await openDb();
    for (const s of STORES) {
      const rows = await new Promise((res, rej) => {
        const r = idb.transaction(s).objectStore(s).getAll();
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      for (const row of rows) mem[s].set(row.id, row);
    }
  } catch (e) {
    console.warn('IndexedDB를 열 수 없어 이번 세션은 메모리에만 저장합니다', e);
  }
}

export const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let emitQueued = false;
const changed = new Set();
function emit(kind) {
  changed.add(kind);
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => {
    emitQueued = false;
    const ks = new Set(changed); changed.clear();
    listeners.forEach((fn) => fn(ks));
  });
}

// ---------- 기본 CRUD ----------
export const all = (kind) => [...mem[kind].values()].filter((x) => !x.deleted);
export const raw = (kind) => [...mem[kind].values()];
export const get = (kind, id) => { const x = mem[kind].get(id); return x && !x.deleted ? x : null; };

export function put(kind, obj, { silent = false, keepTime = false } = {}) {
  const now = Date.now();
  const prev = mem[kind].get(obj.id);
  const row = { ...prev, ...obj, id: obj.id || uid(), createdAt: obj.createdAt || prev?.createdAt || now, updatedAt: keepTime ? obj.updatedAt || now : now };
  mem[kind].set(row.id, row);
  tx(kind, 'readwrite', (s) => s.put(row)).catch(console.warn);
  if (!silent) emit(kind);
  markDirty();
  return row;
}

export function remove(kind, id) {
  const prev = mem[kind].get(id);
  if (!prev) return;
  const row = { id, deleted: true, updatedAt: Date.now(), createdAt: prev.createdAt };
  mem[kind].set(id, row);
  tx(kind, 'readwrite', (s) => s.put(row)).catch(console.warn);
  emit(kind); markDirty();
  return prev;
}
export function restore(kind, prev) { put(kind, { ...prev, deleted: false }); }

// 동기화가 내려준 항목을 그대로 반영 (updatedAt 유지)
export function applyRemote(kind, row) {
  mem[kind].set(row.id, row);
  tx(kind, 'readwrite', (s) => s.put(row)).catch(console.warn);
  emit(kind);
}

// ---------- 메타 / 설정 ----------
export const meta = (id, fallback) => mem.meta.get(id)?.value ?? fallback;
export function setMeta(id, value) {
  mem.meta.set(id, { id, value });
  tx('meta', 'readwrite', (s) => s.put({ id, value })).catch(console.warn);
  emit('meta');
}

// ---------- 이미지 ----------
export function putBlob(dataUrl, id = 'b' + uid()) {
  const row = { id, data: dataUrl, at: Date.now() };
  mem.blobs.set(id, row);
  tx('blobs', 'readwrite', (s) => s.put(row)).catch(console.warn);
  markDirty();
  return id;
}
export const getBlob = (id) => mem.blobs.get(id)?.data || '';
export const blobIds = () => [...mem.blobs.keys()];
export function putBlobRaw(row) { mem.blobs.set(row.id, row); tx('blobs', 'readwrite', (s) => s.put(row)).catch(console.warn); }

// ---------- 동기화 트리거 ----------
let dirtyHook = null;
export const onDirty = (fn) => (dirtyHook = fn);
function markDirty() { dirtyHook?.(); }

// ---------- 생각(노트) 전용 ----------
// 같은 생각을 고칠 때, 마지막 버전에서 10분 넘게 지났거나 이유를 적으면 이전 내용을 타임라인에 남깁니다.
export function reviseNote(id, text, reason = '') {
  const n = get('notes', id);
  if (!n) return;
  if (text === n.text && !reason) return n;
  const history = [...(n.history || [])];
  const lastAt = n.textAt || n.createdAt;
  if (reason || Date.now() - lastAt > 10 * 60 * 1000) {
    history.push({ at: lastAt, text: n.text, reason: n.reason || '' });
    return put('notes', { id, text, history, textAt: Date.now(), reason });
  }
  return put('notes', { id, text, textAt: n.textAt || n.createdAt });
}

export function newNote(fields) {
  return put('notes', {
    id: uid(), kind: 'memo', text: '', tags: [], links: [], history: [], inbox: true,
    textAt: Date.now(), ...fields,
  });
}

// 반복 일정: 해당 날짜에 나타나야 하는지
export function occursOn(n, date) {
  if (!n.recur) return n.due === date;
  if (n.due && date < n.due) return false;
  if (n.recur.until && date > n.recur.until) return false;
  const d = new Date(date + 'T00:00');
  switch (n.recur.freq) {
    case 'day': return true;
    case 'week': return (n.recur.days || []).includes(d.getDay());
    case 'month': {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(n.recur.day, last);
    }
    case 'year': return n.due && date.slice(5) === n.due.slice(5);
    default: return false;
  }
}
export const isDoneOn = (n, date) => (n.recur ? (n.doneDates || []).includes(date) : !!n.done);

export function toggleDone(n, date = today()) {
  if (n.recur) {
    const set = new Set(n.doneDates || []);
    set.has(date) ? set.delete(date) : set.add(date);
    return put('notes', { id: n.id, doneDates: [...set] });
  }
  return put('notes', { id: n.id, done: !n.done, doneAt: !n.done ? Date.now() : null });
}

export function itemsOn(date) {
  return all('notes').filter((n) => (n.due || n.recur) && occursOn(n, date));
}

// ---------- 문서 버전 ----------
export function snapshotDoc(doc, html) {
  const versions = [...(doc.versions || [])];
  const last = versions[versions.length - 1];
  if (last && last.html === html) return versions;
  versions.push({ at: Date.now(), html });
  while (versions.length > 30) versions.shift();
  return versions;
}

// ---------- 백업 ----------
export function exportAll() {
  const out = { app: 'monggle', v: 1, at: Date.now(), data: {}, blobs: {} };
  for (const k of KINDS_OF_DATA) out.data[k] = raw(k);
  for (const [id, b] of mem.blobs) out.blobs[id] = b.data;
  return out;
}
export function importAll(obj) {
  if (!obj || obj.app !== 'monggle') throw new Error('몽글 백업 파일이 아니에요');
  let n = 0;
  for (const k of KINDS_OF_DATA) for (const row of obj.data[k] || []) {
    const cur = mem[k].get(row.id);
    if (!cur || (row.updatedAt || 0) > (cur.updatedAt || 0)) { applyRemote(k, row); n++; }
  }
  for (const [id, data] of Object.entries(obj.blobs || {})) if (!mem.blobs.has(id)) putBlobRaw({ id, data, at: Date.now() });
  markDirty();
  return n;
}
