'use strict';
const $ = (id) => document.getElementById(id);

const SUBMENUS = {
  close: {
    label: '종료',
    key: 'closeBehavior',
    opts: [
      { id: 'quit', label: '바로 종료' },
      { id: 'tray', label: '백그라운드로 이동' },
      { sep: true },
      { check: 'miniEnabled', label: '미니 창 활성화' }, // 위 두 항목과 별개로 켜고 끔 (최소화하면 미니 창)
    ],
  },
  ambient: {
    label: '앰비언트 모드',
    key: 'ambient',
    opts: [
      { id: true, label: '활성화' },
      { id: false, label: '비활성화' },
    ],
  },
  overlay: {
    label: '오버레이',
    desc: '활성화시 항상 미니 창을 프로그램 위에 위치시킵니다.',
    key: 'overlay',
    opts: [
      { id: true, label: '활성화' },
      { id: false, label: '비활성화' },
    ],
  },
  lyrics: {
    label: '가사',
    key: 'preferredSource',
    opts: [
      { id: 'auto', label: '자동 (추천)' },
      { id: 'LRCLIB', label: 'LRCLIB' },
      { id: 'Kugou', label: 'Kugou' },
      { id: 'LyricFind', label: 'LyricFind' },
    ],
  },
};

let settings = { preferredSource: 'auto', closeBehavior: 'quit' };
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
    if (o.check) {
      const row = el('div', 'item' + (settings[o.check] ? ' sel' : '')); // 다른 항목과 같은 모양(켜지면 채워진 네모)
      row.append(el('span', 'radio'), el('div', 'txt', o.label));
      row.addEventListener('click', async (e) => {
        e.stopPropagation();
        settings = await window.topApi.set({ [o.check]: !settings[o.check] });
        render();
      });
      frag.append(row);
      continue;
    }
    const row = el('div', 'item' + (!!settings[def.key] === o.id || settings[def.key] === o.id ? ' sel' : ''));
    const txt = el('div', 'txt');
    txt.append(document.createTextNode(o.label));
    if (o.sub) txt.append(el('div', 'sub', o.sub));
    row.append(el('span', 'radio'), txt);
    row.addEventListener('click', async (e) => {
      e.stopPropagation();
      settings = await window.topApi.set({ [def.key]: o.id });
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
    menu.append(el('div', 'item info', '버전: ' + version));
    const gh = el('div', 'item ghlink' + (hasNew ? ' new' : ''), 'GitHub');
    gh.title = 'https://github.com/miscellus8/ymlp';
    gh.addEventListener('click', async (e) => { e.stopPropagation(); await setOpen(null); window.topApi.github(); });
    menu.append(gh);
    return;
  }
  menu.style.width = Math.min(220, window.innerWidth - 16) + 'px';
  const menuRect = menu.getBoundingClientRect();
  const fly = canFlyout(menuRect);

  const items = {};
  for (const id of ['close', 'lyrics', 'ambient', 'overlay']) {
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
  menu.append(el('hr'));
  const rl = el('div', 'item');
  rl.append(el('span', 'grow', '새로고침'));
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
    if (!version) version = await window.topApi.version();
    openSub = null;
    await window.topApi.open(true);
    $('backdrop').hidden = false;
    render();
  } else {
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
if (window.topApi.onLoading) window.topApi.onLoading((on) => { $('spin').hidden = !on; });

// 로그인 화면일 때만 보이는 "브라우저로 로그인" 버튼 (구글이 앱 안 로그인을 막는 경우 대비)
$('loginBtn').addEventListener('click', () => window.topApi.browserLogin());
function setNew(on) { hasNew = !!on; $('infoBtn').classList.toggle('new', hasNew); if (open === 'info') render(); }
if (window.topApi.onReleaseHint) window.topApi.onReleaseHint(setNew);
if (window.topApi.releaseHint) window.topApi.releaseHint().then(setNew).catch(() => {});
if (window.topApi.onLoginHint) window.topApi.onLoginHint((on) => { $('loginBtn').hidden = !on; });
