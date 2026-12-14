// 목표 — 무엇이든(돈, 책, 운동, 공부…) 목표를 숫자나 단계로 쪼개고 캘린더에 올리기
import * as S from '../store.js';
import { esc, icon, topbar, toast, uid, today, ymd, parseYmd, addDays, addMonths, daysBetween, fmtDate, relDays, num, modal, confirmBox } from '../ui.js';
import { recurLabel } from '../components.js';

const TEMPLATES = [
  { label: '돈 모으기', icon: 'piggy-bank', type: 'number', unit: '원', title: '1,000만원 모으기', target: 10000000, months: 12, freq: 'month' },
  { label: '책 읽기', icon: 'book-open', type: 'number', unit: '권', title: '올해 책 24권 읽기', target: 24, months: 12, freq: 'month' },
  { label: '운동', icon: 'dumbbell', type: 'number', unit: '회', title: '운동 100번 하기', target: 100, months: 6, freq: 'week' },
  { label: '체중', icon: 'activity', type: 'number', unit: 'kg', title: '체중 목표', target: 5, months: 4, freq: 'week' },
  { label: '단계별 목표', icon: 'list-checks', type: 'steps', unit: '', title: '포트폴리오 완성하기', months: 3 },
];

export function goalStats(g) {
  const t = today();
  if (g.type === 'steps') {
    const steps = g.steps || [];
    const done = steps.filter((s) => s.done).length;
    return { pct: steps.length ? Math.round((done / steps.length) * 100) : 0, current: done, target: steps.length, remaining: steps.length - done, daysLeft: g.deadline ? daysBetween(t, g.deadline) : null };
  }
  const sum = (g.log || []).reduce((a, l) => a + (+l.amount || 0), 0);
  const current = (+g.start || 0) + sum;
  const target = +g.target || 0;
  const span = target - (+g.start || 0);
  const pct = span ? Math.max(0, Math.min(100, Math.round(((current - (+g.start || 0)) / span) * 100))) : 0;
  const remaining = Math.max(0, target - current);
  const daysLeft = g.deadline ? daysBetween(t, g.deadline) : null;
  const elapsed = Math.max(1, daysBetween(g.startDate || ymd(new Date(g.createdAt)), t) + 1);
  const pacePerDay = sum / elapsed;
  const eta = pacePerDay > 0 ? ymd(addDays(new Date(), Math.ceil(remaining / pacePerDay))) : null;
  const need = daysLeft && daysLeft > 0 ? { day: remaining / daysLeft, week: remaining / (daysLeft / 7), month: remaining / (daysLeft / 30.44) } : null;
  // 계획대로라면 오늘까지 얼마여야 하나
  let expected = null;
  if (g.deadline && g.startDate) {
    const total = Math.max(1, daysBetween(g.startDate, g.deadline));
    expected = (+g.start || 0) + span * Math.min(1, Math.max(0, daysBetween(g.startDate, t) / total));
  }
  return { pct, current, target, remaining, daysLeft, pacePerDay, eta, need, expected, sum };
}

const fmtAmt = (v, unit) => (unit === '원' && Math.abs(v) >= 10000 ? (Math.abs(v) >= 1e8 ? num(v / 1e8) + '억' : num(Math.round(v / 1000) / 10) + '만') + '원' : num(v) + (unit || ''));

export function render(el, arg, name) {
  if (name === 'goal' && arg) return renderGoal(el, arg);
  const goals = S.all('goals').sort((a, b) => (a.archived - b.archived) || b.updatedAt - a.updatedAt);
  el.innerHTML = `<div class="page">
    ${topbar()}
    <div class="page-head"><div><h1>목표</h1><p class="sub">큰 목표를 매일·매주·매달 할 만큼으로 쪼개고, 캘린더에 올려 체크해요.</p></div><span class="sp"></span><button class="btn primary" data-new>${icon('plus', 16)}새 목표</button></div>
    <div class="goal-grid">${goals.map((g) => {
      const s = goalStats(g);
      return `<a class="card goal-card ${g.archived ? 'arch' : ''}" href="#goal/${g.id}">
        <div class="gc-ring" style="--p:${s.pct}"><span>${s.pct}%</span></div>
        <div class="grow"><b>${esc(g.title)}</b>
          <div class="muted small">${g.type === 'steps' ? `${s.current}/${s.target} 단계` : `${fmtAmt(s.current, g.unit)} / ${fmtAmt(s.target, g.unit)}`}${s.daysLeft != null ? ` · ${s.daysLeft >= 0 ? `D-${s.daysLeft}` : `${-s.daysLeft}일 지남`}` : ''}</div>
          ${g.plan ? `<div class="small gc-plan">${icon('repeat', 12)}${esc(recurLabel(g.plan.recur))} ${g.type === 'number' ? fmtAmt(g.plan.amount, g.unit) : ''}</div>` : ''}
        </div></a>`;
    }).join('') || `<div class="empty"><b>첫 목표를 세워 봐요</b>예) 1년 안에 1,000만원 모으기 → 매달 84만원씩, 캘린더에 자동으로 올라가요.</div>`}</div>
  </div>`;
  el.querySelector('[data-new]').onclick = () => newGoal();
}

function newGoal() {
  let tpl = TEMPLATES[0];
  modal(`<h3 class="m-title">새 목표</h3>
    <div class="row tpls">${TEMPLATES.map((t, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-t="${i}">${icon(t.icon, 14)}${t.label}</button>`).join('')}</div>
    <div class="ng-form"></div>
    <div class="row end"><button class="btn ghost" data-close>취소</button><button class="btn primary" data-ok>목표 만들기</button></div>`, {
    wide: true,
    onMount(m, close) {
      const form = m.querySelector('.ng-form');
      const draw = () => {
        const dl = ymd(addMonths(new Date(), tpl.months || 12));
        form.innerHTML = `<div class="nd-grid">
          <label class="f" style="grid-column:1/-1">목표 이름<input class="input g-title" value="${esc(tpl.title)}"></label>
          ${tpl.type === 'number' ? `
          <label class="f">목표 숫자<input class="input g-target" inputmode="decimal" value="${tpl.target}"></label>
          <label class="f">단위<input class="input g-unit" value="${esc(tpl.unit)}" placeholder="원, 권, 회, kg…"></label>
          <label class="f">지금 가진 만큼 (시작값)<input class="input g-start" inputmode="decimal" value="0"></label>` : `
          <label class="f" style="grid-column:1/-1">단계 (한 줄에 하나)<textarea class="textarea g-steps" rows="4" placeholder="자료 모으기&#10;초안 만들기&#10;피드백 받기&#10;완성"></textarea></label>`}
          <label class="f">언제까지<input type="date" class="input g-dl" value="${dl}"></label>
          <label class="f" style="grid-column:1/-1">왜 이루고 싶나요? (선택)<input class="input g-why" placeholder="흔들릴 때 다시 볼 한 줄"></label>
        </div>`;
      };
      m.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { tpl = TEMPLATES[+b.dataset.t]; m.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
      draw();
      m.querySelector('[data-ok]').onclick = () => {
        const v = (s) => form.querySelector(s)?.value?.trim();
        const title = v('.g-title'); if (!title) return;
        const g = {
          id: uid(), title, type: tpl.type, unit: v('.g-unit') || '', target: parseNum(v('.g-target')), start: parseNum(v('.g-start')),
          deadline: v('.g-dl') || null, startDate: today(), why: v('.g-why') || '', log: [],
          steps: tpl.type === 'steps' ? (v('.g-steps') || '').split('\n').map((s) => s.trim()).filter(Boolean).map((text) => ({ id: uid(), text, done: false })) : [],
          suggestFreq: tpl.freq || 'month',
        };
        S.put('goals', g); close(); location.hash = 'goal/' + g.id;
      };
    },
  });
}
const parseNum = (s) => { if (!s) return 0; const t = String(s).replace(/,/g, '').trim(); const m = t.match(/^(-?[\d.]+)\s*(억|만|천)?/); if (!m) return 0; return +m[1] * ({ 억: 1e8, 만: 1e4, 천: 1e3 }[m[2]] || 1); };

function renderGoal(el, id) {
  const g = S.get('goals', id);
  if (!g) { el.innerHTML = `<div class="page">${topbar()}<div class="empty">목표를 찾을 수 없어요. <a href="#goals">목록으로</a></div></div>`; return; }
  const s = goalStats(g);
  const linked = S.all('notes').filter((n) => n.goalId === g.id);
  const freq = g.plan?.recur?.freq === 'day' ? 'day' : g.plan?.recur?.freq === 'week' ? 'week' : g.suggestFreq || 'month';
  const sugg = s.need ? Math.ceil(s.need[freq] / (g.unit === '원' ? 1000 : 1)) * (g.unit === '원' ? 1000 : 1) : null;
  const status = s.expected == null ? '' : s.current >= s.expected ? `<span class="ok">계획보다 ${fmtAmt(s.current - s.expected, g.unit)} 앞서 있어요</span>` : `<span class="behind">계획보다 ${fmtAmt(s.expected - s.current, g.unit)} 뒤처져 있어요</span>`;
  const log = [...(g.log || [])].sort((a, b) => b.date.localeCompare(a.date));

  // 진행 그래프 (누적)
  let chart = '';
  if (g.type === 'number' && g.deadline && g.startDate) {
    const total = Math.max(1, daysBetween(g.startDate, g.deadline));
    const pts = [[0, +g.start || 0]];
    let acc = +g.start || 0;
    [...(g.log || [])].sort((a, b) => a.date.localeCompare(b.date)).forEach((l) => { acc += +l.amount || 0; pts.push([Math.max(0, daysBetween(g.startDate, l.date)), acc]); });
    const maxY = Math.max(+g.target, acc) || 1, minY = Math.min(0, +g.start || 0);
    const X = (d) => (d / total) * 100, Y = (v) => 100 - ((v - minY) / (maxY - minY)) * 100;
    const nowX = X(Math.min(total, daysBetween(g.startDate, today())));
    chart = `<svg class="g-chart" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="진행 그래프">
      <line x1="0" y1="${Y(+g.start || 0)}" x2="100" y2="${Y(+g.target)}" class="plan"/>
      <polyline points="${pts.map(([d, v]) => `${X(d)},${Y(v)}`).join(' ')} ${nowX},${Y(acc)}" class="real"/>
      <line x1="${nowX}" y1="0" x2="${nowX}" y2="100" class="now"/>
    </svg><div class="g-chart-l"><span>${fmtDate(g.startDate)}</span><span>점선: 계획 · 실선: 실제</span><span>${fmtDate(g.deadline)}</span></div>`;
  }

  el.innerHTML = `<div class="page narrow">
    ${topbar(`<a class="icon-btn" href="#goals" aria-label="목표 목록">${icon('arrow-left', 18)}</a>`)}
    <div class="g-head">
      <div class="g-ring" style="--p:${s.pct}"><span>${s.pct}<small>%</small></span></div>
      <div class="grow">
        <input class="g-title-in" value="${esc(g.title)}" aria-label="목표 이름">
        ${g.why ? `<p class="g-why">${esc(g.why)}</p>` : ''}
        <div class="g-nums">
          ${g.type === 'number' ? `<div><span>지금</span><b>${fmtAmt(s.current, g.unit)}</b></div><div><span>목표</span><b>${fmtAmt(s.target, g.unit)}</b></div><div><span>남은 양</span><b>${fmtAmt(s.remaining, g.unit)}</b></div>` : `<div><span>완료</span><b>${s.current}/${s.target}단계</b></div>`}
          ${g.deadline ? `<div><span>마감</span><b>${s.daysLeft >= 0 ? `D-${s.daysLeft}` : `${-s.daysLeft}일 지남`}</b></div>` : ''}
        </div>
        ${status ? `<p class="g-status">${status}${s.eta ? ` · 지금 속도면 ${fmtDate(s.eta, { full: true })}에 이뤄요` : ''}</p>` : ''}
      </div>
    </div>
    ${chart}

    ${g.type === 'number' ? `
    <h2 class="sec">${icon('calculator', 18)}어떻게 이룰까</h2>
    <div class="card planner">
      ${s.need ? `<div class="need-row">
        <div><span>매일</span><b>${fmtAmt(Math.ceil(s.need.day * 100) / 100, g.unit)}</b></div>
        <div><span>매주</span><b>${fmtAmt(Math.ceil(s.need.week * 10) / 10, g.unit)}</b></div>
        <div><span>매달</span><b>${fmtAmt(Math.ceil(s.need.month), g.unit)}</b></div>
      </div><p class="muted small">마감까지 남은 ${s.daysLeft}일 동안 이만큼씩 하면 돼요.</p>` : `<p class="muted small">마감일을 정하면 하루·주·달마다 얼마나 해야 하는지 계산해 줘요.</p>`}
      <div class="plan-form">
        <select class="input p-freq"><option value="day" ${freq === 'day' ? 'selected' : ''}>매일</option><option value="week" ${freq === 'week' ? 'selected' : ''}>매주</option><option value="month" ${freq === 'month' ? 'selected' : ''}>매달</option></select>
        <input class="input p-day" type="number" min="1" max="31" value="${g.plan?.recur?.day || 25}" ${freq === 'month' ? '' : 'hidden'} aria-label="매달 며칠">
        <select class="input p-wd" ${freq === 'week' ? '' : 'hidden'} aria-label="요일">${['일', '월', '화', '수', '목', '금', '토'].map((w, i) => `<option value="${i}" ${(g.plan?.recur?.days?.[0] ?? 1) === i ? 'selected' : ''}>${w}요일</option>`).join('')}</select>
        <input class="input p-amt" inputmode="decimal" value="${g.plan?.amount || sugg || ''}" placeholder="얼마씩">
        <input class="input p-label" value="${esc(g.plan?.label || (g.unit === '원' ? '적금 넣기' : g.title))}" placeholder="캘린더에 보일 이름">
        <button class="btn primary" data-plan>${icon('calendar-plus', 16)}${g.plan ? '계획 바꾸기' : '캘린더에 올리기'}</button>
      </div>
      <p class="muted small plan-calc"></p>
    </div>
    <h2 class="sec">${icon('plus-circle', 18)}기록하기</h2>
    <form class="card g-log-form">
      <input type="date" class="input l-date" value="${today()}">
      <input class="input l-amt" inputmode="decimal" placeholder="+ 얼마나 (빼려면 -)">
      <input class="input l-memo" placeholder="메모 (선택)">
      <button class="btn primary">기록</button>
    </form>
    <div class="list">${log.map((l) => `<div class="item"><span class="dot-kind" style="background:var(--c-todo)"></span><div class="body"><div class="t"><b>${(+l.amount >= 0 ? '+' : '') + fmtAmt(+l.amount, g.unit)}</b> ${esc(l.memo || '')}</div><div class="meta">${fmtDate(l.date, { full: true })}${l.taskId ? ' · 캘린더에서 체크' : ''}</div></div><div class="acts"><button class="icon-btn" data-dellog="${l.id}" aria-label="기록 삭제">${icon('x', 16)}</button></div></div>`).join('') || '<p class="muted small">아직 기록이 없어요. 캘린더에 올린 일정을 체크하면 자동으로 기록돼요.</p>'}</div>
    ` : `
    <h2 class="sec">${icon('list-checks', 18)}단계</h2>
    <div class="list steps">${(g.steps || []).map((st, i) => `<div class="item ${st.done ? 'done' : ''}"><button class="check ${st.done ? 'on' : ''}" data-step="${st.id}" aria-label="완료">${icon('check', 14)}</button><div class="body"><div class="t">${esc(st.text)}</div>${st.due ? `<div class="meta">${fmtDate(st.due)} · ${relDays(st.due)}</div>` : ''}</div><div class="acts"><input type="date" class="input st-due" data-stdue="${st.id}" value="${st.due || ''}" style="min-height:32px;padding:2px 6px;font-size:13px;width:auto" aria-label="단계 날짜"><button class="icon-btn" data-delstep="${st.id}" aria-label="단계 삭제">${icon('x', 16)}</button></div></div>`).join('')}</div>
    <form class="row add-step" style="margin-top:8px"><input class="input grow" placeholder="단계 추가"><button class="btn">추가</button></form>
    <p class="muted small">단계에 날짜를 정하면 캘린더에도 올라가요.</p>`}

    ${linked.length ? `<h2 class="sec">${icon('calendar-check', 18)}캘린더에 올린 일정</h2><div class="list">${linked.map((n) => `<div class="item"><span class="dot-kind" style="background:var(--c-todo)"></span><div class="body" data-act="open-note" data-id="${n.id}"><div class="t">${esc(n.text)}</div><div class="meta">${n.recur ? recurLabel(n.recur) : fmtDate(n.due)}${n.goalAmount ? ` · 체크하면 +${fmtAmt(+n.goalAmount, g.unit)}` : ''}</div></div></div>`).join('')}</div>` : ''}

    <div class="row" style="margin-top:30px">
      <label class="f" style="width:auto">마감일<input type="date" class="input g-dl2" value="${g.deadline || ''}"></label>
      ${g.type === 'number' ? `<label class="f" style="width:140px">목표 숫자<input class="input g-target2" value="${g.target}"></label>` : ''}
      <span class="grow"></span>
      <button class="btn ghost" data-arch>${icon('archive', 15)}${g.archived ? '보관 해제' : '보관'}</button>
      <button class="btn ghost" data-delg>${icon('trash-2', 15)}삭제</button>
    </div>
  </div>`;

  const q = (s) => el.querySelector(s);
  q('.g-title-in').onchange = (e) => S.put('goals', { id, title: e.target.value.trim() || g.title });
  q('.g-dl2').onchange = (e) => S.put('goals', { id, deadline: e.target.value || null });
  q('.g-target2')?.addEventListener('change', (e) => S.put('goals', { id, target: parseNum(e.target.value) }));
  q('[data-arch]').onclick = () => S.put('goals', { id, archived: !g.archived });
  q('[data-delg]').onclick = async () => {
    if (!(await confirmBox(`「${g.title}」 목표를 삭제할까요? 캘린더에 올린 반복 일정도 함께 지워져요.`))) return;
    linked.forEach((n) => S.remove('notes', n.id)); S.remove('goals', id); location.hash = 'goals';
  };

  if (g.type === 'number') {
    const pf = q('.p-freq');
    const calc = () => {
      const amt = parseNum(q('.p-amt').value);
      const f = pf.value;
      q('.p-day').hidden = f !== 'month'; q('.p-wd').hidden = f !== 'week';
      if (!amt) { q('.plan-calc').textContent = ''; return; }
      const per = f === 'day' ? 1 : f === 'week' ? 7 : 30.44;
      const days = Math.ceil((s.remaining / amt) * per);
      const done = ymd(addDays(new Date(), days));
      q('.plan-calc').textContent = `${{ day: '매일', week: '매주', month: '매달' }[f]} ${fmtAmt(amt, g.unit)}씩이면 약 ${fmtDate(done, { full: true })}에 이뤄요${g.deadline ? (done <= g.deadline ? ' — 마감 안에 들어와요' : ` — 마감보다 ${daysBetween(g.deadline, done)}일 늦어요`) : ''}.`;
    };
    pf.onchange = calc; q('.p-amt').oninput = calc; calc();
    q('[data-plan]').onclick = () => {
      const amt = parseNum(q('.p-amt').value); if (!amt) { toast('얼마씩 할지 적어 주세요'); return; }
      const f = pf.value;
      const recur = f === 'day' ? { freq: 'day' } : f === 'week' ? { freq: 'week', days: [+q('.p-wd').value] } : { freq: 'month', day: Math.max(1, Math.min(31, +q('.p-day').value || 1)) };
      if (g.deadline) recur.until = g.deadline;
      const label = q('.p-label').value.trim() || g.title;
      // 이전 계획 일정은 정리
      linked.filter((n) => n.goalPlan).forEach((n) => S.put('notes', { id: n.id, recur: { ...n.recur, until: ymd(addDays(new Date(), -1)) } }));
      S.newNote({ text: `${label} ${fmtAmt(amt, g.unit)}`, kind: 'todo', due: today(), recur, goalId: id, goalAmount: amt, goalPlan: true, inbox: false });
      S.put('goals', { id, plan: { recur, amount: amt, label } });
      toast(`${recurLabel(recur)} 일정으로 캘린더에 올렸어요`);
    };
    q('.g-log-form').onsubmit = (e) => {
      e.preventDefault();
      const amt = parseNum(q('.l-amt').value); if (!amt) return;
      S.put('goals', { id, log: [...(g.log || []), { id: uid(), date: q('.l-date').value || today(), amount: amt, memo: q('.l-memo').value.trim() }] });
      toast('기록했어요');
    };
    el.querySelectorAll('[data-dellog]').forEach((b) => (b.onclick = () => S.put('goals', { id, log: (g.log || []).filter((l) => l.id !== b.dataset.dellog) })));
  } else {
    const steps = () => structuredClone(g.steps || []);
    el.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { const st = steps(); const x = st.find((v) => v.id === b.dataset.step); x.done = !x.done; S.put('goals', { id, steps: st }); syncStepNotes(g, st); }));
    el.querySelectorAll('[data-delstep]').forEach((b) => (b.onclick = () => { const st = steps().filter((v) => v.id !== b.dataset.delstep); S.put('goals', { id, steps: st }); syncStepNotes(g, st); }));
    el.querySelectorAll('[data-stdue]').forEach((inp) => (inp.onchange = () => { const st = steps(); st.find((v) => v.id === inp.dataset.stdue).due = inp.value || null; S.put('goals', { id, steps: st }); syncStepNotes(g, st); }));
    q('.add-step').onsubmit = (e) => { e.preventDefault(); const v = e.target.querySelector('input').value.trim(); if (!v) return; S.put('goals', { id, steps: [...steps(), { id: uid(), text: v, done: false }] }); };
  }
}

// 단계에 날짜가 있으면 캘린더 일정(노트)으로 유지
function syncStepNotes(g, steps) {
  const notes = S.all('notes').filter((n) => n.goalId === g.id && n.stepId);
  for (const st of steps) {
    const n = notes.find((x) => x.stepId === st.id);
    if (st.due) {
      if (n) S.put('notes', { id: n.id, text: st.text, due: st.due, done: st.done });
      else S.newNote({ text: st.text, kind: 'todo', due: st.due, done: st.done, goalId: g.id, stepId: st.id, inbox: false });
    } else if (n) S.remove('notes', n.id);
  }
  for (const n of notes) if (!steps.some((s) => s.id === n.stepId)) S.remove('notes', n.id);
}
void parseYmd;
