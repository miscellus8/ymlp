'use strict';
// 실제 유튜브 뮤직(music.youtube.com)을 앱 창에 그대로 띄우고, 플레이어 화면의 "가사" 탭에 싱크 가사를 넣습니다.
const { app, BrowserWindow, WebContentsView, ipcMain, Tray, Menu, nativeImage, session, shell, dialog, screen, net } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { getLyrics, chooseOption } = require('./src/lyrics');
const { paletteFromBGRA, ambientCss } = require('./src/palette');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
// 구글 로그인 페이지는 Electron/Chromium 앱을 "안전하지 않은 브라우저"로 막는 경우가 있어,
// 로그인 페이지에 접속할 때만 Firefox로 보이게 합니다.
const FIREFOX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const PARTITION = 'persist:ytm';
const HOME_URL = 'https://music.youtube.com/';
const LOGIN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=' + encodeURIComponent(HOME_URL);
const TOP_H = 36; // 최상단 바(설정) 높이
const SOURCE_IDS = ['auto', 'LRCLIB', 'Kugou', 'LyricFind'];
const YTM_SOURCE = 'LyricFind'; // 유튜브 뮤직이 제공하는 가사(싱크 없음)
const CLOSE_IDS = ['quit', 'tray'];
const LANG_IDS = ['ko', 'en'];
// 메인 쪽 문구(트레이 메뉴, 브라우저 로그인 안내창). 설정 바/미니 창 문구는 renderer/i18n.js, 가사 바 문구는 src/page-lyrics.js
const MSG = {
  ko: {
    'tray.open': '열기', 'tray.play': '재생 / 일시정지', 'tray.prev': '이전 곡', 'tray.next': '다음 곡', 'tray.quit': '종료',
    'login.nobrowser': 'Chrome 또는 Edge를 찾지 못했습니다.', 'login.nobrowserDetail': '브라우저로 로그인하려면 Chrome이나 Edge가 설치되어 있어야 합니다.',
    'login.ok': ['확인'], 'login.buttons': ['계속', '취소'], 'login.msg': '브라우저 창에서 로그인합니다.',
    'update.buttons': ['업데이트', '닫기'], 'update.msg': '새로운 업데이트가 있습니다.', 'update.new': '새 버전', 'update.cur': '현재 버전',
    'update.dl': '업데이트 파일을 받는 중…', 'update.inst': '설치를 시작합니다. 곧 프로그램이 종료되고 업데이트됩니다.', 'update.fail': '자동 업데이트에 실패했습니다. 릴리즈 페이지에서 직접 받아 설치해 주세요.', 'update.cancel': '취소', 'update.page': '릴리즈 페이지',
    'login.detail': (name) => '곧 ' + name + ' 창이 열립니다. 그 창에서 구글 로그인을 마치면 이 앱에 자동으로 반영되고 창이 닫힙니다.\n(아이디/비밀번호는 이 프로그램이 저장하지 않습니다.)',
  },
  en: {
    'tray.open': 'Open', 'tray.play': 'Play / Pause', 'tray.prev': 'Previous', 'tray.next': 'Next', 'tray.quit': 'Exit',
    'login.nobrowser': 'Could not find Chrome or Edge.', 'login.nobrowserDetail': 'Chrome or Edge must be installed to sign in with a browser.',
    'login.ok': ['OK'], 'login.buttons': ['Continue', 'Cancel'], 'login.msg': 'Signing in with a browser window.',
    'update.buttons': ['Update', 'Close'], 'update.msg': 'A new update is available.', 'update.new': 'New version', 'update.cur': 'Current version',
    'update.dl': 'Downloading the update…', 'update.inst': 'Starting the installer. The app will close and update shortly.', 'update.fail': 'Automatic update failed. Please download and install it from the release page.', 'update.cancel': 'Cancel', 'update.page': 'Release page',
    'login.detail': (name) => 'A ' + name + ' window will open shortly. When you finish signing in to Google there, it will be applied to this app automatically and the window will close.\n(This program does not store your ID or password.)',
  },
};
const mt = (k) => (MSG[settings.language] && MSG[settings.language][k]) || MSG.ko[k] || k;

let mainWin = null;
let ytView = null; // 유튜브 뮤직 화면
let topView = null; // 최상단 바 + 설정 패널
let topOpen = false;
let tray = null;
let miniWin = null; // 백그라운드(미니 창) 플레이어
let lastState = null;
let quitting = false;
let pollTimer = null;
let watchdogTimer = null;
let polling = false;

// 설정 (settings.json에 저장되어 껐다 켜도 유지)
const settings = { preferredSource: 'auto', closeBehavior: 'quit', miniEnabled: false, ambient: false, overlay: false, language: 'ko', autoStart: false, startMini: false, miniLyrics: true, miniPos: null };

// 현재 곡/가사 상태
let curKey = null;
let curTrack = null;
let curRes = null; // getLyrics() 결과 (options: 소스별 싱크 가사)
let sourceOverride = null; // 이 곡에서만 직접 고른 소스
let lastFetch = null; // 진단용: 마지막 가사 조회 결과 요약
let candKey = null; // 곡이 바뀐 것 같을 때 확정 전 후보
let lastReset = null; // 직전 'reset' 때의 곡 정보 (같은 곡이 다시 확정되면 가사를 다시 받지 않고 복원)
let candCount = 0;
let refText = null; // 유튜브 뮤직이 이 곡에 대해 보여주는 가사 텍스트(LyricFind 등, 싱크 없음)
let curDur = 0; // 가사를 조회할 때 쓴 곡 길이
let trackD = 0; // 확정된 현재 곡에서 마지막으로 본 길이
let prevD = 0; // 직전 곡의 길이 (곡 전환 직후 낡은 길이를 걸러내기 위함)
let pendingFetch = false;
let lastD = 0;
let changedAt = 0;

let PAGE_SCRIPT = '';
let pageScriptError = null; // 진단용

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
    if (j.closeBehavior === 'mini') settings.miniEnabled = true; // 이전 버전(종료시 '미니 창') 설정 이전
    if (typeof j.miniEnabled === 'boolean') settings.miniEnabled = j.miniEnabled;
    if (typeof j.ambient === 'boolean') settings.ambient = j.ambient;
    if (typeof j.overlay === 'boolean') settings.overlay = j.overlay;
    if (LANG_IDS.includes(j.language)) settings.language = j.language;
    if (typeof j.autoStart === 'boolean') settings.autoStart = j.autoStart;
    if (typeof j.startMini === 'boolean') settings.startMini = j.startMini;
    if (typeof j.miniLyrics === 'boolean') settings.miniLyrics = j.miniLyrics;
    if (j.miniPos && Number.isFinite(j.miniPos.x) && Number.isFinite(j.miniPos.y)) settings.miniPos = { x: Math.round(j.miniPos.x), y: Math.round(j.miniPos.y) };
  } catch (_) { /* 처음 실행이면 기본값 */ }
}
function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2), 'utf8');
  } catch (_) { /* 저장 실패는 무시 */ }
}

// ---- 시작 옵션: 윈도우 시작시 자동 실행 / 미니 창으로 시작 ----
// 자동 실행은 설치된 프로그램(윈도우)에서만 레지스트리에 등록됨. 윈도우가 시작하며 실행한 경우에는 '--autostart' 가 붙어 있음
const AUTOSTART_LAUNCH = process.argv.includes('--autostart');
function applyAutoStart() {
  try {
    if (!app.isPackaged || process.platform !== 'win32') return;
    app.setLoginItemSettings({ openAtLogin: !!settings.autoStart, path: process.execPath, args: ['--autostart'] });
  } catch (_) { /* 등록 실패는 무시 */ }
}
// 윈도우 시작으로 실행했고, 자동 실행과 '미니 창으로 시작'이 모두 켜져 있을 때만 본창 없이 미니 창으로 시작
const wantsMiniStart = () => AUTOSTART_LAUNCH && !!settings.autoStart && !!settings.startMini;
// 마지막 종료 위치(미니 창 위치)를 기억: 미니 창이 떠 있으면 그 자리, 아니면 본창 기준 미니 창 자리
let miniPosTimer = null;
function rememberMiniPos(forceFromMain) {
  try {
    let p = null;
    if (!forceFromMain && miniWin && !miniWin.isDestroyed() && miniWin.isVisible()) { const b = miniWin.getBounds(); p = { x: b.x, y: b.y }; }
    else if (mainGeom) p = miniPos();
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    p = { x: Math.round(p.x), y: Math.round(p.y) };
    if (settings.miniPos && settings.miniPos.x === p.x && settings.miniPos.y === p.y) return;
    settings.miniPos = p;
    saveSettings();
  } catch (_) { /* 무시 */ }
}
// 저장해 둔 위치가 지금 연결된 모니터 안에 있는지 확인 (모니터가 빠졌으면 기본 위치로)
function savedMiniPos() {
  const p = settings.miniPos;
  if (!p || !screen || !screen.getAllDisplays) return null;
  try {
    const ok = screen.getAllDisplays().some((d) => { const w = d.workArea; return p.x >= w.x - MINI_W + 60 && p.x <= w.x + w.width - 60 && p.y >= w.y && p.y <= w.y + w.height - 40; });
    return ok ? { x: p.x, y: p.y } : null;
  } catch (_) { return null; }
}

// ---- 보조 창(싱크 기록/청취 통계) 배치: 본창 한가운데에 띄우고, 본창 안에서만 움직이게 함 ----
// 보조 창이 본창보다 클 때(본창을 작게 줄여 둔 경우)에는 그 방향으로는 벗어나도 됨
// 싱크 기록/청취 통계 창은 본창 밖으로 나갈 수 있음(처음 열 때만 본창 가운데에 맞춤)
// 싱크 기록/청취 통계 창이 열리거나 포커스를 받거나 닫힐 때 열려 있던 설정 메뉴를 닫음(메뉴에 남은 '언어 잠금' 상태가 낡지 않게)
const closeTopMenu = () => { try { if (topView && !topView.webContents.isDestroyed()) topView.webContents.send('top:closeMenu'); } catch (_) { /* 무시 */ } };
const auxOpen = () => [syncWin, statsWin].some((x) => x && !x.isDestroyed());
const mainBoundsForChild = () => { try { return mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin.getBounds() : null; } catch (_) { return null; } };
function placeOnMain(w) {
  try {
    const m = mainBoundsForChild(); const b = w.getBounds();
    if (!m) { w.center(); return; }
    w.setPosition(Math.round(m.x + (m.width - b.width) / 2), Math.round(m.y + (m.height - b.height) / 2));
  } catch (_) { try { w.center(); } catch (_e) { /* 무시 */ } }
}
function keepInsideMain(w) {
  w.on('will-move', (e, nb) => {
    try {
      const m = mainBoundsForChild(); if (!m || !nb) return;
      const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const x = nb.width <= m.width ? cl(nb.x, m.x, m.x + m.width - nb.width) : nb.x;
      const y = nb.height <= m.height ? cl(nb.y, m.y, m.y + m.height - nb.height) : nb.y;
      if (x !== nb.x || y !== nb.y) { e.preventDefault(); w.setPosition(Math.round(x), Math.round(y)); }
    } catch (_) { /* 무시 */ }
  });
}
// 직접 추가하는 가수 별칭 파일: 한 줄에 한 가수, 쉼표로 구분 (예: 빅뱅, BIGBANG). # 로 시작하는 줄은 설명
const aliasFile = () => path.join(app.getPath('userData'), 'artist-aliases.txt');
function readUserAliases() {
  try {
    if (!fs.existsSync(aliasFile())) {
      fs.mkdirSync(path.dirname(aliasFile()), { recursive: true });
      fs.writeFileSync(aliasFile(), '# 가수 이름 별칭 (직접 추가용). 한 줄에 한 가수, 쉼표로 구분해서 적으면 됩니다. 저장 후 싱크 기록/청취 통계 창을 다시 열면 적용됩니다.\r\n# 예)\r\n# 빅뱅, BIGBANG, Big Bang\r\n', 'utf8');
    }
    return fs.readFileSync(aliasFile(), 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).slice(0, 5000)
      .map((l) => l.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20)).filter((g) => g.length >= 2);
  } catch (_) { return []; }
}

// ---- 곡별 싱크 보정 저장 (sync-offsets.json) ----
// 가사 탭에서 −/+ 로 맞춘 값을 곡마다 저장해 두었다가, 그 곡이 다시 나오면 그대로 적용합니다.
const syncStore = {}; // { 곡키: { o: 초, title, artist, at: 저장 시각(ms) } }
const SYNC_MAX = 5000;
const syncFile = () => path.join(app.getPath('userData'), 'sync-offsets.json');
let syncSaveTimer = null;
let syncWin = null;
function loadSync() {
  try {
    const j = JSON.parse(fs.readFileSync(syncFile(), 'utf8'));
    for (const [k, v] of Object.entries(j || {})) {
      if (typeof k === 'string' && v && Number.isFinite(v.o) && v.o !== 0) syncStore[k] = { o: Math.round(v.o * 10) / 10, title: String(v.title || '').slice(0, 200), artist: String(v.artist || '').slice(0, 200), at: Number(v.at) || 0 };
    }
  } catch (_) { /* 처음이면 비어 있음 */ }
}
function flushSync() {
  clearTimeout(syncSaveTimer); syncSaveTimer = null;
  try {
    fs.mkdirSync(path.dirname(syncFile()), { recursive: true });
    fs.writeFileSync(syncFile(), JSON.stringify(syncStore), 'utf8');
  } catch (_) { /* 저장 실패는 무시 */ }
}
function saveSyncSoon() {
  clearTimeout(syncSaveTimer);
  syncSaveTimer = setTimeout(flushSync, 400);
  if (syncSaveTimer && syncSaveTimer.unref) syncSaveTimer.unref();
}
function syncMap() { const m = {}; for (const [k, v] of Object.entries(syncStore)) m[k] = v.o; return m; }
function pushSyncMap() { return execYT('window.__ytlSyncMap = ' + JSON.stringify(syncMap())); }
function syncList() {
  return Object.entries(syncStore).map(([key, v]) => ({ key, title: v.title, artist: v.artist, o: v.o, at: v.at })).sort((a, b) => b.at - a.at);
}
function notifySyncWin() {
  try { if (syncWin && !syncWin.isDestroyed()) syncWin.webContents.send('sync:list', syncList()); } catch (_) { /* 무시 */ }
}
function setSyncEntry(key, offset, title, artist) {
  if (typeof key !== 'string' || !key || key.length > 400) return;
  const o = Math.round(Number(offset) * 10) / 10;
  if (!Number.isFinite(o) || Math.abs(o) > 120) return;
  const vid = key.split('|')[0]; // 같은 영상이면 표기가 달라도 하나로 (가장 최근 저장만 남김)
  if (vid.length >= 5) for (const k of Object.keys(syncStore)) if (k !== key && k.split('|')[0] === vid) delete syncStore[k];
  if (o === 0) delete syncStore[key];
  else {
    if (!syncStore[key] && Object.keys(syncStore).length >= SYNC_MAX) { // 너무 많으면 가장 오래된 것부터 정리
      const oldest = Object.entries(syncStore).sort((a, b) => a[1].at - b[1].at)[0];
      if (oldest) delete syncStore[oldest[0]];
    }
    syncStore[key] = { o, title: String(title || '').slice(0, 200), artist: String(artist || '').slice(0, 200), at: Date.now() };
  }
  saveSyncSoon();
  notifySyncWin();
}
// 삭제: 지금 듣는 곡이어도 화면의 보정값은 그대로 두고(저장값만 지움), 다른 곡으로 갔다가 돌아오면 0.0s
function deleteSyncEntry(keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter((k) => typeof k === 'string' && syncStore[k]);
  if (!list.length) return false;
  for (const k of list) delete syncStore[k];
  saveSyncSoon();
  pushSyncMap();
  notifySyncWin();
  return true;
}
function openSyncWindow() {
  if (syncWin && !syncWin.isDestroyed()) { try { if (syncWin.isMinimized()) syncWin.restore(); syncWin.show(); syncWin.focus(); } catch (_) { /* 무시 */ } return; }
  syncWin = new BrowserWindow({
    width: 460, height: 580, useContentSize: true, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    center: true, backgroundColor: '#140607', title: 'YTM Lyrics Player', icon: path.join(__dirname, 'assets', 'icon.png'),
    parent: mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin : undefined, // 본창의 자식 창: 본창을 눌러도 항상 본창 앞에 있음
    webPreferences: { preload: path.join(__dirname, 'preload-sync.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const w = syncWin;
  w.setMenuBarVisibility(false);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.on('closed', () => { if (syncWin === w) syncWin = null; closeTopMenu(); });
  w.on('focus', closeTopMenu);
  closeTopMenu();
  w.webContents.on('did-finish-load', () => {
    try { w.webContents.send('sync:init', { lang: settings.language, list: syncList(), aliases: readUserAliases() }); placeOnMain(w); w.show(); } catch (_) { /* 무시 */ }
  });
  w.loadFile(path.join(__dirname, 'renderer', 'sync.html'));
}
ipcMain.handle('sync:list', (e) => (syncWin && !syncWin.isDestroyed() && e.sender === syncWin.webContents ? syncList() : []));
ipcMain.handle('sync:delete', (e, keys) => {
  if (!syncWin || syncWin.isDestroyed() || e.sender !== syncWin.webContents) return [];
  deleteSyncEntry(Array.isArray(keys) ? keys.slice(0, SYNC_MAX) : keys);
  return syncList();
});
ipcMain.on('sync:close', (e) => { if (syncWin && !syncWin.isDestroyed() && e.sender === syncWin.webContents) syncWin.close(); });

// ---- 청취 시간 ----
// 플레이어가 켜져 있고, 곡이 실제로 재생 중일 때만 집계합니다.
// 일시정지 / 음소거 / 볼륨 0 / 광고 / 로그인 화면(곡 정보 없음)에서는 세지 않습니다. 백그라운드(트레이/미니 창)에서 재생 중이어도 셉니다.
const listen = { total: 0, day: '', today: 0, days: {}, plays: {} }; // 초 단위. days: 날짜별 청취(초), plays: 곡별 재생 횟수 { 영상id: { t, a, c, at } }
let statsWin = null;
let listenLast = 0; // 직전 확인 시각(ms)
let listenSaved = 0;
let listenDirty = false;
const listenFile = () => path.join(app.getPath('userData'), 'listen-time.json');
function dayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function loadListen() {
  try {
    const j = JSON.parse(fs.readFileSync(listenFile(), 'utf8'));
    if (isFinite(j.total) && j.total >= 0) listen.total = j.total;
    if (typeof j.day === 'string' && isFinite(j.today) && j.today >= 0) { listen.day = j.day; listen.today = j.today; }
    if (j.days && typeof j.days === 'object') for (const [d, v] of Object.entries(j.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && isFinite(v) && v > 0) listen.days[d] = v;
    if (j.plays && typeof j.plays === 'object') for (const [k, v] of Object.entries(j.plays)) if (v && isFinite(v.c) && v.c > 0) {
      const p = { t: String(v.t || '').slice(0, 200), a: String(v.a || '').slice(0, 200), c: Math.floor(v.c), at: Number(v.at) || 0 };
      listen.plays[k] = p;
    }
    if (listen.day && listen.today > 0 && !listen.days[listen.day]) listen.days[listen.day] = listen.today; // 이전 버전에서 모은 오늘 기록 이어받기
  } catch (_) { /* 처음이면 0 */ }
}
function saveListen() {
  if (!listenDirty) return;
  try {
    fs.mkdirSync(path.dirname(listenFile()), { recursive: true });
    const dk = Object.keys(listen.days).sort(); for (const d of dk.slice(0, Math.max(0, dk.length - 400))) delete listen.days[d]; // 최근 약 400일
    const tk = Object.entries(listen.plays).sort((a, b) => b[1].c - a[1].c || b[1].at - a[1].at); for (const [k] of tk.slice(3000)) delete listen.plays[k]; // 최대 3000곡
    const rd = {}; for (const [d, v] of Object.entries(listen.days)) rd[d] = Math.round(v);
    fs.writeFileSync(listenFile(), JSON.stringify({ total: Math.round(listen.total * 10) / 10, day: listen.day, today: Math.round(listen.today * 10) / 10, days: rd, plays: listen.plays }), 'utf8');
    listenDirty = false;
  } catch (_) { /* 저장 실패는 무시 */ }
}
// 재생 중으로 볼 수 있는 상태인가 (일시정지·음소거·볼륨 0·광고·곡 정보 없음 제외)
function isListening(s) {
  return !!(s && s.title && !s.p && !s.ad && !s.muted && s.vol !== 0);
}
// 폴링(0.25초)마다 호출: 직전 확인 이후 지난 시간만큼 더함. 절전 등으로 크게 벌어진 간격은 버림
// 재생 횟수: 한 곡을 '직접 이어서 들은' 시간이 곡 길이의 3/4 이상이면 1회. 재생 위치를 옮겨서 건너뛴 구간은 듣지 않은 것으로 봄
const playSt = { key: '', accum: 0, lastT: 0 };
function countPlay(s, dtSec, listening, now) {
  if (!s || !s.key || !s.title) return;
  if (playSt.key !== s.key) { playSt.key = s.key; playSt.accum = 0; playSt.lastT = Number(s.t) || 0; return; } // 곡이 바뀌면 처음부터
  const t = Number(s.t) || 0; const dT = t - playSt.lastT; playSt.lastT = t;
  if (!listening || !(dtSec > 0)) return;
  if (dT >= 0 && Math.abs(dT - dtSec) <= 1.5) playSt.accum += dtSec; // 재생 위치가 시간만큼 자연스럽게 흐른 경우만 인정 (앞으로/뒤로 옮기면 제외)
  const d = Number(s.d) || 0;
  if (d >= 10 && playSt.accum >= d * 0.75) {
    playSt.accum = 0;
    const vid = String(s.key).split('|')[0]; const id = vid.length >= 5 ? vid : s.key; // 같은 영상이면 표기가 달라도 한 곡으로 셈
    const p = listen.plays[id] || (listen.plays[id] = { t: '', a: '', c: 0, at: 0 });
    p.t = String(s.title || '').slice(0, 200); p.a = String(s.artist || '').slice(0, 200); p.c += 1; p.at = now;
    listenDirty = true;
  }
}
function countListen(s, now) {
  now = now || Date.now();
  const dt = listenLast ? now - listenLast : 0;
  listenLast = now;
  const k = dayKey();
  if (listen.day !== k) { listen.day = k; listen.today = 0; listenDirty = true; } // 날짜가 바뀌면 오늘 기록을 0부터
  const listening = dt > 0 && dt <= 5000 && isListening(s);
  countPlay(s, dt / 1000, listening, now);
  if (listening) {
    listen.total += dt / 1000;
    listen.today += dt / 1000;
    listen.days[k] = (listen.days[k] || 0) + dt / 1000;
    listenDirty = true;
  }
  if (listenDirty && now - listenSaved >= 30000) { listenSaved = now; saveListen(); }
}

// ---- GitHub 새 릴리즈 알림 / 자동 업데이트 ----
// 공개 GitHub 주소(최신 릴리즈 정보와 릴리즈 파일)만 사용합니다. 로그인/개인정보는 쓰지 않습니다.
// 현재 버전보다 높은 릴리즈가 올라와 있으면 업데이트할 때까지 정보/GitHub 항목이 계속 깜박이고(GitHub 를 눌러도 멈추지 않음),
// 프로그램을 켤 때마다 업데이트 안내 창을 한 번 띄웁니다. [업데이트]를 누르면 릴리즈 파일을 받아 스스로 설치합니다.
const RELEASE_API = 'https://api.github.com/repos/miscellus8/ymlp/releases/latest';
const ASSET_URL_RE = /^https:\/\/github\.com\/miscellus8\/ymlp\/releases\/download\//;
let latestRelease = null; // 새 릴리즈의 태그(예: 'v1.3.0'), 없으면 null
let latestUrl = ''; // 새 릴리즈 페이지 주소
let latestAssets = []; // 릴리즈에 올라온 파일 [{ name, url, size, digest }]
let releaseHint = false;
function verParts(v) { return String(v || '').replace(/^[^\d]*/, '').split(/[.\-+]/).slice(0, 3).map((x) => parseInt(x, 10) || 0); }
function isNewer(a, b) { // a 가 b 보다 높은 버전인가
  const x = verParts(a); const y = verParts(b);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}
function releasePageUrl() { return latestUrl || 'https://github.com/miscellus8/ymlp/releases/latest'; }
// 받을 파일 고르기: 같은 Electron 버전용 패치 파일(바뀐 부분만, 조용히 설치)이 있으면 그것을, 없으면 전체 설치 파일을 고름
function pickAsset() {
  const ev = String((process.versions && process.versions.electron) || '');
  const patch = latestAssets.find((a) => { const m = /^YTM_Lyrics_Player_Patch_[\w.\-]+_electron-([\d.]+)\.exe$/.exec(a.name); return m && m[1] === ev; });
  if (patch) return { asset: patch, kind: 'patch' };
  const full = latestAssets.find((a) => a.name === 'YTM_Lyrics_Player_Setup.exe');
  return full ? { asset: full, kind: 'full' } : null;
}
// 릴리즈 파일 내려받기: 크기와 SHA-256(GitHub 가 알려 줄 때) 확인 후 임시 폴더에 저장. 진행률은 onProgress(받은 바이트, 전체 바이트)
async function downloadAsset(asset, onProgress, signal) {
  const dir = path.join(app.getPath('temp'), 'ytm-lyrics-update');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* 무시 */ }
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, asset.name);
  const res = await net.fetch(asset.url, { headers: { Accept: 'application/octet-stream', 'User-Agent': 'YTM-Lyrics-Player' }, signal });
  if (!res || !res.ok || !res.body) throw new Error('download http');
  const total = Number(res.headers && res.headers.get && res.headers.get('content-length')) || asset.size || 0;
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(file);
  let werr = null; out.on('error', (e) => { werr = e; }); // 쓰기 오류는 아래에서 던짐 (처리되지 않은 오류 이벤트 방지)
  let got = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length; hash.update(value);
      if (werr) throw werr;
      if (!out.write(value)) await new Promise((r) => { out.once('drain', r); out.once('error', r); });
      onProgress(got, total);
    }
    await new Promise((resolve) => out.end(resolve));
    if (werr) throw werr;
  } catch (e) { try { out.destroy(); } catch (_) { /* 무시 */ } try { fs.rmSync(file, { force: true }); } catch (_) { /* 무시 */ } throw e; }
  if (asset.size && got !== asset.size) throw new Error('size mismatch');
  if (got < 1024) throw new Error('too small');
  const m = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');
  if (m && hash.digest('hex').toLowerCase() !== m[1].toLowerCase()) throw new Error('digest mismatch');
  const fd = fs.openSync(file, 'r'); const head = Buffer.alloc(2); fs.readSync(fd, head, 0, 2, 0); fs.closeSync(fd);
  if (head.toString('latin1') !== 'MZ') throw new Error('not an exe');
  return file;
}
// 내려받은 설치 파일 실행: 패치 파일은 조용히(/S) 바꾸고 다시 실행해 주며, 전체 설치 파일은 설치 화면을 보여 줌. 실행 뒤 이 프로그램은 종료
function launchInstaller(file, kind) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(file, kind === 'patch' ? ['/S'] : [], { detached: true, stdio: 'ignore' }); } catch (e) { reject(e); return; }
    child.once('error', reject);
    child.unref();
    setTimeout(resolve, 600);
  });
}
let notifiedRun = false; // 이번 실행에서 안내 창을 이미 띄웠는가 (끄고 다시 켤 때마다 한 번씩)
let updateBusy = false;
// 업데이트 안내 창(플레이어 스타일의 전용 창). [업데이트]를 누르면 같은 창에서 받기 → 설치까지 진행. 창이 닫히면 끝남.
// 전용 창을 못 만들면 기본 안내 창으로 대신하고, 자동 설치 대신 릴리즈 페이지를 엶
function askUpdate(nv, cv) {
  const labels = mt('update.buttons');
  const fallback = async () => {
    const parent = mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin : undefined;
    const r = await dialog.showMessageBox(parent, { type: 'info', title: 'YTM Lyrics Player', buttons: labels, defaultId: 0, cancelId: 1, noLink: true,
      message: mt('update.msg'), detail: mt('update.new') + ': ' + nv + '\n' + mt('update.cur') + ': ' + cv });
    if (r && r.response === 0) shell.openExternal(releasePageUrl());
  };
  let win = null;
  try {
    return new Promise((resolve) => {
      let done = false; let abort = null; let working = false;
      const alive = () => !!win && !win.isDestroyed() && !win.webContents.isDestroyed();
      const state = (st) => { try { if (alive()) win.webContents.send('update:state', Object.assign({ pct: 0 }, st)); } catch (_) { /* 무시 */ } };
      const finish = () => {
        if (done) return; done = true;
        try { if (abort) abort.abort(); } catch (_) { /* 무시 */ }
        try { ipcMain.removeListener('update:choice', onChoice); } catch (_) { /* 무시 */ }
        try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) { /* 무시 */ }
        resolve();
      };
      const run = async () => {
        if (working) return; working = true;
        const fail = () => { working = false; state({ state: 'error', text: mt('update.fail') }); };
        try {
          const pick = app.isPackaged && process.platform === 'win32' ? pickAsset() : null;
          if (!pick) { shell.openExternal(releasePageUrl()); finish(); return; } // 자동 설치를 할 수 없으면 릴리즈 페이지로
          abort = typeof AbortController === 'function' ? new AbortController() : { abort() {}, signal: undefined };
          state({ state: 'downloading', text: mt('update.dl'), pct: 0 });
          let last = 0;
          const file = await downloadAsset(pick.asset, (got, total) => {
            if (!working) return;
            const now = Date.now(); if (now - last < 120) return; last = now;
            state({ state: 'downloading', text: mt('update.dl'), pct: total ? Math.min(100, Math.floor(got / total * 100)) : 0, mb: (got / 1048576).toFixed(1) + (total ? ' / ' + (total / 1048576).toFixed(1) : '') + ' MB' });
          }, abort.signal);
          if (done || !working) return;
          state({ state: 'installing', text: mt('update.inst'), pct: 100 });
          await launchInstaller(file, pick.kind);
          quitting = true; app.quit();
        } catch (_) { if (!done && working) fail(); }
      };
      const onChoice = (e, c) => {
        if (!win || !e || e.sender !== win.webContents) return;
        if (c === 'update') run();
        else if (c === 'cancel') { working = false; try { if (abort) abort.abort(); } catch (_) { /* 무시 */ } state({ state: 'idle' }); }
        else if (c === 'page') { shell.openExternal(releasePageUrl()); finish(); }
        else finish();
      };
      const parent = mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin : undefined;
      win = new BrowserWindow({
        width: 380, height: 232, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
        center: true, alwaysOnTop: true, backgroundColor: '#140607', parent, modal: !!parent, title: 'YTM Lyrics Player',
        icon: path.join(__dirname, 'assets', 'icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload-update.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      ipcMain.on('update:choice', onChoice);
      win.setMenuBarVisibility(false);
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.on('closed', () => finish());
      win.webContents.on('did-finish-load', () => {
        try {
          win.webContents.send('update:data', { lang: settings.language, title: mt('update.msg'), newLabel: mt('update.new'), curLabel: mt('update.cur'), newVer: nv, curVer: cv, updateLabel: labels[0], closeLabel: labels[1], cancelLabel: mt('update.cancel'), pageLabel: mt('update.page') });
          if (!win.isDestroyed()) win.show();
        } catch (_) { finish(); }
      });
      win.webContents.on('did-fail-load', () => finish());
      win.loadFile(path.join(__dirname, 'renderer', 'update.html'));
    }).catch(() => fallback()); // 창을 만들다 실패하면 기본 안내 창으로
  } catch (_) { return fallback(); }
}
// 새 릴리즈가 있으면 프로그램을 켤 때마다 안내 창을 한 번 띄움 (닫아도 이번 실행에서는 다시 띄우지 않음).
// 로그인이 된 사용자에게만 띄우며, 아직 로그인 전이면 로그인될 때까지 30초마다 다시 확인함 (정보/GitHub 깜박임은 로그인과 상관없이 표시)
let notifyTimer = null;
async function notifyRelease() {
  if (!releaseHint || !latestRelease || notifiedRun || updateBusy || quitting) return;
  if (!(await checkLogin())) {
    if (!notifyTimer) { notifyTimer = setTimeout(() => { notifyTimer = null; notifyRelease(); }, 30000); if (notifyTimer && notifyTimer.unref) notifyTimer.unref(); }
    return;
  }
  if (!releaseHint || notifiedRun || updateBusy || quitting) return; // 로그인 확인 중에 상황이 바뀐 경우
  notifiedRun = true; updateBusy = true;
  try { await askUpdate(latestRelease, app.getVersion()); } catch (_) { /* 무시 */ }
  updateBusy = false;
}
function sendReleaseHint() {
  if (topView && !topView.webContents.isDestroyed()) topView.webContents.send('top:releaseHint', releaseHint);
}
function updateReleaseHint() {
  releaseHint = !!latestRelease && isNewer(latestRelease, app.getVersion());
  sendReleaseHint();
}
async function checkRelease() {
  try {
    if (!net || !net.fetch) return;
    const res = await net.fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'YTM-Lyrics-Player' } });
    if (!res.ok) return;
    const j = await res.json();
    if (j && !j.draft && !j.prerelease && typeof j.tag_name === 'string') {
      latestRelease = j.tag_name;
      latestUrl = typeof j.html_url === 'string' && /^https:\/\/github\.com\/miscellus8\/ymlp\/releases\//.test(j.html_url) ? j.html_url : '';
      latestAssets = Array.isArray(j.assets) ? j.assets.filter((a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string' && ASSET_URL_RE.test(a.browser_download_url))
        .map((a) => ({ name: a.name, url: a.browser_download_url, size: Number(a.size) || 0, digest: typeof a.digest === 'string' ? a.digest : '' })) : [];
    }
    updateReleaseHint();
    notifyRelease();
  } catch (_) { /* 오프라인 등은 무시 */ }
  const nt = setTimeout(checkRelease, 6 * 60 * 60 * 1000); if (nt && nt.unref) nt.unref();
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
      // 현재 시간도 플레이어 기준(현재 곡 안에서의 위치). video.currentTime 은 자동으로 다음 곡으로 넘어갈 때 이전 곡 길이만큼 더해진 값이 될 수 있음
      t: (() => { try { const p = document.getElementById('movie_player'); const x = p && p.getCurrentTime ? Number(p.getCurrentTime()) : NaN; if (isFinite(x)) return x; } catch (_) { /* 아래 값 사용 */ } return v ? v.currentTime : 0; })(),
      // 길이: 유튜브 뮤직 플레이어가 알려주는 '현재 곡'의 길이를 우선 사용 (video.duration 은 다음 곡을 미리 이어 붙이면 이전 곡 + 다음 곡 길이로 불어날 수 있음)
      d: (() => {
        try {
          const p = document.getElementById('movie_player');
          const a = p && p.getDuration ? Number(p.getDuration()) : 0;
          if (isFinite(a) && a > 0) return a;
          const pb = document.querySelector('ytmusic-player-bar #progress-bar');
          const b = pb ? Number(pb.max || pb.getAttribute('aria-valuemax')) : 0;
          if (isFinite(b) && b > 0) return b;
        } catch (_) { /* 아래 값 사용 */ }
        return v && isFinite(v.duration) ? v.duration : 0;
      })(),
      p: v ? v.paused : true,
      ad: !!document.querySelector('.ad-showing'),
      // 검색창에 글자를 입력 중인가 (검색어 제안/검색 결과가 열려 있는 동안 앰비언트 배경을 잠시 끄기 위함)
      srch: (() => { try { const b = document.querySelector('ytmusic-search-box'); return !!(b && b.matches(':focus-within')); } catch (_) { return false; } })(),
      art: (() => { const a = md && md.artwork; return a && a.length ? (a[a.length - 1].src || '') : ''; })(),
      like: (() => { const r = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer'); return r ? (r.getAttribute('like-status') || '') : ''; })(),
      shuf: (() => {
        const b = document.querySelector('ytmusic-player-bar .shuffle');
        if (!b) return '';
        const ap = b.getAttribute('aria-pressed');
        if (ap === 'true' || ap === 'false') return ap === 'true' ? 'on' : 'off';
        if (b.hasAttribute('active') || b.classList.contains('active')) return 'on';
        const bar = document.querySelector('ytmusic-player-bar');
        const sa = bar && (bar.getAttribute('shuffle-on_') || bar.getAttribute('shuffle-on'));
        if (sa !== null && sa !== undefined && bar) return sa === 'false' ? 'off' : 'on';
        return '';
      })(),
      vol: (() => { try { const s = document.querySelector('ytmusic-player-bar #volume-slider'); const n = s ? Number(s.value) : NaN; if (isFinite(n)) return Math.round(n); const p = document.getElementById('movie_player'); return p && p.getVolume ? Math.round(p.getVolume()) : null; } catch (_) { return null; } })(),
      muted: (() => { try { const p = document.getElementById('movie_player'); return !!(p && p.isMuted && p.isMuted()); } catch (_) { return false; } })(),
      rep: (() => {
        const bar = document.querySelector('ytmusic-player-bar');
        let m = bar ? (bar.getAttribute('repeat-mode_') || bar.repeatMode || '') : '';
        m = String(m).toUpperCase();
        return m === 'NONE' || m === 'ALL' || m === 'ONE' ? m : '';
      })()
    };
  } catch (err) { return null; }
})()`;

const PLAYPAUSE_SCRIPT = `(() => {
  const b = document.querySelector('ytmusic-player-bar .play-pause-button');
  if (b) { b.click(); return; }
  const v = document.querySelector('video'); if (v) v.paused ? v.play() : v.pause();
})()`;
const clickLike = (kind) => `(() => {
  const r = document.querySelector('ytmusic-player-bar ytmusic-like-button-renderer');
  if (!r) return;
  const b = r.querySelector('#button-shape-${kind} button') || r.querySelector('.${kind} button') || r.querySelector('.${kind}') || r.querySelector('#${kind}-button');
  if (b) b.click();
})()`;
const LIKE_SCRIPT = clickLike('like');
const DISLIKE_SCRIPT = clickLike('dislike');
const SHUFFLE_SCRIPT = `(() => { const b = document.querySelector('ytmusic-player-bar .shuffle'); if (b) b.click(); })()`;
// 볼륨: 메인 화면의 볼륨 막대(#volume-slider)와 같은 눈금으로 맞춤 (플레이어 API 값과 눈금이 달라서 직접 넣으면 어긋남).
// 막대에 값을 넣고 변경 이벤트를 보내 유튜브 뮤직이 직접 적용하게 하고, 적용이 안 됐으면 현재 비율로 플레이어에 직접 넣음
const volumeScript = (n) => `(async () => { const n = Math.max(0, Math.min(100, ${Math.round(Number(n)) || 0}));
  const p = document.getElementById('movie_player');
  const s = document.querySelector('ytmusic-player-bar #volume-slider');
  if (p && n > 0 && p.isMuted && p.isMuted()) p.unMute();
  const before = p && p.getVolume ? p.getVolume() : null; const sv0 = s ? Number(s.value) : null;
  if (s) { s.value = n; for (const ev of ['immediate-value-change', 'value-change', 'change']) { try { s.dispatchEvent(new CustomEvent(ev, { bubbles: true, composed: true })); } catch (_) { /* 무시 */ } } }
  await new Promise((r) => setTimeout(r, 150));
  if (p && p.setVolume && before !== null && p.getVolume() === before && n !== sv0) {
    const ratio = sv0 > 0 && before > 0 ? before / sv0 : 1;
    p.setVolume(Math.max(0, Math.min(100, Math.round(n * ratio))));
  } })()`;
const MUTE_SCRIPT = `(() => { const p = document.getElementById('movie_player'); if (p && p.isMuted) { if (p.isMuted()) p.unMute(); else p.mute(); } })()`;
const REPEAT_SCRIPT = `(() => { const b = document.querySelector('ytmusic-player-bar .repeat'); if (b) b.click(); })()`;
const PAUSE_SCRIPT = `(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause(); })()`;
const NEXT_SCRIPT = `(() => { const b = document.querySelector('ytmusic-player-bar .next-button'); if (b) b.click(); })()`;
const PREV_SCRIPT = `(() => { const b = document.querySelector('ytmusic-player-bar .previous-button'); if (b) b.click(); })()`;

// ---- 로그인/로딩이 멈췄을 때 자동 복구 ----
// 페이지가 오래 로딩 중이거나, 로드에 실패하거나, 화면 프로세스가 죽으면 스스로 다시 불러옵니다.
const LOAD_STALL_MS = 25000;
const LOAD_MAX_TRIES = 6;
function loadTarget(wc, hard) {
  const cur = wc.getURL();
  if (!cur || cur === 'about:blank' || hard) return isGoogleSignIn(cur) ? LOGIN_URL : HOME_URL; // 처음 상태로
  return cur;
}
function reloadPage(wc, hard) {
  if (!wc || wc.isDestroyed()) return;
  const url = loadTarget(wc, hard);
  try { wc.stop(); } catch (_) { /* 무시 */ }
  Promise.resolve(wc.loadURL(url, { userAgent: isGoogleSignIn(url) ? FIREFOX_UA : UA })).catch(() => { /* 실패는 did-fail-load에서 처리 */ });
}
function setupLoadGuard(wc) {
  let since = 0;
  let tries = 0;
  const recover = () => {
    if (wc.isDestroyed()) return;
    tries++;
    if (tries > LOAD_MAX_TRIES) return; // 계속 안 되면 포기(수동 새로고침 사용)
    since = Date.now();
    reloadPage(wc, tries >= 2); // 첫 시도는 같은 주소, 이후는 처음 화면(유튜브 뮤직/로그인)으로
  };
  wc.on('did-start-loading', () => { since = Date.now(); });
  wc.on('did-stop-loading', () => { since = 0; tries = 0; });
  wc.on('did-fail-load', (_e, code, _desc, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3: 사용자가 이동해서 취소된 로딩
    setTimeout(recover, 2000);
  });
  wc.on('render-process-gone', () => setTimeout(recover, 500));
  const guardTimer = setInterval(() => {
    if (wc.isDestroyed()) { clearInterval(guardTimer); return; } // 화면이 닫히면 감시도 멈춤
    if (since && Date.now() - since > LOAD_STALL_MS) recover();
  }, 3000);
}

// ---- 브라우저로 로그인 (구글이 앱 안 로그인을 막을 때) ----
// 사용자의 Chrome/Edge를 임시 프로필로 띄워 거기서 직접 로그인하게 하고, 로그인이 끝나면 구글/유튜브 쿠키만 이 앱으로 옮깁니다.
// 아이디/비밀번호는 이 프로그램이 보거나 저장하지 않습니다(브라우저 창에서 사용자가 직접 입력).
let loginBusy = false;
function findBrowserExe() {
  const e = process.env;
  const list = [
    e.ProgramFiles && path.join(e.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    e['ProgramFiles(x86)'] && path.join(e['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    e['ProgramFiles(x86)'] && path.join(e['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    e.ProgramFiles && path.join(e.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ].filter(Boolean);
  return list.find((f) => { try { return fs.existsSync(f); } catch (_) { return false; } }) || null;
}

// 브라우저의 원격 제어 주소로 명령 하나를 보내고 결과를 받음 (WebSocket은 숨은 화면에서 실행)
async function cdpCall(helper, wsUrl, method) {
  const code = `new Promise((resolve, reject) => {
    const ws = new WebSocket(${JSON.stringify(wsUrl)});
    const t = setTimeout(() => { try { ws.close(); } catch (_) {} reject(new Error('timeout')); }, 6000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: ${JSON.stringify(method)} }));
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id === 1) { clearTimeout(t); try { ws.close(); } catch (_) {} resolve(m.result || {}); } };
    ws.onerror = () => { clearTimeout(t); reject(new Error('ws')); };
  })`;
  return helper.webContents.executeJavaScript(code);
}

const sameSiteMap = { None: 'no_restriction', Lax: 'lax', Strict: 'strict' };
function isGoogleCookie(c) {
  const d = String(c.domain || '').replace(/^\./, '').toLowerCase();
  return /(^|\.)(google\.com|youtube\.com)$/.test(d);
}
async function importCookies(ses, cookies) {
  let n = 0;
  for (const c of cookies) {
    if (!isGoogleCookie(c)) continue;
    const host = String(c.domain).replace(/^\./, '');
    const details = {
      url: (c.secure ? 'https://' : 'http://') + host + (c.path || '/'),
      name: c.name,
      value: c.value,
      path: c.path || '/',
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
      sameSite: sameSiteMap[c.sameSite] || 'unspecified',
    };
    if (String(c.domain).startsWith('.')) details.domain = c.domain; // 호스트 전용 쿠키는 domain을 주지 않음
    if (c.expires && c.expires > 0) details.expirationDate = c.expires; // 세션 쿠키는 만료 없음
    try { await ses.cookies.set(details); n++; } catch (_) { /* 일부 쿠키는 거부될 수 있음 */ }
  }
  try { await ses.cookies.flushStore(); } catch (_) { /* 무시 */ }
  return n;
}
const isAuthCookie = (c) => c.name === 'SAPISID' || c.name === '__Secure-3PAPISID';
const hasLoginCookie = (cookies) => cookies.some((c) => isGoogleCookie(c) && isAuthCookie(c));
// 유튜브 쪽 로그인 쿠키까지 생겼는지 (로그인 후 music.youtube.com으로 이동하면서 만들어짐)
const hasYoutubeAuth = (cookies) => cookies.some((c) => /(^|\.)youtube\.com$/i.test(String(c.domain || '').replace(/^\./, '')) && isAuthCookie(c));

// ---- 플레이어 스타일 안내 창 ----
// 업데이트 창과 같은 모양의 확인 창. buttons[0] 이 강조(기본) 버튼. 누른 버튼 번호를 돌려주며, 창을 닫거나 Esc 면 마지막 버튼(취소/닫기) 번호.
// 전용 창을 만들지 못하면 기본 대화상자로 대신함
function askStyled(o) {
  const buttons = o.buttons;
  const last = buttons.length - 1;
  const parent = () => (mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin : undefined);
  const fallback = async () => {
    const r = await dialog.showMessageBox(parent(), { type: o.warn ? 'warning' : 'info', title: 'YTM Lyrics Player', buttons, defaultId: 0, cancelId: last, noLink: true,
      message: o.title, detail: [o.detail, o.note].filter(Boolean).join('\n') });
    return r && Number.isInteger(r.response) ? r.response : last;
  };
  let win = null;
  try {
    return new Promise((resolve) => {
      let done = false; let shown = false;
      const finish = (i) => {
        if (done) return; done = true;
        try { ipcMain.removeListener('dlg:choice', onChoice); ipcMain.removeListener('dlg:size', onSize); } catch (_) { /* 무시 */ }
        try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) { /* 무시 */ }
        resolve(i);
      };
      const showNow = () => { if (shown || done || !win || win.isDestroyed()) return; shown = true; try { win.center(); win.show(); } catch (_) { /* 무시 */ } };
      const onChoice = (e, i) => { if (win && e && e.sender === win.webContents) finish(Number.isInteger(i) && i >= 0 && i <= last ? i : last); };
      const onSize = (e, h) => {
        if (!win || !e || e.sender !== win.webContents || win.isDestroyed()) return;
        const hh = Math.max(150, Math.min(520, Number(h) || 0));
        try { win.setContentSize(400, hh); } catch (_) { /* 무시 */ }
        showNow();
      };
      win = new BrowserWindow({
        width: 400, height: 260, useContentSize: true, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
        center: true, alwaysOnTop: true, backgroundColor: '#140607', parent: parent(), modal: !!parent(), title: 'YTM Lyrics Player',
        icon: path.join(__dirname, 'assets', 'icon.png'),
        webPreferences: { preload: path.join(__dirname, 'preload-dialog.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
      });
      ipcMain.on('dlg:choice', onChoice); ipcMain.on('dlg:size', onSize);
      win.setMenuBarVisibility(false);
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      win.on('closed', () => finish(last));
      win.webContents.on('did-finish-load', () => {
        try {
          win.webContents.send('dlg:data', { lang: settings.language, title: o.title, detail: o.detail || '', note: o.note || '', buttons });
          const t = setTimeout(showNow, 1500); if (t && t.unref) t.unref(); // 크기 정보가 늦어져도 창은 보이게
        } catch (_) { finish(last); }
      });
      win.webContents.on('did-fail-load', () => finish(last));
      win.loadFile(path.join(__dirname, 'renderer', 'dialog.html'));
    }).catch(() => fallback());
  } catch (_) { return fallback(); }
}

async function browserLogin() {
  if (loginBusy) return { ok: false, reason: 'busy' };
  const exe = findBrowserExe();
  if (!exe) {
    askStyled({ title: mt('login.nobrowser'), detail: mt('login.nobrowserDetail'), buttons: mt('login.ok'), warn: true }).catch(() => {});
    return { ok: false, reason: 'nobrowser' };
  }
  {
    const parts = mt('login.detail')(path.basename(exe).replace(/\.exe$/i, '')).split('\n'); // 첫 줄은 안내, 나머지는 작은 글씨 참고
    const r = await askStyled({ title: mt('login.msg'), detail: parts[0], note: parts.slice(1).join('\n'), buttons: mt('login.buttons') });
    if (r === 1) return { ok: false, reason: 'cancel' };
  }
  loginBusy = true;
  const port = 20000 + Math.floor(Math.random() * 20000);
  const dir = path.join(app.getPath('temp'), 'ytml-login-' + Date.now());
  let child = null;
  let helper = null;
  let exited = false;
  try {
    child = spawn(exe, [
      '--remote-debugging-port=' + port, '--remote-allow-origins=*', '--user-data-dir=' + dir,
      '--no-first-run', '--no-default-browser-check', LOGIN_URL,
    ], { stdio: 'ignore' });
    child.on('exit', () => { exited = true; });
    child.on('error', () => { exited = true; });
    helper = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    await helper.loadURL('about:blank');

    const deadline = Date.now() + 10 * 60 * 1000;
    let cookies = null;
    let seenAt = 0;
    while (Date.now() < deadline && !exited) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const v = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
        const res = await cdpCall(helper, v.webSocketDebuggerUrl, 'Storage.getCookies');
        const got = res.cookies || [];
        if (hasLoginCookie(got)) {
          if (!seenAt) seenAt = Date.now();
          // 유튜브 쪽 쿠키까지 생길 때까지 기다리되, 20초가 지나면 있는 것만으로 진행
          if (hasYoutubeAuth(got) || Date.now() - seenAt > 20000) { cookies = got; break; }
        }
      } catch (_) { /* 브라우저가 아직 준비 중 */ }
    }
    if (!cookies) return { ok: false, reason: exited ? 'closed' : 'timeout' };

    const n = await importCookies(session.fromPartition(PARTITION), cookies);
    try { // 브라우저 창 닫기
      const v = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
      await cdpCall(helper, v.webSocketDebuggerUrl, 'Browser.close').catch(() => {});
    } catch (_) { /* 무시 */ }
    if (ytView && !ytView.webContents.isDestroyed()) {
      Promise.resolve(ytView.webContents.loadURL(HOME_URL, { userAgent: UA })).catch(() => {});
    }
    return { ok: true, imported: n };
  } catch (e) {
    return { ok: false, reason: 'error', error: String(e && e.message || e) };
  } finally {
    loginBusy = false;
    try { if (child && !exited) child.kill(); } catch (_) { /* 무시 */ }
    try { if (helper && !helper.isDestroyed()) helper.destroy(); } catch (_) { /* 무시 */ }
    setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* 무시 */ } }, 3000);
  }
}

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
    // 로그인이 풀려도 일부 쿠키(__Secure-3PAPISID 등)는 남을 수 있으므로, 유튜브 로그인에 꼭 필요한 두 가지가 모두 있을 때만 로그인된 것으로 봄
    // (잘못 '안 됨'으로 보더라도 구글 로그인이 살아 있으면 로그인 주소가 바로 유튜브 뮤직으로 돌려보내 주므로 문제없음)
    return cookies.some((c) => c.name === 'LOGIN_INFO') && cookies.some((c) => c.name === 'SAPISID' || c.name === '__Secure-3PAPISID');
  } catch (_) {
    return false;
  }
}

// ---- 로그인이 풀렸을 때 ----
// 유튜브 뮤직 화면이 실제로 로그인된 상태인지 확인하고, 풀려 있으면 로그인 화면으로 보냄.
// 로그인 없이는 안내 페이지(youtube.com/musicpremium)로 넘어가 로그인할 방법이 없어지는 경우가 있음
const isSignedOutPage = (url) => /^https:\/\/(www\.)?youtube\.com\/(musicpremium|premium)\b/.test(url || '');
let signedOut = false;
let loginTries = 0;
async function clearAuthCookies() { // 남은 로그인 쿠키 조각을 지워 처음부터 로그인하게 함
  const ses = session.fromPartition(PARTITION);
  for (const c of await ses.cookies.get({})) {
    if (!/(^|\.)(google\.[a-z.]+|youtube\.com)$/.test(c.domain || '')) continue;
    try { await ses.cookies.remove('https://' + c.domain.replace(/^\./, '') + (c.path || '/'), c.name); } catch (_) { /* 무시 */ }
  }
}
async function checkSignedOut(wc) {
  if (loginBusy || wc.isDestroyed()) return;
  const url = wc.getURL();
  const premium = isSignedOutPage(url);
  if (!premium && !url.startsWith(HOME_URL)) return; // 로그인 화면 등에서는 판단하지 않음
  const state = await wc.executeJavaScript("(() => { try { return window.ytcfg ? window.ytcfg.get('LOGGED_IN') : null; } catch (_) { return null; } })()").catch(() => null);
  const out = state === false || (premium && state !== true && !(await checkLogin())); // 로그인한 채로 프리미엄 안내를 연 경우는 그대로 둠
  signedOut = out;
  if (!out) { loginTries = 0; return; }
  if (loginTries >= 2) return; // 자동으로는 두 번까지. 그 뒤에는 오른쪽 위 [브라우저로 로그인] 버튼을 씀
  if (++loginTries === 2) await clearAuthCookies().catch(() => {});
  if (!wc.isDestroyed()) Promise.resolve(wc.loadURL(LOGIN_URL, { userAgent: FIREFOX_UA })).catch(() => {});
}

// ---- 창 / 화면 구성 ----
function layout() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const [w, h] = mainWin.getContentSize();
  const bodyH = Math.max(0, h - TOP_H);
  ytView.setBounds({ x: 0, y: TOP_H, width: w, height: bodyH }); // 유튜브 뮤직은 최상단 바 아래 전체
  // 최상단 바: 평소엔 얇은 띠, 설정 패널이 열리면 창 전체(투명)를 덮어서 바깥을 누르면 닫히게 함
  topView.setBounds({ x: 0, y: 0, width: w, height: topOpen ? h : TOP_H });
}

function createMainWin(hidden) {
  mainWin = new BrowserWindow({
    show: !hidden, // 미니 창으로 시작할 때는 본창을 보이지 않은 채 만들어 둠
    width: 1360,
    height: 820,
    minWidth: 1000, // PC 화면만 지원: 이보다 작게 줄이면 유튜브 뮤직이 모바일 화면으로 바뀌므로 막음
    minHeight: 620,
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
  mainWin.contentView.addChildView(topView); // 가장 위
  layout();
  mainWin.on('resize', layout);

  const wc = ytView.webContents;
  wc.setUserAgent(UA);
  setupLoginUserAgent(session.fromPartition(PARTITION), wc);

  // 유튜브 뮤직 화면에 가사/설정 스크립트 주입 (페이지가 새로 로드될 때마다)
  const inject = async () => {
    if (!PAGE_SCRIPT) { // 읽기에 실패했다면 다시 시도
      try { PAGE_SCRIPT = fs.readFileSync(path.join(__dirname, 'src', 'page-lyrics.js'), 'utf8'); pageScriptError = null; }
      catch (e) { pageScriptError = String(e && e.message || e); }
    }
    if (!PAGE_SCRIPT) return;
    await execYT('window.__ytlLang = ' + JSON.stringify(settings.language)); // 가사 바 문구 언어
    await execYT('window.__ytlSyncMap = ' + JSON.stringify(syncMap())); // 곡별 싱크 보정 저장값
    await execYT(PAGE_SCRIPT);
    pushToPage();
  };
  wc.on('dom-ready', () => { ambientSig = ''; injectPageFont(); });
  wc.on('dom-ready', inject);
  wc.on('did-finish-load', inject);
  wc.on('did-navigate-in-page', inject);
  wc.on('did-navigate-in-page', () => applyAmbient(false));
  setupLoadGuard(wc);
  const hint = () => {
    if (topView && !topView.webContents.isDestroyed()) topView.webContents.send('top:loginHint', isGoogleSignIn(wc.getURL()) || signedOut);
  };
  const verify = () => { checkSignedOut(wc).then(hint).catch(() => {}); };
  wc.on('did-finish-load', verify);
  wc.on('did-navigate', hint);
  wc.on('did-navigate-in-page', hint);
  wc.on('did-stop-loading', hint);

  // 페이지 스크립트가 보내는 메시지 (설정 변경, 가사 소스 선택)
  wc.on('console-message', (event, level, message) => {
    const m = typeof message === 'string' ? message : event && event.message;
    if (typeof m === 'string' && m.startsWith('__YTL__')) handlePageMessage(m.slice(7));
  });

  attachDebugKey(wc); // Ctrl+Shift+D: 진단 파일 저장

  // 새 창으로 열리는 링크: 유튜브/구글은 같은 화면에서, 그 외는 기본 브라우저로
  wc.setWindowOpenHandler(({ url }) => {
    try {
      const u = new URL(url);
      if (/(^|\.)(youtube\.com|google\.com)$/.test(u.hostname)) wc.loadURL(url);
      else if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(url);
    } catch (_) { /* 무시 */ }
    return { action: 'deny' };
  });

  attachDebugKey(topView.webContents);
  topView.webContents.on('did-finish-load', sendReleaseHint); // 새로고침 뒤에도 깜박임 상태 유지
  topView.webContents.loadFile(path.join(__dirname, 'renderer', 'top.html'));

  // X 버튼: 설정에 따라 바로 종료하거나, 재생을 멈추고 트레이로 이동
  mainWin.on('close', (e) => {
    if (quitting) return;
    if (settings.closeBehavior === 'tray') {
      e.preventDefault();
      execYT(PAUSE_SCRIPT); // 백그라운드로 갈 때는 재생을 자동으로 멈춤
      mainWin.hide();
    } else {
      // 바로 종료 / 미니 창(최소화 때만 미니 창으로, 닫기는 종료)
      quitting = true;
      app.quit();
    }
  });
  // 최소화: '미니 창 활성화'가 켜져 있으면 재생은 그대로 두고 작은 플레이어로 바뀜
  // 본창은 숨기지 않고 작업 표시줄에 최소화된 채로 두며, 작업 표시줄에서 다시 열면 미니 창은 사라짐
  mainWin.on('minimize', () => {
    if (quitting || !settings.miniEnabled) return;
    showMini();
  });
  mainWin.on('restore', onMainRestored);
  // 창이 완전히 닫히면 참조를 비워서, 남아 있는 타이머/트레이 메뉴가 이미 없어진 창에 접근하지 않게 함
  mainWin.on('closed', () => { mainWin = null; });
  // 미니 창이 본창 위치를 따라가도록, 본창의 위치/크기를 기억해 둠(최소화되면 좌표가 이상해지므로 그때는 갱신 안 함)
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize']) mainWin.on(ev, trackGeom);
  trackGeom();
}
let mainGeom = null;
function trackGeom() {
  try {
    if (!mainWin || mainWin.isDestroyed() || mainWin.isMinimized()) return;
    const b = mainWin.getBounds();
    const c = mainWin.getContentBounds ? mainWin.getContentBounds() : b;
    if (b && b.x > -30000) mainGeom = { b, c: c || b, max: !!mainWin.isMaximized() };
  } catch (_) { /* 무시 */ }
}

// 미니 창 → 기존 창: 미니 창의 '기존 창 열기(←)' 버튼이 있는 자리에 기존 창의 최소화 버튼이 오도록 기존 창을 미니 창이 있는 모니터에 엽니다.
// (miniPos 의 계산을 거꾸로 적용. 최대화 상태였다면 미니 창이 있는 모니터에서 최대화)
function mainPlacementFromMini() {
  try {
    if (!miniWin || miniWin.isDestroyed() || !miniWin.isVisible() || !mainGeom || !screen || !screen.getDisplayMatching) return null;
    const mb = miniWin.getBounds();
    const wa = screen.getDisplayMatching(mb).workArea;
    if (mainGeom.max) return { max: true, wa };
    const b = mainGeom.b; const c = mainGeom.c || b;
    const width = Math.min(b.width, wa.width); const height = Math.min(b.height, wa.height);
    const contentRight = mb.x + MIN_BTN_FROM_RIGHT + (MINI_W - BACK_BTN_FROM_RIGHT);
    let x = contentRight - c.width - (c.x - b.x); // 콘텐츠 오른쪽 끝에서 폭을 빼고, 창 테두리만큼 보정한 창 왼쪽 위치
    let y = mb.y - MIN_BTN_FROM_TOP + BACK_BTN_FROM_TOP;
    x = Math.max(wa.x, Math.min(Math.round(x), wa.x + wa.width - width));
    y = Math.max(wa.y, Math.min(Math.round(y), wa.y + wa.height - height));
    return { max: false, wa, bounds: { x, y, width, height } };
  } catch (_) { return null; }
}
// 계산한 위치로 기존 창을 옮김 (최대화였다면 그 모니터에서 최대화)
function applyMainPlacement(place) {
  if (!place || !mainWin || mainWin.isDestroyed()) return;
  try {
    if (place.max) {
      if (mainWin.isMaximized()) mainWin.unmaximize();
      mainWin.setBounds({ x: place.wa.x + 40, y: place.wa.y + 40, width: Math.max(1000, place.wa.width - 80), height: Math.max(620, place.wa.height - 80) }); // 미니 창이 있는 모니터로 옮긴 뒤 최대화
      mainWin.maximize();
    } else {
      if (mainWin.isMaximized()) mainWin.unmaximize();
      mainWin.setBounds(place.bounds);
    }
    trackGeom();
  } catch (_) { /* 위치 이동에 실패해도 창은 열림 */ }
}
// 작업 표시줄 아이콘 등으로 직접 복원할 때도(showMain 을 거치지 않음) 같은 위치 규칙을 적용
function onMainRestored() {
  const place = mainPlacementFromMini(); // 숨기기 전에 미니 창 위치를 읽어 둠
  hideMini();
  applyMainPlacement(place);
}
function showMain() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const place = mainPlacementFromMini(); // 숨기기 전에 미니 창 위치를 읽어 둠
  hideMini();
  if (mainWin.isMinimized()) mainWin.restore();
  applyMainPlacement(place);
  mainWin.show();
  mainWin.focus();
}

// ---- 미니 플레이어 (설정의 종료시 '미니 창') ----
const MINI_W = 420;
const miniH = () => (settings.miniLyrics ? 222 : 170); // 가사 두 줄을 켜면 그만큼 높아짐
// Ctrl+Shift+D: 진단 파일 저장. 유튜브 화면·설정 바·미니 창·메인 창 어디에서 눌러도 동작
function attachDebugKey(wc) {
  if (!wc || !wc.on) return;
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || !input.shift) return;
    if (String(input.key).toLowerCase() === 'd') { event.preventDefault(); dumpDom(); }
  });
}
function createMini() {
  miniWin = new BrowserWindow({
    width: MINI_W, height: miniH(), show: false, frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: !!settings.overlay, hasShadow: true, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload-mini.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  miniWin.setMenuBarVisibility(false);
  attachDebugKey(miniWin.webContents);
  miniWin.loadFile(path.join(__dirname, 'renderer', 'mini.html'));
  miniWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  miniWin.on('closed', () => { miniWin = null; });
  // 배율(DPI)이 다른 모니터로 옮기면 투명 창의 크기/클릭 영역이 어긋나 버튼이 안 눌리는 경우가 있어, 옮긴 뒤 크기를 원래대로 다시 맞춤
  miniWin.on('moved', () => { // 크기를 바로잡고, 옮긴 자리를 기억(마지막 종료 위치)
    fixMiniBounds();
    clearTimeout(miniPosTimer); miniPosTimer = setTimeout(() => rememberMiniPos(false), 500);
    if (miniPosTimer && miniPosTimer.unref) miniPosTimer.unref();
  });
}
let fixMiniTimer = null;
function fixMiniBounds() {
  if (!miniWin || miniWin.isDestroyed()) return;
  const apply = () => {
    if (!miniWin || miniWin.isDestroyed()) return;
    const b = miniWin.getBounds();
    if (Math.abs(b.width - MINI_W) > 1 || Math.abs(b.height - miniH()) > 1) miniWin.setBounds({ x: b.x, y: b.y, width: MINI_W, height: miniH() });
  };
  apply();
  clearTimeout(fixMiniTimer); fixMiniTimer = setTimeout(apply, 120); // 모니터 전환이 끝난 뒤 한 번 더
}
// 미니 창 위치: 미니 창의 '앱 열기(←)' 버튼이 본창의 최소화 버튼 바로 그 자리에 오도록 맞춤
// (최소화를 누른 자리에서 그대로 다시 눌러 본창을 열 수 있게). 본창이 있는 모니터 안에 들어오도록 보정하고,
// 본창 위치를 모르면 주 모니터 오른쪽 아래.
const MIN_BTN_FROM_RIGHT = 115; // 윈도우 제목 표시줄: 최소화 버튼 중심은 창 오른쪽 끝에서 115px(닫기 23, 최대화 69, 최소화 115)
const MIN_BTN_FROM_TOP = 16; //  제목 표시줄 높이 32px의 가운데
const BACK_BTN_FROM_RIGHT = 28; // mini.html #back 버튼 중심: 오른쪽 끝에서 12+16
const BACK_BTN_FROM_TOP = 20; //  위쪽 끝에서 4+16
function miniPos() {
  const hasScreen = screen && screen.getPrimaryDisplay;
  const pw = hasScreen ? screen.getPrimaryDisplay().workArea : { x: 0, y: 0, width: 1920, height: 1040 };
  if (!mainGeom || !screen || !screen.getDisplayMatching) return { x: pw.x + pw.width - MINI_W - 12, y: pw.y + pw.height - miniH() - 12 };
  const b = mainGeom.b;
  const wa = screen.getDisplayMatching(b).workArea;
  const right = mainGeom.max ? wa.x + wa.width : mainGeom.c.x + mainGeom.c.width;
  const top = mainGeom.max ? wa.y : b.y;
  let x = right - MIN_BTN_FROM_RIGHT - (MINI_W - BACK_BTN_FROM_RIGHT);
  let y = top + MIN_BTN_FROM_TOP - BACK_BTN_FROM_TOP;
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - MINI_W));
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - miniH()));
  return { x, y };
}
function showMini(at) {
  if (!miniWin || miniWin.isDestroyed()) createMini();
  const p = at || miniPos();
  miniWin.setPosition(Math.round(p.x), Math.round(p.y));
  if (miniWin.setAlwaysOnTop) miniWin.setAlwaysOnTop(!!settings.overlay); // 오버레이: 켜면 항상 맨 위, 기본은 다른 창을 올리면 가려짐
  miniWin.show();
  if (lastState) pushMini(lastState);
}
// 기본 창과 미니 창은 둘 중 하나만: 윈도우가 복원 알림을 보내지 않아 둘 다 떠 있게 된 경우에도 미니 창을 닫음
function keepOneWindow() {
  if (mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized()) hideMini();
}
function hideMini() {
  if (miniWin && !miniWin.isDestroyed() && miniWin.isVisible()) miniWin.hide();
}
// 미니 창에 보일 가사: [지금 줄, 다음 줄]. 싱크 가사가 없는 곡이면 null
const MINI_LEAD = 0.15; // 0.25초마다 보내므로 늦어 보이지 않게 조금 앞당김
function miniLyrics(st) {
  const p = st.key === curKey && !st.ad ? currentPayload() : null;
  if (!p || p.loading) return ['', '']; // 불러오는 중이거나 광고
  if (!p.synced || !p.synced.length) return null;
  const vid = vidOf(curKey);
  const sync = syncStore[curKey] || (vid.length >= 5 && Object.entries(syncStore).filter(([k]) => vidOf(k) === vid).map(([, v]) => v)[0]);
  const t = (st.t || 0) - (sync ? sync.o : 0) + MINI_LEAD;
  let i = -1;
  while (i + 1 < p.synced.length && p.synced[i + 1].t <= t) i++;
  const text = (l) => String((l && l.text) || '').trim();
  return [text(p.synced[i]) || '♪', text(p.synced.slice(i + 1).find(text))];
}
function pushMini(st) {
  if (!miniWin || miniWin.isDestroyed() || !miniWin.isVisible()) return;
  miniWin.webContents.send('mini:state', {
    title: st.title || '', artist: st.artist || '', t: st.t || 0, d: st.d || 0, p: !!st.p, art: st.art || '', like: st.like || '',
    lang: settings.language, shuf: st.shuf || '', rep: st.rep || '', vol: typeof st.vol === 'number' ? st.vol : null, muted: !!st.muted, lyr: settings.miniLyrics, lines: settings.miniLyrics ? miniLyrics(st) : null, pal: st.art ? paletteCache.get(st.art) || null : null,
  });
}

// 앨범 아트에서 대표 색 2개 뽑기 (주소별로 한 번만, 실패해도 기본 색으로 표시)
const paletteCache = new Map();
const paletteBusy = new Set();
async function ensurePalette(url) {
  if (!url || paletteCache.has(url) || paletteBusy.has(url) || !net || !net.fetch) return;
  paletteBusy.add(url);
  try {
    const res = await net.fetch(url);
    if (!res.ok) throw new Error('http ' + res.status);
    const img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()));
    if (img.isEmpty()) throw new Error('empty');
    const small = img.resize({ width: 32, height: 32 });
    const pal = paletteFromBGRA(small.toBitmap(), 32, 32);
    if (pal) {
      if (paletteCache.size > 50) paletteCache.delete(paletteCache.keys().next().value);
      paletteCache.set(url, pal);
      if (lastState && lastState.art === url) { pushMini(lastState); applyAmbient(false); }
    }
  } catch (_) { /* 색을 못 뽑으면 화면 쪽 기본 색 사용 */ }
  paletteBusy.delete(url);
}

// 가사 탭 위쪽 버튼용 Pretendard: assets/fonts 에 글꼴 파일이 있으면 페이지가 불러올 때마다 한 번 등록 (없으면 설치된 글꼴/맑은 고딕)
let fontB64 = undefined;
function injectPageFont() {
  try {
    if (fontB64 === undefined) {
      fontB64 = null;
      for (const f of ['Pretendard-Regular.woff2', 'Pretendard-Regular.otf', 'Pretendard-Regular.ttf']) {
        const fp = path.join(__dirname, 'assets', 'fonts', f);
        if (fs.existsSync(fp)) { fontB64 = fs.readFileSync(fp).toString('base64'); break; }
      }
    }
    if (!fontB64) return;
    execYT(`(() => { if (window.__ytlFont) return; window.__ytlFont = 1;
      const b = atob('${fontB64}'); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      new FontFace('Pretendard', u.buffer, { weight: '400' }).load().then((f) => document.fonts.add(f)).catch(() => {}); })()`);
  } catch (_) { /* 글꼴 등록 실패는 무시 */ }
}

// 앰비언트 모드: 유튜브 뮤직 하단 컨트롤바에 앨범 대표 색을 입힘 (설정에서 켜고 끔)
let ambientSig = '';
let watchSince = 0;
const NP_DELAY = 800;
async function applyAmbient(force) {
  if (!ytView || ytView.webContents.isDestroyed()) return;
  const pal = lastState && lastState.art ? paletteCache.get(lastState.art) : null;
  // 지금 재생 화면(/watch)인지: 표지 배경은 이때만 보임. 열리는 애니메이션이 끝난 뒤(NP_DELAY)에 켜고, 닫을 때는 바로 끈다
  // (애니메이션 도중에 화면이 투명하면 홈 화면과 겹쳐 반쯤 잘려 보임)
  let watch = false;
  try { watch = /^\/watch/.test(new URL(ytView.webContents.getURL()).pathname); } catch (_) { /* 주소를 모르면 홈으로 취급 */ }
  if (watch && lastState && lastState.srch) watch = false; // 재생 화면에서 검색할 때: 배경을 투명하게 만들면 검색어 제안/결과가 표지 위에 겹쳐 안 보이므로, 검색하는 동안은 원래 모양으로
  if (!watch) watchSince = 0;
  else if (!watchSince) watchSince = Date.now();
  const np = watch && Date.now() - watchSince >= NP_DELAY;
  if (watch && !np) setTimeout(() => applyAmbient(false), NP_DELAY - (Date.now() - watchSince) + 30);
  if (settings.ambient && !pal) return; // 새 곡의 색이 준비될 때까지 이전 색 유지
  const art = settings.ambient ? lastState.art : '';
  const sig = settings.ambient ? JSON.stringify(pal) + '|' + art + '|' + np : 'off';
  if (!force && sig === ambientSig) return;
  const css = settings.ambient ? ambientCss(pal, art) : '';
  const ok = await execYT(`(() => { const css = ${JSON.stringify(css)}; let s = document.getElementById('__ytl_ambient');
    // 유튜브 뮤직이 원래 쓰는 배경 색 변수 값을 (우리가 덮어쓰기 전에) 한 번 기억해 두었다가, 재생 버튼 안에서는 원래 값으로 되돌림
    // (재생 버튼 글자색이 이 변수를 쓰면 투명해져서 안 보이기 때문)
    if (!window.__ytlOrigVars) { const cs = getComputedStyle(document.documentElement); window.__ytlOrigVars = ['a', 'b', 'c'].map((k) => cs.getPropertyValue('--ytmusic-general-background-' + k).trim() || '#030303'); }
    const css2 = css.replace('__ORIG_A__', window.__ytlOrigVars[0]).replace('__ORIG_B__', window.__ytlOrigVars[1]).replace('__ORIG_C__', window.__ytlOrigVars[2]);
    document.documentElement.toggleAttribute('data-ytl-np', ${np && !!css});
    if (!css) { if (s) s.remove(); return true; }
    if (!s) { s = document.createElement('style'); s.id = '__ytl_ambient'; (document.head || document.documentElement).appendChild(s); }
    s.textContent = css2; return true; })()`);
  if (ok === true) ambientSig = sig;
}

function execYT(code) {
  if (!ytView || ytView.webContents.isDestroyed()) return Promise.resolve(null);
  return ytView.webContents.executeJavaScript(code).catch(() => null);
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

const vidOf = (key) => String(key || '').split('|')[0];

function republish() {
  const p = currentPayload();
  if (!p) return;
  pushToPage();
}

function handlePageMessage(raw) {
  let m;
  try { m = JSON.parse(raw); } catch (_) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.type === 'ready') { // 화면 스크립트가 (다시) 시작됨: 지금 곡 정보를 바로 전달
    pushToPage();
    return;
  }
  if (m.type === 'syncSave') { // 사용자가 가사 탭에서 −/+ 로 맞춘 싱크 보정: 곡별로 저장
    setSyncEntry(m.key, m.offset, m.title, m.artist);
    return;
  }
  if (m.type === 'reset') {
    // 새 곡 재생이 시작됨(자동 넘김 포함): 현재 곡 정보를 비우고 다음 감시 때 처음부터 다시 확정
    // (창 크기를 바꿔 화면이 모바일/데스크톱으로 전환될 때도 영상 요소가 다시 만들어지며 같은 신호가 옵니다)
    if (curKey && curRes && curTrack) lastReset = { key: curKey, track: curTrack, res: curRes, ref: refText, at: Date.now() };
    curKey = null;
    curRes = null;
    refText = null;
    candKey = null;
    candCount = 0;
  } else if (m.type === 'ytmText') {
    // 가사 화면에 실제로 보이는 유튜브 뮤직 가사를 받음: 가사 표시(LyricFind)와 싱크 가사 일치 검증에 사용
    if (m.key === curKey && curTrack && typeof m.text === 'string' && m.text.length >= 10 && !refText) {
      refText = m.text.slice(0, 20000);
      if (curRes) republish();
      fetchLyrics(curKey, trackD > 0 ? trackD : lastD, curTrack, 0, ++attempt); // 기준이 생겼으니 싱크 가사를 다시 검증
    }
  } else if (m.type === 'refreshLyrics') {
    if (curKey && curTrack) { // 지금 곡의 싱크 가사를 처음부터 다시 불러옴 (화면과 곡 키가 잠깐 어긋나도 현재 곡 기준으로 처리)
      curRes = null;
      sourceOverride = null;
      refText = null;
      cacheDelete(curTrack);
      republish();
      fetchLyrics(curKey, trackD > 0 ? trackD : lastD, curTrack, 0, ++attempt, true);
    }
  } else if (m.type === 'setSource' && typeof m.source === 'string' && m.key === curKey) {
    if (curRes && (curRes.options.some((o) => o.source === m.source) || (m.source === YTM_SOURCE && refText))) {
      sourceOverride = m.source; // 이 곡에서만 적용
      republish();
    }
  }
}

function miniInfo() {
  try {
    if (!miniWin || miniWin.isDestroyed()) return null;
    const b = miniWin.getBounds(); const d = screen.getDisplayMatching(b);
    return { bounds: b, expected: { width: MINI_W, height: miniH() }, visible: miniWin.isVisible(), focused: miniWin.isFocused(), alwaysOnTop: miniWin.isAlwaysOnTop(), scaleFactor: d.scaleFactor, displays: screen.getAllDisplays().map((x) => ({ bounds: x.bounds, scaleFactor: x.scaleFactor })) };
  } catch (e) { return { error: String(e && e.message || e) }; }
}

// 진단 파일이 저장되는 debug 폴더 후보: 프로그램이 설치(또는 실행)된 폴더 → 쓸 수 없으면 바탕화면
function debugDirs() {
  const base = app.isPackaged ? process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe')) : __dirname;
  return [path.join(base, 'debug'), path.join(app.getPath('desktop'), 'debug')];
}
// 정보 → Debug: debug 폴더를 탐색기로 엽니다 (이미 진단 파일이 있는 폴더를 우선, 없으면 만들 수 있는 첫 폴더)
async function openDebugFolder() {
  const dirs = debugDirs();
  let target = dirs.find((d) => { try { return fs.statSync(d).isDirectory(); } catch (_) { return false; } });
  if (!target) {
    for (const d of dirs) { try { fs.mkdirSync(d, { recursive: true }); target = d; break; } catch (_) { /* 다음 후보 */ } }
  }
  if (!target) return false;
  const err = await shell.openPath(target);
  return !err;
}

// 진단: 가사 탭 주변 구조를 파일로 저장 (글자는 앞 몇 자만 남김)
async function dumpDom() {
  let json = await execYT('window.__ytlDump ? window.__ytlDump() : null');
  // 미니 창의 좋아요/셔플/반복 버튼이 안 먹을 때 원인 확인용: 플레이어 바의 해당 요소를 기록
  const bar = await execYT(`(() => { const o = {}; const bar = document.querySelector('ytmusic-player-bar'); if (!bar) return null;
    o.barAttrs = Array.from(bar.attributes).map((a) => a.name + '=' + String(a.value).slice(0, 40));
    for (const k of ['.shuffle', '.repeat', 'ytmusic-like-button-renderer']) { const e = bar.querySelector(k); o[k] = e ? e.outerHTML.replace(/<svg[\\s\\S]*?<\\/svg>/g, '<svg/>').slice(0, 1200) : null; }
    return o; })()`);
  // 재생 목록 호버 때 재생 버튼(흰 원 + 검은 삼각형)이 안 보이는 문제 확인용: 재생 버튼 요소와 계산된 색을 기록
  const playBtn = await execYT(`(() => { const out = []; const css = (e) => { if (!e) return null; const c = getComputedStyle(e); return { color: c.color, fill: c.fill, bg: c.backgroundColor, opacity: c.opacity, vis: c.visibility, disp: c.display, a: c.getPropertyValue('--ytmusic-general-background-a'), b: c.getPropertyValue('--ytmusic-general-background-b'), c: c.getPropertyValue('--ytmusic-general-background-c') }; };
    for (const r of Array.from(document.querySelectorAll('ytmusic-play-button-renderer')).slice(0, 3)) { const ic = r.querySelector('yt-icon'); const sv = r.querySelector('svg'); const pa = r.querySelector('path');
      out.push({ html: r.outerHTML.replace(/<path[^>]*>/g, '<path/>').slice(0, 900), parent: r.parentElement && r.parentElement.tagName, renderer: css(r), btn: css(r.querySelector('#play-button')), icon: css(ic), svg: css(sv), path: css(pa) }); }
    return { np: document.documentElement.hasAttribute('data-ytl-np'), origVars: window.__ytlOrigVars || null, items: out }; })()`);
  // 재생 화면에서 검색할 때 검색어 제안/결과가 안 보이는 문제 확인용: 검색창과 주변 요소의 상태·계산된 배경을 기록
  const search = await execYT(`(() => { try { const b = document.querySelector('ytmusic-search-box'); const lay = document.querySelector('ytmusic-app-layout'); const cs = (e) => { if (!e) return null; const c = getComputedStyle(e); return { bg: c.backgroundColor, bgImg: c.backgroundImage.slice(0, 80), op: c.opacity, vis: c.visibility, disp: c.display, filter: c.filter }; };
    const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className).slice(0, 40) : null; };
    return { url: location.href, np: document.documentElement.hasAttribute('data-ytl-np'), focusWithin: !!(b && b.matches(':focus-within')), boxAttrs: b ? Array.from(b.attributes).map((a) => a.name + '=' + String(a.value).slice(0, 30)) : null, layoutAttrs: lay ? Array.from(lay.attributes).map((a) => a.name + '=' + String(a.value).slice(0, 30)) : null,
      pages: Array.from(document.querySelectorAll('ytmusic-search-page, ytmusic-player-page')).map((e) => ({ tag: e.tagName.toLowerCase(), attrs: Array.from(e.attributes).map((a) => a.name + '=' + String(a.value).slice(0, 30)), css: cs(e), rect: (() => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() })),
      suggest: Array.from(document.querySelectorAll('ytmusic-search-suggestions-section, ytmusic-search-box #suggestion-list, ytmusic-search-box .search-box')).slice(0, 4).map((e) => ({ tag: e.tagName.toLowerCase(), id: e.id, css: cs(e) })),
      points: [[300, 120], [300, 360], [300, 480]].map(([x, y]) => at(x, y)) }; } catch (e) { return { error: String(e.message || e) }; } })()`);
  // 미니 창의 곡 길이/시간이 어긋날 때 원인 확인용: 여러 출처의 시간·길이·볼륨 값을 한꺼번에 기록
  const timing = await execYT(`(() => { try { const p = document.getElementById('movie_player'); const v = document.querySelector('video'); const pb = document.querySelector('ytmusic-player-bar #progress-bar'); const vs = document.querySelector('ytmusic-player-bar #volume-slider'); const md = navigator.mediaSession && navigator.mediaSession.metadata;
    const f = (fn) => { try { return fn(); } catch (e) { return 'ERR ' + e.message; } };
    return { player: p ? { currentTime: f(() => p.getCurrentTime()), duration: f(() => p.getDuration()), volume: f(() => p.getVolume()), muted: f(() => p.isMuted()), state: f(() => p.getPlayerState()), videoId: f(() => (p.getVideoData() || {}).video_id) } : null,
      video: v ? { currentTime: v.currentTime, duration: v.duration, paused: v.paused, readyState: v.readyState } : null,
      progressBar: pb ? { value: pb.value, max: pb.max, ariaMax: pb.getAttribute('aria-valuemax') } : null, volumeSlider: vs ? { value: vs.value, max: vs.max } : null,
      timeInfo: (document.querySelector('ytmusic-player-bar .time-info') || {}).textContent || null, title: md ? md.title : null, url: location.href }; } catch (e) { return { error: String(e.message || e) }; } })()`);
  try { // 메인 쪽 상태(마지막 가사 조회 결과 등)를 함께 기록
    const o = json ? JSON.parse(json) : {};
    o.main = { env: { version: app.getVersion(), packaged: app.isPackaged, electron: process.versions.electron, node: process.versions.node, dirname: __dirname, pageScriptLen: PAGE_SCRIPT.length, pageScriptError },
      curKey, curTrack, trackD, lastD, refLen: refText ? refText.length : 0, hasRes: !!curRes,
      options: curRes ? curRes.options.map((x) => x.source) : null, lastFetch, settings, playerBar: bar, playButtons: playBtn, search, mini: miniInfo(), timing, lastState: lastState ? { title: lastState.title, t: lastState.t, d: lastState.d, p: lastState.p, vol: lastState.vol, muted: lastState.muted, key: lastState.key } : null };
    json = JSON.stringify(o, null, 2);
  } catch (_) { /* 원본 그대로 저장 */ }
  // 프로그램이 설치(또는 실행)된 폴더 안의 debug 폴더에 저장. 쓸 수 없는 폴더면 바탕화면의 debug 폴더에 저장
  // 파일 이름: ytm-dom-debug-yymmddhhmmss.json (PC 시각 기준, 누를 때마다 새 파일로 남김)
  const d = new Date(); const z = (n) => String(n).padStart(2, '0');
  const stamp = String(d.getFullYear()).slice(2) + z(d.getMonth() + 1) + z(d.getDate()) + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
  const dirs = debugDirs();
  for (const dir of dirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'ytm-dom-debug-' + stamp + '.json'), json || '{"error":"page script not installed"}', 'utf8');
      return;
    } catch (_) { /* 다음 위치 시도 */ }
  }
}

// 프로그램 새로고침 (웹 브라우저의 F5 / Ctrl+R 과 같은 동작):
// 유튜브 뮤직 화면, 최상단 바(설정), 미니 창을 모두 다시 불러옵니다. 로그인/설정/캐시는 그대로 둡니다.
async function forceReload() {
  const alive = (v) => v && v.webContents && !v.webContents.isDestroyed();
  curKey = null; curRes = null; refText = null; candKey = null; candCount = 0; pendingFetch = false;
  attempt++; // 진행 중이던 가사 재시도 무효화 (새로 불러온 뒤 현재 곡의 가사를 다시 조회)
  if (alive(ytView)) {
    const wc = ytView.webContents;
    const cur = wc.getURL();
    const stuckOrBlank = !cur || cur === 'about:blank' || wc.isLoading() || /^chrome-error:/.test(cur);
    reloadPage(wc, stuckOrBlank || isGoogleSignIn(cur));
  }
  if (miniWin && !miniWin.isDestroyed()) {
    const mw = miniWin;
    try {
      mw.webContents.once('did-finish-load', () => { if (lastState) pushMini(lastState); });
      mw.webContents.reload();
    } catch (_) { /* 무시 */ }
  }
  // 설정 패널은 이 호출을 처리하는 중이므로 잠시 뒤에 다시 불러옴
  if (alive(topView)) setTimeout(() => { if (alive(topView)) { try { topView.webContents.reload(); } catch (_) { /* 무시 */ } } }, 80);
}

// ---- 현재 곡 감시 → 가사 조회 ----
// 가사를 못 찾았거나 일부 소스가 실패했을 때 다시 시도하는 간격: 처음 1분은 5초마다, 그 뒤로는 30초마다(총 약 11분)
const RETRY_FAST = 12;
const RETRY_MAX = 32;
const retryDelay = (n) => (n < RETRY_FAST ? 5000 : 30000);
let attempt = 0; // 곡이 바뀌거나 강제 새로고침하면 증가해서 이전 재시도를 무효화

// ---- 가사 캐시: 같은 곡은 항상 같은 싱크 가사가 나오도록 받은 결과를 보관 (다음 실행 때도 유지) ----
const CACHE_MAX = 200;
let lyricCache = null;
let cacheSaveTimer = null;
const cacheFile = () => path.join(app.getPath('userData'), 'lyrics-cache.json');
const cacheKeyOf = (t) => (String((t && t.title) || '').toLowerCase().replace(/\s+/g, ' ').trim() + '|' + String((t && t.artist) || '').toLowerCase().replace(/\s+/g, ' ').trim());
function cacheLoad() {
  if (lyricCache) return lyricCache;
  try { lyricCache = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')) || {}; } catch (_) { lyricCache = {}; }
  return lyricCache;
}
function cacheSaveSoon() {
  clearTimeout(cacheSaveTimer);
  cacheSaveTimer = setTimeout(() => {
    try {
      const c = cacheLoad();
      const keys = Object.keys(c);
      if (keys.length > CACHE_MAX) {
        keys.sort((x, y) => (c[x].at || 0) - (c[y].at || 0));
        for (const k of keys.slice(0, keys.length - CACHE_MAX)) delete c[k];
      }
      fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
      fs.writeFileSync(cacheFile(), JSON.stringify(c), 'utf8');
    } catch (_) { /* 저장 실패는 무시 */ }
  }, 2000);
}
function cacheGet(track, dur) {
  const e = cacheLoad()[cacheKeyOf(track)];
  if (!e || !Array.isArray(e.options) || !e.options.length) return null;
  if (dur > 0 && e.dur > 0 && Math.abs(dur - e.dur) > 5) return null; // 길이가 다른 버전(라이브 등)은 다른 곡으로 취급
  return e.options;
}
function cachePut(track, dur, options) {
  if (!options || !options.length) return;
  const c = cacheLoad();
  const k = cacheKeyOf(track);
  const old = c[k] && Array.isArray(c[k].options) && (!(dur > 0 && c[k].dur > 0) || Math.abs(dur - c[k].dur) <= 5) ? c[k].options : [];
  const merged = options.map((o) => ({ source: o.source, synced: o.synced, score: o.score }));
  for (const o of old) if (!merged.some((x) => x.source === o.source)) merged.push(o);
  c[k] = { dur: dur > 0 ? dur : (c[k] && c[k].dur) || 0, at: Date.now(), options: merged };
  cacheSaveSoon();
}
function cacheDelete(track) {
  const c = cacheLoad();
  if (c[cacheKeyOf(track)]) { delete c[cacheKeyOf(track)]; cacheSaveSoon(); }
}

// ---- 우측 최상단 로딩 표시 ----
let inFlight = 0;
let spinSince = 0;
function setSpin(on) {
  if (topView && !topView.webContents.isDestroyed()) topView.webContents.send('top:loading', on);
}
function fetchBegin() { if (inFlight++ === 0) { spinSince = Date.now(); setSpin(true); } }
function fetchEnd() {
  inFlight = Math.max(0, inFlight - 1);
  if (inFlight === 0) setTimeout(() => { if (inFlight === 0) setSpin(false); }, Math.max(0, 700 - (Date.now() - spinSince))); // 너무 짧게 깜빡이지 않도록
}

// 새 결과를 합칩니다. 소스별로 새 것을 우선하고, 일부 소스가 이번에 실패했어도 이전에 받은 것은 유지합니다.
// 다만 유튜브 가사로 검증한 새 결과가 나오면, 검증 없이 받았던 이전 결과는 버립니다(다른 언어/다른 곡 방지).
function mergeRes(oldRes, res, validated) {
  const tag = (o) => ({ ...o, v: !!validated });
  if (!oldRes) return { ...res, options: res.options.map(tag) };
  const options = res.options.map(tag);
  for (const o of oldRes.options) {
    if (options.some((x) => x.source === o.source)) continue;
    if (validated && !o.v) continue;
    options.push(o);
  }
  options.sort((a, b) => b.score - a.score);
  return { options, plain: res.plain || oldRes.plain, plainSource: res.plain ? res.plainSource : oldRes.plainSource, failed: res.failed };
}

async function fetchLyrics(key, duration, track, n = 0, token = attempt, fresh = false) {
  fetchBegin();
  try { await fetchLyricsInner(key, duration, track, n, token, fresh); } finally { fetchEnd(); }
}

async function fetchLyricsInner(key, duration, track, n, token, fresh) {
  // 이미 받아 둔 같은 곡의 가사가 있으면 바로 사용 (항상 같은 결과, 즉시 표시)
  if (n === 0 && !fresh) {
    const hit = cacheGet(track, duration);
    if (hit) {
      curRes = mergeRes(curRes, { options: hit, plain: null, plainSource: null, failed: [] }, true);
      curDur = duration;
      republish();
      if (['LRCLIB', 'Kugou'].every((src) => hit.some((o) => o.source === src))) return; // 두 소스 모두 있으면 끝
    }
  }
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
  }).catch((e) => ({ options: [], plain: null, plainSource: null, failed: ['all'], debug: { error: String(e && e.message || e) } }));
  if (key !== curKey || token !== attempt) return; // 그 사이 다른 곡으로 바뀜
  const hadRef = !!(ytm && ytm.text);
  lastFetch = { at: new Date().toISOString(), key, n, hadRef, debug: res.debug || null, failed: res.failed || [] };
  curRes = mergeRes(curRes, res, hadRef);
  curDur = duration;
  if (hadRef || n >= 2) cachePut(track, duration, res.options); // 검증된 결과(또는 유튜브 가사가 아예 없는 곡의 결과)만 보관
  republish();

  // 가사가 없거나 일부 소스가 실패했으면 몇 초 뒤 다시 시도 (일시적인 네트워크/타이밍 문제 대응). 화면에는 따로 안내하지 않고 조용히 진행
  const missing = !curRes.options.length; // 싱크 가사가 아직 없으면 계속 시도
  const failed = res.failed && res.failed.length;
  if ((missing || failed) && n < RETRY_MAX) {
    setTimeout(() => {
      if (key !== curKey || token !== attempt) return;
      fetchLyrics(key, trackD > 0 ? trackD : duration, track, n + 1, token);
    }, retryDelay(n));
  }
}

async function pollTick() {
  // 페이지가 응답하지 않아도 5초 뒤에는 다시 확인 (한 번 멈추면 곡 감지와 가사가 계속 멈춰 있게 되므로)
  let timer;
  const s = await Promise.race([execYT(TRACK_SCRIPT), new Promise((r) => { timer = setTimeout(() => r(null), 5000); })]);
  clearTimeout(timer);
  countListen(s);
  if (s) { lastState = s; ensurePalette(s.art); pushMini(s); applyAmbient(false); }
  if (!s || !s.key || !s.title) return; // 재생 중인 곡 정보가 아직 없음
  const key = s.key;

  if (key !== curKey) {
    // 곡이 바뀐 것 같음: 곡 정보(제목/가수)가 새 곡 것으로 갱신될 시간을 주기 위해 두 번 연속 같을 때 확정
    if (key !== candKey) {
      candKey = key;
      candCount = 1;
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
      if (lastReset && lastReset.key === key && Date.now() - lastReset.at < 20000) {
        // 같은 곡이 그대로 다시 확정됨(화면 전환 등): 이미 받은 가사를 그대로 복원
        curRes = lastReset.res;
        refText = lastReset.ref;
        pendingFetch = false;
        lastReset = null;
        republish();
      } else {
        lastReset = null;
        pushToPage();
      }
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
}

// 안전장치: 화면이 가사 정보를 놓쳤을 때(처음 열 때, 화면 전환 등) 몇 초 안에 스스로 다시 받도록 주기적으로 전달.
// 이미 같은 내용이면 화면 쪽에서 무시하므로 스크롤/선택 상태가 흐트러지지 않습니다.
function startWatchdog() {
  clearInterval(watchdogTimer);
  watchdogTimer = setInterval(() => {
    if (quitting || !mainWin || mainWin.isDestroyed() || !ytView || ytView.webContents.isDestroyed() || !mainWin.isVisible()) return;
    if (curKey) pushToPage();
  }, 2500);
}

function startPolling() {
  pollTimer = setInterval(async () => {
    keepOneWindow();
    if (polling) return;
    polling = true;
    try { await pollTick(); } finally { polling = false; }
  }, 250);
}

// ---- 트레이 ----
function trayMenu() {
  return Menu.buildFromTemplate([
    { label: mt('tray.open'), click: showMain },
    { type: 'separator' },
    { label: mt('tray.play'), click: () => execYT(PLAYPAUSE_SCRIPT) },
    { label: mt('tray.prev'), click: () => execYT(PREV_SCRIPT) },
    { label: mt('tray.next'), click: () => execYT(NEXT_SCRIPT) },
    { type: 'separator' },
    { label: mt('tray.quit'), click: () => { quitting = true; app.quit(); } },
  ]);
}
function buildTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('YTM Lyrics Player');
  tray.setContextMenu(trayMenu());
  tray.on('click', showMain);
}

// ---- IPC ----
ipcMain.handle('seek', (_e, sec, key) => {
  if (key !== curKey) return null; // 곡이 바뀐 뒤의 낡은 가사로는 이동하지 않음
  return execYT(`(() => { const p = document.getElementById('movie_player'); const s = ${Number(sec) || 0}; if (p && p.seekTo) p.seekTo(s, true); else { const v = document.querySelector('video'); if (v) v.currentTime = s; } })()`);
});
ipcMain.handle('top:get', () => ({ ...settings, langLocked: auxOpen() }));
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
  if (typeof patch.miniEnabled === 'boolean') {
    settings.miniEnabled = patch.miniEnabled;
    saveSettings();
  }
  if (typeof patch.autoStart === 'boolean') {
    settings.autoStart = patch.autoStart;
    saveSettings();
    applyAutoStart();
  }
  if (typeof patch.startMini === 'boolean' && settings.autoStart) { // '미니 창으로 시작'은 자동 실행이 켜져 있을 때만 바꿀 수 있음
    settings.startMini = patch.startMini;
    saveSettings();
  }
  if (typeof patch.miniLyrics === 'boolean') { settings.miniLyrics = patch.miniLyrics; saveSettings(); fixMiniBounds(); if (lastState) pushMini(lastState); }
  if (typeof patch.overlay === 'boolean') {
    settings.overlay = patch.overlay;
    saveSettings();
    if (miniWin && !miniWin.isDestroyed() && miniWin.setAlwaysOnTop) miniWin.setAlwaysOnTop(settings.overlay);
  }
  if (LANG_IDS.includes(patch.language) && patch.language !== settings.language && !auxOpen()) { // 싱크 기록/청취 통계 창이 열려 있으면 언어를 바꾸지 않음
    settings.language = patch.language;
    saveSettings();
    if (tray) { try { tray.setContextMenu(trayMenu()); } catch (_) { /* 무시 */ } }
    execYT('window.__ytlLang = ' + JSON.stringify(settings.language) + '; window.__ytlLangChanged && window.__ytlLangChanged();');
    if (miniWin && !miniWin.isDestroyed()) {
      if (lastState) pushMini(lastState);
      else if (miniWin.isVisible()) miniWin.webContents.send('mini:state', { title: '', artist: '', t: 0, d: 0, p: false, art: '', like: '', lang: settings.language, shuf: '', rep: '', vol: null, muted: false, pal: null, lyr: settings.miniLyrics });
    }
  }
  if (typeof patch.ambient === 'boolean') {
    settings.ambient = patch.ambient;
    saveSettings();
    applyAmbient(true);
  }
  return { ...settings, langLocked: auxOpen() };
});
ipcMain.handle('mini:cmd', (_e, name, arg) => {
  switch (name) {
    case 'prev': return execYT(PREV_SCRIPT);
    case 'next': return execYT(NEXT_SCRIPT);
    case 'playpause': return execYT(PLAYPAUSE_SCRIPT);
    case 'like': return execYT(LIKE_SCRIPT);
    case 'dislike': return execYT(DISLIKE_SCRIPT);
    case 'shuffle': return execYT(SHUFFLE_SCRIPT);
    case 'repeat': return execYT(REPEAT_SCRIPT);
    case 'volume': { const n = Number(arg); return isFinite(n) ? execYT(volumeScript(n)) : null; }
    case 'mute': return execYT(MUTE_SCRIPT);
    case 'restore': showMain(); return null;
    case 'seek': {
      const sec = Number(arg);
      if (!isFinite(sec) || sec < 0) return null;
      return execYT(`(() => { const p = document.getElementById('movie_player'); const s = ${sec}; if (p && p.seekTo) p.seekTo(s, true); else { const v = document.querySelector('video'); if (v) v.currentTime = s; } })()`);
    }
    default: return null;
  }
});
ipcMain.handle('top:version', () => app.getVersion());
ipcMain.handle('top:sync', () => { topOpen = false; layout(); openSyncWindow(); });
function statsData() {
  const k = dayKey(); const days = {};
  for (const [d, v] of Object.entries(listen.days)) days[d] = Math.floor(v);
  const plays = Object.values(listen.plays).sort((a, b) => b.c - a.c || b.at - a.at).slice(0, 3000).map((v) => ({ title: v.t, artist: v.a, c: v.c }));
  return { lang: settings.language, today: k, total: Math.floor(listen.total), days, plays, aliases: readUserAliases() };
}
function openStatsWindow() {
  if (statsWin && !statsWin.isDestroyed()) { try { if (statsWin.isMinimized()) statsWin.restore(); statsWin.show(); statsWin.focus(); } catch (_) { /* 무시 */ } return; }
  statsWin = new BrowserWindow({
    width: 560, height: 790, useContentSize: true, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    center: true, backgroundColor: '#140607', title: 'YTM Lyrics Player', icon: path.join(__dirname, 'assets', 'icon.png'),
    parent: mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? mainWin : undefined,
    webPreferences: { preload: path.join(__dirname, 'preload-stats.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const w = statsWin;
  w.setMenuBarVisibility(false);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.on('closed', () => { if (statsWin === w) statsWin = null; closeTopMenu(); });
  w.on('focus', closeTopMenu);
  closeTopMenu();
  w.webContents.on('did-finish-load', () => { try { w.webContents.send('stats:init', statsData()); placeOnMain(w); w.show(); } catch (_) { /* 무시 */ } });
  w.loadFile(path.join(__dirname, 'renderer', 'stats.html'));
}
ipcMain.handle('stats:get', (e) => (statsWin && !statsWin.isDestroyed() && e.sender === statsWin.webContents ? statsData() : null));
ipcMain.on('stats:close', (e) => { if (statsWin && !statsWin.isDestroyed() && e.sender === statsWin.webContents) statsWin.close(); });
ipcMain.handle('top:stats', () => { topOpen = false; layout(); openStatsWindow(); });
ipcMain.handle('top:listen', () => ({ total: Math.floor(listen.total), today: listen.day === dayKey() ? Math.floor(listen.today) : 0 }));
const GITHUB_URL = 'https://github.com/miscellus8/ymlp';
ipcMain.handle('top:github', () => {
  topOpen = false; layout();
  return shell.openExternal(GITHUB_URL);
});
ipcMain.handle('top:releaseHint', () => releaseHint);
ipcMain.handle('top:debug', () => { topOpen = false; layout(); return openDebugFolder(); });
ipcMain.handle('top:open', (_e, open) => { topOpen = !!open; layout(); });
ipcMain.handle('top:browserLogin', () => { topOpen = false; layout(); return browserLogin(); });
ipcMain.handle('top:reload', () => { topOpen = false; layout(); return forceReload(); });

app.whenReady().then(async () => {
  try {
    PAGE_SCRIPT = fs.readFileSync(path.join(__dirname, 'src', 'page-lyrics.js'), 'utf8');
  } catch (e) { PAGE_SCRIPT = ''; pageScriptError = String(e && e.message || e); }
  loadSettings();
  loadListen();
  loadSync();
  applyAutoStart(); // 설정과 윈도우 시작 프로그램 등록을 맞춤 (설치된 프로그램에서만)
  Menu.setApplicationMenu(null);
  session.fromPartition(PARTITION).setUserAgent(UA);
  const miniStart = wantsMiniStart();
  createMainWin(miniStart);
  buildTray();
  startWatchdog();
  startPolling();
  setTimeout(checkRelease, 5000); // 시작 5초 뒤 한 번, 이후 6시간마다 새 릴리즈 확인

  // 로그인이 안 되어 있으면 처음부터 구글 로그인 화면을 보여주고, 로그인 후 유튜브 뮤직으로 돌아옵니다.
  const loggedIn = await checkLogin();
  if (miniStart) { // 윈도우 시작으로 실행 + 미니 창으로 시작: 로그인이 되어 있으면 마지막 위치에 미니 창만 띄움 (로그인이 필요하면 본창을 보여 줌)
    if (loggedIn) showMini(savedMiniPos());
    else showMain();
  }
  const url = loggedIn ? HOME_URL : LOGIN_URL;
  ytView.webContents.loadURL(url, { userAgent: isGoogleSignIn(url) ? FIREFOX_UA : UA });
});

app.on('before-quit', () => {
  quitting = true;
  rememberMiniPos(false); // 마지막 종료 위치 기억
  flushSync();
  clearInterval(pollTimer);
  clearInterval(watchdogTimer);
  saveListen();
});
app.on('window-all-closed', () => { if (quitting) app.quit(); });
