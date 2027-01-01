'use strict';
const $ = (id) => document.getElementById(id);

const tr = (k) => window.I18N.t(k);
// 설정 하위 메뉴 정의 (문구는 선택한 언어로 만들어짐). 언어 이름은 항상 각 언어 그대로 표시
function buildSubmenus() {
  const onOff = [{ id: true, label: tr('on') }, { id: false, label: tr('off') }];
  return {
    close: {
      label: tr('close.label'),
      key: 'closeBehavior',
      opts: [
        { check: 'autoStart', label: tr('start.auto') }, // 윈도우가 시작되면 자동으로 실행
        { check: 'startMini', label: tr('start.mini'), needs: 'autoStart' }, // 자동 실행이 켜져 있을 때만 바꿀 수 있음
        { sep: true },
        { id: 'quit', label: tr('close.quit') },
        { id: 'tray', label: tr('close.tray') },
        { sep: true },
        { check: 'miniEnabled', label: tr('close.mini') }, // 위 두 항목과 별개로 켜고 끔 (최소화하면 미니 창)
      ],
    },
    language: {
      label: tr('language.label'),
      key: 'language',
      opts: [
        { id: 'ko', label: '한국어' },
        { id: 'en', label: 'English' },
      ],
    },
    ambient: { label: tr('ambient.label'), key: 'ambient', opts: onOff },
    overlay: { label: tr('overlay.label'), desc: tr('overlay.desc'), key: 'overlay', opts: onOff },
    time: { label: tr('time.label'), desc: tr('time.desc'), opts: [{ time: 'total', label: tr('time.total') }, { time: 'today', label: tr('time.today') }, { sep: true }, { action: 'stats', label: tr('time.more') }] },
    lyrics: {
      label: tr('lyrics.label'),
      key: 'preferredSource',
      opts: [
        { id: 'auto', label: tr('lyrics.auto') },
        { id: 'LRCLIB', label: 'LRCLIB' },
        { id: 'Kugou', label: 'Kugou' },
        { id: 'LyricFind', label: 'LyricFind' },
        { sep: true },
        { check: 'miniLyrics', label: tr('mini.lyrics') },
      ],
    },
  };
}
let SUBMENUS = buildSubmenus();
// 언어가 바뀌면 상단 버튼/하위 메뉴 문구를 다시 만듦
function applyLang() {
  window.I18N.set(settings.language);
  SUBMENUS = buildSubmenus();
  $('menuBtn').textContent = tr('menu.settings');
  $('infoBtn').textContent = tr('menu.info');
  $('loginBtn').textContent = tr('login.btn');
  $('loginBtn').title = tr('login.title');
  $('spin').title = tr('spin.title');
}

let listenData = { total: 0, today: 0 }; // 청취 시간(초)
let listenTimer = null;
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const out = [];
  if (h) out.push(h + tr('time.h'));
  if (h || m) out.push(m + tr('time.m'));
  out.push(s + tr('time.s'));
  return out.join(' ');
}
async function refreshListen() {
  try { listenData = (await window.topApi.listen()) || listenData; } catch (_) { /* 무시 */ }
  for (const e of document.querySelectorAll('[data-listen]')) e.textContent = fmtTime(listenData[e.dataset.listen]);
}
function setListenTimer(on) {
  if (listenTimer) { clearInterval(listenTimer); listenTimer = null; }
  if (on) listenTimer = setInterval(refreshListen, 1000);
}

let settings = { preferredSource: 'auto', closeBehavior: 'quit', language: 'ko' };
let open = null; // null | 'settings' | 'info'
let openSub = null;
let version = '';
let hasNew = false; // GitHub 에 새 릴리즈가 올라와 있고 아직 확인하지 않음

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function subContent(def) {
  const frag = document.createDocumentFragment();
  if (def.desc) frag.append(el('div', 'desc', def.desc));
  for (const o of def.opts) {
    if (o.sep) { frag.append(el('hr')); continue; }
    if (o.time) { // 청취 시간: 선택하는 항목이 아니라 값만 보여 줌 (열려 있는 동안 1초마다 갱신)
      const row = el('div', 'item info');
      const tv = el('span', 'tv', fmtTime(listenData[o.time]));
      tv.dataset.listen = o.time;
      row.append(el('span', 'grow', o.label), tv);
      frag.append(row);
      continue;
    }
    if (o.action) { // 눌러서 창을 여는 항목 (예: 청취 통계 '자세히')
      const row = el('div', 'item'); row.append(el('div', 'txt grow', o.label));
      row.addEventListener('click', async (e) => { e.stopPropagation(); await setOpen(null); window.topApi.stats(); });
      frag.append(row); continue;
    }
    if (o.check) {
      const off = !!o.needs && !settings[o.needs]; // 선행 옵션이 꺼져 있으면 흐리게 표시하고 누를 수 없음
      const row = el('div', 'item' + (settings[o.check] ? ' sel' : '') + (off ? ' dis' : '')); // 다른 항목과 같은 모양(켜지면 채워진 네모)
      row.append(el('span', 'radio'), el('div', 'txt', o.label));
      row.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (off) return;
        settings = await window.topApi.set({ [o.check]: !settings[o.check] });
        render();
      });
      frag.append(row);
      continue;
    }
    const lockLang = def.key === 'language' && !!settings.langLocked; // 싱크 기록/청취 통계 창이 열려 있으면 언어 변경 불가
    const row = el('div', 'item' + (!!settings[def.key] === o.id || settings[def.key] === o.id ? ' sel' : '') + (lockLang ? ' dis' : ''));
    const txt = el('div', 'txt');
    txt.append(document.createTextNode(o.label));
    if (o.sub) txt.append(el('div', 'sub', o.sub));
    row.append(el('span', 'radio'), txt);
    row.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (lockLang) return;
      settings = await window.topApi.set({ [def.key]: o.id });
      if (def.key === 'language') applyLang();
      render();
    });
    frag.append(row);
  }
  return frag;
}

// 오른쪽에 하위 메뉴를 펼칠 공간이 충분한지 (좁은 창에서는 항목 아래로 펼침)
function canFlyout(menuRect) {
  return window.innerWidth - menuRect.right - 12 >= 230;
}

function render() {
  const menu = $('menu');
  const sub = $('subpop');
  menu.textContent = '';
  sub.hidden = true;
  sub.textContent = '';
  const mr = (open === 'info' ? $('infoBtn') : $('menuBtn')).getBoundingClientRect();
  menu.style.top = '38px';
  menu.style.left = Math.max(8, Math.min(Math.round(mr.left), window.innerWidth - 8 - 140)) + 'px';
  menu.hidden = false;
  if (open === 'info') { // 정보: 선택 항목 없이 버전만 표시
    menu.style.width = 'auto';
    menu.append(el('div', 'item info', tr('ver') + ' ' + version));
    const gh = el('div', 'item ghlink' + (hasNew ? ' new' : ''), 'GitHub');
    gh.title = 'https://github.com/miscellus8/ymlp';
    gh.addEventListener('click', async (e) => { e.stopPropagation(); await setOpen(null); window.topApi.github(); });
    menu.append(gh);
    const dbg = el('div', 'item ghlink', 'Debug');
    dbg.title = tr('debug.title');
    dbg.addEventListener('click', async (e) => { e.stopPropagation(); await setOpen(null); window.topApi.debug(); });
    menu.append(dbg);
    return;
  }
  menu.style.width = Math.min(220, window.innerWidth - 16) + 'px';
  const menuRect = menu.getBoundingClientRect();
  const fly = canFlyout(menuRect);

  const items = {};
  for (const id of ['close', 'language', 'lyrics', 'ambient', 'overlay', 'time']) {
    const def = SUBMENUS[id];
    const it = el('div', 'item' + (openSub === id ? ' on' : '') + (!fly ? ' acc' : ''));
    it.append(el('span', 'grow', def.label), el('span', 'arrow'));
    it.addEventListener('click', (e) => { e.stopPropagation(); openSub = openSub === id ? null : id; render(); });
    if (fly) it.addEventListener('mouseenter', () => { if (openSub !== id) { openSub = id; render(); } });
    menu.append(it);
    items[id] = it;
    if (!fly && openSub === id) {
      const box = el('div', 'accbox');
      box.append(subContent(def));
      menu.append(box);
    }
  }
  const sy = el('div', 'item'); // 곡마다 저장된 싱크 기록 목록
  sy.append(el('span', 'grow', tr('sync.menu')));
  sy.title = tr('sync.title');
  sy.addEventListener('click', async (e) => { e.stopPropagation(); await setOpen(null); window.topApi.sync(); });
  if (fly) sy.addEventListener('mouseenter', () => { if (openSub) { openSub = null; render(); } });
  menu.append(sy);
  menu.append(el('hr'));
  const rl = el('div', 'item');
  rl.append(el('span', 'grow', tr('reload')));
  rl.addEventListener('click', async (e) => { e.stopPropagation(); await setOpen(null); window.topApi.reload(); });
  if (fly) rl.addEventListener('mouseenter', () => { if (openSub) { openSub = null; render(); } });
  menu.append(rl);

  if (fly && openSub) {
    const r = items[openSub].getBoundingClientRect();
    sub.textContent = '';
    sub.append(subContent(SUBMENUS[openSub]));
    const w = Math.min(300, window.innerWidth - menuRect.right - 12);
    sub.style.width = w + 'px';
    sub.style.left = Math.round(menuRect.right + 4) + 'px';
    sub.style.top = Math.max(38, Math.round(r.top - 6)) + 'px';
    sub.hidden = false;
  }
}

async function setOpen(v) {
  open = v;
  $('menuBtn').classList.toggle('on', v === 'settings');
  $('infoBtn').classList.toggle('on', v === 'info');
  if (v) {
    settings = await window.topApi.get();
    applyLang();
    if (!version) version = await window.topApi.version();
    await refreshListen();
    setListenTimer(v === 'settings');
    openSub = null;
    await window.topApi.open(true);
    $('backdrop').hidden = false;
    render();
  } else {
    setListenTimer(false);
    $('backdrop').hidden = true;
    $('menu').hidden = true;
    $('subpop').hidden = true;
    await window.topApi.open(false);
  }
}

$('menuBtn').addEventListener('click', () => setOpen(open === 'settings' ? null : 'settings'));
$('infoBtn').addEventListener('click', () => setOpen(open === 'info' ? null : 'info'));
$('backdrop').addEventListener('click', () => setOpen(null));
$('subpop').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) setOpen(null); });
window.addEventListener('resize', () => { if (open) render(); });

// 우측 최상단 로딩 표시: 싱크 가사를 불러오는 동안(자동 재시도 포함) 돌아갑니다.
if (window.topApi.onCloseMenu) window.topApi.onCloseMenu(() => { if (open) setOpen(null); }); // 다른 창(싱크 기록/청취 통계)이 열리거나 닫히면 메뉴도 닫음
if (window.topApi.onLoading) window.topApi.onLoading((on) => { $('spin').hidden = !on; });

// 로그인 화면일 때만 보이는 "브라우저로 로그인" 버튼 (구글이 앱 안 로그인을 막는 경우 대비)
$('loginBtn').addEventListener('click', () => window.topApi.browserLogin());
function setNew(on) { hasNew = !!on; $('infoBtn').classList.toggle('new', hasNew); if (open === 'info') render(); }
if (window.topApi.onReleaseHint) window.topApi.onReleaseHint(setNew);
if (window.topApi.releaseHint) window.topApi.releaseHint().then(setNew).catch(() => {});
if (window.topApi.onLoginHint) window.topApi.onLoginHint((on) => { $('loginBtn').hidden = !on; });

// 시작할 때 저장된 언어로 상단 버튼 문구를 맞춤
window.topApi.get().then((s) => { if (s) { settings = s; applyLang(); } }).catch(() => {});
