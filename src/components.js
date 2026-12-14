// 여러 화면에서 쓰는 조각들: 할 일/메모 줄, 빠른 기록, 생각 상세(타임라인 포함)
import * as S from './store.js';
import { parseCapture, parseKakao } from './nlp.js';
import { esc, icon, KINDS, KIND_KEYS, fmtDate, fmtClock, fmtTime, relDays, today, modal, toast, confirmBox, uid, WD } from './ui.js';

export const kindBadge = (k) => `<span class="kind k-${k}">${icon(KINDS[k]?.icon || 'circle', 13)}${KINDS[k]?.label || k}</span>`;

export function recurLabel(r) {
  if (!r) return '';
  if (r.freq === 'day') return '매일';
  if (r.freq === 'week') return '매주 ' + (r.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join('·');
  if (r.freq === 'month') return r.day >= 31 ? '매달 말일' : `매달 ${r.day}일`;
  if (r.freq === 'year') return '매년';
  return '';
}

export function whenLabel(n) {
  const bits = [];
  if (n.recur) bits.push(recurLabel(n.recur));
  else if (n.due) bits.push(n.approx === 'month' ? `${+n.due.slice(5, 7)}월 중` : n.approx === 'year' ? `${n.due.slice(0, 4)}년 중` : fmtDate(n.due));
  if (n.time) bits.push(fmtClock(n.time));
  return bits.join(' ');
}

// 한 줄 렌더. date를 주면 그날 기준으로 완료 여부를 봅니다(반복 일정).
export function noteRow(n, { date, showDate = true, showKind = true } = {}) {
  const isTask = n.kind === 'todo' || n.due || n.recur;
  const done = S.isDoneOn(n, date || today());
  const late = !n.recur && n.due && !n.done && n.due < today();
  const proj = n.projectId && S.get('projects', n.projectId);
  const goal = n.goalId && S.get('goals', n.goalId);
  const histN = (n.history || []).length;
  return `<div class="item ${done && isTask ? 'done' : ''}" data-id="${n.id}">
    ${isTask ? `<button class="check ${done ? 'on' : ''}" data-act="toggle" data-id="${n.id}" ${date ? `data-date="${date}"` : ''} aria-label="${done ? '완료 취소' : '완료'}">${icon('check', 14)}</button>` : `<span class="dot-kind" style="background:var(--c-${n.kind})"></span>`}
    <div class="body" data-act="open-note" data-id="${n.id}">
      <div class="t">${esc(n.text)}</div>
      <div class="meta">
        ${showKind && n.kind !== 'todo' ? kindBadge(n.kind) : ''}
        ${showDate && (n.due || n.recur) ? `<span class="${late ? 'late' : ''}">${icon(n.recur ? 'repeat' : 'calendar', 13)}</span><span class="${late ? 'late' : ''}">${esc(whenLabel(n))}${!n.recur && n.due && n.due > today() ? ` · ${relDays(n.due)}` : late ? ` · ${relDays(n.due)}` : ''}</span>` : n.time ? `<span>${fmtClock(n.time)}</span>` : ''}
        ${proj ? `<span class="row" style="gap:5px"><span class="proj-dot" style="background:${esc(proj.color)}"></span>${esc(proj.name)}</span>` : ''}
        ${goal ? `<span>${icon('target', 13)}</span><span>${esc(goal.title)}</span>` : ''}
        ${(n.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}
        ${histN ? `<span title="생각이 바뀐 기록">${icon('history', 13)}</span><span>${histN}번 바뀜</span>` : ''}
      </div>
    </div>
    <div class="acts"><button class="icon-btn" data-act="del-note" data-id="${n.id}" aria-label="삭제">${icon('trash-2', 16)}</button></div>
  </div>`;
}

// #main 등에 공통 클릭 동작 연결
export function bindCommon(root) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !root.contains(b)) return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'toggle': {
        const n = S.get('notes', id); if (!n) return;
        const date = b.dataset.date || today();
        const r = S.toggleDone(n, date);
        const nowDone = S.isDoneOn(r, date);
        if (r.goalId && r.goalAmount) nowDone ? logGoalFromTask(r, date) : unlogGoalFromTask(r, date);
        if (r.goalId && r.stepId) {
          const g = S.get('goals', r.goalId);
          if (g) S.put('goals', { id: g.id, steps: (g.steps || []).map((s) => (s.id === r.stepId ? { ...s, done: nowDone } : s)) });
        }
        break;
      }
      case 'open-note': if (!e.target.closest('a')) openNote(id); break;
      case 'del-note': {
        const prev = S.remove('notes', id);
        if (prev) toast('삭제했어요', { label: '되돌리기', run: () => S.restore('notes', prev) });
        break;
      }
      case 'open-capture': openCapture({ kind: b.dataset.kind, due: b.dataset.due, projectId: b.dataset.project }); break;
    }
  });
}

function logGoalFromTask(n, date) {
  const g = S.get('goals', n.goalId); if (!g) return;
  const log = [...(g.log || [])];
  if (log.some((l) => l.taskId === n.id && l.date === date)) return;
  log.push({ id: uid(), date, amount: +n.goalAmount, memo: n.text, taskId: n.id });
  S.put('goals', { id: g.id, log });
  toast(`목표 「${g.title}」에 ${(+n.goalAmount).toLocaleString('ko-KR')}${g.unit || ''} 기록했어요`);
}

function unlogGoalFromTask(n, date) {
  const g = S.get('goals', n.goalId); if (!g) return;
  S.put('goals', { id: g.id, log: (g.log || []).filter((l) => !(l.taskId === n.id && l.date === date)) });
}

// ---------- 빠른 기록 (3초 저장) ----------
export function openCapture(preset = {}) {
  let forcedKind = preset.kind || null;
  const projects = S.all('projects');
  modal(`
    <textarea class="cap-input" rows="2" placeholder="떠오른 생각을 그대로 적어요. 예) 내일 3시 치과, 3개월 후 이사 준비, 매달 25일 적금" autofocus></textarea>
    <div class="cap-preview"></div>
    <div class="cap-kinds">${KIND_KEYS.map((k) => `<button type="button" class="chip" data-k="${k}">${icon(KINDS[k].icon, 14)}${KINDS[k].label}</button>`).join('')}</div>
    <div class="cap-foot">
      <span><kbd>Enter</kbd> 저장 · <kbd>Shift+Enter</kbd> 줄바꿈 · 여러 줄 붙여넣기는 한 줄씩 나눠 저장</span>
      <span class="grow"></span>
      ${projects.length ? `<select class="input" style="width:auto;min-height:34px;font-size:14px;padding:4px 8px" aria-label="프로젝트"><option value="">프로젝트 없음</option>${projects.map((p) => `<option value="${p.id}" ${preset.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
      <button class="btn primary sm" data-save>저장</button>
    </div>`, {
    onMount(m, close) {
      const ta = m.querySelector('textarea');
      const prev = m.querySelector('.cap-preview');
      const sel = m.querySelector('select');
      const chips = m.querySelectorAll('[data-k]');
      const draw = () => {
        const lines = splitLines(ta.value);
        if (lines.length > 1) {
          prev.innerHTML = `${icon('list', 14)} <span>${lines.length}개 메모로 나눠 저장해요</span>`;
        } else {
          const p = parseCapture(ta.value);
          const k = forcedKind || p.kind;
          const when = whenLabel({ ...p, due: p.due || preset.due });
          prev.innerHTML = ta.value.trim() ? `${kindBadge(k)} ${when ? `<span class="when-chip">${esc(when)}${p.due && !p.recur ? ' · ' + esc(relDays(p.due)) : ''}</span>` : ''} ${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join(' ')}` : preset.due ? `<span class="when-chip">${esc(fmtDate(preset.due))}</span>` : '';
          chips.forEach((c) => c.classList.toggle('on', c.dataset.k === k && !!ta.value.trim()));
          chips.forEach((c) => (c.style.background = c.classList.contains('on') ? `color-mix(in srgb, var(--c-${c.dataset.k}) 35%, transparent)` : ''));
        }
        ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 320) + 'px';
      };
      chips.forEach((c) => (c.onclick = () => { forcedKind = forcedKind === c.dataset.k ? null : c.dataset.k; draw(); ta.focus(); }));
      ta.oninput = draw;
      const save = () => {
        const text = ta.value.trim();
        if (!text) { close(); return; }
        const n = saveCapture(text, { kind: forcedKind, due: preset.due, projectId: sel?.value || preset.projectId || null });
        close();
        toast(n > 1 ? `${n}개를 인박스에 담았어요` : '저장했어요');
      };
      ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); } };
      m.querySelector('[data-save]').onclick = save;
      draw();
    },
  });
}

const splitLines = (t) => {
  const v = t.trim();
  if (!v.includes('\n')) return [v];
  const k = parseKakao(v);
  return k.length > 1 ? k.map((x) => x.text) : v.split(/\n+/).map((s) => s.replace(/^[-*•]\s*/, '').trim()).filter(Boolean);
};

// 텍스트 → 노트 저장. 반환: 저장한 개수
export function saveCapture(text, { kind, due, projectId } = {}) {
  const v = text.trim();
  let entries;
  if (v.includes('\n')) {
    const k = parseKakao(v);
    entries = k.length > 1 ? k : v.split(/\n+/).map((s) => ({ text: s.replace(/^[-*•]\s*/, '').trim(), at: null })).filter((x) => x.text);
  } else entries = [{ text: v, at: null }];
  const projects = S.all('projects');
  for (const e of entries) {
    const p = parseCapture(e.text, e.at ? new Date(e.at) : new Date());
    let pid = projectId || null;
    const tags = [];
    for (const t of p.tags) {
      const hit = projects.find((x) => x.name.replace(/\s/g, '') === t);
      if (hit && !pid) pid = hit.id; else tags.push(t);
    }
    S.newNote({
      text: p.text, kind: kind || p.kind, tags, due: p.due || due || null, time: p.time, recur: p.recur, approx: p.approx,
      projectId: pid, raw: e.text, ...(e.at ? { createdAt: e.at, textAt: e.at } : {}),
    });
  }
  return entries.length;
}

// ---------- 생각 상세 + 변화 타임라인 ----------
export function openNote(id) {
  const n = S.get('notes', id);
  if (!n) return;
  const projects = S.all('projects');
  const goals = S.all('goals');
  const rf = n.recur?.freq || '';
  modal(`
    <div class="note-detail">
      <div class="row" style="margin-bottom:8px">${KIND_KEYS.map((k) => `<button type="button" class="chip ${n.kind === k ? 'on' : ''}" data-k="${k}">${icon(KINDS[k].icon, 14)}${KINDS[k].label}</button>`).join('')}</div>
      <textarea class="cap-input nd-text" rows="3"></textarea>
      <div class="nd-grid">
        <label class="f">날짜<input type="date" class="input nd-due" value="${n.due || ''}"></label>
        <label class="f">시간<input type="time" class="input nd-time" value="${n.time || ''}"></label>
        <label class="f">반복<select class="input nd-recur">
          <option value="">없음</option><option value="day" ${rf === 'day' ? 'selected' : ''}>매일</option>
          <option value="week" ${rf === 'week' ? 'selected' : ''}>매주 (날짜의 요일)</option>
          <option value="month" ${rf === 'month' ? 'selected' : ''}>매달 (날짜의 일)</option>
          <option value="year" ${rf === 'year' ? 'selected' : ''}>매년</option></select></label>
        <label class="f">프로젝트<select class="input nd-proj"><option value="">없음</option>${projects.map((p) => `<option value="${p.id}" ${n.projectId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="f">태그 (쉼표로 구분)<input class="input nd-tags" value="${esc((n.tags || []).join(', '))}"></label>
        ${goals.length ? `<label class="f">목표에 연결<select class="input nd-goal"><option value="">없음</option>${goals.map((g) => `<option value="${g.id}" ${n.goalId === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="nd-change">
        <input class="input nd-reason" placeholder="생각이 바뀐 이유를 적으면 타임라인에 남아요 (선택)">
        <button class="btn sm" data-change>${icon('git-commit-horizontal', 15)}바뀐 생각으로 기록</button>
      </div>
      <h3 class="nd-h">${icon('history', 16)}이 생각의 변화</h3>
      <div class="timeline">${timelineHtml(n)}</div>
      <div class="row end">
        <span class="muted small grow">처음 적은 때 ${fmtTime(n.createdAt)}</span>
        <button class="btn ghost" data-del>${icon('trash-2', 16)}삭제</button>
        <button class="btn primary" data-close>닫기</button>
      </div>
    </div>`, {
    wide: true,
    onMount(m, close) {
      const ta = m.querySelector('.nd-text');
      ta.value = n.text;
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 360) + 'px'; };
      setTimeout(grow, 0);
      ta.oninput = grow;
      const saveText = () => { const cur = S.get('notes', id); if (cur && ta.value.trim() && ta.value !== cur.text) S.reviseNote(id, ta.value.trim()); };
      ta.onblur = saveText;
      m.querySelectorAll('[data-k]').forEach((c) => (c.onclick = () => {
        m.querySelectorAll('[data-k]').forEach((x) => x.classList.toggle('on', x === c));
        S.put('notes', { id, kind: c.dataset.k, inbox: false });
      }));
      const fieldSave = () => {
        const due = m.querySelector('.nd-due').value || null;
        const recurV = m.querySelector('.nd-recur').value;
        let recur = null;
        if (recurV) {
          const d = due ? new Date(due + 'T00:00') : new Date();
          recur = recurV === 'week' ? { freq: 'week', days: n.recur?.freq === 'week' ? n.recur.days : [d.getDay()] } : recurV === 'month' ? { freq: 'month', day: n.recur?.freq === 'month' ? n.recur.day : d.getDate() } : { freq: recurV };
        }
        S.put('notes', {
          id, due: due || (recur ? today() : null), time: m.querySelector('.nd-time').value || null, recur, approx: null,
          projectId: m.querySelector('.nd-proj').value || null,
          tags: m.querySelector('.nd-tags').value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean),
          goalId: m.querySelector('.nd-goal')?.value || null,
        });
      };
      m.querySelectorAll('.nd-due,.nd-time,.nd-recur,.nd-proj,.nd-goal').forEach((x) => x && (x.onchange = fieldSave));
      m.querySelector('.nd-tags').onchange = fieldSave;
      // 이 창을 연 시점(또는 마지막으로 기록한 시점)의 생각을 기준으로 변화를 남깁니다
      let base = { text: n.text, at: n.textAt || n.createdAt, reason: n.reason || '' };
      m.querySelector('[data-change]').onclick = () => {
        const reason = m.querySelector('.nd-reason').value.trim();
        const next = ta.value.trim();
        if (!next) return;
        if (next === base.text) { toast('내용을 바뀐 생각으로 고친 뒤 눌러 주세요'); return; }
        const cur = S.get('notes', id);
        const history = [...(cur.history || [])];
        const last = history[history.length - 1];
        if (!last || last.text !== base.text) history.push(base);
        const r = S.put('notes', { id, text: next, history, textAt: Date.now(), reason: reason || '생각이 바뀜' });
        base = { text: next, at: r.textAt, reason: r.reason };
        m.querySelector('.nd-reason').value = '';
        m.querySelector('.timeline').innerHTML = timelineHtml(r);
        toast('바뀐 생각을 타임라인에 남겼어요');
      };
      m.querySelector('[data-del]').onclick = async () => {
        if (await confirmBox('이 생각을 삭제할까요? 변화 기록도 함께 사라져요.')) {
          const prev = S.remove('notes', id); close();
          toast('삭제했어요', { label: '되돌리기', run: () => S.restore('notes', prev) });
        }
      };
      m.querySelector('[data-close]').addEventListener('click', saveText);
    },
  });
}

// 단어 단위 비교
export function diffWords(a, b) {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  if (A.length * B.length > 250000) return `<del>${esc(a)}</del> <ins>${esc(b)}</ins>`;
  const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  let i = 0, j = 0, out = '';
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out += esc(A[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out += `<del>${esc(A[i++])}</del>`;
    else out += `<ins>${esc(B[j++])}</ins>`;
  }
  while (i < A.length) out += `<del>${esc(A[i++])}</del>`;
  while (j < B.length) out += `<ins>${esc(B[j++])}</ins>`;
  return out;
}

export function timelineHtml(n) {
  const versions = [...(n.history || []), { at: n.textAt || n.createdAt, text: n.text, reason: n.reason || '', current: true }];
  if (versions.length === 1) return `<p class="muted small" style="margin:4px 0">아직 바뀐 적 없어요. 생각이 달라지면 내용을 고치고 「바뀐 생각으로 기록」을 눌러요.</p>`;
  return versions.map((v, i) => `
    <div class="tl-item ${v.current ? 'cur' : ''}">
      <div class="tl-dot"></div>
      <div class="tl-body">
        <div class="tl-when">${fmtTime(v.at)}${v.current ? ' · 지금' : ''}${i === 0 ? ' · 처음' : ''}</div>
        ${v.reason && i > 0 ? `<div class="tl-reason">${icon('message-circle', 13)}${esc(versions[i].reason)}</div>` : ''}
        <div class="tl-text">${i === 0 ? esc(v.text) : diffWords(versions[i - 1].text, v.text)}</div>
      </div>
    </div>`).reverse().join('');
}
