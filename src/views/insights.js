import * as S from '../store.js';
import { esc, icon, KINDS, KIND_KEYS, topbar, toast, fmtTime, uid } from '../ui.js';
import { analyze, plain } from '../nlp.js';
import { kindBadge } from '../components.js';

let range = 90;
let openTerm = null;

export function render(el) {
  const since = range ? Date.now() - range * 864e5 : 0;
  const notes = S.all('notes').filter((n) => n.createdAt >= since);
  const docs = S.all('docs').filter((d) => d.updatedAt >= since);
  const entries = [
    ...notes.map((n) => ({ id: n.id, type: 'note', kind: n.kind, text: [n.text, ...(n.history || []).map((h) => h.text)].join(' '), tags: n.tags, at: n.createdAt, links: n.links })),
    ...docs.map((d) => ({ id: d.id, type: 'doc', kind: 'doc', text: plain(d.html), title: d.title, tags: [], at: d.createdAt })),
  ];
  const a = analyze(entries);
  const label = (id) => { const n = S.get('notes', id); if (n) return { t: n.text, k: n.kind, id, type: 'note' }; const d = S.get('docs', id); return d ? { t: d.title || '제목 없음', k: 'doc', id, type: 'doc' } : null; };

  // 마음 날씨: 이번 달 vs 지난달
  const now = new Date();
  const mStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const pStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const all = S.all('notes');
  const cnt = (k, a0, a1) => all.filter((n) => n.kind === k && n.createdAt >= a0 && n.createdAt < a1).length;
  const mood = KIND_KEYS.filter((k) => k !== 'memo').map((k) => ({ k, cur: cnt(k, mStart, Infinity), prev: cnt(k, pStart, mStart) }));
  const openDilemmas = all.filter((n) => n.kind === 'dilemma' && !n.resolved).length;
  const changed = all.filter((n) => (n.history || []).length).sort((x, y) => y.history.length - x.history.length).slice(0, 5);

  const enough = entries.length >= 4;
  el.innerHTML = `<div class="page">
    ${topbar()}
    <div class="page-head">
      <div><h1>관심사 발견</h1><p class="sub">흩어진 메모 ${entries.length}개에서 자꾸 돌아오는 생각과 공통점을 찾았어요.</p></div>
      <span class="sp"></span>
      <div class="seg">${[[30, '30일'], [90, '90일'], [365, '1년'], [0, '전체']].map(([v, l]) => `<button class="${range === v ? 'on' : ''}" data-range="${v}">${l}</button>`).join('')}</div>
    </div>
    ${!enough ? `<div class="empty"><b>조금 더 적어 주세요</b>메모가 4개 이상 모이면, 반복되는 단어와 비슷한 생각 묶음을 찾아 보여줘요.</div>` : `
    <h2 class="sec">${icon('repeat-2', 18)}자꾸 돌아오는 관심사</h2>
    <div class="terms">${a.recurring.slice(0, 12).map((t) => `
      <button class="term ${openTerm === t.term ? 'on' : ''}" data-term="${esc(t.term)}">
        <div class="term-h"><b>${esc(t.term)}</b><span>${t.count}번</span></div>
        <div class="spark">${t.weeks.map((w) => `<i style="height:${Math.max(6, (w / Math.max(...t.weeks, 1)) * 100)}%;opacity:${w ? 1 : 0.25}"></i>`).join('')}</div>
        <div class="term-m">${t.dayCount}일에 걸쳐 · ${t.span ? `${t.span}일 동안` : '하루에'} · ${Object.entries(t.kinds).sort((x, y) => y[1] - x[1]).map(([k]) => `<i class="kd" style="background:var(--c-${k === 'doc' ? 'memo' : k})" title="${KINDS[k]?.label || '문서'}"></i>`).join('')}</div>
      </button>`).join('') || '<p class="muted">아직 반복되는 단어가 없어요. 여러 날에 걸쳐 같은 주제가 나오면 여기에 보여요.</p>'}</div>
    ${openTerm && a.terms.get(openTerm) ? `<div class="card term-detail"><div class="row"><b>「${esc(openTerm)}」이 나온 생각</b><span class="grow"></span><button class="btn sm" data-canvas-term>${icon('shapes', 14)}캔버스로 펼치기</button></div>
      <div class="list">${[...new Set(a.terms.get(openTerm).ids)].map(label).filter(Boolean).sort((x, y) => 0).map((x) => `<div class="item" ><span class="dot-kind" style="background:var(--c-${x.k === 'doc' ? 'memo' : x.k})"></span><div class="body" ${x.type === 'note' ? `data-act="open-note" data-id="${x.id}"` : `onclick="location.hash='doc/${x.id}'"`}><div class="t">${esc(x.t.slice(0, 200))}</div></div></div>`).join('')}</div></div>` : ''}

    <h2 class="sec">${icon('git-merge', 18)}공통점이 있는 생각 묶음 <span class="n">${a.clusters.length || ''}</span></h2>
    <div class="grid2">${a.clusters.slice(0, 10).map((c, ci) => `
      <div class="card cluster">
        <div class="cl-h">${c.common.map((k) => `<span class="cl-k">${esc(k)}</span>`).join('')}</div>
        <p class="muted small">${c.items.length}개의 생각이 이어져 있어요 · ${Object.entries(c.kinds).map(([k, v]) => `${KINDS[k]?.label || '문서'} ${v}`).join(', ')}</p>
        <div class="cl-list">${c.items.slice(0, 5).map((x) => { const l = label(x.id); return l ? `<div class="cl-it" ${l.type === 'note' ? `data-act="open-note" data-id="${l.id}"` : ''}><i style="background:var(--c-${l.k === 'doc' ? 'memo' : l.k})"></i>${esc(l.t.slice(0, 90))}</div>` : ''; }).join('')}${c.items.length > 5 ? `<div class="muted small">외 ${c.items.length - 5}개</div>` : ''}</div>
        <div class="row"><button class="btn sm" data-proj="${ci}">${icon('folder-plus', 14)}프로젝트로 모으기</button><button class="btn sm ghost" data-canvas="${ci}">${icon('shapes', 14)}캔버스로 펼치기</button></div>
      </div>`).join('') || '<p class="muted">아직 묶을 만큼 비슷한 생각이 없어요.</p>'}</div>

    <div class="grid2" style="margin-top:8px">
      <div>
        <h2 class="sec">${icon('cloud-sun', 18)}마음 날씨 <span class="n">이번 달 vs 지난달</span></h2>
        <div class="card mood">${mood.map((m) => { const d = m.cur - m.prev; return `<div class="mood-r">${kindBadge(m.k)}<span class="grow"></span><b>${m.cur}</b><span class="muted small">${d === 0 ? '변화 없음' : d > 0 ? `${d}개 늘었어요` : `${-d}개 줄었어요`}</span></div>`; }).join('')}
          ${openDilemmas ? `<p class="small muted" style="margin:10px 0 0">아직 결론 안 난 고민이 ${openDilemmas}개 있어요.</p>` : ''}</div>
      </div>
      <div>
        <h2 class="sec">${icon('link', 18)}함께 떠오르는 단어</h2>
        <div class="card pairs">${a.cooc.map(([p, c]) => `<div class="pair"><span>${esc(p)}</span><span class="bar"><i style="width:${(c / a.cooc[0][1]) * 100}%"></i></span><b>${c}</b></div>`).join('') || '<p class="muted small" style="margin:0">자주 같이 쓰는 단어 쌍이 아직 없어요.</p>'}</div>
      </div>
    </div>
    ${changed.length ? `<h2 class="sec">${icon('history', 18)}가장 많이 바뀐 생각</h2><div class="list card" style="padding:6px">${changed.map((n) => `<div class="item"><span class="dot-kind" style="background:var(--c-${n.kind})"></span><div class="body" data-act="open-note" data-id="${n.id}"><div class="t">${esc(n.text)}</div><div class="meta">${n.history.length}번 바뀜 · 처음엔 「${esc(n.history[0].text.slice(0, 50))}」</div></div></div>`).join('')}</div>` : ''}
    `}
  </div>`;

  el.querySelectorAll('[data-range]').forEach((b) => (b.onclick = () => { range = +b.dataset.range; render(el); }));
  el.querySelectorAll('[data-term]').forEach((b) => (b.onclick = () => { openTerm = openTerm === b.dataset.term ? null : b.dataset.term; render(el); }));
  const toCanvas = (name, ids) => {
    const items = ids.map(label).filter(Boolean).map((x, i) => ({ id: uid(), type: x.type === 'doc' ? 'memo' : 'note', noteId: x.type === 'note' ? x.id : null, text: x.type === 'doc' ? x.t : '', x: 80 + (i % 4) * 260, y: 80 + Math.floor(i / 4) * 200, w: 230, h: 150, color: x.k === 'doc' ? 'memo' : x.k }));
    const c = S.put('canvases', { id: uid(), name, items, edges: [], view: { x: 0, y: 0, k: 1 } });
    location.hash = 'canvas/' + c.id;
  };
  el.querySelectorAll('[data-canvas]').forEach((b) => (b.onclick = () => { const c = a.clusters[+b.dataset.canvas]; toCanvas(c.common.slice(0, 2).join(' · '), c.items.map((x) => x.id)); }));
  el.querySelector('[data-canvas-term]')?.addEventListener('click', () => toCanvas(openTerm, [...new Set(a.terms.get(openTerm).ids)]));
  el.querySelectorAll('[data-proj]').forEach((b) => (b.onclick = () => {
    const c = a.clusters[+b.dataset.proj];
    const p = S.put('projects', { id: uid(), name: c.common.slice(0, 2).join(' · '), color: '#c9b9ff' });
    c.items.forEach((x) => { if (S.get('notes', x.id)) S.put('notes', { id: x.id, projectId: p.id }); else if (S.get('docs', x.id)) S.put('docs', { id: x.id, projectId: p.id }); });
    toast(`「${p.name}」 프로젝트로 모았어요`);
    location.hash = 'project/' + p.id;
  }));
}
void fmtTime;
