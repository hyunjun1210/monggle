import * as S from '../store.js';
import { esc, icon, today, ymd, addDays, addMonths, parseYmd, topbar, toast, relDays, fmtDate } from '../ui.js';
import { noteRow } from '../components.js';
import { parseCapture } from '../nlp.js';

const QUICK = [['1주 후', 7, 'd'], ['1개월 후', 1, 'm'], ['3개월 후', 3, 'm'], ['6개월 후', 6, 'm'], ['1년 후', 12, 'm']];
let pick = null; // {due} | {someday:true}
let showDone = false;

export function render(el) {
  const t = today();
  const now = new Date();
  const notes = S.all('notes').filter((n) => !n.recur && n.kind !== 'memo' || n.someday);
  const future = notes.filter((n) => n.due && n.due > t && (showDone || !n.done));
  const someday = S.all('notes').filter((n) => n.someday && !n.due && (showDone || !n.done));
  const late = notes.filter((n) => n.due && n.due < t && !n.done);

  const weekEnd = ymd(addDays(now, 6 - ((now.getDay() + 6) % 7)));
  const monthEnd = ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const q3 = ymd(addMonths(now, 3));
  const yearEnd = `${now.getFullYear()}-12-31`;
  const nextYearEnd = `${now.getFullYear() + 1}-12-31`;
  const buckets = [
    ['이번 주', (d) => d <= weekEnd],
    ['이번 달', (d) => d <= monthEnd],
    ['3개월 안', (d) => d <= q3],
    ['올해 안', (d) => d <= yearEnd],
    [`${now.getFullYear() + 1}년`, (d) => d <= nextYearEnd],
    ['그 이후', () => true],
  ];
  const grouped = buckets.map(([label]) => [label, []]);
  for (const n of future.sort((a, b) => a.due.localeCompare(b.due) || (a.time || '').localeCompare(b.time || ''))) {
    const i = buckets.findIndex(([, f]) => f(n.due));
    grouped[i][1].push(n);
  }
  const span = future.length ? future[future.length - 1].due : null;

  el.innerHTML = `<div class="page narrow">
    ${topbar()}
    <div class="page-head"><div><h1>미래 계획</h1><p class="sub">「언제쯤」만 정해 두면 그날 캘린더와 오늘 화면에 올라와요.</p></div></div>
    <div class="card fut-compose">
      <input class="input fut-input" placeholder="예) 영어 회화 시작하기, 3개월 후 이사 준비, 내년 3월 제주도 여행" aria-label="미래 계획">
      <div class="row fut-when">
        ${QUICK.map(([l, n, u]) => `<button class="chip ${pick?.label === l ? 'on' : ''}" data-q="${l}" data-n="${n}" data-u="${u}">${l}</button>`).join('')}
        <label class="chip ${pick?.label === 'date' ? 'on' : ''}">${icon('calendar', 14)}<input type="date" class="fut-date" value="${pick?.label === 'date' ? pick.due : ''}" aria-label="날짜 고르기"></label>
        <button class="chip ${pick?.someday ? 'on' : ''}" data-someday>${icon('cloud', 14)}언젠가</button>
      </div>
      <div class="row"><span class="fut-preview muted small grow"></span><button class="btn primary sm" data-add>계획 추가</button></div>
    </div>

    ${late.length ? `<h2 class="sec">${icon('alarm-clock', 18)}지난 계획 <span class="n">${late.length}</span></h2><p class="muted small" style="margin:-4px 0 8px">날짜가 지났어요. 끝냈다면 체크하고, 아니면 날짜를 다시 잡아요.</p><div class="list">${late.map((n) => noteRow(n)).join('')}</div>` : ''}

    <div class="row" style="margin-top:26px"><span class="grow muted small">${future.length ? `앞으로 ${future.length}개 · 가장 먼 계획 ${fmtDate(span)} (${relDays(span)})` : ''}</span>
      <label class="row small muted"><input type="checkbox" class="show-done" ${showDone ? 'checked' : ''}> 끝낸 계획도 보기</label></div>
    <div class="road">
      ${grouped.filter(([, items]) => items.length).map(([label, items]) => `
        <section class="road-sec">
          <div class="road-h"><span class="road-dot"></span><b>${label}</b><span class="muted small">${items.length}개</span></div>
          <div class="list">${items.map((n) => noteRow(n)).join('')}</div>
        </section>`).join('') || `<div class="empty"><b>아직 미래 계획이 없어요</b>위에서 「3개월 후」 같은 칩을 눌러 첫 계획을 만들어 봐요.</div>`}
      ${someday.length ? `<section class="road-sec someday"><div class="road-h"><span class="road-dot"></span><b>언젠가</b><span class="muted small">날짜 미정 ${someday.length}개</span></div><div class="list">${someday.map((n) => noteRow(n)).join('')}</div></section>` : ''}
    </div>
  </div>`;

  const inp = el.querySelector('.fut-input');
  const prev = el.querySelector('.fut-preview');
  const resolve = () => {
    const p = parseCapture(inp.value || '');
    if (p.due) return { due: p.due, text: p.text, recur: p.recur, time: p.time, approx: p.approx, from: 'text' };
    if (pick?.due) return { due: pick.due, text: p.text || inp.value.trim() };
    if (pick?.someday) return { someday: true, text: p.text || inp.value.trim() };
    return { text: inp.value.trim() };
  };
  const draw = () => {
    const r = resolve();
    prev.textContent = r.due ? `${fmtDate(r.due, { full: true })} · ${relDays(r.due)}${r.from === 'text' ? ' (문장에서 찾은 날짜)' : ''}` : r.someday ? '날짜 없이 「언젠가」에 담아요' : '언제쯤 할지 골라 주세요. 문장에 「3개월 후」처럼 써도 돼요.';
  };
  inp.oninput = draw;
  el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => {
    const d = b.dataset.u === 'd' ? addDays(new Date(), +b.dataset.n) : addMonths(new Date(), +b.dataset.n);
    pick = pick?.label === b.dataset.q ? null : { label: b.dataset.q, due: ymd(d) };
    el.querySelectorAll('.fut-when .chip').forEach((c) => c.classList.toggle('on', c === b && !!pick));
    draw(); inp.focus();
  }));
  el.querySelector('[data-someday]').onclick = (e) => {
    pick = pick?.someday ? null : { someday: true };
    el.querySelectorAll('.fut-when .chip').forEach((c) => c.classList.toggle('on', c === e.currentTarget && !!pick));
    draw(); inp.focus();
  };
  el.querySelector('.fut-date').onchange = (e) => {
    pick = e.target.value ? { label: 'date', due: e.target.value } : null;
    el.querySelectorAll('.fut-when .chip').forEach((c) => c.classList.toggle('on', c.contains(e.target) && !!pick));
    draw();
  };
  const add = () => {
    const r = resolve();
    if (!r.text) { inp.focus(); return; }
    if (!r.due && !r.someday) { toast('언제쯤 할지 골라 주세요'); return; }
    inp.blur();
    S.newNote({ text: r.text, kind: 'todo', due: r.due || null, time: r.time || null, recur: r.recur || null, approx: r.approx || null, someday: !!r.someday, inbox: false, plan: true });
    toast(r.due ? `${fmtDate(r.due)}(${relDays(r.due)})에 올렸어요` : '언젠가 목록에 담았어요');
    pick = null;
  };
  el.querySelector('[data-add]').onclick = add;
  inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) add(); };
  el.querySelector('.show-done').onchange = (e) => { showDone = e.target.checked; render(el); };
  draw();
}
