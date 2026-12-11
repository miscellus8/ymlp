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
  $('title').textContent = s.title || '재생 중인 곡이 없습니다';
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
  $('shuffle').title = localShuf ? '셔플 재생 (켜짐)' : '셔플 재생';
  $('repeat').title = localRep === 'ONE' ? '한 곡 반복 (켜짐)' : localRep === 'ALL' ? '전체 반복 (켜짐)' : '반복 재생';
}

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
$('bar').addEventListener('click', (e) => {
  if (!(dur > 0)) return;
  const r = $('bar').getBoundingClientRect();
  if (!(r.width > 0)) return;
  send('seek', Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * dur);
});

window.miniApi.onState(render);
