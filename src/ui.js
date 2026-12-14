// 공용 UI 도우미: 이스케이프, 아이콘, 날짜, 토스트, 모달
import ICONS from './icons.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const iconCache = new Map();
// icon('calendar-days') → 인라인 SVG 문자열
export function icon(name, size = 18) {
  const key = name + size;
  if (iconCache.has(key)) return iconCache.get(key);
  const node = ICONS[name] || ICONS.circle;
  const kids = node[2].map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  const svg = `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${kids}</svg>`;
  iconCache.set(key, svg);
  return svg;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- 날짜 (항상 로컬 기준) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const addMonths = (d, n) => {
  const x = new Date(d); const day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n);
  x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x;
};
export const today = () => ymd(new Date());
export const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);

export function fmtDate(s, opt = {}) {
  if (!s) return '';
  const d = parseYmd(s); const t = today(); const diff = daysBetween(t, s);
  if (!opt.full) {
    if (diff === 0) return '오늘';
    if (diff === 1) return '내일';
    if (diff === 2) return '모레';
    if (diff === -1) return '어제';
  }
  const now = new Date();
  const base = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
  return d.getFullYear() === now.getFullYear() ? base : `${d.getFullYear()}년 ${base}`;
}
export function relDays(s) {
  const diff = daysBetween(today(), s);
  if (diff === 0) return '오늘';
  if (diff > 0) {
    if (diff < 14) return `${diff}일 후`;
    if (diff < 60) return `${Math.round(diff / 7)}주 후`;
    if (diff < 365 * 2) return `${Math.round(diff / 30.4)}개월 후`;
    return `${(diff / 365).toFixed(1)}년 후`;
  }
  return `${-diff}일 지남`;
}
export function fmtTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const hm = `${d.getHours() < 12 ? '오전' : '오후'} ${((d.getHours() + 11) % 12) + 1}:${pad(d.getMinutes())}`;
  if (ymd(d) === ymd(now)) return hm;
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm}`;
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${hm}`;
}
export const fmtClock = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}${m ? ':' + pad(m) : '시'}`;
};
export const num = (n) => (Math.round(n * 100) / 100).toLocaleString('ko-KR');

// ---------- 종류 ----------
export const KINDS = {
  memo: { label: '메모', icon: 'sticky-note' },
  idea: { label: '아이디어', icon: 'lightbulb' },
  todo: { label: '할 일', icon: 'circle-check' },
  worry: { label: '걱정', icon: 'cloud-rain' },
  dilemma: { label: '고민', icon: 'scale' },
};
export const KIND_KEYS = Object.keys(KINDS);

// ---------- 토스트 ----------
export function toast(msg, action) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span></span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.firstChild.textContent = msg;
  if (action) el.querySelector('button').onclick = () => { action.run(); el.remove(); };
  box.append(el);
  setTimeout(() => el.classList.add('out'), action ? 5200 : 2600);
  setTimeout(() => el.remove(), action ? 5600 : 3000);
}

// ---------- 모달 ----------
export function modal(html, { onMount, wide, cls = '' } = {}) {
  const layer = document.getElementById('layer');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const prev = document.activeElement;
  wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey, true);
  layer.append(wrap);
  const m = wrap.firstChild;
  m.querySelectorAll('[data-close]').forEach((b) => (b.onclick = close));
  onMount?.(m, close);
  const f = m.querySelector('[autofocus]') || m.querySelector('input,textarea,button');
  f?.focus();
  return close;
}

export function confirmBox(text, okLabel = '삭제') {
  return new Promise((res) => {
    modal(`<p class="confirm-text"></p><div class="row end"><button class="btn ghost" data-close>취소</button><button class="btn danger" data-ok>${esc(okLabel)}</button></div>`, {
      onMount(m, close) {
        m.querySelector('.confirm-text').textContent = text;
        m.querySelector('[data-ok]').onclick = () => { close(); res(true); };
        m.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => res(false)));
      },
    });
  });
}

export function promptBox(title, value = '', okLabel = '저장') {
  return new Promise((res) => {
    modal(`<h3 class="m-title"></h3><input class="input" autofocus /><div class="row end"><button class="btn ghost" data-close>취소</button><button class="btn primary" data-ok>${esc(okLabel)}</button></div>`, {
      onMount(m, close) {
        m.querySelector('.m-title').textContent = title;
        const inp = m.querySelector('input'); inp.value = value;
        const ok = () => { close(); res(inp.value.trim()); };
        m.querySelector('[data-ok]').onclick = ok;
        inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ok(); };
        setTimeout(() => inp.select(), 0);
      },
    });
  });
}

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// 이미지 파일 → 축소된 dataURL (webp)
export function shrinkImage(file, max = 1600, q = 0.85) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        let url = c.toDataURL('image/webp', q);
        if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', q);
        res({ url, w: c.width, h: c.height });
      };
      img.onerror = rej;
      img.src = fr.result;
    };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}

export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

// 화면 상단: 모바일 메뉴 / 접힌 사이드바 열기
export function topbar(extra = '') {
  const closed = document.body.classList.contains('side-closed');
  return `<div class="top-mobile ${closed ? 'force' : ''}"><button class="icon-btn" data-top="menu" aria-label="메뉴">${icon(closed ? 'panel-left-open' : 'menu', 20)}</button>${extra}</div>`;
}
