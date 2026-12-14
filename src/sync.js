// GitHub 비공개 레포를 무료 클라우드 저장소로 씁니다.
// 데이터: <branch>의 monggle/data.json, 이미지: monggle/img/<id>.txt (dataURL)
// 병합: 항목별 updatedAt이 더 최신인 쪽이 이깁니다(삭제도 기록으로 남아 전파됨).
import * as S from './store.js';

const API = 'https://api.github.com';
const DATA_PATH = 'monggle/data.json';
const IMG_DIR = 'monggle/img';

export const getConf = () => S.meta('sync', { owner: '', repo: '', branch: 'monggle-data', token: '', auto: true });
export const status = { state: 'off', at: S.meta('syncAt', 0), msg: '' };
const subs = new Set();
export const onStatus = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const setStatus = (state, msg = '') => { status.state = state; status.msg = msg; subs.forEach((f) => f(status)); };

const b64enc = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

async function gh(conf, path, opts = {}) {
  const r = await fetch(`${API}/repos/${conf.owner}/${conf.repo}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${conf.token}`, Accept: opts.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (r.status === 404) return null;
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    const err = new Error(r.status === 401 ? '토큰이 올바르지 않거나 만료됐어요' : r.status === 403 ? '토큰에 이 레포 쓰기 권한이 없어요' : `GitHub 오류 ${r.status}`);
    err.status = r.status; err.body = t; throw err;
  }
  return opts.accept === 'application/vnd.github.raw' ? r.text() : r.json();
}

async function ensureBranch(conf) {
  const ok = await gh(conf, `/branches/${encodeURIComponent(conf.branch)}`);
  if (ok) return;
  const repo = await gh(conf, '');
  if (!repo) throw new Error('레포를 찾을 수 없어요. 이름과 토큰 권한을 확인해 주세요');
  const def = await gh(conf, `/git/ref/heads/${repo.default_branch}`);
  if (!def) {
    // 빈 레포: 첫 파일을 만들면 브랜치가 생깁니다
    await gh(conf, `/contents/monggle/README.md`, { method: 'PUT', body: JSON.stringify({ message: '몽글 데이터 저장소 시작', content: b64enc('# 몽글 데이터\n앱이 자동으로 관리하는 파일이에요.\n'), branch: conf.branch }) });
    return;
  }
  await gh(conf, '/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${conf.branch}`, sha: def.object.sha }) });
}

async function readData(conf) {
  const meta = await gh(conf, `/contents/${DATA_PATH}?ref=${encodeURIComponent(conf.branch)}`);
  if (!meta) return { sha: null, data: null };
  let text;
  if (meta.content && meta.encoding === 'base64') text = b64dec(meta.content);
  else text = await gh(conf, `/contents/${DATA_PATH}?ref=${encodeURIComponent(conf.branch)}`, { accept: 'application/vnd.github.raw' });
  return { sha: meta.sha, data: JSON.parse(text) };
}

function merge(remote) {
  let pulled = 0;
  for (const k of S.KINDS_OF_DATA) {
    for (const row of remote?.data?.[k] || []) {
      const cur = S.raw(k).find((x) => x.id === row.id);
      if (!cur || (row.updatedAt || 0) > (cur.updatedAt || 0)) { S.applyRemote(k, row); pulled++; }
    }
  }
  const out = { app: 'monggle', v: 1, at: Date.now(), data: {} };
  for (const k of S.KINDS_OF_DATA) out.data[k] = S.raw(k);
  return { out, pulled };
}

let running = null;
let again = false;
export function syncNow() {
  if (running) { again = true; return running; }
  running = run().finally(() => { running = null; if (again) { again = false; syncNow(); } });
  return running;
}

async function run() {
  const conf = getConf();
  if (!conf.owner || !conf.repo || !conf.token) { setStatus('off'); return; }
  if (!navigator.onLine) { setStatus('offline', '오프라인이라 연결되면 다시 동기화할게요'); return; }
  setStatus('syncing');
  try {
    await ensureBranch(conf);
    for (let attempt = 0; attempt < 3; attempt++) {
      const { sha, data } = await readData(conf);
      const { out, pulled } = merge(data);
      const json = JSON.stringify(out);
      const remoteSame = data && JSON.stringify({ ...data, at: 0 }) === JSON.stringify({ ...out, at: 0 });
      if (!remoteSame) {
        try {
          await gh(conf, `/contents/${DATA_PATH}`, { method: 'PUT', body: JSON.stringify({ message: `sync ${new Date().toISOString()}`, content: b64enc(json), branch: conf.branch, ...(sha ? { sha } : {}) }) });
        } catch (e) {
          if (e.status === 409 || e.status === 422) continue; // 다른 기기가 먼저 저장함 → 다시 병합
          throw e;
        }
      }
      await syncImages(conf);
      S.setMeta('syncAt', Date.now());
      status.at = Date.now();
      setStatus('ok', pulled ? `${pulled}개 항목을 받아왔어요` : '');
      return;
    }
    throw new Error('다른 기기와 동시에 저장 중이에요. 잠시 후 다시 시도해 주세요');
  } catch (e) {
    console.warn(e);
    setStatus('error', e.message || '동기화하지 못했어요');
  }
}

async function syncImages(conf) {
  const list = (await gh(conf, `/contents/${IMG_DIR}?ref=${encodeURIComponent(conf.branch)}`)) || [];
  const remote = new Set(list.filter((f) => f.type === 'file').map((f) => f.name.replace(/\.txt$/, '')));
  const local = new Set(S.blobIds());
  // 올리기
  for (const id of local) {
    if (remote.has(id)) continue;
    const data = S.getBlob(id);
    if (!data) continue;
    await gh(conf, `/contents/${IMG_DIR}/${id}.txt`, { method: 'PUT', body: JSON.stringify({ message: `img ${id}`, content: b64enc(data), branch: conf.branch }) }).catch((e) => console.warn('이미지 업로드 실패', id, e));
  }
  // 받기 (참조 중인 것만)
  const needed = referencedBlobs();
  for (const id of remote) {
    if (local.has(id) || !needed.has(id)) continue;
    const text = await gh(conf, `/contents/${IMG_DIR}/${id}.txt?ref=${encodeURIComponent(conf.branch)}`, { accept: 'application/vnd.github.raw' }).catch(() => null);
    if (text) S.putBlobRaw({ id, data: text, at: Date.now() });
  }
}

function referencedBlobs() {
  const ids = new Set();
  const scan = (s) => { for (const m of String(s).matchAll(/(?:blob:|data-blob=")(b[0-9a-z]+)/g)) ids.add(m[1]); };
  for (const c of S.all('canvases')) for (const it of c.items || []) if (it.blob) ids.add(it.blob);
  for (const d of S.all('docs')) scan(d.html);
  for (const n of S.all('notes')) if (n.blob) ids.add(n.blob);
  return ids;
}

// 변경 후 5초 동안 조용하면 자동 동기화
let timer = null;
export function startAuto() {
  S.onDirty(() => {
    const c = getConf();
    if (!c.auto || !c.token) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, 5000);
  });
  window.addEventListener('online', () => getConf().token && syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && getConf().token) syncNow(); });
  if (getConf().token) setTimeout(syncNow, 800);
}
