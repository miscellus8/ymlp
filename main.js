'use strict';
// 실제 유튜브 뮤직(music.youtube.com)을 앱 창에 그대로 띄우고, 플레이어 화면의 "가사" 탭에 싱크 가사를 넣습니다.
const { app, BrowserWindow, WebContentsView, ipcMain, Tray, Menu, nativeImage, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { getLyrics, chooseOption } = require('./src/lyrics');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
// 구글 로그인 페이지는 Electron/Chromium 앱을 "안전하지 않은 브라우저"로 막는 경우가 있어,
// 로그인 페이지에 접속할 때만 Firefox로 보이게 합니다.
const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const PARTITION = 'persist:ytm';
const HOME_URL = 'https://music.youtube.com/';
const LOGIN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=' + encodeURIComponent(HOME_URL);
const OVERLAY_WIDTH = 380;
const TOP_H = 36; // 최상단 바(설정) 높이
const SOURCE_IDS = ['auto', 'LRCLIB', 'Kugou', 'LyricFind'];
const YTM_SOURCE = 'LyricFind'; // 유튜브 뮤직이 제공하는 가사(싱크 없음)
const CLOSE_IDS = ['quit', 'tray'];

let mainWin = null;
let ytView = null; // 유튜브 뮤직 화면
let topView = null; // 최상단 바 + 설정 패널
let topOpen = false;
let lyView = null; // 보조 가사 창 (Ctrl+L, 화면 위에 덮어서 표시 — 창 크기는 그대로)
let tray = null;
let quitting = false;
let pollTimer = null;
let polling = false;
let overlayOpen = false;

// 설정 (settings.json에 저장되어 껐다 켜도 유지)
const settings = { preferredSource: 'auto', closeBehavior: 'quit' };

// 현재 곡/가사 상태
let curKey = null;
let curTrack = null;
let curRes = null; // getLyrics() 결과 (options: 소스별 싱크 가사)
let sourceOverride = null; // 이 곡에서만 직접 고른 소스
let candKey = null; // 곡이 바뀐 것 같을 때 확정 전 후보
let candCount = 0;
let refText = null; // 유튜브 뮤직이 이 곡에 대해 보여주는 가사 텍스트(LyricFind 등, 싱크 없음)
let curDur = 0; // 가사를 조회할 때 쓴 곡 길이
let trackD = 0; // 확정된 현재 곡에서 마지막으로 본 길이
let prevD = 0; // 직전 곡의 길이 (곡 전환 직후 낡은 길이를 걸러내기 위함)
let pendingFetch = false;
let lastD = 0;
let changedAt = 0;

let PAGE_SCRIPT = '';

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showMain());
}

// ---- 설정 저장/불러오기 ----
function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}
function loadSettings() {
  try {
    const j = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    if (SOURCE_IDS.includes(j.preferredSource)) settings.preferredSource = j.preferredSource;
    if (CLOSE_IDS.includes(j.closeBehavior)) settings.closeBehavior = j.closeBehavior;
  } catch (_) { /* 처음 실행이면 기본값 */ }
}
function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), 'utf8');
  } catch (_) { /* 저장 실패는 무시 */ }
}

// ---- 페이지에서 읽고/실행할 스크립트 ----
// 유튜브 뮤직이 시스템에 알리는 곡 정보(mediaSession)와 <video>의 재생 위치를 읽습니다.
// key는 가사 스크립트(page-lyrics.js)가 쓰는 곡 구분 값과 같은 함수로 만듭니다.
const TRACK_SCRIPT = `(() => {
  try {
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const v = document.querySelector('video');
    return {
      key: window.__ytlTrackKey ? window.__ytlTrackKey() : null,
      title: md ? md.title || '' : '',
      artist: md ? md.artist || '' : '',
      t: v ? v.currentTime : 0,
      d: v && isFinite(v.duration) ? v.duration : 0,
      p: v ? v.paused : true,
      ad: !!document.querySelector('.ad-showing')
    };
  } catch (err) { return null; }
})()`;

const PLAYPAUSE_SCRIPT = `(() => {
  const b = document.querySelector('ytmusic-player-bar .play-pause-button');
  if (b) { b.click(); return; }
  const v = document.querySelector('video'); if (v) v.paused ? v.play() : v.pause();
})()`;
const PAUSE_SCRIPT = `(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause(); })()`;
const NEXT_SCRIPT = `(() => { const b = document.querySelector('ytmusic-player-bar .next-button'); if (b) b.click(); })()`;
const PREV_SCRIPT = `(() => { const b = document.querySelector('ytmusic-player-bar .previous-button'); if (b) b.click(); })()`;

// ---- 구글 로그인 페이지용 UA ----
function isGoogleSignIn(url) {
  try {
    const h = new URL(url).hostname;
    return h === 'accounts.google.com' || h === 'accounts.youtube.com';
  } catch (_) {
    return false;
  }
}

function setupLoginUserAgent(ses, wc) {
  // 1) 요청 헤더: 로그인 서버로 가는 요청의 User-Agent를 바꾸고 Chromium 전용 힌트 헤더(sec-ch-ua*)를 제거
  ses.webRequest.onBeforeSendHeaders(
    { urls: ['https://accounts.google.com/*', 'https://accounts.youtube.com/*'] },
    (details, callback) => {
      const h = details.requestHeaders;
      h['User-Agent'] = FIREFOX_UA;
      for (const k of Object.keys(h)) if (/^sec-ch-ua/i.test(k)) delete h[k];
      callback({ requestHeaders: h });
    }
  );
  // 2) 페이지 안에서 보이는 navigator.userAgent도 로그인 페이지에서는 Firefox, 그 외에는 Chrome으로
  const apply = (event, url) => {
    const target = url || (event && event.url) || '';
    const want = isGoogleSignIn(target) ? FIREFOX_UA : UA;
    if (wc.getUserAgent() !== want) wc.setUserAgent(want);
  };
  wc.on('will-navigate', apply);
  wc.on('will-redirect', apply);
  wc.on('did-navigate', apply);
}

async function checkLogin() {
  try {
    const cookies = await session.fromPartition(PARTITION).cookies.get({ url: HOME_URL });
    return cookies.some((c) => c.name === 'SAPISID' || c.name === '__Secure-3PAPISID');
  } catch (_) {
    return false;
  }
}

// ---- 창 / 화면 구성 ----
function layout() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const [w, h] = mainWin.getContentSize();
  const bodyH = Math.max(0, h - TOP_H);
  ytView.setBounds({ x: 0, y: TOP_H, width: w, height: bodyH }); // 유튜브 뮤직은 최상단 바 아래 전체
  const ow = w < 720 ? w : Math.min(OVERLAY_WIDTH, Math.floor(w * 0.5)); // 좁은 창에서는 보조 가사 창이 전체를 덮음
  lyView.setBounds({ x: w - ow, y: TOP_H, width: ow, height: bodyH }); // 보조 가사 창은 그 위에 덮음
  lyView.setVisible(overlayOpen);
  // 최상단 바: 평소엔 얇은 띠, 설정 패널이 열리면 창 전체(투명)를 덮어서 바깥을 누르면 닫히게 함
  topView.setBounds({ x: 0, y: 0, width: w, height: topOpen ? h : TOP_H });
}

function toggleOverlay() {
  overlayOpen = !overlayOpen;
  layout();
}

function createMainWin() {
  mainWin = new BrowserWindow({
    width: 1360,
    height: 820,
    minWidth: 360, // 작게 줄이면 유튜브 뮤직이 모바일 화면으로 바뀜
    minHeight: 480,
    backgroundColor: '#030303',
    title: 'YTM Lyrics Player',
    icon: path.join(__dirname, 'assets', 'icon.png'),
  });
  mainWin.setMenuBarVisibility(false);

  ytView = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  lyView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  topView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'preload-top.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  topView.setBackgroundColor('#00000000');
  mainWin.contentView.addChildView(ytView);
  mainWin.contentView.addChildView(lyView);
  mainWin.contentView.addChildView(topView); // 가장 위
  layout();
  mainWin.on('resize', layout);

  const wc = ytView.webContents;
  wc.setUserAgent(UA);
  setupLoginUserAgent(session.fromPartition(PARTITION), wc);

  // 유튜브 뮤직 화면에 가사/설정 스크립트 주입 (페이지가 새로 로드될 때마다)
  const inject = async () => {
    if (!PAGE_SCRIPT) return;
    await execYT(PAGE_SCRIPT);
    pushToPage();
  };
  wc.on('dom-ready', inject);
  wc.on('did-finish-load', inject);
  wc.on('did-navigate-in-page', inject);

  // 페이지 스크립트가 보내는 메시지 (설정 변경, 가사 소스 선택)
  wc.on('console-message', (event, level, message) => {
    const m = typeof message === 'string' ? message : event && event.message;
    if (typeof m === 'string' && m.startsWith('__YTL__')) handlePageMessage(m.slice(7));
  });

  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt) return;
    const k = input.key.toLowerCase();
    if (k === 'l' && !input.shift) { // Ctrl+L: 보조 가사 창
      event.preventDefault();
      toggleOverlay();
    } else if (k === 'd' && input.shift) { // Ctrl+Shift+D: 화면 구조 진단 파일 저장
      event.preventDefault();
      dumpDom();
    }
  });

  // 새 창으로 열리는 링크: 유튜브/구글은 같은 화면에서, 그 외는 기본 브라우저로
  wc.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if (/(^|\.)(youtube\.com|google\.com)$/.test(u.hostname)) wc.loadURL(url);
      else if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(url);
    } catch (_) { /* 무시 */ }
    return { action: 'deny' };
  });

  lyView.webContents.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  topView.webContents.loadFile(path.join(__dirname, 'renderer', 'top.html'));

  // X 버튼: 설정에 따라 바로 종료하거나, 재생을 멈추고 트레이로 이동
  mainWin.on('close', (e) => {
    if (quitting) return;
    if (settings.closeBehavior === 'tray') {
      e.preventDefault();
      execYT(PAUSE_SCRIPT); // 백그라운드로 갈 때는 재생을 자동으로 멈춤
      mainWin.hide();
    } else {
      quitting = true;
      app.quit();
    }
  });
}

function showMain() {
  if (!mainWin) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

function execYT(code) {
  if (!ytView || ytView.webContents.isDestroyed()) return Promise.resolve(null);
  return ytView.webContents.executeJavaScript(code).catch(() => null);
}

function sendLy(channel, data) {
  if (lyView && !lyView.webContents.isDestroyed()) lyView.webContents.send(channel, data);
}

// ---- 가사 상태 → 화면으로 전달 ----
// 현재 곡에 대해 보여줄 가사. 설정의 선호 소스/이 곡에서 직접 고른 소스를 반영합니다.
function currentPayload() {
  if (!curKey) return null;
  if (!curRes) return { key: curKey, loading: true };
  const sources = curRes.options.map((o) => o.source);
  if (refText) sources.push(YTM_SOURCE);
  const wantYtm = (sourceOverride || settings.preferredSource) === YTM_SOURCE;
  const opt = wantYtm && refText
    ? null
    : chooseOption(curRes.options, settings.preferredSource === YTM_SOURCE ? 'auto' : settings.preferredSource,
        sourceOverride === YTM_SOURCE ? null : sourceOverride);
  if (opt) return { key: curKey, source: opt.source, synced: opt.synced, plain: null, sources, dur: curDur };
  if (refText) return { key: curKey, source: YTM_SOURCE, synced: null, plain: refText, sources, dur: curDur };
  return { key: curKey, source: curRes.plainSource || null, synced: null, plain: curRes.plain, sources, dur: curDur };
}

function pushToPage() {
  const p = currentPayload();
  if (!p) return Promise.resolve(null);
  return execYT(`window.__ytlSetData && window.__ytlSetData(${JSON.stringify(p)})`);
}

function republish() {
  const p = currentPayload();
  if (!p) return;
  pushToPage();
  sendLy('lyrics:data', p);
}

function handlePageMessage(raw) {
  let m;
  try { m = JSON.parse(raw); } catch (_) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.type === 'reset') {
    // 새 곡 재생이 시작됨(자동 넘김 포함): 현재 곡 정보를 비우고 다음 감시 때 처음부터 다시 확정
    curKey = null;
    curRes = null;
    refText = null;
    candKey = null;
    candCount = 0;
    sendLy('lyrics:clear');
  } else if (m.type === 'ytmText') {
    // 가사 화면에 실제로 보이는 유튜브 뮤직 가사를 받음: 가사 표시(LyricFind)와 싱크 가사 일치 검증에 사용
    if (m.key === curKey && curTrack && typeof m.text === 'string' && m.text.length >= 10 && !refText) {
      refText = m.text.slice(0, 20000);
      if (curRes) republish();
      fetchLyrics(curKey, trackD > 0 ? trackD : lastD, curTrack, 0, ++attempt); // 기준이 생겼으니 싱크 가사를 다시 검증
    }
  } else if (m.type === 'refreshLyrics') {
    if (m.key === curKey && curTrack) { // 이 곡의 싱크 가사를 처음부터 다시 불러옴
      curRes = null;
      sourceOverride = null;
      refText = null;
      republish();
      fetchLyrics(curKey, trackD > 0 ? trackD : lastD, curTrack, 0, ++attempt);
    }
  } else if (m.type === 'setSource' && typeof m.source === 'string' && m.key === curKey) {
    if (curRes && (curRes.options.some((o) => o.source === m.source) || (m.source === YTM_SOURCE && refText))) {
      sourceOverride = m.source; // 이 곡에서만 적용
      republish();
    }
  }
}

// 진단: 가사 탭 주변 구조를 파일로 저장 (글자는 앞 몇 자만 남김)
async function dumpDom() {
  const json = await execYT('window.__ytlDump ? window.__ytlDump() : null');
  // 프로그램이 설치(또는 실행)된 폴더에 저장. 쓸 수 없는 폴더면 바탕화면에 저장
  const dirs = [app.isPackaged ? process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe')) : __dirname];
  dirs.push(app.getPath('desktop'));
  for (const dir of dirs) {
    try {
      fs.writeFileSync(path.join(dir, 'ytm-dom-debug.json'), json || '{"error":"page script not installed"}', 'utf8');
      return;
    } catch (_) { /* 다음 위치 시도 */ }
  }
}

// 강제 새로고침: 캐시를 지우고, 먹통이 된 화면 프로세스는 강제로 끝낸 뒤 플레이어를 처음부터 다시 불러옵니다.
async function forceReload() {
  if (!ytView || ytView.webContents.isDestroyed()) return;
  const wc = ytView.webContents;
  const url = wc.getURL() || HOME_URL;
  curKey = null; curRes = null; refText = null; candKey = null; candCount = 0; pendingFetch = false;
  attempt++; // 진행 중이던 가사 재시도 무효화
  sendLy('lyrics:clear');
  try { await session.fromPartition(PARTITION).clearCache(); } catch (_) { /* 무시 */ }
  try { wc.stop(); } catch (_) { /* 무시 */ }
  try { wc.forcefullyCrashRenderer(); } catch (_) { /* 무시 */ }
  setTimeout(() => {
    if (wc.isDestroyed()) return;
    try {
      wc.reloadIgnoringCache();
    } catch (_) {
      wc.loadURL(url, { userAgent: isGoogleSignIn(url) ? FIREFOX_UA : UA });
    }
  }, 250);
}

// ---- 현재 곡 감시 → 가사 조회 ----
const RETRY_DELAYS = [2500, 6000, 12000, 25000, 45000]; // 가사를 못 찾았거나 일부 소스가 실패했을 때 다시 시도하는 간격
let attempt = 0; // 곡이 바뀌거나 강제 새로고침하면 증가해서 이전 재시도를 무효화

function mergeRes(oldRes, res) {
  if (!oldRes) return res;
  const options = [...res.options];
  for (const o of oldRes.options) if (!options.some((x) => x.source === o.source)) options.push(o);
  options.sort((a, b) => b.score - a.score);
  return { options, plain: res.plain || oldRes.plain, plainSource: res.plain ? res.plainSource : oldRes.plainSource, failed: res.failed };
}

async function fetchLyrics(key, duration, track, n = 0, token = attempt) {
  // 유튜브 뮤직이 보여주는 같은 곡의 가사를 기준으로 삼아, 다른 언어 버전/다른 곡의 싱크 가사를 걸러냅니다.
  const ytm = refText
    ? { text: refText }
    : await Promise.race([
        execYT(`window.__ytlGetYtmLyrics ? window.__ytlGetYtmLyrics(${JSON.stringify(key)}) : null`),
        new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
  if (key !== curKey || token !== attempt) return;
  if (ytm && ytm.text) refText = ytm.text;
  const res = await getLyrics({
    title: track.title,
    artist: track.artist,
    duration,
    reference: ytm && ytm.text,
  }).catch(() => ({ options: [], plain: null, plainSource: null, failed: ['all'] }));
  if (key !== curKey || token !== attempt) return; // 그 사이 다른 곡으로 바뀜
  curRes = mergeRes(curRes, res);
  curDur = duration;
  republish();

  // 가사가 없거나 일부 소스가 실패했으면 잠시 뒤 다시 시도 (일시적인 네트워크/타이밍 문제 대응)
  const missing = !curRes.options.length; // 싱크 가사가 아직 없으면 계속 시도
  const failed = res.failed && res.failed.length;
  if ((missing || failed) && n < RETRY_DELAYS.length) {
    setTimeout(() => {
      if (key !== curKey || token !== attempt) return;
      fetchLyrics(key, trackD > 0 ? trackD : duration, track, n + 1, token);
    }, RETRY_DELAYS[n]);
  }
}

async function pollTick() {
  const s = await execYT(TRACK_SCRIPT);
  if (!s || !s.key || !s.title) return; // 재생 중인 곡 정보가 아직 없음
  const key = s.key;

  if (key !== curKey) {
    // 곡이 바뀐 것 같음: 곡 정보(제목/가수)가 새 곡 것으로 갱신될 시간을 주기 위해 두 번 연속 같을 때 확정
    if (key !== candKey) {
      candKey = key;
      candCount = 1;
      sendLy('lyrics:clear');
    } else {
      candCount++;
    }
    if (candCount >= 2) {
      prevD = trackD;
      curKey = key;
      curTrack = { key, title: s.title, artist: s.artist };
      curRes = null;
      refText = null;
      sourceOverride = null;
      pendingFetch = true;
      changedAt = Date.now();
      lastD = 0;
      candKey = null;
      candCount = 0;
      sendLy('lyrics:track', curTrack);
      pushToPage();
    }
    lastD = s.d;
    return;
  }
  candKey = null;
  candCount = 0;

  // 곡이 바뀐 직후엔 이전 곡의 길이가 남아 있을 수 있어, 길이가 두 번 연속 같을 때 조회합니다.
  if (pendingFetch) {
    // 곡 전환 직후엔 이전 곡의 길이가 남아 있을 수 있어, 직전 곡 길이와 다르거나 3초가 지나야 인정
    const stable = s.d > 0 && s.d === lastD && (s.d !== prevD || Date.now() - changedAt > 3000);
    const timeout = Date.now() - changedAt > 5000;
    if (stable || timeout) {
      pendingFetch = false;
      fetchLyrics(curKey, s.d > 0 ? s.d : 0, curTrack, 0, ++attempt);
    }
  }
  lastD = s.d;
  if (s.d > 0) trackD = s.d;
  sendLy('lyrics:time', { t: s.t, d: s.d, paused: s.p, ad: s.ad });
}

function startPolling() {
  pollTimer = setInterval(async () => {
    if (polling) return;
    polling = true;
    try { await pollTick(); } finally { polling = false; }
  }, 250);
}

// ---- 트레이 ----
function buildTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('YTM Lyrics Player');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '열기', click: showMain },
      { type: 'separator' },
      { label: '재생 / 일시정지', click: () => execYT(PLAYPAUSE_SCRIPT) },
      { label: '이전 곡', click: () => execYT(PREV_SCRIPT) },
      { label: '다음 곡', click: () => execYT(NEXT_SCRIPT) },
      { type: 'separator' },
      { label: '보조 가사 창 열기 / 닫기 (Ctrl+L)', click: toggleOverlay },
      { type: 'separator' },
      { label: '종료', click: () => { quitting = true; app.quit(); } },
    ])
  );
  tray.on('click', showMain);
}

// ---- IPC (보조 가사 창 ↔ 메인) ----
ipcMain.handle('seek', (_e, sec, key) => {
  if (key !== curKey) return null; // 곡이 바뀐 뒤의 낡은 가사로는 이동하지 않음
  return execYT(`(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${Number(sec) || 0}; })()`);
});
ipcMain.handle('top:get', () => ({ ...settings }));
ipcMain.handle('top:set', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return { ...settings };
  if (SOURCE_IDS.includes(patch.preferredSource)) {
    settings.preferredSource = patch.preferredSource;
    sourceOverride = null;
    saveSettings();
    republish();
  }
  if (CLOSE_IDS.includes(patch.closeBehavior)) {
    settings.closeBehavior = patch.closeBehavior;
    saveSettings();
  }
  return { ...settings };
});
ipcMain.handle('top:version', () => app.getVersion());
const GITHUB_URL = 'https://github.com/miscellus8/ymlp';
ipcMain.handle('top:github', () => { topOpen = false; layout(); return shell.openExternal(GITHUB_URL); });
ipcMain.handle('top:open', (_e, open) => { topOpen = !!open; layout(); });
ipcMain.handle('top:reload', () => { topOpen = false; layout(); return forceReload(); });
ipcMain.handle('close-lyrics', () => { if (overlayOpen) toggleOverlay(); });
ipcMain.handle('lyrics-ready', () => ({ track: curTrack, data: currentPayload() }));

app.whenReady().then(async () => {
  try {
    PAGE_SCRIPT = fs.readFileSync(path.join(__dirname, 'src', 'page-lyrics.js'), 'utf8');
  } catch (_) { PAGE_SCRIPT = ''; }
  loadSettings();
  Menu.setApplicationMenu(null);
  session.fromPartition(PARTITION).setUserAgent(UA);
  createMainWin();
  buildTray();
  startPolling();

  // 로그인이 안 되어 있으면 처음부터 구글 로그인 화면을 보여주고, 로그인 후 유튜브 뮤직으로 돌아옵니다.
  const loggedIn = await checkLogin();
  const url = loggedIn ? HOME_URL : LOGIN_URL;
  ytView.webContents.loadURL(url, { userAgent: isGoogleSignIn(url) ? FIREFOX_UA : UA });
});

app.on('before-quit', () => {
  quitting = true;
  clearInterval(pollTimer);
});
app.on('window-all-closed', () => { if (quitting) app.quit(); });
