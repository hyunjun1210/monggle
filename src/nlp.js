// 자유 형식 문장 해석 + 관심사 분석 엔진
// - 카톡에 쓰듯 "내일 3시 치과", "3개월 후 이사 준비", "매달 25일 적금 50만원" 을 날짜/반복으로 바꿉니다.
// - 메모에서 핵심어를 뽑아 공통점·반복 관심사·연결(지식 지도)을 계산합니다.
import { ymd, addDays, addMonths, pad } from './ui.js';

const KNUM = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
const WDAY = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const toNum = (s) => (/^\d+$/.test(s) ? +s : KNUM[s] ?? NaN);

// 날짜 표현 찾기. 결과: { due, time, recur, approx, matched: [부분 문자열들] }
export function parseWhen(text, now = new Date()) {
  let s = ` ${text} `;
  const out = { due: null, time: null, recur: null, approx: null, matched: [] };
  const take = (re, fn) => {
    const m = s.match(re);
    if (!m) return false;
    const r = fn(m);
    if (r === false) return false;
    out.matched.push(m[0].trim());
    s = s.replace(m[0], ' ');
    return true;
  };
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // --- 반복 ---
  take(/\s매일(마다)?\s/, () => { out.recur = { freq: 'day' }; });
  take(/\s매주\s*((?:[월화수목금토일](?:요일)?[,\s·/]*)+)\s/, (m) => {
    const days = [...m[1].matchAll(/[월화수목금토일]/g)].map((x) => WDAY[x[0]]);
    out.recur = { freq: 'week', days: [...new Set(days)] };
  }) ||
  take(/\s매주\s/, () => { out.recur = { freq: 'week', days: [now.getDay()] }; });
  take(/\s(매달|매월)\s*(\d{1,2})\s*일\s/, (m) => { out.recur = { freq: 'month', day: +m[2] }; }) ||
  take(/\s(매달|매월)\s*(말|마지막\s*날)\s/, () => { out.recur = { freq: 'month', day: 31 }; }) ||
  take(/\s(매달|매월)\s/, () => { out.recur = { freq: 'month', day: now.getDate() }; });
  take(/\s(매년|해마다)\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일\s/, (m) => {
    out.recur = { freq: 'year' };
    let d = new Date(now.getFullYear(), +m[2] - 1, +m[3]); if (d < base) d = new Date(now.getFullYear() + 1, +m[2] - 1, +m[3]);
    out.due = ymd(d);
  });

  // --- 시간 ---
  take(/\s(오전|오후|아침|저녁|밤|낮|새벽)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분|(반))?\s*(?:에)?\s/, (m) => {
    let h = +m[2]; const mm = m[3] ? +m[3] : m[4] ? 30 : 0;
    if (h > 24 || mm > 59) return false;
    const ap = m[1];
    if ((ap === '오후' || ap === '저녁' || ap === '밤') && h < 12) h += 12;
    else if (ap === '낮' && h < 7) h += 12;
    else if (!ap && h >= 1 && h <= 7) h += 12; // "3시" → 오후 3시로 보는 게 자연스러움
    if (h === 24) h = 0;
    out.time = `${pad(h)}:${pad(mm)}`;
  }) ||
  take(/\s(\d{1,2}):(\d{2})\s/, (m) => { if (+m[1] > 23 || +m[2] > 59) return false; out.time = `${pad(+m[1])}:${m[2]}`; });

  if (out.due) return finish(out, s);

  // --- 상대 기간: N일/주/개월/년 후(뒤) ---
  take(/\s(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*(일|주일?|개월|달|년|해)\s*(후|뒤|있다가|지나서)(에|부터|쯤)?\s/, (m) => {
    const n = toNum(m[1]); if (!n) return false;
    const u = m[2];
    const d = u === '일' ? addDays(base, n) : u.startsWith('주') ? addDays(base, n * 7) : u === '년' || u === '해' ? addMonths(base, n * 12) : addMonths(base, n);
    out.due = ymd(d);
  }) ||
  take(/\s(일주일|보름|반년|한\s?달|한\s?주)\s*(후|뒤)(에|부터|쯤)?\s/, (m) => {
    const k = m[1].replace(/\s/g, '');
    const d = k === '일주일' || k === '한주' ? addDays(base, 7) : k === '보름' ? addDays(base, 15) : k === '반년' ? addMonths(base, 6) : addMonths(base, 1);
    out.due = ymd(d);
  });
  if (out.due) return finish(out, s);

  // --- 절대 날짜 ---
  take(/\s(\d{4})[-./년]\s*(\d{1,2})[-./월]\s*(\d{1,2})\s*일?\s/, (m) => { out.due = ymd(new Date(+m[1], +m[2] - 1, +m[3])); }) ||
  take(/\s(?:(올해|내년|후년|(\d{4})\s*년)\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일\s/, (m) => {
    const y = yearOf(m[1], m[2], now);
    let d = new Date(y ?? now.getFullYear(), +m[3] - 1, +m[4]);
    if (y == null && d < base) d = new Date(now.getFullYear() + 1, +m[3] - 1, +m[4]);
    out.due = ymd(d);
  }) ||
  take(/\s(\d{1,2})\/(\d{1,2})\s/, (m) => {
    if (+m[1] > 12 || +m[2] > 31) return false;
    let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]); if (d < base) d = new Date(now.getFullYear() + 1, +m[1] - 1, +m[2]);
    out.due = ymd(d);
  }) ||
  take(/\s(?:(올해|내년|후년|(\d{4})\s*년)\s*)?(\d{1,2})\s*월\s*(초|중순|말|안에|중|에)?(까지|에|쯤|부터)?\s/, (m) => {
    const mo = +m[3]; if (mo < 1 || mo > 12) return false;
    let y = yearOf(m[1], m[2], now) ?? now.getFullYear();
    if (!m[1] && !m[2] && mo - 1 < now.getMonth()) y++;
    const part = m[4];
    const day = part === '중순' ? 15 : part === '말' || part === '안에' ? new Date(y, mo, 0).getDate() : 1;
    out.due = ymd(new Date(y, mo - 1, day)); out.approx = 'month';
  }) ||
  take(/\s(올해|내년|후년)\s*(초|상반기|중반|하반기|말|안에)?(까지|에|쯤|부터)?\s/, (m) => {
    const y = now.getFullYear() + ({ 올해: 0, 내년: 1, 후년: 2 }[m[1]]);
    const p = m[2];
    const d = p === '상반기' ? new Date(y, 5, 30) : p === '중반' ? new Date(y, 6, 1) : p === '하반기' ? new Date(y, 11, 31) : p === '말' || p === '안에' ? new Date(y, 11, 31) : new Date(y, 0, 1);
    out.due = ymd(d < base ? base : d); out.approx = 'year';
  }) ||
  take(/\s(이번|다음|다다음)\s*(달|월)\s*(초|중순|말|안에)?(까지|에|쯤|부터)?\s/, (m) => {
    const off = { 이번: 0, 다음: 1, 다다음: 2 }[m[1]];
    const f = new Date(now.getFullYear(), now.getMonth() + off, 1);
    const p = m[3];
    let d = p === '중순' ? new Date(f.getFullYear(), f.getMonth(), 15) : p === '말' || p === '안에' ? new Date(f.getFullYear(), f.getMonth() + 1, 0) : f;
    if (d < base) d = base;
    out.due = ymd(d); out.approx = 'month';
  }) ||
  take(/\s(이번\s*주|이번주|다음\s*주|다음주|다다음\s*주|다다음주)\s*([월화수목금토일])?(요일)?\s*(까지|에|안에)?\s/, (m) => {
    const off = m[1].startsWith('다다음') ? 2 : m[1].startsWith('다음') ? 1 : 0;
    const mon = addDays(base, -((now.getDay() + 6) % 7)); // 이번 주 월요일
    let d;
    if (m[2]) d = addDays(mon, off * 7 + ((WDAY[m[2]] + 6) % 7));
    else d = off === 0 ? addDays(mon, 6) : addDays(mon, off * 7);
    if (d < base) d = base;
    out.due = ymd(d); if (!m[2]) out.approx = 'week';
  }) ||
  take(/\s(오늘|금일)(은|에|까지|중)?\s/, () => { out.due = ymd(base); }) ||
  take(/\s(내일)(은|에|까지)?\s/, () => { out.due = ymd(addDays(base, 1)); }) ||
  take(/\s(모레)(는|에|까지)?\s/, () => { out.due = ymd(addDays(base, 2)); }) ||
  take(/\s(글피)(는|에|까지)?\s/, () => { out.due = ymd(addDays(base, 3)); }) ||
  take(/\s(주말)(에|까지)?\s/, () => { out.due = ymd(addDays(base, (6 - now.getDay() + 7) % 7)); }) ||
  take(/\s([월화수목금토일])요일(에|까지|날)?\s/, (m) => {
    let diff = (WDAY[m[1]] - now.getDay() + 7) % 7; if (diff === 0) diff = 7;
    out.due = ymd(addDays(base, diff));
  });

  return finish(out, s);
}

function yearOf(word, digits, now) {
  if (digits) return +digits;
  if (word === '올해') return now.getFullYear();
  if (word === '내년') return now.getFullYear() + 1;
  if (word === '후년') return now.getFullYear() + 2;
  return null;
}
function finish(out, s) {
  if ((out.recur || out.time) && !out.due) out.due = ymd(new Date());
  out.rest = s.replace(/\s+/g, ' ').trim();
  return out;
}

// 빠른 기록 한 줄 해석
const KIND_PREFIX = [
  [/^(할\s?일|todo|해야\s?할\s?것|\[\s?\]|-\s?\[\s?\])\s*[:：]?\s*/i, 'todo'],
  [/^(걱정|불안)\s*[:：]\s*/, 'worry'],
  [/^(고민|선택)\s*[:：]\s*/, 'dilemma'],
  [/^(아이디어|idea|💡)\s*[:：]?\s*/i, 'idea'],
  [/^(메모|memo)\s*[:：]\s*/i, 'memo'],
];
export function parseCapture(line, now = new Date()) {
  let text = line.trim();
  let kind = null;
  for (const [re, k] of KIND_PREFIX) if (re.test(text)) { kind = k; text = text.replace(re, ''); break; }
  const tags = [...text.matchAll(/#([^\s#.,!?]+)/g)].map((m) => m[1]);
  const when = parseWhen(text, now);
  let body = text;
  if (when.due || when.time || when.recur) {
    const cleaned = when.rest.replace(/#([^\s#]+)/g, (x) => x).trim();
    if (cleaned.replace(/#\S+/g, '').trim().length >= 1) body = cleaned;
  }
  const noTags = body.replace(/#[^\s#.,!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (noTags) body = noTags;
  if (!kind) {
    if (/(\?|할까|말까|어떡하지|어떻게\s*하지|고를까|선택|vs)\s*$/i.test(body) || /\svs\s/i.test(body)) kind = 'dilemma';
    else if (/(걱정|불안|무섭|겁나|큰일|어쩌지)/.test(body)) kind = 'worry';
    else if (when.due || when.recur || /(하기|해야\s?함|해야\s?돼|해야지|할\s?것|사기|예약|신청|제출|연락)\s*$/.test(body)) kind = 'todo';
    else if (/(아이디어|만들면|해보면|어떨까|좋겠다|해볼까)/.test(body)) kind = 'idea';
    else kind = 'memo';
  }
  return { text: body, kind, tags, due: when.due, time: when.time, recur: when.recur, approx: when.approx, matched: when.matched };
}

// 카톡 대화 내보내기/복사 형식 인식
// "2026. 12. 14. 오전 11:13, 이름 : 내용"  /  "[이름] [오전 11:13] 내용"  /  "2026년 12월 14일 월요일" (날짜 구분선)
export function parseKakao(textBlock) {
  const lines = textBlock.split(/\r?\n/);
  const out = [];
  let curDate = null;
  const toTs = (y, mo, d, ap, h, mi) => {
    let hh = +h; if (ap === '오후' && hh < 12) hh += 12; if (ap === '오전' && hh === 12) hh = 0;
    return new Date(+y, +mo - 1, +d, hh, +mi).getTime();
  };
  for (const ln of lines) {
    const l = ln.trim();
    if (!l) continue;
    let m = l.match(/^-*\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*[월화수목금토일]요일\s*-*$/);
    if (m) { curDate = [m[1], m[2], m[3]]; continue; }
    m = l.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)\s*(\d{1,2}):(\d{2}),\s*[^:]+?\s:\s(.*)$/);
    if (m) { out.push({ text: m[7], at: toTs(m[1], m[2], m[3], m[4], m[5], m[6]) }); continue; }
    m = l.match(/^\[[^\]]+\]\s*\[(오전|오후)\s*(\d{1,2}):(\d{2})\]\s*(.*)$/);
    if (m) { const d = curDate || [new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()]; out.push({ text: m[4], at: toTs(d[0], d[1], d[2], m[1], m[2], m[3]) }); continue; }
    if (/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)\s*\d{1,2}:\d{2}$/.test(l)) continue; // 시스템 줄
    if (/^(저장한 날짜|.*님과 카카오톡 대화)/.test(l)) continue;
    // 이어지는 줄은 앞 메시지에 붙이기
    if (out.length && !/^[-*•]/.test(l) && ln.startsWith(' ')) out[out.length - 1].text += '\n' + l;
    else out.push({ text: l, at: null });
  }
  const now = Date.now();
  for (const x of out) if (x.at && x.at > now) x.at -= 864e5; // 날짜 줄 없이 시각만 있으면 어제 것으로
  return out.filter((x) => x.text && !/^(사진|이모티콘|동영상|파일)(\s*\d+장)?$/.test(x.text));
}

// ---------- 핵심어 추출 ----------
const PARTICLES = ['으로부터', '에서부터', '이라고', '에게서', '한테서', '이라서', '라고', '까지', '부터', '에서', '에게', '한테', '으로', '처럼', '보다', '이랑', '하고', '라도', '이나', '이며', '이고', '이다', '이야', '이에요', '예요', '입니다', '인데', '은', '는', '이', '가', '을', '를', '에', '의', '도', '만', '로', '와', '과', '랑', '나', '요', '야'];
const ENDINGS = ['했었다', '하겠다', '해야지', '해야함', '해야겠다', '해야', '했다', '한다', '하다', '할까', '해서', '하는', '했던', '하면', '해요', '합니다', '하기', '하자', '할게', '하고', '했음', '함', '해봐', '해보기', '되다', '된다', '됐다', '되는', '하지', '스럽다', '스러운', '적인', '적으로', '들'];
const STOP = new Set(('그리고 그런데 근데 그래서 그러면 하지만 그냥 진짜 정말 너무 아주 매우 조금 좀 많이 다시 계속 또 더 덜 이제 아직 벌써 오늘 내일 모레 어제 지금 이번 다음 저번 요즘 나중 언제 어디 무엇 뭐 왜 어떻게 어떤 이런 저런 그런 이거 저거 그거 여기 거기 저기 것 거 수 등 때 중 내 나 저 우리 너 니 제 자기 그 이 저 한 두 세 하나 둘 있다 없다 같다 되다 하다 이다 아니다 않다 싶다 보다 주다 오다 가다 생각 느낌 기분 정도 부분 경우 때문 관련 대해 위해 통해 대한 위한 매일 매주 매달 매월 오전 오후 할일 메모 아이디어 걱정 고민 만들기 만들 준비 계획 시작 정리 확인 하기 진행 사용 필요 문제 이유 방법 다음주 이번주 ' +
  'the a an and or of to in on for is are be it this that with as at by from i you we my our your not no yes do did does just').split(/\s+/));

export function stem(tok) {
  let t = tok.toLowerCase();
  if (/^[a-z]/.test(t)) return t.length >= 3 ? t : '';
  for (let pass = 0; pass < 2; pass++) {
    for (const e of ENDINGS) if (t.endsWith(e)) { if (t.length - e.length >= 2) { t = t.slice(0, -e.length); break; } if (t.length <= e.length + 1) return ''; }
    for (const p of PARTICLES) if (t.length - p.length >= 2 && t.endsWith(p)) { t = t.slice(0, -p.length); break; }
  }
  return t;
}

export function keywords(text, tags = []) {
  const set = new Set(tags.map((t) => t.toLowerCase()));
  const toks = String(text || '').replace(/https?:\/\/\S+/g, ' ').toLowerCase().split(/[^0-9a-z가-힣]+/);
  for (const tk of toks) {
    if (!tk || /^\d+$/.test(tk)) continue;
    const s = stem(tk);
    if (s.length < 2 || STOP.has(s) || STOP.has(tk) || /^\d/.test(s)) continue;
    set.add(s);
  }
  return [...set];
}

export const plain = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ');

// ---------- 분석: 반복 관심사, 묶음, 연결 ----------
// entries: [{ id, type, kind, text, tags, at, title }]
export function analyze(entries, now = Date.now()) {
  const docs = entries.map((e) => ({ ...e, kw: keywords(e.text + ' ' + (e.title || ''), e.tags || []) }));
  const df = new Map();
  for (const d of docs) for (const k of d.kw) df.set(k, (df.get(k) || 0) + 1);
  const N = docs.length || 1;

  // 용어 통계
  const terms = new Map();
  const weekIdx = (t) => Math.floor((now - t) / (7 * 864e5));
  for (const d of docs) {
    const day = ymd(new Date(d.at));
    for (const k of d.kw) {
      let t = terms.get(k);
      if (!t) terms.set(k, (t = { term: k, count: 0, ids: [], days: new Set(), first: d.at, last: d.at, weeks: Array(12).fill(0), kinds: {} }));
      t.count++; t.ids.push(d.id); t.days.add(day);
      t.first = Math.min(t.first, d.at); t.last = Math.max(t.last, d.at);
      const w = weekIdx(d.at); if (w >= 0 && w < 12) t.weeks[11 - w]++;
      t.kinds[d.kind] = (t.kinds[d.kind] || 0) + 1;
    }
  }
  const recurring = [...terms.values()]
    .filter((t) => t.days.size >= 2 && t.count >= 2 && t.count < N * 0.9 + 1)
    .map((t) => ({ ...t, dayCount: t.days.size, span: Math.round((t.last - t.first) / 864e5), score: t.days.size * Math.log2(t.count + 1) * (1 + Math.min(1, (t.last - t.first) / (30 * 864e5))) }))
    .sort((a, b) => b.score - a.score);

  // 유사도 (TF-IDF 가중 자카드) → 연결
  const idf = (k) => Math.log(1 + N / (df.get(k) || 1));
  const links = [];
  const byId = new Map(docs.map((d) => [d.id, d]));
  const inv = new Map();
  docs.forEach((d, i) => d.kw.forEach((k) => { if (!inv.has(k)) inv.set(k, []); inv.get(k).push(i); }));
  const pairScore = new Map();
  for (const [k, list] of inv) {
    if (list.length < 2 || list.length > Math.max(12, N * 0.4)) continue;
    const w = idf(k);
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const key = list[a] + ':' + list[b];
      const cur = pairScore.get(key) || { s: 0, shared: [] };
      cur.s += w; cur.shared.push(k); pairScore.set(key, cur);
    }
  }
  for (const [key, v] of pairScore) {
    const [a, b] = key.split(':').map(Number);
    const A = docs[a], B = docs[b];
    const norm = Math.sqrt(A.kw.reduce((s, k) => s + idf(k), 0) * B.kw.reduce((s, k) => s + idf(k), 0)) || 1;
    const sim = v.s / norm;
    if (sim >= 0.18 || v.shared.length >= 2) links.push({ a: A.id, b: B.id, w: Math.min(1, sim), shared: v.shared });
  }
  // 명시적 연결
  for (const d of docs) for (const l of d.links || []) if (byId.has(l)) links.push({ a: d.id, b: l, w: 1, shared: [], manual: true });

  // 묶음(공통점) — 연결 요소
  const parent = new Map(docs.map((d) => [d.id, d.id]));
  const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
  for (const l of links) if (l.w >= 0.22 || l.manual || l.shared.length >= 2) parent.set(find(l.a), find(l.b));
  const groups = new Map();
  for (const d of docs) { const r = find(d.id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(d); }
  const clusters = [...groups.values()].filter((g) => g.length >= 2).map((g) => {
    const cnt = new Map();
    for (const d of g) for (const k of d.kw) cnt.set(k, (cnt.get(k) || 0) + 1);
    const common = [...cnt.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || idf(b[0]) - idf(a[0])).slice(0, 4).map(([k]) => k);
    const kinds = {}; g.forEach((d) => (kinds[d.kind] = (kinds[d.kind] || 0) + 1));
    return { items: g.sort((a, b) => b.at - a.at), common, kinds, last: Math.max(...g.map((d) => d.at)) };
  }).filter((c) => c.common.length).sort((a, b) => b.items.length - a.items.length);

  // 함께 나오는 단어 쌍
  const pairs = new Map();
  for (const d of docs) {
    const ks = d.kw.filter((k) => (terms.get(k)?.count || 0) >= 2).slice(0, 12);
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
      const key = [ks[i], ks[j]].sort().join(' + ');
      pairs.set(key, (pairs.get(key) || 0) + 1);
    }
  }
  const cooc = [...pairs.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10);

  return { docs, terms, recurring, links, clusters, cooc };
}
