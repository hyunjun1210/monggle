import * as S from '../store.js';
import { esc, icon, topbar, toast, uid, fmtTime, confirmBox, promptBox } from '../ui.js';
import { noteRow, saveCapture } from '../components.js';
import { plain } from '../nlp.js';

const COLORS = ['#c9b9ff', '#ffa8bf', '#7fd6b4', '#9dbcff', '#ffd66b', '#ffbf9b', '#b5e48c', '#f2b5ff'];
let tab = 'docs';

export function render(el, id) {
  const p = S.get('projects', id);
  if (!p) { el.innerHTML = `<div class="page">${topbar()}<div class="empty">프로젝트를 찾을 수 없어요.</div></div>`; return; }
  const docs = S.all('docs').filter((d) => d.projectId === id).sort((a, b) => b.updatedAt - a.updatedAt);
  const notes = S.all('notes').filter((n) => n.projectId === id);
  const tasks = notes.filter((n) => n.kind === 'todo' || n.due || n.recur).sort((a, b) => (!!a.done - !!b.done) || (a.due || '9').localeCompare(b.due || '9'));
  const thoughts = notes.filter((n) => !tasks.includes(n)).sort((a, b) => b.createdAt - a.createdAt);
  const canvases = S.all('canvases').filter((c) => c.projectId === id);
  const openT = tasks.filter((n) => !n.done && !n.recur).length;

  el.innerHTML = `<div class="page">
    ${topbar()}
    <div class="proj-head" style="--pc:${esc(p.color)}">
      <button class="proj-swatch" data-color aria-label="색 바꾸기"></button>
      <div class="grow">
        <input class="proj-name" value="${esc(p.name)}" aria-label="프로젝트 이름">
        <input class="proj-desc" value="${esc(p.desc || '')}" placeholder="이 프로젝트는 무엇인가요? (한 줄 설명)" aria-label="설명">
      </div>
      <button class="icon-btn" data-delp aria-label="프로젝트 삭제">${icon('trash-2', 18)}</button>
    </div>
    <div class="proj-stats"><span><b>${docs.length}</b> 문서</span><span><b>${openT}</b> 남은 할 일</span><span><b>${thoughts.length}</b> 생각</span></div>
    <form class="inline-cap">${icon('feather', 18)}<input class="input" placeholder="이 프로젝트에 할 일이나 생각 추가 — 예) 다음주 월요일 기획안 공유"><button class="btn primary sm">추가</button></form>
    <div class="row tabs">
      ${[['docs', '문서', docs.length], ['tasks', '할 일', tasks.length], ['thoughts', '생각', thoughts.length]].map(([k, l, n]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${l} <span>${n}</span></button>`).join('')}
      <span class="grow"></span>
      ${tab === 'docs' ? `<button class="btn sm primary" data-newdoc>${icon('file-plus', 15)}새 문서</button>` : ''}
      <button class="btn sm" data-canvas>${icon('shapes', 15)}${canvases.length ? '캔버스 열기' : '캔버스 만들기'}</button>
    </div>
    ${tab === 'docs' ? (docs.length ? `<div class="doc-grid">${docs.map((d) => `<a class="doc-card card" href="#doc/${d.id}"><b>${esc(d.title || '제목 없음')}</b><p>${esc(plain(d.html).trim().slice(0, 140) || '빈 문서')}</p><span class="muted small">${fmtTime(d.updatedAt)} 수정</span></a>`).join('')}</div>`
      : `<div class="empty"><b>첫 문서를 만들어요</b>계획서, 회의록, 아이디어 정리 무엇이든. 「/」를 누르면 제목, 체크리스트, 인용 같은 블록을 넣을 수 있어요.</div>`) : ''}
    ${tab === 'tasks' ? `<div class="list">${tasks.map((n) => noteRow(n)).join('') || '<div class="empty">할 일이 없어요</div>'}</div>` : ''}
    ${tab === 'thoughts' ? `<div class="list">${thoughts.map((n) => noteRow(n, { showDate: false })).join('') || '<div class="empty">이 프로젝트에 담긴 생각이 없어요</div>'}</div>` : ''}
  </div>`;

  const q = (s) => el.querySelector(s);
  q('.proj-name').onchange = (e) => S.put('projects', { id, name: e.target.value.trim() || p.name });
  q('.proj-desc').onchange = (e) => S.put('projects', { id, desc: e.target.value.trim() });
  q('[data-color]').onclick = () => { const i = COLORS.indexOf(p.color); S.put('projects', { id, color: COLORS[(i + 1) % COLORS.length] }); };
  el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(el, id); }));
  q('[data-newdoc]')?.addEventListener('click', () => { const d = S.put('docs', { id: uid(), projectId: id, title: '', html: '' }); location.hash = 'doc/' + d.id; });
  q('[data-canvas]').onclick = async () => {
    if (canvases.length) { location.hash = 'canvas/' + canvases[0].id; return; }
    const c = S.put('canvases', { id: uid(), projectId: id, name: p.name + ' 캔버스', items: [], edges: [], view: { x: 0, y: 0, k: 1 } });
    location.hash = 'canvas/' + c.id;
  };
  q('.inline-cap').onsubmit = (e) => {
    e.preventDefault();
    const inp = e.target.querySelector('input'); const v = inp.value.trim(); if (!v) return;
    inp.blur(); saveCapture(v, { projectId: id });
    S.all('notes').filter((n) => n.projectId === id && n.inbox && Date.now() - n.createdAt < 2000).forEach((n) => S.put('notes', { id: n.id, inbox: false }));
    toast('추가했어요');
    setTimeout(() => el.querySelector('.inline-cap input')?.focus(), 30);
  };
  q('[data-delp]').onclick = async () => {
    if (!(await confirmBox(`「${p.name}」 프로젝트를 삭제할까요? 문서 ${docs.length}개도 함께 삭제되고, 할 일과 생각은 프로젝트 없이 남아요.`))) return;
    docs.forEach((d) => S.remove('docs', d.id));
    notes.forEach((n) => S.put('notes', { id: n.id, projectId: null }));
    S.remove('projects', id);
    location.hash = 'today';
  };
}
void promptBox;
