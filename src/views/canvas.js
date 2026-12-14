// 무한 캔버스 — 메모, 이미지, 링크, 생각 카드를 자유롭게 배치하고 선으로 잇기
import * as S from '../store.js';
import { esc, icon, KINDS, topbar, toast, uid, debounce, shrinkImage, safeUrl, promptBox, confirmBox, fmtTime, modal } from '../ui.js';
import { openNote } from '../components.js';

export const live = false;
let api = null;
export function onData(kinds) { api?.onData(kinds); }

const COLORS = ['memo', 'idea', 'todo', 'worry', 'dilemma', 'plain'];

export function render(el, arg) {
  if (!arg) return renderList(el);
  const c0 = S.get('canvases', arg);
  if (!c0) { el.innerHTML = `<div class="page">${topbar()}<div class="empty">캔버스를 찾을 수 없어요. <a href="#canvas">목록으로</a></div></div>`; return; }
  return renderBoard(el, c0);
}

function renderList(el) {
  const list = S.all('canvases').sort((a, b) => b.updatedAt - a.updatedAt);
  el.innerHTML = `<div class="page">
    ${topbar()}
    <div class="page-head"><div><h1>캔버스</h1><p class="sub">끝없는 판 위에 메모, 이미지, 링크를 늘어놓고 이어 봐요.</p></div><span class="sp"></span><button class="btn primary" data-new>${icon('plus', 16)}새 캔버스</button></div>
    <div class="cv-grid">${list.map((c) => `<a class="cv-card card" href="#canvas/${c.id}">
      <div class="cv-thumb">${(c.items || []).slice(0, 14).map((it) => thumb(it, c.items)).join('')}</div>
      <b>${esc(c.name)}</b><span class="muted small">${(c.items || []).length}개 · ${fmtTime(c.updatedAt)}</span></a>`).join('') || `<div class="empty"><b>첫 캔버스를 만들어요</b>여행 계획, 무드보드, 생각 정리판으로 써요.</div>`}</div>
  </div>`;
  el.querySelector('[data-new]').onclick = async () => {
    const name = await promptBox('캔버스 이름', '새 캔버스', '만들기');
    if (!name) return;
    const c = S.put('canvases', { id: uid(), name, items: [], edges: [], view: { x: 0, y: 0, k: 1 } });
    location.hash = 'canvas/' + c.id;
  };
}
function thumb(it, items) {
  const xs = items.map((i) => i.x), ys = items.map((i) => i.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const maxX = Math.max(...items.map((i) => i.x + i.w)), maxY = Math.max(...items.map((i) => i.y + i.h));
  const s = Math.min(1, 100 / Math.max(1, maxX - minX), 100 / Math.max(1, maxY - minY));
  return `<i style="left:${(it.x - minX) * s}%;top:${(it.y - minY) * s}%;width:${Math.max(4, it.w * s)}%;height:${Math.max(4, it.h * s)}%;background:${it.type === 'image' ? 'var(--line2)' : `var(--c-${it.color || 'memo'})`}"></i>`;
}

function renderBoard(el, c0) {
  const id = c0.id;
  let c = structuredClone({ items: [], edges: [], view: { x: 0, y: 0, k: 1 }, ...c0 });
  let sel = null, connectFrom = null, connectMode = false;

  el.innerHTML = `<div class="page full cv-page">
    <div class="cv-bar">
      ${topbar()}
      <a class="icon-btn" href="#canvas" aria-label="캔버스 목록">${icon('arrow-left', 18)}</a>
      <input class="cv-name" value="${esc(c.name)}" aria-label="캔버스 이름">
      <span class="grow"></span>
      <div class="cv-tools">
        <button class="btn sm" data-add="memo">${icon('sticky-note', 15)}<span>메모</span></button>
        <button class="btn sm" data-add="note">${icon('feather', 15)}<span>생각</span></button>
        <label class="btn sm">${icon('image', 15)}<span>이미지</span><input type="file" accept="image/*" multiple hidden class="cv-file"></label>
        <button class="btn sm" data-add="link">${icon('link', 15)}<span>링크</span></button>
        <button class="btn sm ${connectMode ? 'primary' : ''}" data-connect>${icon('spline', 15)}<span>잇기</span></button>
        <button class="icon-btn" data-more aria-label="더보기">${icon('ellipsis', 18)}</button>
      </div>
    </div>
    <div class="cv-stage" tabindex="0" aria-label="캔버스. 빈 곳을 두 번 눌러 메모 추가">
      <div class="cv-layer"><svg class="cv-edges"></svg><div class="cv-items"></div></div>
    </div>
    <div class="cv-zoom"><button class="icon-btn" data-z="-1" aria-label="축소">${icon('minus', 16)}</button><span class="cv-zl">100%</span><button class="icon-btn" data-z="1" aria-label="확대">${icon('plus', 16)}</button><button class="icon-btn" data-fit aria-label="전체 보기">${icon('scan', 16)}</button></div>
    <div class="cv-sel" hidden></div>
  </div>`;

  const stage = el.querySelector('.cv-stage');
  const layer = el.querySelector('.cv-layer');
  const itemsEl = el.querySelector('.cv-items');
  const edgesEl = el.querySelector('.cv-edges');
  const selBar = el.querySelector('.cv-sel');
  const zl = el.querySelector('.cv-zl');

  const persist = debounce(() => S.put('canvases', { id, name: c.name, items: c.items, edges: c.edges, view: c.view }), 400);
  const applyView = () => {
    const { x, y, k } = c.view;
    layer.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    stage.style.backgroundSize = `${24 * k}px ${24 * k}px`;
    stage.style.backgroundPosition = `${x}px ${y}px`;
    zl.textContent = Math.round(k * 100) + '%';
  };
  const toWorld = (cx, cy) => { const r = stage.getBoundingClientRect(); return { x: (cx - r.left - c.view.x) / c.view.k, y: (cy - r.top - c.view.y) / c.view.k }; };
  const center = () => { const r = stage.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); };

  function itemHtml(it) {
    let inner = '';
    if (it.type === 'memo') inner = `<div class="cv-text" ${it.editing ? 'contenteditable="true"' : ''}>${esc(it.text || '')}</div>`;
    else if (it.type === 'note') {
      const n = S.get('notes', it.noteId);
      inner = n ? `<div class="cv-note-k">${icon(KINDS[n.kind].icon, 13)}${KINDS[n.kind].label}</div><div class="cv-text">${esc(n.text)}</div>` : `<div class="cv-text muted">삭제된 생각이에요</div>`;
    } else if (it.type === 'image') inner = `<img src="${S.getBlob(it.blob)}" alt="${esc(it.text || '이미지')}" draggable="false">`;
    else if (it.type === 'link') {
      const u = safeUrl(it.url); let host = ''; try { host = new URL(u).hostname.replace(/^www\./, ''); } catch {}
      inner = `<div class="cv-link"><div class="cv-link-h">${icon('globe', 14)}<span>${esc(host)}</span></div><div class="cv-text">${esc(it.text || u)}</div>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener" class="cv-open">${icon('external-link', 13)}열기</a>` : ''}</div>`;
    }
    const color = it.type === 'note' ? S.get('notes', it.noteId)?.kind || 'memo' : it.color || 'memo';
    return `<div class="cv-item t-${it.type} cc-${color} ${sel === it.id ? 'sel' : ''} ${connectFrom === it.id ? 'from' : ''}" data-id="${it.id}" style="left:${it.x}px;top:${it.y}px;width:${it.w}px;height:${it.h}px">${inner}<span class="cv-rs" data-rs></span></div>`;
  }
  function drawItems() { itemsEl.innerHTML = c.items.map(itemHtml).join(''); drawEdges(); }
  function drawEdges() {
    const byId = new Map(c.items.map((i) => [i.id, i]));
    edgesEl.innerHTML = c.edges.map((e) => {
      const a = byId.get(e.a), b = byId.get(e.b); if (!a || !b) return '';
      const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
      const mx = (ax + bx) / 2, my = (ay + by) / 2 - Math.min(60, Math.abs(bx - ax) * 0.15);
      return `<path d="M${ax},${ay} Q${mx},${my} ${bx},${by}" data-edge="${e.id}"/>`;
    }).join('');
  }
  function showSel() {
    const it = c.items.find((i) => i.id === sel);
    if (!it) { selBar.hidden = true; return; }
    selBar.hidden = false;
    selBar.innerHTML = `${it.type === 'memo' || it.type === 'link' ? COLORS.map((k) => `<button class="cdot cc-${k} ${it.color === k ? 'on' : ''}" data-color="${k}" aria-label="색"></button>`).join('') : ''}
      ${it.type === 'memo' ? `<button class="btn sm ghost" data-edit>${icon('pencil', 14)}편집</button><button class="btn sm ghost" data-tonote>${icon('feather', 14)}생각으로 저장</button>` : ''}
      ${it.type === 'note' ? `<button class="btn sm ghost" data-opennote>${icon('maximize-2', 14)}열기</button>` : ''}
      ${it.type === 'link' ? `<button class="btn sm ghost" data-editlink>${icon('pencil', 14)}수정</button>` : ''}
      <button class="btn sm ghost" data-front>${icon('bring-to-front', 14)}</button>
      <button class="btn sm ghost" data-delitem>${icon('trash-2', 14)}</button>`;
  }
  const select = (id) => { sel = id; itemsEl.querySelectorAll('.cv-item').forEach((n) => n.classList.toggle('sel', n.dataset.id === id)); showSel(); };

  function addItem(it) {
    const w = center();
    const item = { id: uid(), x: Math.round(w.x - it.w / 2 + (Math.random() - 0.5) * 40), y: Math.round(w.y - it.h / 2 + (Math.random() - 0.5) * 40), ...it };
    c.items.push(item); drawItems(); select(item.id); persist();
    return item;
  }
  function startEdit(itId) {
    const node = itemsEl.querySelector(`[data-id="${itId}"] .cv-text`);
    const it = c.items.find((i) => i.id === itId);
    if (!node || it.type !== 'memo') return;
    node.contentEditable = 'true'; node.focus();
    const r = document.createRange(); r.selectNodeContents(node); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    node.onblur = () => { node.contentEditable = 'false'; it.text = node.innerText.trim(); persist(); };
    node.onkeydown = (e) => { if (e.key === 'Escape') node.blur(); e.stopPropagation(); };
  }

  async function addImages(files) {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const { url, w, h } = await shrinkImage(f, 1400);
        const blob = S.putBlob(url);
        const s = Math.min(1, 320 / w);
        addItem({ type: 'image', blob, w: Math.round(w * s), h: Math.round(h * s), text: f.name });
      } catch { toast('이미지를 열 수 없어요'); }
    }
  }
  async function addLink(url) {
    if (!url) url = await promptBox('링크 주소', 'https://', '추가');
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    addItem({ type: 'link', url, text: '', w: 240, h: 110, color: 'plain' });
  }
  function pickNote() {
    const notes = S.all('notes').sort((a, b) => b.updatedAt - a.updatedAt);
    modal(`<h3 class="m-title">캔버스에 올릴 생각</h3><input class="input pn-q" placeholder="검색" autofocus><div class="pn-list"></div>`, {
      onMount(m, close) {
        const q = m.querySelector('.pn-q'), list = m.querySelector('.pn-list');
        const draw = () => { const v = q.value.trim(); list.innerHTML = notes.filter((n) => !v || n.text.includes(v)).slice(0, 40).map((n) => `<button class="s-hit" data-id="${n.id}"><span class="dot-kind" style="background:var(--c-${n.kind});margin:0"></span><span class="s-t">${esc(n.text.slice(0, 100))}</span></button>`).join('') || '<p class="muted">생각이 없어요</p>'; };
        q.oninput = draw; draw();
        list.onclick = (e) => { const b = e.target.closest('[data-id]'); if (!b) return; close(); addItem({ type: 'note', noteId: b.dataset.id, w: 230, h: 140 }); };
      },
    });
  }

  // 포인터: 이동, 크기 조절, 화면 이동, 핀치
  let act = null; const pts = new Map(); let pinch = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a,[contenteditable="true"]')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: c.view.k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; act = null; return; }
    const itEl = e.target.closest('.cv-item');
    stage.setPointerCapture(e.pointerId);
    if (itEl) {
      const it = c.items.find((i) => i.id === itEl.dataset.id);
      if (connectMode) {
        if (!connectFrom) { connectFrom = it.id; itEl.classList.add('from'); }
        else if (connectFrom !== it.id) {
          if (!c.edges.some((x) => (x.a === connectFrom && x.b === it.id) || (x.b === connectFrom && x.a === it.id))) c.edges.push({ id: uid(), a: connectFrom, b: it.id });
          connectFrom = null; drawItems(); persist(); toast('이었어요');
        }
        return;
      }
      select(it.id);
      act = { type: e.target.closest('[data-rs]') ? 'resize' : 'move', it, sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y, ow: it.w, oh: it.h, el: itEl, moved: false };
    } else {
      select(null);
      act = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: c.view.x, vy: c.view.y };
      stage.classList.add('panning');
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      zoomAt(pinch.cx, pinch.cy, (pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d);
      return;
    }
    if (!act) return;
    const dx = e.clientX - act.sx, dy = e.clientY - act.sy;
    if (act.type === 'pan') { c.view.x = act.vx + dx; c.view.y = act.vy + dy; applyView(); return; }
    if (Math.abs(dx) + Math.abs(dy) > 3) act.moved = true;
    const k = c.view.k;
    if (act.type === 'move') { act.it.x = Math.round(act.ox + dx / k); act.it.y = Math.round(act.oy + dy / k); act.el.style.left = act.it.x + 'px'; act.el.style.top = act.it.y + 'px'; }
    else { act.it.w = Math.max(90, Math.round(act.ow + dx / k)); act.it.h = Math.max(60, Math.round(act.oh + dy / k)); act.el.style.width = act.it.w + 'px'; act.el.style.height = act.it.h + 'px'; }
    drawEdges();
  });
  const end = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    stage.classList.remove('panning');
    if (act && (act.moved || act.type === 'pan')) persist();
    act = null;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('dblclick', (e) => {
    const itEl = e.target.closest('.cv-item');
    if (itEl) { const it = c.items.find((i) => i.id === itEl.dataset.id); if (it.type === 'memo') startEdit(it.id); else if (it.type === 'note') openNote(it.noteId); return; }
    const w = toWorld(e.clientX, e.clientY);
    const item = { id: uid(), type: 'memo', text: '', x: Math.round(w.x - 100), y: Math.round(w.y - 60), w: 200, h: 130, color: 'memo' };
    c.items.push(item); drawItems(); select(item.id); startEdit(item.id); persist();
  });
  function zoomAt(cx, cy, k) {
    const r = stage.getBoundingClientRect();
    const before = toWorld(cx, cy);
    c.view.k = Math.max(0.15, Math.min(3, k));
    c.view.x = cx - r.left - before.x * c.view.k; c.view.y = cy - r.top - before.y * c.view.k;
    applyView(); persist();
  }
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 40 && !e.shiftKey && e.deltaMode === 0 && Number.isInteger(e.deltaY)) zoomAt(e.clientX, e.clientY, c.view.k * Math.exp(-e.deltaY * 0.0018));
    else { c.view.x -= e.deltaX; c.view.y -= e.deltaY; applyView(); persist(); }
  }, { passive: false });
  stage.addEventListener('keydown', (e) => {
    if (e.target.isContentEditable) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { removeItem(sel); e.preventDefault(); }
    if (e.key === 'Escape') { connectFrom = null; connectMode = false; el.querySelector('[data-connect]').classList.remove('primary'); select(null); drawItems(); }
  });
  stage.addEventListener('paste', async (e) => {
    if (e.target.isContentEditable) return;
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addImages(files); return; }
    const txt = e.clipboardData?.getData('text')?.trim();
    if (!txt) return;
    e.preventDefault();
    if (/^https?:\/\/\S+$/.test(txt)) addLink(txt);
    else addItem({ type: 'memo', text: txt, w: 220, h: Math.min(260, 80 + txt.length * 0.6), color: 'memo' });
  });
  stage.addEventListener('dragover', (e) => e.preventDefault());
  stage.addEventListener('drop', (e) => { e.preventDefault(); addImages([...e.dataTransfer.files]); });
  edgesEl.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-edge]'); if (!p) return;
    if (await confirmBox('이 연결선을 지울까요?', '지우기')) { c.edges = c.edges.filter((x) => x.id !== p.dataset.edge); drawEdges(); persist(); }
  });

  function removeItem(itId) {
    const it = c.items.find((i) => i.id === itId); if (!it) return;
    const edges = c.edges.filter((x) => x.a === itId || x.b === itId);
    c.items = c.items.filter((i) => i.id !== itId); c.edges = c.edges.filter((x) => !edges.includes(x));
    select(null); drawItems(); persist();
    toast('지웠어요', { label: '되돌리기', run: () => { c.items.push(it); c.edges.push(...edges); drawItems(); persist(); } });
  }

  selBar.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const it = c.items.find((i) => i.id === sel); if (!it) return;
    if (b.dataset.color) { it.color = b.dataset.color; drawItems(); select(it.id); persist(); }
    if (b.hasAttribute('data-edit')) startEdit(it.id);
    if (b.hasAttribute('data-delitem')) removeItem(it.id);
    if (b.hasAttribute('data-front')) { c.items = [...c.items.filter((i) => i !== it), it]; drawItems(); select(it.id); persist(); }
    if (b.hasAttribute('data-opennote')) openNote(it.noteId);
    if (b.hasAttribute('data-tonote')) {
      if (!it.text) return;
      const n = S.newNote({ text: it.text, kind: it.color && it.color !== 'plain' ? it.color : 'memo' });
      Object.assign(it, { type: 'note', noteId: n.id, text: '' }); drawItems(); select(it.id); persist(); toast('생각으로 저장했어요');
    }
    if (b.hasAttribute('data-editlink')) {
      const t = await promptBox('링크 제목', it.text || ''); if (t != null) { it.text = t; drawItems(); select(it.id); persist(); }
    }
  });

  el.querySelector('.cv-name').onchange = (e) => { c.name = e.target.value.trim() || '이름 없는 캔버스'; persist(); };
  el.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => {
    const t = b.dataset.add;
    if (t === 'memo') { const it = addItem({ type: 'memo', text: '', w: 200, h: 130, color: 'memo' }); startEdit(it.id); }
    if (t === 'note') pickNote();
    if (t === 'link') addLink();
  }));
  el.querySelector('.cv-file').onchange = (e) => { addImages([...e.target.files]); e.target.value = ''; };
  el.querySelector('[data-connect]').onclick = (e) => { connectMode = !connectMode; connectFrom = null; e.currentTarget.classList.toggle('primary', connectMode); toast(connectMode ? '이을 두 카드를 차례로 눌러요' : '잇기를 마쳤어요'); };
  el.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => { const r = stage.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, c.view.k * (b.dataset.z === '1' ? 1.25 : 0.8)); }));
  const fit = () => {
    if (!c.items.length) { c.view = { x: stage.clientWidth / 2, y: stage.clientHeight / 2, k: 1 }; applyView(); return; }
    const minX = Math.min(...c.items.map((i) => i.x)), minY = Math.min(...c.items.map((i) => i.y));
    const maxX = Math.max(...c.items.map((i) => i.x + i.w)), maxY = Math.max(...c.items.map((i) => i.y + i.h));
    const k = Math.min(1.2, (stage.clientWidth - 80) / (maxX - minX), (stage.clientHeight - 120) / (maxY - minY));
    c.view = { k, x: (stage.clientWidth - (maxX - minX) * k) / 2 - minX * k, y: (stage.clientHeight - (maxY - minY) * k) / 2 - minY * k };
    applyView(); persist();
  };
  el.querySelector('[data-fit]').onclick = fit;
  el.querySelector('[data-more]').onclick = async () => {
    modal(`<h3 class="m-title">${esc(c.name)}</h3><div class="row"><button class="btn" data-dup>${icon('copy', 15)}복제</button><button class="btn danger" data-delc>${icon('trash-2', 15)}캔버스 삭제</button></div><div class="row end"><button class="btn ghost" data-close>닫기</button></div>`, {
      onMount(m, close) {
        m.querySelector('[data-dup]').onclick = () => { const n = S.put('canvases', { ...structuredClone(c), id: uid(), name: c.name + ' 사본', createdAt: undefined }); close(); location.hash = 'canvas/' + n.id; };
        m.querySelector('[data-delc]').onclick = async () => { close(); if (await confirmBox(`「${c.name}」 캔버스를 삭제할까요?`)) { S.remove('canvases', id); location.hash = 'canvas'; } };
      },
    });
  };

  drawItems();
  applyView();
  if (!c0.view || (c0.view.x === 0 && c0.view.y === 0)) requestAnimationFrame(fit);
  stage.focus({ preventScroll: true });

  api = {
    onData(kinds) {
      if (kinds.has('notes')) drawItems();
      if (kinds.has('canvases')) {
        const fresh = S.get('canvases', id);
        if (fresh && fresh.updatedAt > (c.updatedAt || 0) && !act && !document.activeElement?.isContentEditable && JSON.stringify(fresh.items) !== JSON.stringify(c.items)) {
          c = structuredClone(fresh); drawItems(); applyView();
        }
        c.updatedAt = fresh?.updatedAt;
      }
    },
  };
  return () => { api = null; };
}
