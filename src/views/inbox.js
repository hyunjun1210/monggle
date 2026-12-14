import * as S from '../store.js';
import { esc, icon, KINDS, KIND_KEYS, topbar, toast, modal, fmtTime, today } from '../ui.js';
import { kindBadge, whenLabel, saveCapture } from '../components.js';
import { analyze, parseKakao } from '../nlp.js';

const picked = new Set();
let grouping = false;

export function render(el) {
  const items = S.all('notes').filter((n) => n.inbox).sort((a, b) => b.createdAt - a.createdAt);
  for (const id of [...picked]) if (!items.some((n) => n.id === id)) picked.delete(id);
  const projects = S.all('projects');

  let groups = [[null, items]];
  if (grouping && items.length > 2) {
    const a = analyze(items.map((n) => ({ id: n.id, kind: n.kind, text: n.text, tags: n.tags, at: n.createdAt })));
    const used = new Set();
    groups = a.clusters.map((c) => { c.items.forEach((x) => used.add(x.id)); return [c.common.slice(0, 3).join(' · '), c.items.map((x) => items.find((n) => n.id === x.id))]; });
    const rest = items.filter((n) => !used.has(n.id));
    if (rest.length) groups.push(['그 밖의 메모', rest]);
  }

  const row = (n) => `<div class="ib-row ${picked.has(n.id) ? 'picked' : ''}" data-id="${n.id}">
    <input type="checkbox" class="ib-pick" data-id="${n.id}" ${picked.has(n.id) ? 'checked' : ''} aria-label="선택">
    <div class="ib-body" data-act="open-note" data-id="${n.id}">
      <div class="t">${esc(n.text)}</div>
      <div class="meta">${kindBadge(n.kind)}${n.due || n.recur ? `<span class="when-chip">${esc(whenLabel(n))}</span>` : ''}${(n.tags || []).map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}<span>${fmtTime(n.createdAt)}</span></div>
    </div>
    <div class="ib-kinds" role="group" aria-label="종류 바꾸기">${KIND_KEYS.map((k) => `<button class="kdot ${n.kind === k ? 'on' : ''}" data-setkind="${k}" data-id="${n.id}" title="${KINDS[k].label}" aria-label="${KINDS[k].label}" style="--c:var(--c-${k})">${icon(KINDS[k].icon, 14)}</button>`).join('')}</div>
    <button class="btn sm ib-done" data-file="${n.id}" title="정리 완료">${icon('check', 15)}<span>정리</span></button>
  </div>`;

  el.innerHTML = `<div class="page narrow">
    ${topbar()}
    <div class="page-head">
      <div><h1>인박스</h1><p class="sub">일단 쌓아 두고, 시간 날 때 한꺼번에 정리해요. ${items.length ? `지금 ${items.length}개` : ''}</p></div>
      <span class="sp"></span>
      <button class="btn" data-kakao>${icon('message-circle', 16)}카톡 메모 붙여넣기</button>
    </div>
    ${items.length ? `
    <div class="ib-bar card">
      <label class="row small"><input type="checkbox" class="ib-all" ${picked.size && picked.size === items.length ? 'checked' : ''}> ${picked.size ? `${picked.size}개 선택` : '전체 선택'}</label>
      <span class="grow"></span>
      <label class="row small muted"><input type="checkbox" class="ib-group" ${grouping ? 'checked' : ''}> 비슷한 것끼리 묶기</label>
      ${picked.size ? `
        <div class="row ib-bulk">
          ${KIND_KEYS.map((k) => `<button class="kdot" data-bulkkind="${k}" title="${KINDS[k].label}로" aria-label="${KINDS[k].label}로 바꾸기" style="--c:var(--c-${k})">${icon(KINDS[k].icon, 14)}</button>`).join('')}
          <input type="date" class="input ib-date" aria-label="날짜 붙이기" style="width:auto;min-height:34px;font-size:14px;padding:3px 8px">
          ${projects.length ? `<select class="input ib-proj" style="width:auto;min-height:34px;font-size:14px;padding:3px 8px"><option value="">프로젝트로…</option>${projects.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>` : ''}
          <button class="btn sm primary" data-bulkfile>${icon('check-check', 15)}정리 완료</button>
          <button class="btn sm ghost" data-bulkdel aria-label="삭제">${icon('trash-2', 15)}</button>
        </div>` : ''}
    </div>
    ${groups.map(([label, list]) => `${label ? `<h2 class="sec">${icon('link-2', 16)}${esc(label)} <span class="n">${list.length}</span></h2>` : ''}<div class="ib-list">${list.map(row).join('')}</div>`).join('')}
    ` : `<div class="empty" style="margin-top:20px"><b>인박스가 비었어요</b>${icon('feather', 16)} 빠르게 적기(Ctrl+J)로 담은 메모가 여기 모여요. 카톡 나와의 채팅 내용을 통째로 붙여넣어도 돼요.</div>`}
  </div>`;

  el.querySelectorAll('.ib-pick').forEach((c) => (c.onchange = () => { c.checked ? picked.add(c.dataset.id) : picked.delete(c.dataset.id); render(el); }));
  el.querySelector('.ib-all')?.addEventListener('change', (e) => { picked.clear(); if (e.target.checked) items.forEach((n) => picked.add(n.id)); render(el); });
  el.querySelector('.ib-group')?.addEventListener('change', (e) => { grouping = e.target.checked; render(el); });
  el.querySelectorAll('[data-setkind]').forEach((b) => (b.onclick = () => S.put('notes', { id: b.dataset.id, kind: b.dataset.setkind })));
  el.querySelectorAll('[data-file]').forEach((b) => (b.onclick = () => { S.put('notes', { id: b.dataset.file, inbox: false }); }));
  const each = (fn) => { [...picked].forEach(fn); };
  el.querySelectorAll('[data-bulkkind]').forEach((b) => (b.onclick = () => each((id) => S.put('notes', { id, kind: b.dataset.bulkkind }))));
  el.querySelector('.ib-date')?.addEventListener('change', (e) => { const v = e.target.value; if (v) { each((id) => { const n = S.get('notes', id); S.put('notes', { id, due: v, kind: n.kind === 'memo' ? 'todo' : n.kind }); }); toast('날짜를 붙였어요'); } });
  el.querySelector('.ib-proj')?.addEventListener('change', (e) => { const v = e.target.value; if (v) { each((id) => S.put('notes', { id, projectId: v })); toast('프로젝트로 옮겼어요'); } });
  el.querySelector('[data-bulkfile]')?.addEventListener('click', () => { const n = picked.size; each((id) => S.put('notes', { id, inbox: false })); picked.clear(); toast(`${n}개를 정리했어요`); });
  el.querySelector('[data-bulkdel]')?.addEventListener('click', () => {
    const prevs = [...picked].map((id) => S.remove('notes', id)).filter(Boolean); picked.clear();
    toast(`${prevs.length}개를 삭제했어요`, { label: '되돌리기', run: () => prevs.forEach((p) => S.restore('notes', p)) });
  });
  el.querySelector('[data-kakao]').onclick = () => openKakaoImport();
}

function openKakaoImport() {
  modal(`<h3 class="m-title">카톡 메모 가져오기</h3>
    <p class="muted small" style="margin-top:-6px">나와의 채팅에서 메시지를 길게 눌러 복사하거나, 대화 내보내기(.txt) 내용을 붙여넣어요. 보낸 시각도 함께 가져와요.</p>
    <textarea class="textarea kk" rows="9" placeholder="[나] [오후 9:02] 내일 은행 가기&#10;[나] [오후 9:05] 앱 아이디어: 생각 지도"></textarea>
    <div class="row" style="margin-top:8px"><input type="file" accept=".txt,text/plain" class="kk-file"><span class="muted small kk-n grow"></span></div>
    <div class="row end"><button class="btn ghost" data-close>취소</button><button class="btn primary" data-ok>인박스에 담기</button></div>`, {
    wide: true,
    onMount(m, close) {
      const ta = m.querySelector('.kk');
      const cnt = () => { const n = ta.value.trim() ? parseKakao(ta.value).length : 0; m.querySelector('.kk-n').textContent = n ? `${n}개 메모로 나눠요` : ''; };
      ta.oninput = cnt;
      m.querySelector('.kk-file').onchange = async (e) => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); cnt(); } };
      m.querySelector('[data-ok]').onclick = () => {
        if (!ta.value.trim()) return;
        const n = saveCapture(ta.value.includes('\n') ? ta.value : ta.value + '\n');
        close(); toast(`${n}개를 인박스에 담았어요`);
      };
    },
  });
}
void today;
