// 지식 지도 — 관련된 생각끼리 별자리처럼 이어지는 몽환적인 밤하늘
import { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY } from 'd3-force';
import * as S from '../store.js';
import { esc, icon, KINDS, KIND_KEYS, topbar, fmtTime, toast } from '../ui.js';
import { analyze, plain } from '../nlp.js';
import { openNote } from '../components.js';

export const live = false;
let api = null;
const hidden = new Set();
let showTopics = true;

const PAL = {
  memo: '#d8ccff', idea: '#ffe08f', todo: '#a6efd2', worry: '#b9d0ff', dilemma: '#ffc4d6', doc: '#ffffff', topic: '#fff6fb',
};

export function onData() { api?.rebuild(); }

export function render(el) {
  el.innerHTML = `<div class="page full map-page">
    <canvas class="sky" aria-label="생각 지도"></canvas>
    <div class="map-ui">
      <div class="map-top">
        ${topbar()}
        <div class="map-title"><h1>지식 지도</h1><p>비슷한 생각끼리 이어져 별자리가 돼요</p></div>
        <span class="grow"></span>
        <div class="map-search"><span>${icon('search', 16)}</span><input placeholder="별 찾기" aria-label="지도에서 찾기"></div>
      </div>
      <div class="map-filters">
        ${KIND_KEYS.map((k) => `<button class="mchip ${hidden.has(k) ? '' : 'on'}" data-k="${k}"><i style="background:${PAL[k]}"></i>${KINDS[k].label}</button>`).join('')}
        <button class="mchip ${hidden.has('doc') ? '' : 'on'}" data-k="doc"><i style="background:#fff"></i>문서</button>
        <button class="mchip ${showTopics ? 'on' : ''}" data-topics>${icon('sparkles', 13)}주제별 별</button>
      </div>
      <div class="map-panel" hidden></div>
      <div class="map-help">드래그로 이동 · 휠/두 손가락으로 확대 · 별을 누르면 내용과 이어진 생각이 보여요</div>
    </div>
  </div>`;

  const canvas = el.querySelector('canvas.sky');
  const ctx = canvas.getContext('2d');
  const panel = el.querySelector('.map-panel');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1;
  let view = { x: 0, y: 0, k: 1 };
  let nodes = [], links = [], sim = null, hover = null, selected = null, linking = null;
  const posMemo = new Map();
  let bgStars = [];
  let raf = 0, alive = true;

  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    bgStars = Array.from({ length: Math.round((W * H) / 2600) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.2 + 0.2, p: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 1.2 }));
  }

  function build() {
    const notes = S.all('notes').filter((n) => !hidden.has(n.kind));
    const docs = hidden.has('doc') ? [] : S.all('docs');
    const entries = [
      ...notes.map((n) => ({ id: n.id, type: 'note', kind: n.kind, text: n.text, tags: n.tags, at: n.createdAt, links: n.links })),
      ...docs.map((d) => ({ id: d.id, type: 'doc', kind: 'doc', text: plain(d.html).slice(0, 3000), title: d.title, tags: [], at: d.createdAt })),
    ];
    const a = analyze(entries);
    nodes = entries.map((e) => {
      const p = posMemo.get(e.id);
      return { id: e.id, type: e.type, kind: e.kind, label: e.title || e.text, x: p?.x ?? (Math.random() - 0.5) * 400, y: p?.y ?? (Math.random() - 0.5) * 400, deg: 0 };
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    links = a.links.filter((l) => byId.has(l.a) && byId.has(l.b)).map((l) => ({ source: l.a, target: l.b, w: l.w, shared: l.shared, manual: l.manual }));
    if (showTopics) {
      for (const t of a.recurring.slice(0, 14)) {
        const id = 'topic:' + t.term;
        const p = posMemo.get(id);
        nodes.push({ id, type: 'topic', kind: 'topic', label: t.term, x: p?.x ?? (Math.random() - 0.5) * 300, y: p?.y ?? (Math.random() - 0.5) * 300, deg: 0, count: t.count });
        for (const nid of new Set(t.ids)) if (byId.has(nid)) links.push({ source: id, target: nid, w: 0.35, topic: true });
      }
    }
    const deg = new Map();
    for (const l of links) { deg.set(l.source, (deg.get(l.source) || 0) + 1); deg.set(l.target, (deg.get(l.target) || 0) + 1); }
    nodes.forEach((n) => (n.deg = deg.get(n.id) || 0));
    sim?.stop();
    sim = forceSimulation(nodes)
      .force('link', forceLink(links).id((d) => d.id).distance((l) => (l.topic ? 70 : 50 + (1 - l.w) * 60)).strength((l) => (l.topic ? 0.25 : 0.2 + l.w * 0.6)))
      .force('charge', forceManyBody().strength((d) => (d.type === 'topic' ? -260 : -70)))
      .force('center', forceCenter(0, 0))
      .force('x', forceX(0).strength(0.03)).force('y', forceY(0).strength(0.03))
      .force('col', forceCollide((d) => radius(d) + 4))
      .alpha(posMemo.size ? 0.4 : 1)
      .on('tick', () => nodes.forEach((n) => posMemo.set(n.id, { x: n.x, y: n.y })));
    if (!nodes.length) { panel.hidden = false; panel.innerHTML = `<p><b>아직 별이 없어요</b></p><p class="small">생각을 적을수록 하늘이 채워지고, 비슷한 생각끼리 선으로 이어져요.</p>`; }
    else if (!selected) panel.hidden = true;
  }

  const radius = (n) => (n.type === 'topic' ? 7 + Math.min(10, Math.sqrt(n.count || 1) * 2.2) : n.type === 'doc' ? 6 : 3.2 + Math.min(6, Math.sqrt(n.deg) * 1.6));
  const toScreen = (n) => ({ x: W / 2 + (n.x + view.x) * view.k, y: H / 2 + (n.y + view.y) * view.k });
  const toWorld = (sx, sy) => ({ x: (sx - W / 2) / view.k - view.x, y: (sy - H / 2) / view.k - view.y });
  function pick(sx, sy) {
    const w = toWorld(sx, sy);
    let best = null, bd = Infinity;
    for (const n of nodes) { const d = Math.hypot(n.x - w.x, n.y - w.y); const r = radius(n) + 8 / view.k; if (d < r && d < bd) { best = n; bd = d; } }
    return best;
  }
  const neighbors = (n) => { const s = new Set([n.id]); for (const l of links) { if (l.source.id === n.id) s.add(l.target.id); if (l.target.id === n.id) s.add(l.source.id); } return s; };

  function draw(time) {
    if (!alive) return;
    const t = time / 1000;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 하늘
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#251f48'); g.addColorStop(0.55, '#3d3270'); g.addColorStop(1, '#6b4f8e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const neb = (x, y, r, c) => { const rg = ctx.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = rg; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
    const drift = reduce ? 0 : Math.sin(t * 0.05) * 30;
    neb(W * 0.22 + drift + view.x * 0.05, H * 0.3, Math.max(W, H) * 0.42, 'rgba(255,170,210,.20)');
    neb(W * 0.8 - drift + view.x * 0.05, H * 0.62, Math.max(W, H) * 0.45, 'rgba(160,200,255,.18)');
    neb(W * 0.55, H * 0.95, Math.max(W, H) * 0.4, 'rgba(255,214,150,.12)');
    for (const s of bgStars) {
      const a = reduce ? 0.6 : 0.35 + 0.45 * Math.sin(t * s.s + s.p);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc((s.x + view.x * 0.08 * s.r + W * 10) % W, (s.y + view.y * 0.08 * s.r + H * 10) % H, s.r, 0, 7); ctx.fill();
    }
    const focus = hover || selected;
    const nb = focus ? neighbors(focus) : null;
    // 선
    ctx.lineCap = 'round';
    for (const l of links) {
      const a = toScreen(l.source), b = toScreen(l.target);
      const on = nb && (l.source.id === focus.id || l.target.id === focus.id);
      const alpha = nb ? (on ? 0.85 : 0.05) : l.topic ? 0.12 : 0.18 + l.w * 0.35;
      ctx.strokeStyle = l.topic ? `rgba(255,230,245,${alpha})` : l.manual ? `rgba(255,224,143,${alpha})` : `rgba(220,210,255,${alpha})`;
      ctx.lineWidth = on ? 1.6 : l.topic ? 0.7 : 0.6 + l.w * 1.2;
      if (l.topic) ctx.setLineDash([2, 4]); else ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    // 별
    for (const n of nodes) {
      const p = toScreen(n);
      if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) continue;
      const r = radius(n) * Math.min(1.6, Math.max(0.7, view.k));
      const dim = nb && !nb.has(n.id);
      const tw = reduce ? 1 : 0.85 + 0.15 * Math.sin(t * 1.7 + n.x * 0.05);
      const c = PAL[n.kind] || '#fff';
      ctx.globalAlpha = dim ? 0.15 : 1;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4.2);
      glow.addColorStop(0, hexA(c, 0.55 * tw)); glow.addColorStop(1, hexA(c, 0));
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 4.2, 0, 7); ctx.fill();
      ctx.fillStyle = c;
      if (n.type === 'topic' || n.type === 'doc') star(ctx, p.x, p.y, r * 1.25, r * 0.5, n.type === 'doc' ? 4 : 5);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(p.x - r * 0.25, p.y - r * 0.25, r * 0.35, 0, 7); ctx.fill();
      // 이름
      const showLabel = n.type === 'topic' || n === focus || (nb && nb.has(n.id)) || view.k > 1.6 || n.type === 'doc';
      if (showLabel && !dim) {
        const txt = n.label.length > 26 ? n.label.slice(0, 26) + '…' : n.label;
        ctx.font = `${n.type === 'topic' ? 650 : 500} ${n.type === 'topic' ? 14 : 12}px 'Pretendard Variable', Pretendard, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(20,14,48,.55)';
        const tw2 = ctx.measureText(txt).width;
        if (n.type !== 'topic') { roundRect(ctx, p.x - tw2 / 2 - 6, p.y + r + 5, tw2 + 12, 19, 9); ctx.fill(); }
        ctx.fillStyle = n.type === 'topic' ? '#fff6fb' : 'rgba(255,255,255,.92)';
        ctx.fillText(txt, p.x, p.y + r + (n.type === 'topic' ? 18 : 19));
      }
      ctx.globalAlpha = 1;
    }
    if (linking) { ctx.fillStyle = 'rgba(255,224,143,.95)'; ctx.font = "600 13px 'Pretendard Variable', sans-serif"; ctx.textAlign = 'center'; ctx.fillText('이을 별을 눌러요 (Esc로 취소)', W / 2, H - 70); }
    raf = requestAnimationFrame(draw);
  }

  // 상호작용
  let pan = null, dragNode = null, pointers = new Map(), pinch = null, moved = false;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    moved = false;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k }; pan = null; dragNode = null; return; }
    const n = pick(e.offsetX, e.offsetY);
    if (n) { dragNode = n; n.fx = n.x; n.fy = n.y; }
    else pan = { x: e.offsetX, y: e.offsetY, vx: view.x, vy: view.y };
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (prev) pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; view.k = clamp(pinch.k * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d), 0.25, 4); moved = true; return; }
    if (dragNode) { const w = toWorld(e.offsetX, e.offsetY); dragNode.fx = w.x; dragNode.fy = w.y; sim.alphaTarget(0.2).restart(); moved = true; return; }
    if (pan) { view.x = pan.vx + (e.offsetX - pan.x) / view.k; view.y = pan.vy + (e.offsetY - pan.y) / view.k; if (Math.abs(e.offsetX - pan.x) + Math.abs(e.offsetY - pan.y) > 4) moved = true; return; }
    const h = pick(e.offsetX, e.offsetY);
    if (h !== hover) { hover = h; canvas.style.cursor = h ? 'pointer' : 'grab'; }
  });
  const up = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (dragNode) { dragNode.fx = null; dragNode.fy = null; sim.alphaTarget(0); }
    const n = dragNode;
    if (!moved) {
      const hit = n || pick(e.offsetX, e.offsetY);
      if (linking && hit && hit !== linking && hit.type === 'note' && linking.type === 'note') {
        const a = S.get('notes', linking.id);
        S.put('notes', { id: a.id, links: [...new Set([...(a.links || []), hit.id])] });
        toast('두 생각을 이었어요'); linking = null; return;
      }
      linking = null;
      selected = hit || null; hover = null;
      showPanel();
    }
    dragNode = null; pan = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const before = toWorld(e.offsetX, e.offsetY);
    view.k = clamp(view.k * Math.exp(-e.deltaY * 0.0015), 0.25, 4);
    const after = toWorld(e.offsetX, e.offsetY);
    view.x += after.x - before.x; view.y += after.y - before.y;
  }, { passive: false });

  function showPanel() {
    if (!selected) { panel.hidden = true; return; }
    const n = selected;
    const nb = [...neighbors(n)].filter((id) => id !== n.id).map((id) => nodes.find((x) => x.id === id)).filter(Boolean);
    let head = '', body = '', btns = '';
    if (n.type === 'topic') {
      head = `<div class="mp-kind">${icon('sparkles', 14)}반복되는 주제</div><h3>${esc(n.label)}</h3>`;
      body = `<p class="small">${n.count}번 등장했어요.</p>`;
    } else if (n.type === 'doc') {
      const d = S.get('docs', n.id);
      head = `<div class="mp-kind">${icon('file-text', 14)}문서</div><h3>${esc(d?.title || '제목 없음')}</h3>`;
      body = `<p class="small">${esc(plain(d?.html).slice(0, 180))}</p>`;
      btns = `<a class="btn sm" href="#doc/${n.id}">문서 열기</a>`;
    } else {
      const note = S.get('notes', n.id);
      head = `<div class="mp-kind"><i style="background:${PAL[n.kind]}"></i>${KINDS[n.kind]?.label}</div>`;
      body = `<p>${esc(note?.text || '')}</p><p class="small muted2">${note ? fmtTime(note.createdAt) : ''}</p>`;
      btns = `<button class="btn sm" data-open>자세히</button><button class="btn sm ghost" data-link>${icon('link-2', 14)}다른 별과 잇기</button>`;
    }
    panel.hidden = false;
    panel.innerHTML = `<button class="icon-btn mp-x" aria-label="닫기">${icon('x', 16)}</button>${head}${body}
      ${nb.length ? `<div class="mp-sub">이어진 생각 ${nb.length}</div><div class="mp-nb">${nb.slice(0, 12).map((x) => `<button data-go="${x.id}"><i style="background:${PAL[x.kind]}"></i>${esc(x.label.slice(0, 40))}</button>`).join('')}</div>` : ''}
      <div class="row">${btns}</div>`;
    panel.querySelector('.mp-x').onclick = () => { selected = null; panel.hidden = true; };
    panel.querySelector('[data-open]')?.addEventListener('click', () => openNote(n.id));
    panel.querySelector('[data-link]')?.addEventListener('click', () => { linking = n; panel.hidden = true; });
    panel.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { selected = nodes.find((x) => x.id === b.dataset.go); centerOn(selected); showPanel(); }));
  }
  function centerOn(n) { if (n) { view.x = -n.x; view.y = -n.y; } }

  el.querySelectorAll('.mchip[data-k]').forEach((b) => (b.onclick = () => { const k = b.dataset.k; hidden.has(k) ? hidden.delete(k) : hidden.add(k); b.classList.toggle('on'); build(); }));
  el.querySelector('[data-topics]').onclick = (e) => { showTopics = !showTopics; e.currentTarget.classList.toggle('on', showTopics); build(); };
  const sInp = el.querySelector('.map-search input');
  sInp.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const q = sInp.value.trim().toLowerCase(); if (!q) return;
    const hit = nodes.find((n) => n.label.toLowerCase().includes(q));
    if (hit) { selected = hit; centerOn(hit); view.k = Math.max(view.k, 1.4); showPanel(); } else toast('그런 별이 없어요');
  };
  const onKey = (e) => { if (e.key === 'Escape') { linking = null; } };
  document.addEventListener('keydown', onKey);

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  build();
  raf = requestAnimationFrame(draw);

  api = { rebuild: () => { const keep = selected?.id; build(); if (keep) { selected = nodes.find((n) => n.id === keep) || null; showPanel(); } } };
  return () => { alive = false; cancelAnimationFrame(raf); sim?.stop(); ro.disconnect(); document.removeEventListener('keydown', onKey); api = null; };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function hexA(hex, a) { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
function star(ctx, x, y, R, r, p) {
  ctx.beginPath();
  for (let i = 0; i < p * 2; i++) { const rad = i % 2 ? r : R; const a = (Math.PI / p) * i - Math.PI / 2; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fill();
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
