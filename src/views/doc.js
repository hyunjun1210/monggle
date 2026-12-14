// 문서 편집기 — 노션처럼 「/」 블록 메뉴, 마크다운 단축 입력, 읽기 좋은 타이포 설정, 버전 기록
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Typography from '@tiptap/extension-typography';
import Underline from '@tiptap/extension-underline';
import CharacterCount from '@tiptap/extension-character-count';
import * as S from '../store.js';
import { esc, icon, topbar, toast, debounce, fmtTime, modal, confirmBox, shrinkImage, promptBox } from '../ui.js';

export const live = false;
let api = null;
export function onData(kinds) { api?.onData(kinds); }

const BlobImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      blob: { default: null, parseHTML: (el) => el.getAttribute('data-blob'), renderHTML: (a) => (a.blob ? { 'data-blob': a.blob } : {}) },
    };
  },
});

const SLASH = [
  ['제목 1', 'heading-1', '큰 제목', (c) => c.setNode('heading', { level: 1 })],
  ['제목 2', 'heading-2', '중간 제목', (c) => c.setNode('heading', { level: 2 })],
  ['제목 3', 'heading-3', '작은 제목', (c) => c.setNode('heading', { level: 3 })],
  ['본문', 'pilcrow', '일반 문단', (c) => c.setParagraph()],
  ['체크리스트', 'list-checks', '할 일 목록', (c) => c.toggleTaskList()],
  ['글머리 목록', 'list', '• 목록', (c) => c.toggleBulletList()],
  ['번호 목록', 'list-ordered', '1. 목록', (c) => c.toggleOrderedList()],
  ['인용', 'quote', '강조하고 싶은 문장', (c) => c.toggleBlockquote()],
  ['코드', 'code-xml', '코드 블록', (c) => c.toggleCodeBlock()],
  ['구분선', 'minus', '가로줄', (c) => c.setHorizontalRule()],
  ['이미지', 'image', '사진 넣기', null],
];

const blobify = (html) => html.replace(/<img([^>]*?)\ssrc="data:[^"]*"([^>]*?data-blob="[^"]+")/g, '<img$1 src=""$2').replace(/<img([^>]*?data-blob="[^"]+"[^>]*?)\ssrc="data:[^"]*"/g, '<img$1 src=""');
const hydrate = (html) => {
  if (!html || !html.includes('data-blob')) return html || '';
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('img[data-blob]').forEach((img) => img.setAttribute('src', S.getBlob(img.dataset.blob) || ''));
  return d.body.innerHTML;
};

export function render(el, id) {
  const doc = S.get('docs', id);
  if (!doc) { el.innerHTML = `<div class="page">${topbar()}<div class="empty">문서를 찾을 수 없어요.</div></div>`; return; }
  const proj = S.get('projects', doc.projectId);
  const set = S.meta('settings', {});
  let focusMode = false;

  el.innerHTML = `<div class="doc-page ${set.docOutline === false ? '' : 'with-outline'}">
    <div class="doc-top">
      ${topbar()}
      <div class="crumb">${proj ? `<a href="#project/${proj.id}"><span class="proj-dot" style="background:${esc(proj.color)}"></span>${esc(proj.name)}</a>${icon('chevron-right', 14)}` : ''}<span class="crumb-t">${esc(doc.title || '제목 없음')}</span></div>
      <span class="grow"></span>
      <span class="doc-saved muted small"></span>
      <button class="icon-btn" data-read aria-label="읽기 설정" title="읽기 설정">${icon('type', 18)}</button>
      <button class="icon-btn" data-focus aria-label="집중 모드" title="집중 모드">${icon('maximize', 18)}</button>
      <button class="icon-btn" data-hist aria-label="버전 기록" title="버전 기록">${icon('history', 18)}</button>
      <button class="icon-btn" data-more aria-label="더보기">${icon('ellipsis', 18)}</button>
    </div>
    <div class="tb" role="toolbar" aria-label="서식">
      ${[['undo', 'undo-2', '실행 취소'], ['redo', 'redo-2', '다시 실행'], '|', ['h1', 'heading-1', '제목 1'], ['h2', 'heading-2', '제목 2'], ['h3', 'heading-3', '제목 3'], '|', ['bold', 'bold', '굵게'], ['italic', 'italic', '기울임'], ['underline', 'underline', '밑줄'], ['strike', 'strikethrough', '취소선'], ['highlight', 'highlighter', '형광펜'], ['link', 'link', '링크'], '|', ['task', 'list-checks', '체크리스트'], ['bullet', 'list', '글머리'], ['ordered', 'list-ordered', '번호'], ['quote', 'quote', '인용'], ['code', 'code-xml', '코드'], ['hr', 'minus', '구분선'], ['image', 'image', '이미지']]
        .map((b) => (b === '|' ? '<span class="tb-sep"></span>' : `<button class="tb-b" data-cmd="${b[0]}" title="${b[2]}" aria-label="${b[2]}">${icon(b[1], 17)}</button>`)).join('')}
    </div>
    <div class="doc-scroll">
      <article class="doc-body">
        <textarea class="doc-title" rows="1" placeholder="제목 없음" aria-label="제목"></textarea>
        <div class="doc-meta muted small">${fmtTime(doc.createdAt)}에 만듦</div>
        <div class="doc-editor"></div>
        <div class="doc-foot muted small"></div>
      </article>
      <nav class="outline" aria-label="목차"></nav>
    </div>
    <div class="slash" hidden role="listbox"></div>
    <input type="file" accept="image/*" hidden class="doc-img">
  </div>`;

  const q = (s) => el.querySelector(s);
  const titleEl = q('.doc-title');
  titleEl.value = doc.title || '';
  const growTitle = () => { titleEl.style.height = 'auto'; titleEl.style.height = titleEl.scrollHeight + 'px'; };
  requestAnimationFrame(growTitle);

  let lastSnap = Date.now();
  let versions = doc.versions || [];
  const savedEl = q('.doc-saved');
  const save = debounce(() => {
    const html = blobify(editor.getHTML());
    const patch = { id, title: titleEl.value.trim(), html };
    if (Date.now() - lastSnap > 10 * 60 * 1000) { versions = S.snapshotDoc({ versions }, html); patch.versions = versions; lastSnap = Date.now(); }
    S.put('docs', patch);
    savedEl.textContent = '저장됨';
    q('.crumb-t').textContent = patch.title || '제목 없음';
  }, 500);

  const editor = new Editor({
    element: q('.doc-editor'),
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TaskList, TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'heading' ? '제목' : '내용을 적거나 「/」로 블록 넣기') }),
      Highlight, Underline, Typography, CharacterCount,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener', target: '_blank' } }),
      BlobImage.configure({ inline: false }),
    ],
    content: hydrate(doc.html),
    editorProps: {
      attributes: { class: 'prose', spellcheck: 'false' },
      handlePaste(view, e) { const f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith('image/')); if (f.length) { f.forEach(insertImage); return true; } return false; },
      handleDrop(view, e) { const f = [...(e.dataTransfer?.files || [])].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); f.forEach(insertImage); return true; } return false; },
      handleKeyDown(view, e) { return slashKey(e); },
      handleClickOn(view, pos, node, nodePos, e) { const a = e.target.closest('a'); if (a && (e.metaKey || e.ctrlKey)) { window.open(a.href, '_blank'); return true; } return false; },
    },
    onUpdate() { savedEl.textContent = '입력 중…'; save(); updateSlash(); drawOutline(); drawFoot(); },
    onSelectionUpdate() { updateSlash(); drawActive(); },
  });
  if (!doc.title && !doc.html) setTimeout(() => titleEl.focus(), 50);

  async function insertImage(file) {
    try {
      const { url } = await shrinkImage(file, 1600);
      const blob = S.putBlob(url);
      editor.chain().focus().setImage({ src: url, alt: file.name, blob }).run();
    } catch { toast('이미지를 넣지 못했어요'); }
  }

  titleEl.oninput = () => { growTitle(); savedEl.textContent = '입력 중…'; save(); };
  titleEl.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); editor.commands.focus('start'); } };

  // 툴바
  const run = (cmd) => {
    const c = editor.chain().focus();
    ({
      undo: () => c.undo(), redo: () => c.redo(), bold: () => c.toggleBold(), italic: () => c.toggleItalic(), underline: () => c.toggleUnderline(), strike: () => c.toggleStrike(),
      highlight: () => c.toggleHighlight(), h1: () => c.toggleHeading({ level: 1 }), h2: () => c.toggleHeading({ level: 2 }), h3: () => c.toggleHeading({ level: 3 }),
      task: () => c.toggleTaskList(), bullet: () => c.toggleBulletList(), ordered: () => c.toggleOrderedList(), quote: () => c.toggleBlockquote(), code: () => c.toggleCodeBlock(), hr: () => c.setHorizontalRule(),
    }[cmd] || (() => c))().run();
    if (cmd === 'image') q('.doc-img').click();
    if (cmd === 'link') setLink();
  };
  async function setLink() {
    const prev = editor.getAttributes('link').href || 'https://';
    const url = await promptBox('링크 주소', prev, '적용');
    if (url == null) return;
    if (!url || url === 'https://') editor.chain().focus().unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: /^https?:|^mailto:/.test(url) ? url : 'https://' + url }).run();
  }
  q('.tb').addEventListener('mousedown', (e) => e.preventDefault());
  q('.tb').addEventListener('click', (e) => { const b = e.target.closest('[data-cmd]'); if (b) run(b.dataset.cmd); });
  q('.doc-img').onchange = (e) => { [...e.target.files].forEach(insertImage); e.target.value = ''; };
  function drawActive() {
    const act = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strike', highlight: 'highlight', task: 'taskList', bullet: 'bulletList', ordered: 'orderedList', quote: 'blockquote', code: 'codeBlock', link: 'link' };
    el.querySelectorAll('.tb-b').forEach((b) => {
      const c = b.dataset.cmd;
      const on = act[c] ? editor.isActive(act[c]) : /^h[123]$/.test(c) ? editor.isActive('heading', { level: +c[1] }) : false;
      b.classList.toggle('on', on);
    });
  }

  // 「/」 블록 메뉴
  const slash = q('.slash');
  let sIdx = 0, sItems = [], sRange = null;
  function updateSlash() {
    const { state } = editor; const { $from, empty } = state.selection;
    if (!empty) { slash.hidden = true; return; }
    const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
    const m = before.match(/(?:^|\s)\/([^\s/]*)$/);
    if (!m || $from.parent.type.name === 'codeBlock') { slash.hidden = true; sRange = null; return; }
    const query = m[1];
    sItems = SLASH.filter(([l, , d]) => !query || l.includes(query) || d.includes(query));
    if (!sItems.length) { slash.hidden = true; return; }
    sRange = { from: $from.pos - query.length - 1, to: $from.pos };
    sIdx = Math.min(sIdx, sItems.length - 1);
    slash.innerHTML = sItems.map(([l, ic, d], i) => `<button class="sl-it ${i === sIdx ? 'on' : ''}" data-i="${i}" role="option">${icon(ic, 18)}<span><b>${l}</b><small>${d}</small></span></button>`).join('');
    const co = editor.view.coordsAtPos($from.pos);
    const host = el.getBoundingClientRect();
    slash.hidden = false;
    const top = co.bottom - host.top + 6;
    slash.style.left = Math.min(co.left - host.left, host.width - 250) + 'px';
    slash.style.top = (top + 320 > host.height ? co.top - host.top - Math.min(320, slash.offsetHeight) - 6 : top) + 'px';
  }
  function pickSlash(i) {
    const it = sItems[i]; if (!it || !sRange) return;
    editor.chain().focus().deleteRange(sRange).run();
    if (it[3]) it[3](editor.chain().focus()).run(); else q('.doc-img').click();
    slash.hidden = true; sRange = null;
  }
  function slashKey(e) {
    if (slash.hidden) return false;
    if (e.key === 'ArrowDown') { sIdx = (sIdx + 1) % sItems.length; updateSlash(); return true; }
    if (e.key === 'ArrowUp') { sIdx = (sIdx - 1 + sItems.length) % sItems.length; updateSlash(); return true; }
    if (e.key === 'Enter') { pickSlash(sIdx); return true; }
    if (e.key === 'Escape') { slash.hidden = true; return true; }
    return false;
  }
  slash.addEventListener('mousedown', (e) => { e.preventDefault(); const b = e.target.closest('[data-i]'); if (b) pickSlash(+b.dataset.i); });

  // 목차와 글자 수
  const outline = q('.outline');
  function drawOutline() {
    const hs = [];
    editor.state.doc.descendants((node, pos) => { if (node.type.name === 'heading') hs.push({ level: node.attrs.level, text: node.textContent, pos }); });
    outline.innerHTML = hs.length > 1 ? `<div class="ol-h">목차</div>${hs.map((h) => `<button class="ol-${h.level}" data-pos="${h.pos}">${esc(h.text || '제목 없음')}</button>`).join('')}` : '';
  }
  outline.onclick = (e) => {
    const b = e.target.closest('[data-pos]'); if (!b) return;
    const dom = editor.view.nodeDOM(+b.dataset.pos);
    dom?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  function drawFoot() {
    const chars = editor.storage.characterCount.characters();
    const words = editor.storage.characterCount.words();
    q('.doc-foot').textContent = chars ? `${chars.toLocaleString()}자 · ${words.toLocaleString()}단어 · 읽는 데 약 ${Math.max(1, Math.round(chars / 500))}분` : '';
  }
  drawOutline(); drawFoot();

  // 읽기 설정
  q('[data-read]').onclick = () => {
    const st = S.meta('settings', {});
    const v = { font: st.docFont || 'sans', size: st.docSize || 17, lh: st.docLh || '', width: st.docWidth || 720 };
    modal(`<h3 class="m-title">읽기 설정</h3>
      <div class="read-set">
        <div class="f">글꼴<div class="seg">${[['sans', '고딕'], ['serif', '바탕'], ['myeongjo', '명조']].map(([k, l]) => `<button class="${v.font === k ? 'on' : ''}" data-font="${k}">${l}</button>`).join('')}</div></div>
        <label class="f">글자 크기 <b class="rs-size">${v.size}px</b><input type="range" min="14" max="24" step="1" value="${v.size}" class="rs-s"></label>
        <label class="f">줄 간격 <b class="rs-lhv">${v.lh || '자동'}</b><input type="range" min="1.4" max="2.4" step="0.05" value="${v.lh || 1.8}" class="rs-lh"></label>
        <label class="f">본문 너비 <b class="rs-wv">${v.width}px</b><input type="range" min="560" max="1000" step="20" value="${v.width}" class="rs-w"></label>
        <label class="row small"><input type="checkbox" class="rs-ol" ${st.docOutline === false ? '' : 'checked'}> 넓은 화면에서 목차 보이기</label>
      </div>
      <div class="row end"><button class="btn primary" data-close>완료</button></div>`, {
      onMount(m) {
        const upd = (patch) => { S.setMeta('settings', { ...S.meta('settings', {}), ...patch }); };
        m.querySelectorAll('[data-font]').forEach((b) => (b.onclick = () => { m.querySelectorAll('[data-font]').forEach((x) => x.classList.toggle('on', x === b)); upd({ docFont: b.dataset.font }); }));
        m.querySelector('.rs-s').oninput = (e) => { m.querySelector('.rs-size').textContent = e.target.value + 'px'; upd({ docSize: +e.target.value }); };
        m.querySelector('.rs-lh').oninput = (e) => { m.querySelector('.rs-lhv').textContent = e.target.value; upd({ docLh: +e.target.value }); };
        m.querySelector('.rs-w').oninput = (e) => { m.querySelector('.rs-wv').textContent = e.target.value + 'px'; upd({ docWidth: +e.target.value }); };
        m.querySelector('.rs-ol').onchange = (e) => { upd({ docOutline: e.target.checked }); el.querySelector('.doc-page').classList.toggle('with-outline', e.target.checked); };
      },
    });
  };
  q('[data-focus]').onclick = () => {
    focusMode = !focusMode;
    document.body.classList.toggle('focus-doc', focusMode);
    q('[data-focus]').innerHTML = icon(focusMode ? 'minimize' : 'maximize', 18);
  };

  // 버전 기록
  q('[data-hist]').onclick = () => {
    const html = blobify(editor.getHTML());
    versions = S.snapshotDoc({ versions }, html);
    S.put('docs', { id, versions }); lastSnap = Date.now();
    const list = [...versions].reverse();
    modal(`<h3 class="m-title">버전 기록</h3><p class="muted small" style="margin-top:-6px">편집하는 동안 10분마다, 그리고 이 창을 열 때 저장돼요. 최근 30개까지 남아요.</p>
      <div class="ver-wrap"><div class="ver-list">${list.map((v, i) => `<button class="ver ${i === 0 ? 'on' : ''}" data-v="${i}">${fmtTime(v.at)}${i === 0 ? ' · 지금' : ''}</button>`).join('')}</div><div class="ver-view prose"></div></div>
      <div class="row end"><button class="btn ghost" data-close>닫기</button><button class="btn primary" data-restore disabled>이 버전으로 되돌리기</button></div>`, {
      wide: true,
      onMount(m, close) {
        let cur = 0;
        const view = m.querySelector('.ver-view');
        const show = (i) => { cur = i; view.innerHTML = hydrate(list[i].html) || '<p class="muted">빈 문서</p>'; m.querySelectorAll('.ver').forEach((b) => b.classList.toggle('on', +b.dataset.v === i)); m.querySelector('[data-restore]').disabled = i === 0; };
        m.querySelectorAll('.ver').forEach((b) => (b.onclick = () => show(+b.dataset.v)));
        m.querySelector('[data-restore]').onclick = () => { editor.commands.setContent(hydrate(list[cur].html), true); close(); toast('이전 버전으로 되돌렸어요. 되돌리기 전 내용도 기록에 남아 있어요'); };
        show(0);
      },
    });
  };

  // 더보기
  q('[data-more]').onclick = () => {
    const projects = S.all('projects');
    modal(`<h3 class="m-title">문서</h3>
      <label class="f">프로젝트 옮기기<select class="input mv">${projects.map((p) => `<option value="${p.id}" ${p.id === doc.projectId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <div class="row" style="margin-top:12px"><button class="btn" data-md>${icon('copy', 15)}마크다운으로 복사</button><button class="btn danger" data-del>${icon('trash-2', 15)}문서 삭제</button></div>
      <div class="row end"><button class="btn ghost" data-close>닫기</button></div>`, {
      onMount(m, close) {
        m.querySelector('.mv').onchange = (e) => { S.put('docs', { id, projectId: e.target.value }); toast('옮겼어요'); };
        m.querySelector('[data-md]').onclick = async () => { try { await navigator.clipboard.writeText(toMarkdown(titleEl.value, editor.getJSON())); toast('복사했어요'); } catch { toast('복사하지 못했어요'); } };
        m.querySelector('[data-del]').onclick = async () => { close(); if (await confirmBox('이 문서를 삭제할까요?')) { S.remove('docs', id); location.hash = doc.projectId ? 'project/' + doc.projectId : 'today'; } };
      },
    });
  };

  api = {
    onData(kinds) {
      if (!kinds.has('docs')) return;
      const fresh = S.get('docs', id);
      if (!fresh) return;
      // 다른 기기에서 바뀐 내용이 들어왔고 지금 편집 중이 아니면 반영
      if (!editor.isFocused && document.activeElement !== titleEl && blobify(editor.getHTML()) !== fresh.html && fresh.html != null) {
        const myLast = S.raw('docs').find((d) => d.id === id);
        if (myLast === fresh) { editor.commands.setContent(hydrate(fresh.html), false); titleEl.value = fresh.title || ''; growTitle(); }
      }
    },
  };
  return () => {
    const html = blobify(editor.getHTML());
    const cur = S.get('docs', id);
    if (cur && (html !== cur.html || titleEl.value.trim() !== (cur.title || ''))) S.put('docs', { id, html, title: titleEl.value.trim(), versions: S.snapshotDoc({ versions }, html) });
    if (cur && !cur.title && !html.replace(/<p><\/p>/g, '').trim()) S.remove('docs', id); // 빈 문서는 정리
    document.body.classList.remove('focus-doc');
    editor.destroy(); api = null;
  };
}

function toMarkdown(title, json) {
  const out = title ? [`# ${title}`, ''] : [];
  const inline = (n) => (n.content || []).map((c) => {
    if (c.type === 'hardBreak') return '  \n';
    let t = c.text || '';
    for (const m of c.marks || []) {
      if (m.type === 'bold') t = `**${t}**`; else if (m.type === 'italic') t = `*${t}*`; else if (m.type === 'strike') t = `~~${t}~~`;
      else if (m.type === 'code') t = '`' + t + '`'; else if (m.type === 'highlight') t = `==${t}==`; else if (m.type === 'link') t = `[${t}](${m.attrs.href})`;
    }
    return t;
  }).join('');
  const block = (n, ind = '') => {
    switch (n.type) {
      case 'heading': return `${'#'.repeat(n.attrs.level + (title ? 1 : 0))} ${inline(n)}`;
      case 'paragraph': return ind + inline(n);
      case 'blockquote': return (n.content || []).map((c) => '> ' + block(c)).join('\n');
      case 'codeBlock': return '```\n' + inline(n) + '\n```';
      case 'horizontalRule': return '---';
      case 'image': return `![${n.attrs.alt || ''}](이미지)`;
      case 'bulletList': return n.content.map((li) => li.content.map((c, i) => (i ? block(c, ind + '  ') : `${ind}- ${block(c)}`)).join('\n')).join('\n');
      case 'orderedList': return n.content.map((li, k) => li.content.map((c, i) => (i ? block(c, ind + '   ') : `${ind}${k + 1}. ${block(c)}`)).join('\n')).join('\n');
      case 'taskList': return n.content.map((li) => li.content.map((c, i) => (i ? block(c, ind + '  ') : `${ind}- [${li.attrs.checked ? 'x' : ' '}] ${block(c)}`)).join('\n')).join('\n');
      default: return inline(n);
    }
  };
  for (const n of json.content || []) { out.push(block(n)); out.push(''); }
  return out.join('\n').trim() + '\n';
}
