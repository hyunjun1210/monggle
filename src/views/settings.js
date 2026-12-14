import * as S from '../store.js';
import * as Sync from '../sync.js';
import { esc, icon, topbar, toast, fmtTime, confirmBox } from '../ui.js';

const THEMES = [
  ['lavender', '라벤더', ['#f8f5fd', '#7b68e0', '#ffa8bf', '#ffd66b']],
  ['peach', '복숭아', ['#fff7f6', '#e0708f', '#ffd66b', '#9dbcff']],
  ['mint', '민트', ['#f3fbf8', '#2f9e86', '#ffd66b', '#ffa8bf']],
  ['sky', '하늘', ['#f4f8fe', '#4f7fd8', '#ffa8bf', '#7fd6b4']],
  ['lemon', '레몬', ['#fffdf2', '#b08a12', '#9dbcff', '#ffa8bf']],
  ['night', '밤하늘', ['#1d1a2c', '#b6a5ff', '#e68ea6', '#63bf9d']],
];

export function render(el) {
  const set = S.meta('settings', {});
  const conf = Sync.getConf();
  const st = Sync.status;
  const counts = ['notes', 'docs', 'projects', 'canvases', 'goals'].map((k) => S.all(k).length);
  const isTauri = !!window.__TAURI_INTERNALS__;

  el.innerHTML = `<div class="page narrow">
    ${topbar()}
    <div class="page-head"><div><h1>설정</h1><p class="sub">생각 ${counts[0]} · 문서 ${counts[1]} · 프로젝트 ${counts[2]} · 캔버스 ${counts[3]} · 목표 ${counts[4]}</p></div></div>

    <h2 class="sec">${icon('palette', 18)}테마</h2>
    <div class="themes">${THEMES.map(([k, l, c]) => `<button class="theme-card ${(set.theme || 'lavender') === k ? 'on' : ''}" data-theme-pick="${k}" style="background:${c[0]}">
      <span class="tc-dots">${c.slice(1).map((x) => `<i style="background:${x}"></i>`).join('')}</span><b style="color:${k === 'night' ? '#ece8fa' : '#2d2840'}">${l}</b></button>`).join('')}</div>

    <h2 class="sec">${icon('type', 18)}문서 읽기</h2>
    <div class="card set-rows">
      <div class="set-row"><span>기본 글꼴</span><div class="seg">${[['sans', '고딕'], ['serif', '바탕'], ['myeongjo', '명조']].map(([k, l]) => `<button class="${(set.docFont || 'sans') === k ? 'on' : ''}" data-font="${k}">${l}</button>`).join('')}</div></div>
      <div class="set-row"><span>글자 크기</span><div class="seg">${[15, 16, 17, 18, 20].map((n) => `<button class="${(set.docSize || 17) === n ? 'on' : ''}" data-size="${n}">${n}</button>`).join('')}</div></div>
      <p class="preview-doc">생각은 흘러가도 기록은 남아요. 오늘 적은 한 줄이 석 달 뒤의 나에게 길을 알려 줄지도 몰라요.</p>
    </div>

    <h2 class="sec">${icon('zap', 18)}빠른 기록</h2>
    <div class="card set-rows">
      <label class="set-row"><span>앱을 열면 바로 적기 창 띄우기<small>폰에서 3초 기록할 때 편해요</small></span><input type="checkbox" class="sw" data-opencap ${set.openCapture ? 'checked' : ''}></label>
      <div class="set-row"><span>앱 안 단축키</span><span class="muted"><kbd>Ctrl/⌘ J</kbd> 적기 · <kbd>Ctrl/⌘ K</kbd> 검색 · <kbd>Ctrl/⌘ \\</kbd> 메뉴 접기</span></div>
      ${isTauri ? `<label class="set-row"><span>어디서나 적기 (전역 단축키)<small>다른 프로그램을 쓰다가도 이 키로 몽글 적기 창이 떠요. 바꾸면 앱을 다시 켜 주세요.</small></span><input class="input" style="width:240px" data-gkey value="${esc(set.globalKey || 'CommandOrControl+Shift+Space')}"></label>` : ''}
    </div>

    <h2 class="sec">${icon('cloud', 18)}클라우드 동기화 <span class="n">무료 · GitHub 비공개 레포</span></h2>
    <div class="card sync-card">
      <div class="sync-state"><span class="sync-dot ${conf.token ? st.state : ''}"></span><b>${conf.token ? ({ ok: '연결됨', syncing: '동기화 중', error: '오류', offline: '오프라인', off: '대기' }[st.state] || '대기') : '연결 안 됨 — 지금은 이 기기에만 저장돼요'}</b>
        <span class="muted small grow">${st.at ? `마지막 동기화 ${fmtTime(st.at)}` : ''} ${st.msg ? '· ' + esc(st.msg) : ''}</span>
        ${conf.token ? `<button class="btn sm" data-syncnow>${icon('refresh-cw', 14)}지금 동기화</button>` : ''}</div>
      <div class="nd-grid">
        <label class="f">GitHub 사용자 이름<input class="input" data-c="owner" value="${esc(conf.owner)}" placeholder="hyunjun1210" autocapitalize="off"></label>
        <label class="f">레포 이름<input class="input" data-c="repo" value="${esc(conf.repo)}" placeholder="monggle" autocapitalize="off"></label>
        <label class="f">데이터 브랜치<input class="input" data-c="branch" value="${esc(conf.branch)}" autocapitalize="off"></label>
        <label class="f">토큰<input class="input" type="password" data-c="token" value="${esc(conf.token)}" placeholder="github_pat_…" autocomplete="off"></label>
      </div>
      <label class="row small" style="margin-top:10px"><input type="checkbox" data-auto ${conf.auto ? 'checked' : ''}> 바뀔 때마다 자동으로 동기화</label>
      <div class="row end"><button class="btn ghost" data-disconnect ${conf.token ? '' : 'hidden'}>연결 끊기</button><button class="btn primary" data-connect>${icon('plug', 15)}저장하고 연결</button></div>
      <details class="howto"><summary>토큰 만드는 법 (2분)</summary>
        <ol>
          <li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token</li>
          <li>Repository access: <b>Only select repositories</b> → 데이터를 둘 <b>비공개</b> 레포 하나만 고르기 (앱 레포 monggle을 그대로 써도 돼요)</li>
          <li>Permissions → Repository permissions → <b>Contents: Read and write</b></li>
          <li>만든 토큰을 위 칸에 붙여넣고 「저장하고 연결」. 다른 기기에서도 같은 값을 넣으면 같은 데이터를 봐요</li>
        </ol>
        <p class="muted small">데이터는 지정한 브랜치의 <code>monggle/</code> 폴더에 JSON으로 저장돼요. 토큰은 이 기기 안에만 저장되고, GitHub 외 다른 곳으로는 보내지 않아요. 비공개 레포를 쓰면 비용이 들지 않아요.</p>
      </details>
    </div>

    <h2 class="sec">${icon('hard-drive-download', 18)}백업</h2>
    <div class="card set-rows">
      <div class="set-row"><span>전체 백업 복사<small>JSON을 클립보드에 복사해요. 메모 앱 등에 붙여 두면 돼요.</small></span><button class="btn sm" data-export>${icon('copy', 14)}복사</button></div>
      <div class="set-row"><span>백업 파일 다운로드</span><button class="btn sm" data-download>${icon('download', 14)}내려받기</button></div>
      <div class="set-row"><span>백업 불러오기<small>더 최근에 바뀐 항목만 덮어써요</small></span><label class="btn sm">${icon('upload', 14)}파일 고르기<input type="file" accept=".json,application/json" hidden data-import></label></div>
    </div>

    <h2 class="sec">${icon('monitor-smartphone', 18)}설치</h2>
    <div class="card set-rows small">
      <div class="set-row"><span><b>데스크톱 (Windows · macOS · Linux)</b><small>GitHub 레포의 Releases에서 설치 파일을 받아요. 전역 단축키로 어디서나 적을 수 있어요.</small></span></div>
      <div class="set-row"><span><b>iPhone</b><small>Actions가 만든 .ipa를 Sideloadly/AltStore로 설치하거나, Safari에서 웹 주소를 열고 공유 → 홈 화면에 추가해요.</small></span></div>
      <div class="set-row"><span><b>웹</b><small>브라우저에서 바로 쓰고, 주소창의 설치 버튼으로 앱처럼 띄울 수도 있어요.</small></span></div>
    </div>
    <p class="muted small" style="margin-top:24px">몽글 ${__APP_VERSION__} · 데이터는 기본적으로 이 기기(IndexedDB)에 저장돼요.</p>
  </div>`;

  const setS = (patch) => S.setMeta('settings', { ...S.meta('settings', {}), ...patch });
  el.querySelectorAll('[data-theme-pick]').forEach((b) => (b.onclick = () => setS({ theme: b.dataset.themePick })));
  el.querySelectorAll('[data-font]').forEach((b) => (b.onclick = () => setS({ docFont: b.dataset.font })));
  el.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => setS({ docSize: +b.dataset.size })));
  el.querySelector('[data-opencap]').onchange = (e) => setS({ openCapture: e.target.checked });
  el.querySelector('[data-gkey]')?.addEventListener('change', (e) => { setS({ globalKey: e.target.value.trim() }); toast('앱을 다시 켜면 적용돼요'); });

  const readConf = () => {
    const c = { ...Sync.getConf() };
    el.querySelectorAll('[data-c]').forEach((i) => (c[i.dataset.c] = i.value.trim()));
    c.auto = el.querySelector('[data-auto]').checked;
    c.branch = c.branch || 'monggle-data';
    return c;
  };
  el.querySelector('[data-connect]').onclick = async () => {
    const c = readConf();
    if (!c.owner || !c.repo || !c.token) { toast('사용자 이름, 레포, 토큰을 모두 적어 주세요'); return; }
    S.setMeta('sync', c);
    toast('연결하는 중…');
    await Sync.syncNow();
    toast(Sync.status.state === 'ok' ? '연결했어요. 이제 기기끼리 맞춰져요' : Sync.status.msg || '연결하지 못했어요');
  };
  el.querySelector('[data-auto]').onchange = () => S.setMeta('sync', { ...Sync.getConf(), auto: el.querySelector('[data-auto]').checked });
  el.querySelector('[data-syncnow]')?.addEventListener('click', () => Sync.syncNow());
  el.querySelector('[data-disconnect]').onclick = async () => {
    if (await confirmBox('동기화 연결을 끊을까요? 이 기기의 데이터는 그대로 남아요.', '연결 끊기')) S.setMeta('sync', { ...Sync.getConf(), token: '' });
  };
  el.querySelector('[data-export]').onclick = async () => {
    try { await navigator.clipboard.writeText(JSON.stringify(S.exportAll())); toast('백업을 복사했어요'); } catch { toast('복사하지 못했어요. 내려받기를 써 주세요'); }
  };
  el.querySelector('[data-download]').onclick = () => {
    const blob = new Blob([JSON.stringify(S.exportAll())], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `monggle-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  el.querySelector('[data-import]').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = S.importAll(JSON.parse(await f.text())); toast(`${n}개 항목을 불러왔어요`); } catch (err) { toast(err.message || '불러오지 못했어요'); }
  };
}
