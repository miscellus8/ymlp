// 유튜브 뮤직 페이지 안에서 실행되는 스크립트입니다 (main.js가 주입).
//  - 플레이어 화면의 "가사" 탭 위에 싱크 가사 층을 얹습니다. (유튜브 뮤직의 화면 요소는 수정하지 않음)
// 가사 탭이 아니거나 싱크 가사가 없으면 층을 걷어내서 유튜브 뮤직 원래 화면이 그대로 보입니다.
(() => {
  'use strict';
  if (location.hostname !== 'music.youtube.com') return; // 로그인 페이지 등에서는 동작하지 않음
  if (window.__ytlInstalled) return;
  window.__ytlInstalled = true;

  const LYRICS_SEL = 'ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]';
  // 가사 탭 위쪽 버튼/글자의 글꼴 (renderer/fonts.css 와 같게 유지). 가사 본문 글꼴은 그대로 둡니다.
  const UI_FONT = '"Pretendard", "Pretendard Variable", "Malgun Gothic", "Segoe UI", sans-serif';
  const IDLE_MS = 1500; // 사용자가 스크롤을 멈춘 뒤 현재 줄로 돌아가기까지의 시간
  const SOURCES = ['LRCLIB', 'Kugou', 'LyricFind']; // LyricFind = 유튜브 뮤직이 제공하는 가사(싱크 없음)
  const YTM_SOURCE = 'LyricFind'; // 곡별 소스 선택 버튼(없는 소스는 흐리게 표시)

  const S = {
    data: null, rendered: null, offset: 0, active: -1,
    box: null, lineEls: [], userScrollAt: 0, needRecenter: false, offEl: null,
    suspended: false, // 사용자가 가사가 아닌 탭을 눌렀을 때
    sentFor: null, sentAt: 0, sendCount: 0, localD: null, burstUntil: 0, lastTickAt: 0, lyricsClickAt: 0, curText: null, prevText: null, keyAt: 0, // 유튜브 가사 텍스트를 메인에 보낸 곡 / 낡은 텍스트 방지용
    lastKey: null, // 곡이 바뀌면 싱크 보정을 곡별 저장값(없으면 0)으로 맞추기 위한 기록
    syncKey: null, // 저장된 싱크 보정을 적용해 둔 곡 (메인이 window.__ytlSyncMap = { 곡키: 초 } 로 알려줌)
  };

  // 가사 바 문구 (설정 → 언어). 메인이 window.__ytlLang 으로 알려줌: 'ko' | 'en'
  const TXT = {
    ko: { synced: '싱크 가사 ', view: (s) => s + '의 싱크 가사 보기', none: (s) => s + '에서 이 곡의 가사를 찾지 못했습니다', reloadTitle: '싱크 가사를 다시 불러옵니다', refresh: '새로고침',
      lyricsSuffix: ' 가사', sync: '싱크 ', earlier: '가사를 0.5초 빠르게', later: '가사를 0.5초 늦게', loading: '가사를 불러오는 중…', reloading: '싱크 가사를 다시 불러오는 중…',
      notFound: '이 곡의 가사를 찾지 못했습니다. 새로고침 버튼(↻)으로 다시 불러올 수 있습니다.' },
    en: { synced: 'Synced lyrics ', view: (s) => 'View synced lyrics from ' + s, none: (s) => 'No lyrics found for this song on ' + s, reloadTitle: 'Reload synced lyrics', refresh: 'Refresh',
      lyricsSuffix: ' lyrics', sync: 'Sync ', earlier: 'Show lyrics 0.5s earlier', later: 'Show lyrics 0.5s later', loading: 'Loading lyrics…', reloading: 'Reloading synced lyrics…',
      notFound: 'No lyrics found for this song. Use the refresh button (↻) to try again.' },
  };
  const L = () => TXT[window.__ytlLang] || TXT.ko;
  const srcName = (s) => (window.__ytlLang === 'en' ? String(s || '').replace('(싱크 없음)', '(no sync)') : s); // 소스 이름 속 한국어 표기
  const send = (obj) => { try { console.log('__YTL__' + JSON.stringify(obj)); } catch (_) { /* 무시 */ } };

  // 현재 재생 중인 곡을 구분하는 값. main.js도 이 함수를 호출해서 같은 값을 씁니다.
  function trackKey() {
    const mp = document.getElementById('movie_player');
    let vid = '';
    try { vid = (mp && mp.getVideoData && (mp.getVideoData() || {}).video_id) || ''; } catch (_) { /* 무시 */ }
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    return vid + '|' + (md ? md.title || '' : '') + '|' + (md ? md.artist || '' : '');
  }
  window.__ytlTrackKey = trackKey;

  const style = document.createElement('style');
  style.id = '__ytl_style';
  style.textContent = `
    #__ytl { position: fixed; z-index: 1000; box-sizing: border-box; overflow-y: auto; padding: 0 12px 40vh; background: #030303; scroll-behavior: smooth; scrollbar-width: none; }
    #__ytl::-webkit-scrollbar { display: none; }
    /* 화면 어디에도 스크롤바를 보이지 않게 함 (마우스 휠/터치 스크롤은 그대로 동작) */
    html, body, * { scrollbar-width: none !important; }
    *::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
    [data-ytl-noscroll] { scrollbar-width: none !important; }
    [data-ytl-noscroll]::-webkit-scrollbar { display: none !important; }
    #__ytl .ytl-bar { position: sticky; top: 0; z-index: 2; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 0; font-size: 12px; color: #aaa; background: #030303; border-bottom: 1px solid rgba(255,255,255,.18); }
    #__ytl .ytl-btn, .ytl-chip { cursor: pointer; border: 1px solid rgba(255,255,255,.45); border-radius: 6px; padding: 3px 10px; background: transparent; color: #fff; font: inherit; line-height: 1.2; }
    #__ytl .ytl-btn:hover, .ytl-chip:hover { background: rgba(255,255,255,.18); }
    #__ytl .ytl-ref { padding: 3px 7px; display: inline-flex; align-items: center; }
    #__ytl .ytl-ref svg { width: 16px; height: 16px; fill: currentColor; display: block; }
    #__ytl .ytl-ref.spin svg { animation: ytl-spin .8s linear infinite; }
    @keyframes ytl-spin { to { transform: rotate(360deg); } }
    .ytl-chip.on { background: #fff; border-color: #fff; color: #000; font-weight: 700; }
    .ytl-chip.off { opacity: .35; cursor: default; }
    .ytl-chip.off:hover { background: transparent; }
    #__ytl .ytl-bar, #__ytl .ytl-bar *, .ytl-chip { font-family: ${UI_FONT}; }
    #__ytl .ytl-src { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
    #__ytl p { margin: 0; padding: 8px 0 8px 14px; border-left: 3px solid transparent; border-radius: 0; font-size: clamp(17px, 4.2vw, 22px); line-height: 1.4; font-weight: 700; color: rgba(255,255,255,.35); cursor: pointer; transition: color .15s, background .15s, border-color .15s; }
    #__ytl p:hover { color: rgba(255,255,255,.7); background: rgba(255,255,255,.04); }
    #__ytl p.on { color: #fff; border-left-color: #fff; background: rgba(255,255,255,.08); }
    #__ytl p.past { color: rgba(255,255,255,.5); }
    #__ytl p.plain { cursor: default; border-left-color: transparent; background: none; font-size: 17px; font-weight: 500; color: rgba(255,255,255,.85); }
    #__ytl .ytl-msg { padding: 20px 0; font-size: 15px; color: #aaa; }

  `;
  document.head.appendChild(style);

  const isVisible = (el) => !!el && el.getClientRects().length > 0;
  const video = () => document.querySelector('video');
  // 재생 시간/길이/이동: 유튜브 뮤직 플레이어가 알려주는 '현재 곡' 기준 값을 우선 사용.
  // (곡이 자동으로 넘어갈 때 video 요소의 시간·길이는 이전 곡이 이어 붙은 값이 될 수 있음)
  const ytPlayer = () => document.getElementById('movie_player');
  function curTime() {
    try { const p = ytPlayer(); if (p && p.getCurrentTime) { const x = Number(p.getCurrentTime()); if (isFinite(x)) return x; } } catch (_) { /* 아래 값 사용 */ }
    const v = video(); return v ? v.currentTime : 0;
  }
  function curDur() {
    try { const p = ytPlayer(); const x = p && p.getDuration ? Number(p.getDuration()) : 0; if (isFinite(x) && x > 0) return x; } catch (_) { /* 아래 값 사용 */ }
    const v = video(); return v && isFinite(v.duration) ? v.duration : 0;
  }
  function seekTo(sec) {
    try { const p = ytPlayer(); if (p && p.seekTo) { p.seekTo(sec, true); return; } } catch (_) { /* 아래 방법 사용 */ }
    const v = video(); if (v) v.currentTime = sec;
  }

  // 유튜브 뮤직 가사 탭에 실제로 보이는 가사 텍스트 ("출처: …" 줄은 제외)
  function domLyricsText(root) {
    const shelf = root && root.querySelector('ytmusic-description-shelf-renderer');
    if (!shelf) return null;
    const el = shelf.querySelector('yt-formatted-string.description, .description, #description') || shelf;
    const raw = el.innerText || el.textContent || '';
    const text = raw
      .split(/\r?\n/)
      .filter((l) => !/^\s*(출처|Source|Lyrics by|Provided by)\s*[:：]/i.test(l))
      .join('\n')
      .trim();
    return text.length >= 10 ? text : null;
  }
  const isLyricsLabel = (el) => /가사|lyrics/i.test((el && el.textContent) || '');

  function lyricsTabEl() {
    return [...document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab')].find(isLyricsLabel) || null;
  }

  function selectedTab() {
    const tabs = [...document.querySelectorAll('ytmusic-player-page tp-yt-paper-tab')];
    return (
      tabs.find((x) => x.getAttribute('aria-selected') === 'true') ||
      tabs.find((x) => x.classList && x.classList.contains('iron-selected')) ||
      null
    );
  }

  // 지금 "가사" 탭을 보고 있는지. 사용자가 다른 탭을 클릭했으면(suspended) 무조건 아님.
  function onLyricsTab() {
    if (S.suspended) return false;
    if (Date.now() - S.lyricsClickAt < 1200) return true; // 가사 탭을 방금 눌렀으면 유튜브 뮤직이 탭을 바꾸기 전에 먼저 덮음
    const sel = selectedTab();
    if (sel) return isLyricsLabel(sel);
    return isVisible(document.querySelector(LYRICS_SEL));
  }

  // 지금 화면에 보이는 "가사 탭" 영역을 찾습니다.
  function findRoot() {
    const r = document.querySelector(LYRICS_SEL);
    if (isVisible(r)) return r;
    const tab = lyricsTabEl();
    if (tab && (tab.getAttribute('aria-selected') === 'true' || Date.now() - S.lyricsClickAt < 1200)) {
      return [...document.querySelectorAll('ytmusic-player-page ytmusic-tab-renderer')].find(isVisible) || null;
    }
    return null;
  }

  // 유튜브 뮤직에 가사가 없어서 비활성화된 가사 탭을, 싱크 가사가 있을 때만 켭니다.
  function syncTabState(hasSynced) {
    const tab = lyricsTabEl();
    if (!tab) return;
    const disabled = tab.hasAttribute('disabled') || tab.getAttribute('aria-disabled') === 'true';
    if (hasSynced && disabled && !tab.dataset.ytlForced) {
      tab.dataset.ytlForced = '1';
      tab.removeAttribute('disabled');
      tab.setAttribute('aria-disabled', 'false');
    } else if (!hasSynced && tab.dataset.ytlForced) {
      tab.setAttribute('disabled', '');
      tab.setAttribute('aria-disabled', 'true');
      delete tab.dataset.ytlForced;
    }
  }

  // ---- 가사 층 ----
  function hideOuterScrollbars(root) {
    let el = root;
    for (let n = 0; el && n < 6 && el.tagName.toLowerCase() !== 'ytmusic-player-page'; n++, el = el.parentElement) {
      el.setAttribute('data-ytl-noscroll', '');
    }
  }
  function restoreOuterScrollbars() {
    for (const el of document.querySelectorAll('[data-ytl-noscroll]')) el.removeAttribute('data-ytl-noscroll');
  }

  function mount() {
    if (S.box && S.box.isConnected !== false) return S.box;
    const box = document.createElement('div');
    box.id = '__ytl';
    const userScrolled = () => { S.userScrollAt = Date.now(); S.needRecenter = true; };
    box.addEventListener('wheel', userScrolled, { passive: true });
    box.addEventListener('touchmove', userScrolled, { passive: true });
    box.addEventListener('pointerdown', userScrolled, { passive: true });
    document.body.appendChild(box);
    S.box = box;
    S.rendered = null;
    S.renderedMode = null;
    return box;
  }

  function unmount() {
    if (S.box) S.box.remove();
    S.box = null;
    S.rendered = null;
    S.renderedMode = null;
    S.lineEls = [];
    S.active = -1;
    restoreOuterScrollbars();
  }

  // 가사 탭 영역 위에 정확히 겹치도록 위치/크기를 맞춥니다.
  // 기존 가사 영역(root)의 위치·크기에 맞춘 좌표. 화면에 충분히 보이지 않으면 null (겹칠 필요 없음)
  function geometry(root) {
    const r = root.getBoundingClientRect();
    const vh = window.innerHeight;
    // 플레이어 바가 화면 아래쪽에 있을 때만(데스크톱 화면) 그 위까지로 제한. 모바일 화면은 바가 위에 있음.
    const bar = document.querySelector('ytmusic-player-bar');
    const br = bar ? bar.getBoundingClientRect() : null;
    let limit = vh;
    if (br && br.height > 0 && br.top > vh * 0.5) limit = br.top;
    const tabs = document.querySelector('ytmusic-player-page tp-yt-paper-tabs') || lyricsTabEl();
    const tb = tabs ? tabs.getBoundingClientRect().bottom : 0;
    const top = Math.max(0, r.top, Number.isFinite(tb) ? tb + 4 : 0); // 탭(다음 트랙/가사/…) 아래
    let bottom = Math.min(r.bottom, limit);
    if (!(bottom - top >= 240)) bottom = limit; // 기존 가사 영역이 짧을 때(가사 없음 안내 등)는 아래 끝까지
    if (!(limit - top >= 120) || !(r.width > 0)) return null; // 화면 밖이거나 너무 좁게 보이면 덮지 않음
    return { left: r.left, top, width: r.width, height: Math.floor(bottom - top) };
  }

  function applyGeo(g) {
    Object.assign(S.box.style, {
      display: '',
      left: Math.round(g.left) + 'px',
      top: Math.round(g.top) + 'px',
      width: Math.round(g.width) + 'px',
      height: g.height + 'px',
    });
  }

  // 조상 요소의 투명도/숨김을 곱한 실제 투명도 (유튜브 뮤직 화면이 서서히 나타나고 사라질 때 같이 움직이기 위함)
  function effOpacity(el) {
    if (typeof getComputedStyle !== 'function') return 1;
    let o = 1;
    for (let n = 0; el && el.nodeType === 1 && n < 12; el = el.parentElement, n++) {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return 0;
      const v = parseFloat(cs.opacity);
      if (Number.isFinite(v)) o *= v;
    }
    return o;
  }

  // 플레이어 화면이 닫힌 상태인지 (유튜브 뮤직이 레이아웃에 표시하는 상태 값)
  function playerClosed() {
    const l = document.querySelector('ytmusic-app-layout');
    const ui = (l && (l.getAttribute('player-ui-state') || l.getAttribute('player-ui-state_'))) || '';
    return /BAR_ONLY|MINIPLAYER|INACTIVE/.test(ui);
  }

  // 가사 층을 기존 가사 영역에 맞춤. 프레임마다 호출되어 화면이 오르내리는 동안에도 같이 움직임
  function reposition() {
    if (!S.box) return;
    const r = findRoot();
    const g = r && !playerClosed() && geometry(r);
    if (!g) { S.box.style.display = 'none'; return; } // 즉시 숨김 (정리는 tick에서)
    S.box.style.display = '';
    applyGeo(g);
    S.box.style.opacity = String(effOpacity(r));
    S.box.classList.toggle('ytl-solid', r.getAttribute('page-type') !== 'MUSIC_PAGE_TYPE_TRACK_LYRICS');
  }
  window.addEventListener('scroll', reposition, true);
  window.addEventListener('resize', reposition);

  // 매 프레임: 가사 층이 있으면 위치/투명도를 따라가고, 화면을 열고 닫는 동안(burst)에는 전체 상태도 매 프레임 갱신
  function frame() {
    try {
      // 화면을 열고 닫는 동안: 위치는 매 프레임, 전체 상태 갱신(tick)은 약 70ms마다 (매 프레임 하면 버벅임)
      if (Date.now() < S.burstUntil && Date.now() - S.lastTickAt >= 70) tick();
      else if (S.box) reposition();
    } catch (_) { /* 무시 */ }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
  }
  const burst = (ms) => { S.burstUntil = Date.now() + ms; };
  document.addEventListener('click', () => burst(900), true); // 플레이어 열기/닫기 버튼 등
  document.addEventListener('keydown', () => burst(600), true);
  const animTarget = (e) => {
    const t = e && e.target;
    const n = t && t.tagName ? t.tagName.toLowerCase() : '';
    return n === 'ytmusic-player-page' || n === 'ytmusic-app-layout' || n === 'ytmusic-player' || (t && t.id === 'player-page');
  };
  for (const ev of ['transitionrun', 'animationstart']) document.addEventListener(ev, (e) => { if (animTarget(e)) burst(700); }, true);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);

  const fmtOff = () => (S.offset > 0 ? '+' : '') + S.offset.toFixed(1) + 's';
  // 곡별로 저장된 싱크 보정(초). 없으면 0
  // 같은 영상(video_id)이면 가수/제목 표기가 달라져도(예: 빅뱅 / BIGBANG) 같은 곡으로 봄
  const vidOf = (k) => { const v = String(k || '').split('|')[0]; return v.length >= 5 ? v : ''; };
  const savedOf = (k) => {
    const m = window.__ytlSyncMap; if (!m || !k) return 0;
    let v = m[k];
    if (typeof v !== 'number') { const vid = vidOf(k); if (vid) { for (const kk of Object.keys(m)) if (vidOf(kk) === vid) { v = m[kk]; break; } } }
    return typeof v === 'number' && isFinite(v) ? v : 0;
  };
  // user=true: 사용자가 −/+ 로 직접 바꾼 경우 → 이 곡의 싱크 보정으로 저장 (0.0s 로 되돌리면 저장값을 지움)
  function setOffset(v, user) {
    S.offset = Math.round(v * 10) / 10;
    if (S.offEl) S.offEl.textContent = fmtOff();
    highlight(true);
    if (!user) return;
    try {
      const key = trackKey();
      const md = navigator.mediaSession && navigator.mediaSession.metadata;
      const m = window.__ytlSyncMap || (window.__ytlSyncMap = {});
      const vid = vidOf(key); if (vid) for (const kk of Object.keys(m)) if (kk !== key && vidOf(kk) === vid) delete m[kk];
      if (S.offset === 0) delete m[key]; else m[key] = S.offset;
      send({ type: 'syncSave', key, offset: S.offset, title: md ? String(md.title || '') : '', artist: md ? String(md.artist || '') : '' });
    } catch (_) { /* 무시 */ }
  }

  function mk(cls, text, title, fn) {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = text;
    if (title) b.title = title;
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  function msg(box, text) {
    const m = document.createElement('div');
    m.className = 'ytl-msg';
    m.textContent = text;
    box.appendChild(m);
  }

  function build(box, d, mode) {
    box.textContent = '';
    S.lineEls = [];
    S.active = -1;
    S.offEl = null;

    const bar = document.createElement('div');
    bar.className = 'ytl-bar';
    const src = document.createElement('span');
    src.className = 'ytl-src';
    const sources = (d && d.sources) || [];
    src.append(L().synced);
    for (const s of SOURCES) {
      const has = sources.includes(s);
      const chip = mk(
        'ytl-chip' + (d && s === d.source ? ' on' : '') + (has ? '' : ' off'),
        s,
        has ? (s === YTM_SOURCE ? '' : L().view(s)) : L().none(s),
        () => { if (has && d && s !== d.source) send({ type: 'setSource', source: s, key: d.key }); }
      );
      src.appendChild(chip);
    }
    const ref = document.createElement('button');
    ref.className = 'ytl-btn ytl-ref' + (S.refreshUntil && Date.now() < S.refreshUntil ? ' spin' : '');
    ref.title = L().reloadTitle;
    ref.setAttribute('aria-label', L().refresh);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const pth = document.createElementNS(NS, 'path');
    pth.setAttribute('d', 'M12 6v3l4-4-4-4v3c-4.42 0-8 3.58-8 8 0 1.57.46 3.03 1.24 4.26L6.7 14.8c-.45-.83-.7-1.79-.7-2.8 0-3.31 2.69-6 6-6zm6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8 0 3.31-2.69 6-6 6v-3l-4 4 4 4v-3c4.42 0 8-3.58 8-8 0-1.57-.46-3.03-1.24-4.26z');
    svg.appendChild(pth);
    ref.appendChild(svg);
    ref.addEventListener('click', (e) => {
      e.stopPropagation();
      ref.classList.add('spin'); // 누르면 바로 돌아가고, 불러오는 동안(최소 1.5초) 계속 돎
      S.sentFor = null;
      S.refreshUntil = Date.now() + 1500; // 눌렀다는 것을 바로 알 수 있도록 최소 1.5초는 "불러오는 중" 표시
      S.refreshKey = trackKey();
      send({ type: 'refreshLyrics', key: trackKey() });
      tick();
    });
    src.appendChild(ref);
    if (d && !(d.synced && d.synced.length) && d.plain && d.source !== YTM_SOURCE) src.append(' · ' + srcName(d.source || '') + L().lyricsSuffix);
    const off = document.createElement('span');
    S.offEl = document.createElement('span');
    S.offEl.textContent = fmtOff();
    off.append(L().sync, mk('ytl-btn', '−', L().earlier, () => setOffset(S.offset - 0.5, true)), ' ', S.offEl, ' ',
      mk('ytl-btn', '+', L().later, () => setOffset(S.offset + 0.5, true)));
    bar.append(src, off);
    box.appendChild(bar);
    if (mode === 'bar') return; // 유튜브 뮤직 가사는 그대로 두고 상단 버튼 줄만 표시

    if (d && d.loading) return msg(box, d.msg || L().loading);
    box.scrollTo({ top: 0, behavior: 'instant' }); // 새 가사는 항상 맨 위에서 시작

    if (d && d.synced && d.synced.length) {
      d.synced.forEach((ln, i) => {
        const p = document.createElement('p');
        p.textContent = ln.text || '♪';
        p.addEventListener('click', () => {
          // 지금 재생 중인 곡의 가사일 때만 이동 (곡이 바뀐 직후의 낡은 가사로는 이동하지 않음)
          if (!S.data || S.data.key !== trackKey()) return;
          seekTo(Math.max(0, ln.t + S.offset));
        });
        box.appendChild(p);
        S.lineEls[i] = p;
      });
    } else if (d && !d.plain) {
      msg(box, L().notFound);
    } else if (d && d.plain) {
      String(d.plain).split(/\r?\n/).forEach((line) => {
        const p = document.createElement('p');
        p.className = 'plain';
        p.textContent = line || ' ';
        box.appendChild(p);
      });
    }
  }

  function findLine(lines, t) {
    let lo = 0, hi = lines.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].t <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  function highlight(force) {
    const d = S.data;
    if (!d || !d.synced || !S.box || !S.lineEls.length) return;
    if (document.querySelector('.ad-showing')) return; // 광고 중에는 멈춤
    const idx = findLine(d.synced, curTime() - S.offset);
    const changed = idx !== S.active || force;
    if (changed) {
      S.active = idx;
      S.lineEls.forEach((el, i) => {
        el.classList.toggle('on', i === idx);
        el.classList.toggle('past', i < idx);
      });
    }
    // 줄이 바뀌었거나, 사용자가 스크롤한 뒤 IDLE_MS 이상 가만히 있으면 현재 줄로 되돌아감
    const idle = Date.now() - S.userScrollAt > IDLE_MS;
    const el = S.lineEls[idx];
    if (idx < 0 && idle && (changed || S.needRecenter)) {
      S.needRecenter = false;
      S.box.scrollTo({ top: 0, behavior: 'smooth' }); // 첫 줄 전(0초 근처)이면 맨 위로
    } else if (el && idle && (changed || S.needRecenter)) {
      S.needRecenter = false;
      S.box.scrollTo({ top: el.offsetTop - S.box.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
    }
  }

  function tick() {
    S.lastTickAt = Date.now();
    try {
      const nowKey = trackKey();
      if (nowKey !== S.lastKey) { // 다음 곡으로 넘어가면 싱크 보정을 그 곡에 저장된 값으로 (저장된 게 없으면 0.0s)
        S.lastKey = nowKey;
        S.keyAt = Date.now();
        S.sendCount = 0;
        S.prevText = S.curText || S.prevText;
        S.curText = null;
        S.syncKey = nowKey;
        S.offset = savedOf(nowKey);
        if (S.offEl) S.offEl.textContent = fmtOff();
      } else if (nowKey && nowKey !== S.syncKey) { // 새 곡 재생 신호 뒤에도 같은 규칙으로 맞춤
        S.syncKey = nowKey;
        S.offset = savedOf(nowKey);
        if (S.offEl) S.offEl.textContent = fmtOff();
      }
      let d = S.data;
      // 곡이 바뀌었는데 이전 곡의 가사가 남아 있으면 쓰지 않음
      if (d && d.key !== nowKey) d = null;
      // 곡 키가 같아 보여도 재생 시간 길이가 다르면 다른 곡의 가사 (자동 다음 곡 넘김 때의 어긋남 방지)
      if (d && d.dur > 0) {
        const cd = curDur();
        if (cd > 0 && Math.abs(cd - d.dur) > 3) d = null;
      }

      const synced = !!(d && d.synced && d.synced.length);
      syncTabState(!!d); // 가사 정보(싱크 또는 유튜브 가사 또는 '없음')가 준비되면 가사 탭을 활성화

      if (!onLyricsTab()) { unmount(); return; }
      const root = findRoot();
      if (!root || playerClosed()) { unmount(); return; }

      const ownLyrics = !!root.querySelector('ytmusic-description-shelf-renderer');
      // 화면에 보이는 유튜브 뮤직 가사를 메인에 알림 (이전 곡의 낡은 텍스트는 제외)
      if (ownLyrics && S.sentFor !== nowKey && Date.now() - S.keyAt > 1500) {
        const t = domLyricsText(root);
        if (t && t !== S.prevText) {
          S.sentFor = nowKey;
          S.sentAt = Date.now();
          S.sendCount = 1;
          S.curText = t;
          send({ type: 'ytmText', key: nowKey, text: t });
        }
      }
      // 메인이 아직 가사를 못 줬거나(불러오는 중/없음) 못 받았어도, 화면에 보이는 유튜브 가사로 즉시 덮어서 보여줌
      if (S.curText && S.sentFor === nowKey && !(d && ((d.synced && d.synced.length) || d.plain))) {
        d = S.localD && S.localD.key === nowKey && S.localD.plain === S.curText
          ? S.localD
          : (S.localD = { key: nowKey, source: YTM_SOURCE, synced: null, plain: S.curText, sources: [YTM_SOURCE], dur: 0, local: true });
      }
      // 메인이 받지 못한 것 같으면(응답 없음) 다시 전달
      if (ownLyrics && S.sentFor === nowKey && S.sendCount < 5 && Date.now() - S.sentAt > 3000 &&
          !(S.data && S.data.key === nowKey && (S.data.sources || []).includes(YTM_SOURCE))) {
        S.sentAt = Date.now();
        S.sendCount++;
        send({ type: 'ytmText', key: nowKey, text: S.curText });
      }
      // 새로고침을 막 눌렀으면 결과가 도착해도 잠시 "불러오는 중"을 보여줌 (동작했는지 확인할 수 있게)
      if (S.refreshUntil && Date.now() >= S.refreshUntil) { S.refreshUntil = 0; S.refD = null; }
      if (S.refreshUntil && Date.now() < S.refreshUntil && S.refreshKey === nowKey) {
        d = S.refD && S.refD.key === nowKey ? S.refD : (S.refD = { key: nowKey, loading: true, msg: L().reloading, synced: null, plain: null, sources: [], dur: 0 });
      }
      // 가사 탭을 보고 있으면 항상 가사 층으로 덮습니다. 아직 정보가 없을 때는 "불러오는 중", 오래 없으면 "찾지 못함" 안내.
      if (!d) {
        const lost = Date.now() - S.keyAt > 8000;
        const ph = S.phD && S.phD.key === nowKey && S.phD.lost === lost ? S.phD
          : (S.phD = { key: nowKey, loading: !lost, lost, synced: null, plain: null, sources: [], dur: 0 });
        d = ph;
      }
      const hasPlain = !!(d && !(d.synced && d.synced.length) && d.plain);
      let mode = 'full'; // 'full' = 가사 영역 전체를 덮음, 'bar' = 상단 버튼 줄만
      if (!d.loading && !synced && !hasPlain && ownLyrics && !S.curText && S.sentFor !== nowKey && !d.lost) mode = 'bar';

      const geo = geometry(root);
      if (!geo) { unmount(); return; }
      const box = mount();
      hideOuterScrollbars(root);
      if (mode === 'bar') geo.height = Math.min(geo.height, 46);
      applyGeo(geo);
      box.style.opacity = String(effOpacity(root));
      box.classList.toggle('ytl-solid', root.getAttribute('page-type') !== 'MUSIC_PAGE_TYPE_TRACK_LYRICS');
      if (S.rendered !== d || S.renderedMode !== mode) {
        build(box, d, mode);
        S.rendered = d;
        S.renderedMode = mode;
      }
      highlight(false);
    } catch (_) { /* 페이지 구조 변경 등은 무시하고 다음 주기에 재시도 */ }
  }

  // 새 곡의 재생이 시작될 때(자동 넘김 포함) 이전 곡 가사를 바로 걷어내고 메인에 알림
  const onMediaReset = (e) => {
    if (!e.target || e.target.tagName !== 'VIDEO') return;
    S.data = null;
    S.offset = 0;
    S.syncKey = null; // 다음 확인 때 현재 곡의 저장된 싱크 보정을 다시 적용
    unmount();
    send({ type: 'reset' });
  };
  document.addEventListener('emptied', onMediaReset, true);
  document.addEventListener('loadstart', onMediaReset, true);

  // 같은 내용이 다시 오면(메인이 안전장치로 주기적으로 보냄) 무시해서 화면 스크롤/선택 상태를 건드리지 않음.
  // 내용이 같아도 가사 층이 없어야 할 때 사라져 있다면 tick이 다시 만들어 줌.
  const sigOf = (d) => !d ? '' : [d.key, d.source, d.loading ? 1 : 0, d.dur, d.synced ? d.synced.length : -1,
    d.plain ? d.plain.length : -1, (d.sources || []).join(',')].join('|');
  window.__ytlLangChanged = () => { S.rendered = null; S.refD = null; tick(); }; // 언어가 바뀌면 가사 바를 새 언어로 다시 그림
  window.__ytlSetData = (d) => {
    const sig = sigOf(d);
    if (d && S.data && S.dataSig === sig) { tick(); return; }
    S.data = d || null;
    S.dataSig = sig;
    S.active = -1;
    tick();
  };

  // 창 크기가 바뀌어 화면이 모바일/데스크톱으로 전환되면 탭 요소가 새로 만들어지므로, 상태를 풀고 잠시 매 프레임 다시 맞춤
  let resizeT = null;
  window.addEventListener('resize', () => {
    S.suspended = false;
    burst(2500);
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { S.suspended = false; tick(); }, 600);
  });

  // 다른 탭(다음 트랙/댓글/관련 항목)을 누르면 즉시 가사 층을 걷어내고, 가사 탭을 누르면 다시 보여줌
  function onTabActivate(target) {
    const tab = target && target.closest ? target.closest('tp-yt-paper-tab') : null;
    if (!tab) return;
    S.suspended = !isLyricsLabel(tab);
    if (S.suspended) { S.lyricsClickAt = 0; unmount(); }
    else { S.lyricsClickAt = Date.now(); tick(); } // 가사 탭: 누르는 즉시 가사 층을 올림(탭 내용이 바뀔 때까지 기다리지 않음)
  }
  document.addEventListener('click', (e) => onTabActivate(e.target), true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') onTabActivate(e.target); }, true);

  send({ type: 'ready' });

  // ---- 유튜브 뮤직이 이 곡에 대해 보여주는 가사(보통 Musixmatch 제공) ----
  // 싱크 가사 후보가 같은 곡/같은 언어인지 검증하는 기준으로만 쓰이며, 화면에는 표시하지 않습니다.
  function walk(node, fn) {
    if (!node || typeof node !== 'object') return null;
    const hit = fn(node);
    if (hit) return hit;
    for (const k of Object.keys(node)) {
      const r = walk(node[k], fn);
      if (r) return r;
    }
    return null;
  }
  const findLyricsBrowseId = (json) =>
    walk(json, (n) => {
      const id = n.browseEndpoint && n.browseEndpoint.browseId;
      return typeof id === 'string' && id.startsWith('MPLYt') ? id : null;
    });
  const findDescription = (json) =>
    walk(json, (n) => {
      const r = n.musicDescriptionShelfRenderer;
      if (!r || !r.description || !r.description.runs) return null;
      const text = r.description.runs.map((x) => x.text || '').join('');
      return text.trim() ? text : null;
    });

  window.__ytlGetYtmLyrics = async (expectedKey) => {
    const fromDom = () => {
      const r = findRoot();
      const t = r && domLyricsText(r);
      return t && t !== S.prevText ? { videoId: null, text: t } : null;
    };
    const viaApi = async () => {
      if (expectedKey && trackKey() !== expectedKey) return null; // 곡이 바뀐 뒤의 가사는 기준으로 쓰지 않음
      const cfg = window.ytcfg && window.ytcfg.get ? window.ytcfg : null;
      const ctx = cfg && cfg.get('INNERTUBE_CONTEXT');
      if (!ctx) return null;
      const key = cfg.get('INNERTUBE_API_KEY');
      const mp = document.getElementById('movie_player');
      let vid = mp && mp.getVideoData ? (mp.getVideoData() || {}).video_id : null;
      if (!vid) vid = new URLSearchParams(location.search).get('v');
      if (!vid) return null;
      const call = async (endpoint, body) => {
        const r = await fetch('/youtubei/v1/' + endpoint + '?prettyPrint=false' + (key ? '&key=' + key : ''), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(Object.assign({ context: ctx }, body)),
          signal: AbortSignal.timeout(6000),
        });
        return r.ok ? r.json() : null;
      };
      const next = await call('next', { videoId: vid, isAudioOnly: true });
      const browseId = next && findLyricsBrowseId(next);
      if (!browseId) return null;
      const browse = await call('browse', { browseId });
      const text = browse && findDescription(browse);
      return text ? { videoId: vid, text } : null;
    };
    try {
      const a = await viaApi().catch(() => null);
      if (a && a.text) return a;
      return expectedKey && trackKey() !== expectedKey ? null : fromDom();
    } catch (_) {
      return null;
    }
  };
  window.__ytlWalkers = { findLyricsBrowseId, findDescription }; // 테스트/진단용

  // 진단용: 화면 구조를 글자 일부만 남기고 요약합니다 (가사 내용은 저장하지 않음).
  function desc(el, depth) {
    const attrs = {};
    for (const a of el.attributes) attrs[a.name] = String(a.value).slice(0, 40);
    const o = { tag: el.tagName.toLowerCase(), attrs, visible: isVisible(el) };
    if (el.id === '__ytl') { o.note = 'our lyrics layer (contents omitted)'; return o; }
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean).join(' ');
    if (own) o.text = own.slice(0, 8) + '…';
    if (depth > 0) o.children = [...el.children].slice(0, 12).map((c) => desc(c, depth - 1));
    return o;
  }
  window.__ytlDump = () => {
    const sel = selectedTab();
    return JSON.stringify({
      url: location.href,
      hasPlayerPage: !!document.querySelector('ytmusic-player-page'),
      tabs: [...document.querySelectorAll('tp-yt-paper-tab')].map((t) => desc(t, 1)),
      selectedTab: sel ? desc(sel, 0) : null,
      tabRenderers: [...document.querySelectorAll('ytmusic-tab-renderer')].map((t) => desc(t, 3)),
      lyricsSelectorHit: !!document.querySelector(LYRICS_SEL),
      ourLayerMounted: !!document.getElementById('__ytl'),
      suspended: S.suspended,
      window: { w: window.innerWidth, h: window.innerHeight },
      playerUiState: (() => { const l = document.querySelector('ytmusic-app-layout'); return l ? (l.getAttribute('player-ui-state') || l.getAttribute('player-ui-state_')) : null; })(),
      playerClosed: playerClosed(),
      onLyricsTab: onLyricsTab(),
      rootFound: !!findRoot(),
      geometry: (() => { const r = findRoot(); return r ? geometry(r) : null; })(),
      hasVideo: !!video(),
      domLyricsLen: (() => { const r = findRoot(); const t = r && domLyricsText(r); return t ? t.length : 0; })(),
      sentFor: S.sentFor === trackKey(),
      trackKeyMatchesData: !!(S.data && S.data.key === trackKey()),
      data: S.data ? { loading: !!S.data.loading, source: S.data.source || null, sources: S.data.sources || [], syncedLines: S.data.synced ? S.data.synced.length : 0, hasPlain: !!S.data.plain } : null,
    }, null, 2);
  };

  setInterval(tick, 200);
})();
