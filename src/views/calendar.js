import * as S from '../store.js';
import { esc, icon, today, ymd, parseYmd, WD, debounce, topbar, fmtDate, toast, relDays } from '../ui.js';
import { noteRow, saveCapture } from '../components.js';

let cursor = null; // 보고 있는 달의 1일
let selected = null;
let mode = 'month';

function dayInfo(ds) {
  const items = S.itemsOn(ds);
  const done = items.filter((n) => S.isDoneOn(n, ds)).length;
  const diary = S.get('days', ds)?.diary;
  return { items, done, all: items.length > 0 && done === items.length, diary };
}

export function render(el, arg) {
  const t = today();
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) { selected = arg; cursor = new Date(parseYmd(arg).getFullYear(), parseYmd(arg).getMonth(), 1); }
  if (!cursor) cursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  if (!selected) selected = t;
  const y = cursor.getFullYear(), m = cursor.getMonth();

  let grid = '';
  if (mode === 'month') {
    const start = new Date(y, m, 1 - new Date(y, m, 1).getDay());
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      if (i === 35 && d.getMonth() !== m) break;
      const ds = ymd(d);
      const info = dayInfo(ds);
      const out = d.getMonth() !== m;
      const stamp = info.all && ds <= t;
      cells.push(`<button class="cal-cell ${out ? 'out' : ''} ${ds === t ? 'is-today' : ''} ${ds === selected ? 'sel' : ''} ${d.getDay() === 0 ? 'sun' : d.getDay() === 6 ? 'sat' : ''}" data-day="${ds}" aria-label="${fmtDate(ds, { full: true })}${info.items.length ? `, 일정 ${info.items.length}개` : ''}">
        <span class="cal-n">${d.getDate()}</span>
        ${stamp ? `<span class="stamp" title="모두 완료">${icon('check', 14)}</span>` : ''}
        ${info.diary ? `<span class="cal-diary" title="일기">${icon('book-heart', 12)}</span>` : ''}
        <span class="cal-items">${info.items.slice(0, 3).map((n) => `<span class="cal-it k-bg-${n.kind} ${S.isDoneOn(n, ds) ? 'done' : ''}">${esc(n.text)}</span>`).join('')}${info.items.length > 3 ? `<span class="cal-more">+${info.items.length - 3}</span>` : ''}</span>
        <span class="cal-dots">${info.items.slice(0, 4).map((n) => `<i style="background:var(--c-${n.kind})"></i>`).join('')}</span>
      </button>`);
    }
    grid = `<div class="cal-wd">${WD.map((w, i) => `<span class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div><div class="cal-grid">${cells.join('')}</div>`;
  } else {
    grid = `<div class="year-grid">${Array.from({ length: 12 }, (_, mi) => {
      const first = new Date(y, mi, 1);
      const days = new Date(y, mi + 1, 0).getDate();
      let cells = '<span></span>'.repeat(first.getDay());
      let cnt = 0;
      for (let dd = 1; dd <= days; dd++) {
        const ds = ymd(new Date(y, mi, dd));
        const n = S.itemsOn(ds).length; cnt += n;
        cells += `<button class="yd ${ds === t ? 'is-today' : ''} ${n ? 'has' : ''}" style="${n ? `--lv:${Math.min(1, 0.25 + n * 0.25)}` : ''}" data-day="${ds}" aria-label="${mi + 1}월 ${dd}일">${dd}</button>`;
      }
      return `<div class="ym"><button class="ym-h" data-month="${mi}"><b>${mi + 1}월</b><span class="muted small">${cnt ? cnt + '개' : ''}</span></button><div class="ym-g">${cells}</div></div>`;
    }).join('')}</div>`;
  }

  const sel = dayInfo(selected);
  const created = S.all('notes').filter((n) => ymd(new Date(n.createdAt)) === selected && !(n.due || n.recur)).sort((a, b) => a.createdAt - b.createdAt);
  const diary = S.get('days', selected)?.diary || '';

  el.innerHTML = `<div class="page cal-page">
    ${topbar()}
    <div class="page-head">
      <div><h1>${mode === 'month' ? `${y}년 ${m + 1}월` : `${y}년`}</h1></div>
      <span class="sp"></span>
      <div class="row">
        <div class="seg"><button class="${mode === 'month' ? 'on' : ''}" data-mode="month">월</button><button class="${mode === 'year' ? 'on' : ''}" data-mode="year">연</button></div>
        <button class="icon-btn" data-nav="-1" aria-label="이전">${icon('chevron-left')}</button>
        <button class="btn sm" data-nav="0">오늘</button>
        <button class="icon-btn" data-nav="1" aria-label="다음">${icon('chevron-right')}</button>
      </div>
    </div>
    <div class="cal-layout">
      <div class="cal-main">${grid}</div>
      <aside class="cal-side card">
        <div class="row"><h2 class="cal-sel-t">${fmtDate(selected, { full: true })}</h2><span class="grow"></span><span class="muted small">${selected === t ? '오늘' : relDays(selected)}</span></div>
        ${sel.items.length ? `<div class="muted small">${sel.done}/${sel.items.length} 완료${sel.all ? ' · 다 해냈어요' : ''}</div>` : ''}
        <form class="day-add"><input class="input" placeholder="이 날 할 일 추가 — 예) 3시 미팅"><button class="btn sm primary">추가</button></form>
        <div class="list">${sel.items.map((n) => noteRow(n, { date: selected, showDate: !!n.time || !!n.recur })).join('') || '<p class="muted small" style="margin:6px 2px">이 날은 일정이 없어요.</p>'}</div>
        <h3 class="side-h">${icon('book-heart', 16)}일기</h3>
        <textarea class="textarea cal-diary-ta" rows="4" placeholder="이 날의 기록을 남겨요">${esc(diary)}</textarea>
        ${created.length ? `<h3 class="side-h">${icon('feather', 16)}이 날 적은 생각</h3><div class="list">${created.map((n) => noteRow(n, { showDate: false })).join('')}</div>` : ''}
      </aside>
    </div>
  </div>`;

  el.querySelectorAll('[data-day]').forEach((b) => (b.onclick = () => {
    selected = b.dataset.day;
    if (mode === 'year') { mode = 'month'; cursor = new Date(parseYmd(selected).getFullYear(), parseYmd(selected).getMonth(), 1); }
    render(el);
    if (innerWidth < 900) el.querySelector('.cal-side')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  el.querySelectorAll('[data-month]').forEach((b) => (b.onclick = () => { mode = 'month'; cursor = new Date(y, +b.dataset.month, 1); render(el); }));
  el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { mode = b.dataset.mode; render(el); }));
  el.querySelectorAll('[data-nav]').forEach((b) => (b.onclick = () => {
    const n = +b.dataset.nav;
    if (n === 0) { cursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1); selected = t; }
    else cursor = mode === 'month' ? new Date(y, m + n, 1) : new Date(y + n, m, 1);
    render(el);
  }));
  const f = el.querySelector('.day-add');
  f.onsubmit = (e) => {
    e.preventDefault();
    const inp = f.querySelector('input'); const v = inp.value.trim(); if (!v) return;
    inp.blur();
    const before = new Set(S.all('notes').map((n) => n.id));
    saveCapture(v, { due: selected });
    for (const n of S.all('notes')) if (!before.has(n.id)) S.put('notes', { id: n.id, kind: n.kind === 'memo' ? 'todo' : n.kind, due: n.due || selected, inbox: false });
    toast(`${fmtDate(selected)}에 추가했어요`);
    setTimeout(() => el.querySelector('.day-add input')?.focus(), 30);
  };
  const ta = el.querySelector('.cal-diary-ta');
  const ds = selected;
  ta.oninput = debounce(() => S.put('days', { id: ds, diary: ta.value }, { silent: true }), 600);
}
