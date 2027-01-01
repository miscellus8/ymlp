'use strict';
const $ = (id) => document.getElementById(id);

const PLAY = 'M8 5v14l11-7z';
const PAUSE = 'M6 19h4V5H6v14zm8-14v14h4V5h-4z';
const THUMB_OUT = 'M9 21h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2zM9 9l4.34-4.34L12 10h9v2l-3 7H9V9zM1 9h4v12H1z';
const THUMB_FILL = 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z';

const fmt = (s) => {
  s = Math.max(0, Math.floor(Number(s) || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

const REPEAT = 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z';
const REPEAT_ONE = 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z';

// ---- 색 계산: 대표 색을 글자가 잘 보이게 어둡게(배경), 막대/버튼용으로 선명하게(강조) 조정 ----
function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, s, l];
}
const hsl = (h, s, l) => 'hsl(' + Math.round(h) + ' ' + Math.round(s * 100) + '% ' + Math.round(l * 100) + '%)';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function colors(pal) {
  if (!pal || !pal.c1 || !pal.c2) return null;
  const [h1, s1, l1] = toHsl(...pal.c1);
  const [h2, s2, l2] = toHsl(...pal.c2);
  const acc = [h2, clamp(s2, 0, 0.9), clamp(l2, 0.45, 0.62)];
  return {
    bg: hsl(h1, clamp(s1, 0, 0.7), clamp(l1 * 0.55, 0.13, 0.27)),
    acc: hsl(acc[0], acc[1], acc[2]),
    accl: hsl(acc[0], acc[1], clamp(acc[2] + 0.18, 0.6, 0.8)),
  };
}
let lastPal = '';
function applyColors(pal) {
  const key = pal ? JSON.stringify(pal) : '';
  if (key === lastPal) return;
  lastPal = key;
  const c = colors(pal);
  const st = $('card').style;
  if (c) { st.setProperty('--bg', c.bg); st.setProperty('--acc', c.acc); st.setProperty('--accl', c.accl); }
  else { st.removeProperty('--bg'); st.removeProperty('--acc'); st.removeProperty('--accl'); } // 기본 붉은 색
}

let dur = 0;
let lastArt = '';
// 유튜브 뮤직 화면에서 셔플/반복 상태를 못 읽을 때를 대비한 임시 상태(누를 때마다 바뀜)
let localShuf = false;
let localRep = 'NONE';

function render(s) {
  if (!s) return;
  applyLang(s.lang);
  $('title').textContent = s.title || tr('mini.none');
  $('artist').textContent = s.artist || '';
  if (s.art !== lastArt) {
    lastArt = s.art || '';
    if (lastArt) { $('art').setAttribute('src', lastArt); $('bgart').setAttribute('src', lastArt); }
    else { $('art').removeAttribute('src'); $('bgart').removeAttribute('src'); }
  }
  applyColors(lastArt ? s.pal : null);
  dur = Number(s.d) || 0;
  $('cur').textContent = fmt(s.t);
  $('dur').textContent = fmt(s.d);
  $('fill').style.width = (dur > 0 ? Math.min(100, Math.max(0, (Number(s.t) / dur) * 100)) : 0) + '%';
  $('lyr').classList.toggle('show', !!s.lyr);
  if (s.lyr) {
    const [cur, next] = s.lines || [s.title ? '' : ' ', s.title ? tr('mini.noLyrics') : ''];
    if ($('lyrCur').textContent !== cur) $('lyrCur').textContent = cur;
    if ($('lyrNext').textContent !== next) $('lyrNext').textContent = next;
  }
  $('playPath').setAttribute('d', s.p ? PLAY : PAUSE); // 정지 중이면 재생 아이콘, 재생 중이면 일시정지 아이콘
  $('like').classList.toggle('on', s.like === 'LIKE');
  $('dislike').classList.toggle('on', s.like === 'DISLIKE');
  $('likePath').setAttribute('d', s.like === 'LIKE' ? THUMB_FILL : THUMB_OUT);
  $('dislikePath').setAttribute('d', s.like === 'DISLIKE' ? THUMB_FILL : THUMB_OUT);
  if (s.shuf === 'on' || s.shuf === 'off') localShuf = s.shuf === 'on';
  if (s.rep === 'NONE' || s.rep === 'ALL' || s.rep === 'ONE') localRep = s.rep;
  $('shuffle').classList.toggle('on', localShuf);
  $('repeat').classList.toggle('on', localRep !== 'NONE');
  $('repeatPath').setAttribute('d', localRep === 'ONE' ? REPEAT_ONE : REPEAT);
  $('repeatDot').setAttribute('display', localRep === 'ALL' ? 'inline' : 'none'); // 전체 반복: 가운데 동그라미
  if (!volDrag) {
    if (typeof s.vol === 'number') localVol = Math.min(100, Math.max(0, s.vol));
    localMuted = !!s.muted;
    renderVol();
  }
  $('shuffle').title = localShuf ? tr('mini.shuffleOn') : tr('mini.shuffle');
  $('repeat').title = localRep === 'ONE' ? tr('mini.repeatOne') : localRep === 'ALL' ? tr('mini.repeatAll') : tr('mini.repeat');
}

const VOL_UP = 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z';
const VOL_DOWN = 'M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z';
const VOL_OFF = 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z';
let localVol = 100, localMuted = false, volDrag = false, volSentAt = 0, volTimer = null;
function renderVol() {
  const off = localMuted || localVol === 0;
  $('volPath').setAttribute('d', off ? VOL_OFF : localVol < 50 ? VOL_DOWN : VOL_UP);
  $('volume').classList.toggle('on', off);
  const v = off ? 0 : localVol;
  $('volfill').style.height = v + '%';
  $('volknob').style.bottom = v + '%';
}
function sendVol(final) { // 드래그 중에는 너무 자주 보내지 않도록 60ms 간격으로 나눠 보냄
  const now = Date.now();
  clearTimeout(volTimer);
  if (final || now - volSentAt >= 60) { volSentAt = now; window.miniApi.cmd('volume', localVol); }
  else volTimer = setTimeout(() => { volSentAt = Date.now(); window.miniApi.cmd('volume', localVol); }, 60);
}
function setVolFromY(clientY, final) {
  const r = $('voltrack').getBoundingClientRect();
  if (!(r.height > 0)) return;
  localVol = Math.round(Math.min(1, Math.max(0, (r.bottom - clientY) / r.height)) * 100);
  localMuted = false;
  renderVol(); sendVol(final);
}

const tr = (k) => window.I18N.t(k);
// 언어에 따라 바뀌는 버튼 설명 글자(툴팁). 볼륨 버튼은 설명 글자를 달지 않음
const STATIC_TITLES = { back: 'mini.back', like: 'mini.like', dislike: 'mini.dislike', prev: 'mini.prev', play: 'mini.play', next: 'mini.next' };
let curLang = '';
function applyLang(l) {
  if (!l || l === curLang) return;
  curLang = l; window.I18N.set(l);
  for (const id of Object.keys(STATIC_TITLES)) $(id).title = tr(STATIC_TITLES[id]);
  document.documentElement.lang = l;
}
applyLang('ko');

const send = (name, arg) => window.miniApi.cmd(name, arg);
$('prev').addEventListener('click', () => send('prev'));
$('next').addEventListener('click', () => send('next'));
$('play').addEventListener('click', () => send('playpause'));
$('like').addEventListener('click', () => send('like'));
$('dislike').addEventListener('click', () => send('dislike'));
$('shuffle').addEventListener('click', () => {
  localShuf = !localShuf; // 다음 상태 갱신 때 실제 값으로 맞춰짐
  $('shuffle').classList.toggle('on', localShuf);
  send('shuffle');
});
$('repeat').addEventListener('click', () => {
  localRep = localRep === 'NONE' ? 'ALL' : localRep === 'ALL' ? 'ONE' : 'NONE';
  $('repeat').classList.toggle('on', localRep !== 'NONE');
  $('repeatPath').setAttribute('d', localRep === 'ONE' ? REPEAT_ONE : REPEAT);
  $('repeatDot').setAttribute('display', localRep === 'ALL' ? 'inline' : 'none');
  send('repeat');
});
$('back').addEventListener('click', () => send('restore'));
$('volume').addEventListener('click', () => { localMuted = !localMuted; renderVol(); send('mute'); });
$('voltrack').addEventListener('mousedown', (e) => {
  e.preventDefault(); volDrag = true; $('volwrap').classList.add('drag'); setVolFromY(e.clientY, false);
  const mv = (ev) => setVolFromY(ev.clientY, false);
  const up = (ev) => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); setVolFromY(ev.clientY, true); volDrag = false; $('volwrap').classList.remove('drag'); };
  document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
});
$('volwrap').addEventListener('wheel', (e) => { // 휠: 위로 +5, 아래로 -5
  e.preventDefault();
  localVol = Math.min(100, Math.max(0, localVol + (e.deltaY < 0 ? 5 : -5))); localMuted = false;
  renderVol(); sendVol(false);
}, { passive: false });
$('bar').addEventListener('click', (e) => {
  if (!(dur > 0)) return;
  const r = $('bar').getBoundingClientRect();
  if (!(r.width > 0)) return;
  send('seek', Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * dur);
});

// 스페이스바: 재생/일시정지. 버튼이 포커스를 가지면 스페이스바가 그 버튼을 누르게 되므로, 버튼은 포커스를 갖지 않게 함
for (const b of document.querySelectorAll('button')) { b.tabIndex = -1; b.addEventListener('mousedown', (e) => e.preventDefault()); }
for (const ev of ['keydown', 'keyup']) {
  document.addEventListener(ev, (e) => {
    if (e.code !== 'Space') return;
    e.preventDefault();
    if (ev === 'keydown' && !e.repeat) send('playpause');
  }, true);
}

window.miniApi.onState(render);
