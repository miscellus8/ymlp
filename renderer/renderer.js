'use strict';
const $ = (id) => document.getElementById(id);

const state = {
  lines: null, // [{t, text}] 싱크 가사
  lineEls: [],
  activeLine: -1,
  offset: 0, // 초. +이면 가사가 늦게 나옴
  lastT: 0,
  hasTrack: false,
  key: null, // 현재 가사가 속한 곡 구분 값
  userScrollAt: 0,
};

function setMessage(msg) {
  const box = $('lyrics');
  box.textContent = '';
  const p = document.createElement('p');
  p.className = 'empty';
  p.textContent = msg;
  box.appendChild(p);
  state.lines = null;
  state.lineEls = [];
  state.activeLine = -1;
}

function clearAll() {
  // 곡이 바뀌는 순간 이전 곡 가사를 즉시 치움 (낡은 가사로 이동하는 것도 방지)
  state.key = null;
  $('lyricsSource').textContent = '';
  setMessage('가사를 불러오는 중…');
}

function onTrack(track) {
  state.hasTrack = true;
  state.key = null;
  state.offset = 0; // 다음 곡이면 싱크 보정을 0.0s로
  $('offVal').textContent = '0.0s';
  $('trackTitle').textContent = track.title || '재생 중인 곡 없음';
  $('trackArtist').textContent = track.artist || '';
  $('lyricsSource').textContent = '';
  setMessage('가사를 불러오는 중…');
}

function onLyrics(res) {
  if (res && res.loading) { setMessage('가사를 불러오는 중…'); state.key = res.key || null; return; }
  const box = $('lyrics');
  state.key = res && res.key ? res.key : null;
  const key = state.key;
  box.textContent = '';
  state.lines = null;
  state.lineEls = [];
  state.activeLine = -1;

  if (res && res.synced && res.synced.length) {
    state.lines = res.synced;
    $('lyricsSource').textContent = '출처: ' + res.source + (res.sources && res.sources.length > 1 ? ' (' + res.sources.join(' / ') + ')' : '');
    res.synced.forEach((ln, i) => {
      const p = document.createElement('p');
      p.className = 'synced';
      p.textContent = ln.text || '♪';
      p.addEventListener('click', () => { if (state.key === key) window.api.seek(Math.max(0, ln.t + state.offset), key); });
      box.appendChild(p);
      state.lineEls[i] = p;
    });
    updateLine(state.lastT, true);
  } else if (res && res.plain) {
    $('lyricsSource').textContent = '출처: ' + res.source;
    res.plain.split(/\r?\n/).forEach((line) => {
      const p = document.createElement('p');
      p.className = 'plain';
      p.textContent = line || ' ';
      box.appendChild(p);
    });
  } else {
    $('lyricsSource').textContent = '';
    setMessage('이 곡의 가사를 찾지 못했습니다.');
  }
}

// 이진 탐색으로 현재 시간에 해당하는 줄을 찾습니다.
function findLine(t) {
  const L = state.lines;
  let lo = 0, hi = L.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (L[mid].t <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

function updateLine(t, force) {
  if (!state.lines) return;
  const idx = findLine(t - state.offset);
  if (idx === state.activeLine && !force) return;
  state.activeLine = idx;
  state.lineEls.forEach((el, i) => {
    el.classList.toggle('active', i === idx);
    el.classList.toggle('past', i < idx);
  });
  const el = state.lineEls[idx];
  // 사용자가 직접 스크롤한 직후 1.5초간은 자동 스크롤하지 않음
  if (el && Date.now() - state.userScrollAt > 1500) {
    const box = $('lyrics');
    box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }
}

function setOffset(v) {
  state.offset = Math.round(v * 10) / 10;
  $('offVal').textContent = (state.offset > 0 ? '+' : '') + state.offset.toFixed(1) + 's';
  state.userScrollAt = 0;
  updateLine(state.lastT, true);
}

$('offMinus').addEventListener('click', () => setOffset(state.offset - 0.5));
$('offPlus').addEventListener('click', () => setOffset(state.offset + 0.5));
$('closeBtn').addEventListener('click', () => window.api.close());
$('lyrics').addEventListener('wheel', () => { state.userScrollAt = Date.now(); }, { passive: true });

window.api.on('lyrics:track', onTrack);
window.api.on('lyrics:data', onLyrics);
window.api.on('lyrics:clear', clearAll);
window.api.on('lyrics:time', (s) => {
  state.lastT = s.t;
  if (!s.ad) updateLine(s.t, false);
});

// 패널이 늦게 열렸거나 다시 로드된 경우, 이미 재생 중인 곡의 상태를 받아옵니다.
window.api.ready().then((st) => {
  if (st && st.track) {
    onTrack(st.track);
    if (st.data) onLyrics(st.data);
  }
});
