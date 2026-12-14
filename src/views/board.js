import * as S from '../store.js';
import { esc, icon, KINDS, KIND_KEYS, topbar, toast, fmtTime, ymd, fmtDate } from '../ui.js';
import { kindBadge, whenLabel, diffWords } from '../components.js';

let tab = 'board';
let filterProj = '';
const ZONES = ['idea', 'todo', 'worry', 'dilemma'];
const ZONE_HINT = { idea: '해보고 싶은 것', todo: '해야 하는 것', worry: '마음에 걸리는 것', dilemma: '아직 못 정한 것' };

export function render(el) {
  let notes = S.all('notes');
  if (filterProj) notes = notes.filter((n) => n.projectId === filterProj);
  const projects = S.all('projects');

  // 최근 8주 종류별 흐름
  const weeks = Array.from({ length: 8 }, () => Object.fromEntries(KIND_KEYS.map((k) => [k, 0])));
  const now = Date.now();
  for (const n of notes) { const w = Math.floor((now - n.createdAt) / (7 * 864e5)); if (w < 8) weeks[7 - w][n.kind]++; }
  const maxW = Math.max(1, ...weeks.map((w) => Object.values(w).reduce((a, b) => a + b, 0)));
  const total = Object.fromEntries(KIND_KEYS.map((k) => [k, notes.filter((n) => n.kind === k && !(n.kind === 'todo' && n.done)).length]));

  el.innerHTML = `<div class="page">
    ${topbar()}
    <div class="page-head">
      <div><h1>생각 보드</h1><p class="sub">걱정, 할 일, 아이디어, 고민을 나눠 보고 카드를 끌어 옮겨 다시 분류해요.</p></div>
      <span class="sp"></span>
      <div class="seg"><button class="${tab === 'board' ? 'on' : ''}" data-tab="board">보드</button><button class="${tab === 'flow' ? 'on' : ''}" data-tab="flow">흐름</button></div>
      ${projects.length ? `<select class="input" style="width:auto;min-height:38px" aria-label="프로젝트로 거르기"><option value="">모든 생각</option>${projects.map((p) => `<option value="${p.id}" ${filterProj === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
    </div>
    <div class="weather card">
      <div class="w-split">${KIND_KEYS.filter((k) => total[k]).map((k) => `<i style="flex:${total[k]};background:var(--c-${k})" title="${KINDS[k].label} ${total[k]}"></i>`).join('') || '<i style="flex:1;background:var(--line)"></i>'}</div>
      <div class="w-legend">${KIND_KEYS.map((k) => `<span><i style="background:var(--c-${k})"></i>${KINDS[k].label} <b>${total[k]}</b></span>`).join('')}</div>
      <div class="w-weeks" aria-label="최근 8주 기록">${weeks.map((w, i) => `<div class="w-col"><div class="w-stack">${KIND_KEYS.map((k) => (w[k] ? `<i style="height:${(w[k] / maxW) * 100}%;background:var(--c-${k})"></i>` : '')).join('')}</div><span>${i === 7 ? '이번 주' : `${7 - i}주 전`}</span></div>`).join('')}</div>
    </div>
    ${tab === 'board' ? boardHtml(notes) : flowHtml(notes)}
  </div>`;

  el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(el); }));
  el.querySelector('.page-head select')?.addEventListener('change', (e) => { filterProj = e.target.value; render(el); });
  if (tab === 'board') bindDrag(el);
}

function boardHtml(notes) {
  const open = notes.filter((n) => !(n.kind === 'todo' && n.done) && !n.recur).sort((a, b) => b.updatedAt - a.updatedAt);
  const memos = open.filter((n) => n.kind === 'memo');
  const card = (n) => `<div class="bcard" data-id="${n.id}" tabindex="0"><div class="t">${esc(n.text.length > 160 ? n.text.slice(0, 160) + '…' : n.text)}</div>${n.due ? `<div class="meta"><span>${icon('calendar', 12)}</span>${esc(whenLabel(n))}</div>` : ''}${(n.history || []).length ? `<div class="meta"><span>${icon('history', 12)}</span>${n.history.length}번 바뀜</div>` : ''}</div>`;
  return `<div class="zones">
    ${ZONES.map((k) => {
      const list = open.filter((n) => n.kind === k);
      return `<section class="zone z-${k}" data-zone="${k}">
        <header><span class="z-ic">${icon(KINDS[k].icon, 18)}</span><div><b>${KINDS[k].label}</b><span>${ZONE_HINT[k]}</span></div><em>${list.length}</em>
        <button class="icon-btn" data-act="open-capture" data-kind="${k}" aria-label="${KINDS[k].label} 추가">${icon('plus', 16)}</button></header>
        <div class="zone-cards">${list.slice(0, 60).map(card).join('') || `<p class="z-empty">여기로 끌어 놓거나 + 로 추가</p>`}</div>
      </section>`;
    }).join('')}
  </div>
  <section class="zone z-memo memo-strip" data-zone="memo">
    <header><span class="z-ic">${icon('sticky-note', 18)}</span><div><b>분류 전 메모</b><span>위 칸으로 끌어서 분류해요</span></div><em>${memos.length}</em></header>
    <div class="zone-cards">${memos.slice(0, 80).map(card).join('') || '<p class="z-empty">분류 안 된 메모가 없어요</p>'}</div>
  </section>`;
}

function flowHtml(notes) {
  // 적은 것 + 바뀐 것을 시간순으로
  const ev = [];
  for (const n of notes) {
    const hist = n.history || [];
    ev.push({ at: n.createdAt, n, type: 'new', text: hist[0]?.text ?? n.text });
    hist.forEach((h, i) => { const next = hist[i + 1] || { text: n.text, reason: n.reason, at: n.textAt }; ev.push({ at: next.at || n.textAt, n, type: 'change', from: h.text, to: next.text, reason: next.reason }); });
  }
  ev.sort((a, b) => b.at - a.at);
  const days = new Map();
  for (const e of ev.slice(0, 300)) { const d = ymd(new Date(e.at)); if (!days.has(d)) days.set(d, []); days.get(d).push(e); }
  if (!days.size) return `<div class="empty">아직 적은 생각이 없어요.</div>`;
  return `<div class="flow">${[...days].map(([d, list]) => `
    <section class="flow-day"><h3>${fmtDate(d, { full: true })}</h3>
      ${list.map((e) => `<div class="flow-ev ${e.type}" data-act="open-note" data-id="${e.n.id}">
        <span class="flow-dot" style="background:var(--c-${e.n.kind})"></span>
        <div class="grow">
          <div class="meta">${kindBadge(e.n.kind)}<span class="muted small">${fmtTime(e.at)}</span>${e.type === 'change' ? `<span class="chg">${icon('git-commit-horizontal', 13)}생각이 바뀜</span>` : ''}</div>
          ${e.type === 'change' ? `${e.reason ? `<div class="tl-reason">${esc(e.reason)}</div>` : ''}<div class="tl-text">${diffWords(e.from, e.to)}</div>` : `<div class="t">${esc(e.text)}</div>`}
        </div></div>`).join('')}
    </section>`).join('')}</div>`;
}

function bindDrag(el) {
  let drag = null;
  el.querySelectorAll('.bcard').forEach((c) => {
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { c, x: e.clientX, y: e.clientY, started: false, ghost: null, id: c.dataset.id };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag || drag.c !== c) return;
      if (!drag.started && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) {
        drag.started = true;
        const r = c.getBoundingClientRect();
        drag.ghost = c.cloneNode(true); drag.ghost.classList.add('ghost');
        Object.assign(drag.ghost.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' });
        drag.dx = e.clientX - r.left; drag.dy = e.clientY - r.top;
        document.body.append(drag.ghost); c.classList.add('lifting');
      }
      if (drag.started) {
        drag.ghost.style.left = e.clientX - drag.dx + 'px'; drag.ghost.style.top = e.clientY - drag.dy + 'px';
        drag.ghost.hidden = true; const under = document.elementFromPoint(e.clientX, e.clientY); drag.ghost.hidden = false;
        el.querySelectorAll('.zone').forEach((z) => z.classList.toggle('over', z.contains(under)));
      }
    });
    c.addEventListener('pointerup', (e) => {
      if (!drag || drag.c !== c) return;
      const d = drag; drag = null;
      if (!d.started) { import('../components.js').then((m) => m.openNote(d.id)); return; }
      d.ghost.hidden = true; const under = document.elementFromPoint(e.clientX, e.clientY); d.ghost.remove();
      c.classList.remove('lifting');
      el.querySelectorAll('.zone').forEach((z) => z.classList.remove('over'));
      const zone = under?.closest('[data-zone]')?.dataset.zone;
      const n = S.get('notes', d.id);
      if (zone && n && zone !== n.kind) { S.put('notes', { id: d.id, kind: zone, inbox: false }); toast(`${KINDS[zone].label}(으)로 옮겼어요`); }
    });
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter') import('../components.js').then((m) => m.openNote(c.dataset.id)); });
  });
}
