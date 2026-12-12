'use strict';
// 업데이트 안내 창: 문구와 버전은 main 에서 받아 채우고, 버튼을 누르면 선택을 main 에 알림.
// [업데이트]를 누르면 같은 창에서 받는 중 → 설치 시작 상태가 main 에서 넘어옴 (idle / downloading / installing / error)
const $ = (id) => document.getElementById(id);
let mode = 'idle'; // idle | downloading | installing | error
function choose(c) { try { window.updApi.choose(c); } catch (_) { /* 무시 */ } }
function show(id, on) { $(id).style.display = on ? (id === 'btns' ? 'flex' : 'inline-block') : 'none'; }
function setMode(m) {
  mode = m;
  document.body.classList.toggle('working', m !== 'idle');
  $('status').classList.toggle('err', m === 'error');
  show('go', m === 'idle');
  show('close', m === 'idle' || m === 'error');
  show('cancel', m === 'downloading');
  show('page', m === 'error');
  show('btns', m !== 'installing');
  const f = m === 'idle' ? $('go') : m === 'error' ? $('page') : m === 'downloading' ? $('cancel') : null;
  if (f) f.focus();
}
$('go').addEventListener('click', () => choose('update'));
$('close').addEventListener('click', () => choose('close'));
$('cancel').addEventListener('click', () => choose('cancel'));
$('page').addEventListener('click', () => choose('page'));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') choose(mode === 'downloading' ? 'cancel' : mode === 'installing' ? '' : 'close');
  else if (e.key === 'Enter' && mode === 'idle' && document.activeElement !== $('close')) choose('update');
});
window.updApi.onData((d) => {
  if (!d) return;
  document.documentElement.lang = d.lang === 'en' ? 'en' : 'ko';
  $('title').textContent = d.title || '';
  $('kNew').textContent = d.newLabel || '';
  $('kCur').textContent = d.curLabel || '';
  $('newv').textContent = d.newVer || '';
  $('curv').textContent = d.curVer || '';
  $('go').textContent = d.updateLabel || '';
  $('close').textContent = d.closeLabel || '';
  if (d.cancelLabel) $('cancel').textContent = d.cancelLabel;
  if (d.pageLabel) $('page').textContent = d.pageLabel;
  setMode('idle');
});
window.updApi.onState((s) => {
  if (!s) return;
  const m = ['idle', 'downloading', 'installing', 'error'].includes(s.state) ? s.state : 'idle';
  if (m !== mode) setMode(m);
  $('stext').textContent = s.text || '';
  const p = Math.max(0, Math.min(100, Number(s.pct) || 0));
  $('fill').style.width = p + '%';
  $('spct').textContent = m === 'downloading' || m === 'installing' ? p + '%' : '';
  $('smb').textContent = s.mb || '';
});
