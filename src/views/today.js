import * as S from '../store.js';
import { esc, icon, today, fmtDate, addDays, ymd, parseYmd, WD, debounce, topbar, fmtTime, toast } from '../ui.js';
import { noteRow, saveCapture } from '../components.js';
import { goalStats } from './goals.js';

export function render(el) {
  const t = today();
  const d = new Date();
  const h = d.getHours();
  const greet = h < 5 ? '아직 깨어 있네요' : h < 11 ? '좋은 아침이에요' : h < 17 ? '오후도 차분하게' : h < 22 ? '오늘 하루 수고했어요' : '편안한 밤 되세요';
  const notes = S.all('notes');
  const todays = S.itemsOn(t);
  const overdue = notes.filter((n) => !n.recur && n.due && n.due < t && !n.done);
  const list = [...overdue, ...todays].sort((a, b) => (S.isDoneOn(a, t) - S.isDoneOn(b, t)) || (a.time || '99').localeCompare(b.time || '99'));
  const doneN = todays.filter((n) => S.isDoneOn(n, t)).length;

  // 다가오는 14일
  const upcoming = [];
  for (let i = 1; i <= 14; i++) {
    const ds = ymd(addDays(new Date(), i));
    const items = S.itemsOn(ds);
    if (items.length) upcoming.push([ds, items]);
  }
  const inboxN = notes.filter((n) => n.inbox).length;
  const goals = S.all('goals').filter((g) => !g.archived).slice(0, 4);
  const day = S.get('days', t);
  const old = notes.filter((n) => Date.now() - n.createdAt > 7 * 864e5 && n.kind !== 'todo');
  const seed = [...t].reduce((a, c) => a + c.charCodeAt(0), 0);
  const resurf = old.length ? old[seed % old.length] : null;
  const pct = todays.length ? Math.round((doneN / todays.length) * 100) : 0;

  el.innerHTML = `<div class="page">
    ${topbar()}
    <header class="today-head">
      <div>
        <div class="today-date">${d.getMonth() + 1}월 ${d.getDate()}일 <span>${WD[d.getDay()]}요일</span></div>
        <p class="sub">${greet}. ${todays.length ? `오늘 할 일 ${todays.length}개 중 ${doneN}개 끝냈어요.` : '오늘은 정해진 일이 없어요.'}</p>
      </div>
      ${todays.length ? `<div class="ring" style="--p:${pct}"><span>${pct}<small>%</small></span></div>` : ''}
    </header>
    <form class="inline-cap">
      ${icon('feather', 18)}
      <input class="input" placeholder="오늘 할 일이나 떠오른 생각을 적고 Enter — 예) 6시 장보기, 다음주 수요일 병원" aria-label="빠르게 적기">
      <button class="btn primary sm" type="submit">적기</button>
    </form>
    <div class="today-grid">
      <section>
        <h2 class="sec">${icon('circle-check', 18)}오늘 할 일 <span class="n">${list.length || ''}</span></h2>
        ${list.length ? `<div class="list">${list.map((n) => noteRow(n, { date: overdue.includes(n) ? n.due : t, showDate: !!n.time || overdue.includes(n) || !!n.recur })).join('')}</div>`
          : `<div class="empty"><b>오늘은 비어 있어요</b>위 입력칸에 적으면 오늘 할 일로 들어가요.</div>`}
        <h2 class="sec">${icon('calendar-range', 18)}다가오는 2주</h2>
        ${upcoming.length ? upcoming.map(([ds, items]) => `
          <div class="up-day"><div class="up-date"><b>${parseYmd(ds).getDate()}</b><span>${WD[parseYmd(ds).getDay()]}</span></div>
          <div class="list grow">${items.map((n) => noteRow(n, { date: ds, showDate: false })).join('')}</div></div>`).join('')
          : `<div class="empty">2주 안에 잡힌 일정이 없어요. 「다음주 금요일 ○○」처럼 적어 보세요.</div>`}
      </section>
      <aside class="today-side">
        ${inboxN ? `<a class="card side-card inbox-card" href="#inbox">${icon('inbox', 20)}<div><b>인박스에 ${inboxN}개가 쌓여 있어요</b><span class="muted small">한 번에 분류하고 날짜를 붙여요</span></div>${icon('chevron-right', 18)}</a>` : ''}
        <div class="card side-card">
          <h3>${icon('book-heart', 17)}오늘의 일기</h3>
          <textarea class="textarea diary" rows="5" placeholder="오늘 어땠어요? 한 줄이라도 괜찮아요.">${esc(day?.diary || '')}</textarea>
          <div class="muted small diary-st">${day?.diary ? '저장됨' : '자동으로 저장돼요'}</div>
        </div>
        ${goals.length ? `<div class="card side-card"><h3>${icon('target', 17)}목표</h3>${goals.map((g) => { const s = goalStats(g); return `<a class="mini-goal" href="#goal/${g.id}"><div class="row"><span class="grow">${esc(g.title)}</span><b>${s.pct}%</b></div><div class="bar"><i style="width:${s.pct}%"></i></div></a>`; }).join('')}</div>` : ''}
        ${resurf ? `<div class="card side-card resurf"><h3>${icon('sparkle', 17)}다시 떠오른 생각</h3><p data-act="open-note" data-id="${resurf.id}">${esc(resurf.text)}</p><span class="muted small">${fmtTime(resurf.createdAt)}에 적었어요</span></div>` : ''}
      </aside>
    </div>
  </div>`;

  const form = el.querySelector('.inline-cap');
  form.onsubmit = (e) => {
    e.preventDefault();
    const inp = form.querySelector('input');
    const v = inp.value.trim(); if (!v) return;
    const before = new Set(S.all('notes').map((n) => n.id));
    inp.blur();
    saveCapture(v);
    // 날짜 없는 할 일은 오늘로
    for (const n of S.all('notes')) if (!before.has(n.id) && n.kind === 'todo' && !n.due) S.put('notes', { id: n.id, due: t });
    inp.value = '';
    toast('저장했어요');
    setTimeout(() => el.querySelector('.inline-cap input')?.focus(), 30);
  };
  const ta = el.querySelector('.diary');
  const save = debounce(() => { S.put('days', { id: t, diary: ta.value }, { silent: true }); el.querySelector('.diary-st').textContent = '저장됨'; }, 600);
  ta.oninput = () => { el.querySelector('.diary-st').textContent = '입력 중…'; save(); };
}
