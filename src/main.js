import './styles.css';
import './views.css';
import * as S from './store.js';
import * as Sync from './sync.js';
import { esc, icon, KINDS, modal, uid, toast, promptBox, today, fmtDate } from './ui.js';
import { bindCommon, openCapture, openNote, kindBadge } from './components.js';
import { plain } from './nlp.js';

import * as Today from './views/today.js';
import * as Calendar from './views/calendar.js';
import * as Future from './views/future.js';
import * as Inbox from './views/inbox.js';
import * as Board from './views/board.js';
import * as MapV from './views/map.js';
import * as Insights from './views/insights.js';
import * as Canvas from './views/canvas.js';
import * as Goals from './views/goals.js';
import * as Project from './views/project.js';
import * as Doc from './views/doc.js';
import * as Settings from './views/settings.js';

const ROUTES = {
  today: Today, calendar: Calendar, future: Future, inbox: Inbox, board: Board, map: MapV, insights: Insights,
  canvas: Canvas, goals: Goals, goal: Goals, project: Project, doc: Doc, settings: Settings,
};
const NAV = [
  ['today', '오늘', 'sun'],
  ['inbox', '인박스', 'inbox'],
  ['calendar', '캘린더', 'calendar-days'],
  ['future', '미래 계획', 'telescope'],
  ['goals', '목표', 'target'],
  ['board', '생각 보드', 'layout-grid'],
  ['map', '지식 지도', 'sparkles'],
  ['insights', '관심사 발견', 'radar'],
  ['canvas', '캔버스', 'shapes'],
];
const PROJECT_COLORS = ['#c9b9ff', '#ffa8bf', '#7fd6b4', '#9dbcff', '#ffd66b', '#ffbf9b', '#b5e48c', '#f2b5ff'];

const main = document.getElementById('main');
const side = document.getElementById('side');
const tabbar = document.getElementById('tabbar');
let current = { name: '', arg: '', mod: null, cleanup: null };

// ---------- 테마 ----------
export function applyTheme() {
  const set = S.meta('settings', {});
  const theme = set.theme || 'lavender';
  document.documentElement.dataset.theme = theme;
  const r = document.documentElement.style;
  r.setProperty('--doc-font', { sans: "'Pretendard Variable', Pretendard, sans-serif", serif: "'Gowun Batang', 'Nanum Myeongjo', serif", myeongjo: "'Nanum Myeongjo', 'Gowun Batang', serif" }[set.docFont || 'sans']);
  r.setProperty('--doc-size', (set.docSize || 17) + 'px');
  r.setProperty('--doc-lh', set.docLh || (set.docFont && set.docFont !== 'sans' ? 1.95 : 1.8));
  r.setProperty('--doc-width', (set.docWidth || 720) + 'px');
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg || '#f8f5fd');
}

// ---------- 사이드바 ----------
function renderSide() {
  const inboxN = S.all('notes').filter((n) => n.inbox).length;
  const projects = S.all('projects').sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
  const docs = S.all('docs');
  const open = new Set(S.meta('openProjects', []));
  const st = Sync.status;
  const conf = Sync.getConf();
  side.innerHTML = `
    <div class="brand"><span class="brand-mark"></span><b>몽글</b><span class="sp"></span>
      <button class="icon-btn" data-side="search" aria-label="검색 (Ctrl+K)" title="검색 Ctrl+K">${icon('search')}</button>
      <button class="icon-btn hide-m" data-side="collapse" aria-label="메뉴 접기">${icon('panel-left-close')}</button></div>
    <button class="capture-btn" data-side="capture">${icon('feather')}<span>빠르게 적기</span><kbd>${isMac() ? '⌘' : 'Ctrl'} J</kbd></button>
    ${NAV.map(([k, label, ic]) => `<a class="nav-a ${isActive(k) ? 'on' : ''}" href="#${k}">${icon(ic)}<span>${label}</span>${k === 'inbox' && inboxN ? `<span class="count">${inboxN}</span>` : ''}</a>`).join('')}
    <div class="nav-sec"><span>프로젝트</span><button class="icon-btn" data-side="new-project" aria-label="새 프로젝트">${icon('plus', 16)}</button></div>
    ${projects.length ? '' : `<button class="nav-a muted" data-side="new-project">${icon('folder-plus')}<span>첫 프로젝트 만들기</span></button>`}
    ${projects.map((p) => {
      const pd = docs.filter((d) => d.projectId === p.id).sort((a, b) => b.updatedAt - a.updatedAt);
      const isOpen = open.has(p.id);
      return `<div class="proj-row">
        <a class="nav-a ${current.name === 'project' && current.arg === p.id ? 'on' : ''}" href="#project/${p.id}">
          <span class="tw" data-side="toggle-proj" data-id="${p.id}" role="button" aria-label="펼치기">${icon(isOpen ? 'chevron-down' : 'chevron-right', 14)}</span>
          <span class="proj-dot" style="background:${esc(p.color)}"></span><span>${esc(p.name)}</span><span class="count" style="background:none">${pd.length || ''}</span></a>
        ${isOpen ? pd.map((d) => `<a class="nav-a nav-sub ${current.name === 'doc' && current.arg === d.id ? 'on' : ''}" href="#doc/${d.id}">${icon('file-text', 15)}<span>${esc(d.title || '제목 없음')}</span></a>`).join('') + `<button class="nav-a nav-sub muted" data-side="new-doc" data-id="${p.id}">${icon('plus', 15)}<span>새 문서</span></button>` : ''}
      </div>`;
    }).join('')}
    <div class="side-foot">
      <a class="nav-a ${isActive('settings') ? 'on' : ''}" href="#settings">${icon('settings-2')}<span>설정 · 테마 · 동기화</span></a>
      <div class="sync-pill" title="${esc(st.msg)}"><span class="sync-dot ${conf.token ? st.state : ''}"></span>${conf.token ? { ok: '클라우드에 저장됨', syncing: '동기화 중…', error: '동기화 오류', offline: '오프라인', off: '동기화 대기' }[st.state] || '동기화 대기' : '이 기기에만 저장 중'}</div>
    </div>`;
  tabbar.innerHTML = `
    <a href="#today" class="${isActive('today') ? 'on' : ''}">${icon('sun', 22)}오늘</a>
    <a href="#calendar" class="${isActive('calendar') ? 'on' : ''}">${icon('calendar-days', 22)}캘린더</a>
    <button class="fab" data-side="capture" aria-label="빠르게 적기">${icon('plus', 26)}</button>
    <a href="#inbox" class="${isActive('inbox') ? 'on' : ''}">${icon('inbox', 22)}인박스</a>
    <button data-side="menu">${icon('menu', 22)}더보기</button>`;
}
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const isActive = (k) => current.name === k || (k === 'goals' && current.name === 'goal');

async function sideAction(a, el) {
  switch (a) {
    case 'capture': closeDrawer(); openCapture(); break;
    case 'search': closeDrawer(); openSearch(); break;
    case 'collapse': document.body.classList.add('side-closed'); S.setMeta('sideClosed', true); renderView(); break;
    case 'menu': document.body.classList.add('side-open'); document.getElementById('scrim').hidden = false; break;
    case 'new-project': {
      const name = await promptBox('새 프로젝트 이름', '', '만들기');
      if (!name) return;
      const p = S.put('projects', { id: uid(), name, color: PROJECT_COLORS[S.all('projects').length % PROJECT_COLORS.length] });
      location.hash = 'project/' + p.id;
      break;
    }
    case 'new-doc': {
      const d = S.put('docs', { id: uid(), projectId: el.dataset.id, title: '', html: '' });
      location.hash = 'doc/' + d.id;
      break;
    }
    case 'toggle-proj': {
      const open = new Set(S.meta('openProjects', []));
      open.has(el.dataset.id) ? open.delete(el.dataset.id) : open.add(el.dataset.id);
      S.setMeta('openProjects', [...open]);
      break;
    }
  }
}
function closeDrawer() { document.body.classList.remove('side-open'); document.getElementById('scrim').hidden = true; }
side.addEventListener('click', (e) => {
  const b = e.target.closest('[data-side]');
  if (b) { if (b.dataset.side === 'toggle-proj') e.preventDefault(); sideAction(b.dataset.side, b); return; }
  if (e.target.closest('a')) closeDrawer();
});
tabbar.addEventListener('click', (e) => { const b = e.target.closest('[data-side]'); if (b) sideAction(b.dataset.side, b); });
document.getElementById('scrim').onclick = closeDrawer;

main.addEventListener('click', (e) => {
  if (e.target.closest('[data-top="menu"]')) {
    if (document.body.classList.contains('side-closed') && innerWidth > 820) { document.body.classList.remove('side-closed'); S.setMeta('sideClosed', false); renderView(); }
    else sideAction('menu');
  }
});

// ---------- 라우터 ----------
function parseHash() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'today';
  const [name, ...rest] = h.split('/');
  return { name: ROUTES[name] ? name : 'today', arg: rest.join('/') };
}
function route() {
  const { name, arg } = parseHash();
  current.cleanup?.();
  current = { name, arg, mod: ROUTES[name], cleanup: null };
  main.scrollTop = 0;
  renderView();
  renderSide();
}
function renderView() {
  const { mod, arg, name } = current;
  if (!mod) return;
  const st = main.scrollTop;
  current.cleanup?.();
  current.cleanup = mod.render(main, arg, name) || null;
  main.scrollTop = st;
}
window.addEventListener('hashchange', route);

// 데이터가 바뀌면: 사이드바는 항상, 화면은 입력 중이 아닐 때만 다시 그림
let pendingView = false;
S.on((kinds) => {
  renderSide();
  if (kinds.has('meta') && kinds.size === 1) { applyTheme(); }
  if (current.mod?.live === false) { current.mod.onData?.(kinds); return; }
  if (isTyping()) { pendingView = true; return; }
  renderView();
});
const isTyping = () => { const a = document.activeElement; return a && main.contains(a) && (a.matches('input,textarea,select,[contenteditable=true]')); };
main.addEventListener('focusout', () => setTimeout(() => { if (pendingView && !isTyping() && !document.querySelector('.modal-wrap')) { pendingView = false; renderView(); } }, 120));
document.getElementById('layer').addEventListener('click', () => setTimeout(() => { if (pendingView && !document.querySelector('.modal-wrap')) { pendingView = false; renderView(); } }, 50));
Sync.onStatus(renderSide);

bindCommon(main);
bindCommon(document.getElementById('layer'));

// ---------- 검색 (Ctrl+K) ----------
function openSearch() {
  modal(`<div class="search-box">${icon('search', 18)}<input class="cap-input" style="font-size:18px;min-height:0" placeholder="생각, 문서, 프로젝트, 목표 검색" autofocus></div><div class="search-res"></div>`, {
    wide: true,
    onMount(m, close) {
      const inp = m.querySelector('input'), res = m.querySelector('.search-res');
      let sel = 0, hits = [];
      const draw = () => {
        const q = inp.value.trim().toLowerCase();
        const pool = [
          ...S.all('notes').map((n) => ({ t: n.text, sub: KINDS[n.kind]?.label, kind: n.kind, go: () => openNote(n.id), at: n.updatedAt })),
          ...S.all('docs').map((d) => ({ t: d.title || '제목 없음', sub: plain(d.html).slice(0, 80), ic: 'file-text', go: () => (location.hash = 'doc/' + d.id), at: d.updatedAt, body: plain(d.html) })),
          ...S.all('projects').map((p) => ({ t: p.name, sub: '프로젝트', ic: 'folder', go: () => (location.hash = 'project/' + p.id), at: p.updatedAt })),
          ...S.all('goals').map((g) => ({ t: g.title, sub: '목표', ic: 'target', go: () => (location.hash = 'goal/' + g.id), at: g.updatedAt })),
          ...S.all('canvases').map((c) => ({ t: c.name, sub: '캔버스', ic: 'shapes', go: () => (location.hash = 'canvas/' + c.id), at: c.updatedAt })),
        ];
        hits = (q ? pool.filter((x) => (x.t + ' ' + (x.body || x.sub || '')).toLowerCase().includes(q)) : pool).sort((a, b) => b.at - a.at).slice(0, 30);
        sel = Math.min(sel, Math.max(0, hits.length - 1));
        res.innerHTML = hits.length ? hits.map((h, i) => `<button class="s-hit ${i === sel ? 'on' : ''}" data-i="${i}">${h.kind ? kindBadge(h.kind) : icon(h.ic, 16)}<span class="s-t">${esc(h.t.slice(0, 120))}</span><span class="muted small s-sub">${h.kind ? '' : esc(h.sub || '')}</span></button>`).join('') : `<p class="muted" style="padding:10px">찾는 내용이 없어요. Enter를 누르면 이 내용으로 새 메모를 만들어요.</p>`;
      };
      inp.oninput = () => { sel = 0; draw(); };
      inp.onkeydown = (e) => {
        if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, hits.length - 1); draw(); e.preventDefault(); }
        if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          if (hits[sel]) { close(); hits[sel].go(); }
          else if (inp.value.trim()) { S.newNote({ text: inp.value.trim() }); close(); toast('인박스에 담았어요'); }
        }
      };
      res.onclick = (e) => { const b = e.target.closest('.s-hit'); if (b) { close(); hits[+b.dataset.i].go(); } };
      draw();
    },
  });
}

// ---------- 단축키 ----------
document.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && (e.key === 'j' || e.key === 'J')) { e.preventDefault(); if (!document.querySelector('.cap-input')) openCapture(); }
  if (mod && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (!document.querySelector('.search-box')) openSearch(); }
  if (mod && e.key === '\\') { e.preventDefault(); document.body.classList.toggle('side-closed'); S.setMeta('sideClosed', document.body.classList.contains('side-closed')); renderView(); }
});

// ---------- 시작 ----------
async function boot() {
  await S.init();
  if (S.meta('sideClosed', false)) document.body.classList.add('side-closed');
  applyTheme();
  route();
  Sync.startAuto();
  setupPlatform();
  if (S.meta('settings', {}).openCapture || /capture=1/.test(location.search)) setTimeout(openCapture, 300);
  if (!S.meta('welcomed', false)) { S.setMeta('welcomed', true); welcome(); }
}

function welcome() {
  modal(`<h3 class="m-title">몽글에 오신 걸 환영해요</h3>
    <div class="welcome">
      <p>카톡 나와의 채팅에 쓰듯 아무렇게나 적으면, 날짜와 종류를 알아서 정리해요.</p>
      <ul>
        <li><b>${isMac() ? '⌘' : 'Ctrl'}+J</b> 또는 아래 <b>+</b> 버튼으로 3초 만에 기록</li>
        <li>「내일 3시 치과」, 「3개월 후 이사 준비」, 「매달 25일 적금 50만원」처럼 적으면 캘린더에 올라가요</li>
        <li>쌓인 메모는 <b>인박스</b>에서 한꺼번에 정리하고, <b>관심사 발견</b>에서 반복되는 생각을 찾아봐요</li>
        <li>지금은 이 기기에만 저장돼요. 여러 기기에서 쓰려면 <b>설정 → 동기화</b>에서 GitHub 비공개 레포를 연결해요</li>
      </ul>
    </div>
    <div class="row end"><button class="btn primary" data-close>시작하기</button></div>`);
}

// 데스크톱(Tauri)·iPhone(Capacitor)·웹(PWA) 별 연결
async function setupPlatform() {
  if (window.__TAURI_INTERNALS__) {
    try {
      const { register } = await import('@tauri-apps/plugin-global-shortcut');
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const key = S.meta('settings', {}).globalKey || 'CommandOrControl+Shift+Space';
      await register(key, async (ev) => {
        if (ev.state && ev.state !== 'Pressed') return;
        const w = getCurrentWindow();
        await w.show(); await w.unminimize(); await w.setFocus();
        if (!document.querySelector('.cap-input')) openCapture();
      });
    } catch (e) { console.warn('전역 단축키 등록 실패', e); }
  } else if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.Capacitor) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

boot();
