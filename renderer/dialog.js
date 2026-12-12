'use strict';
// 플레이어 스타일 안내 창: 제목/내용/버튼은 main 에서 받아 채우고, 누른 버튼 번호를 main 에 알림.
// buttons[0] 은 강조(기본) 버튼이며 오른쪽 끝에, 나머지는 그 왼쪽에 놓임. 내용 높이를 main 에 알려 창 크기를 맞춤.
const $ = (id) => document.getElementById(id);
function choose(i) { try { window.dlgApi.choose(i); } catch (_) { /* 무시 */ } }
let count = 0;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') choose(count - 1);
  else if (e.key === 'Enter' && document.activeElement && document.activeElement.tagName !== 'BUTTON') choose(0);
});
window.dlgApi.onData((d) => {
  if (!d) return;
  document.documentElement.lang = d.lang === 'en' ? 'en' : 'ko';
  $('title').textContent = d.title || '';
  $('body').textContent = d.detail || '';
  $('note').textContent = d.note || '';
  const btns = Array.isArray(d.buttons) ? d.buttons.slice(0, 4) : [];
  count = btns.length;
  const box = $('btns'); box.textContent = '';
  for (let i = btns.length - 1; i >= 0; i--) { // 화면에는 뒤쪽 버튼이 왼쪽, 첫 버튼이 오른쪽
    const b = document.createElement('button'); b.type = 'button'; b.textContent = String(btns[i]);
    if (i === 0) b.className = 'primary';
    b.addEventListener('click', () => choose(i));
    box.appendChild(b);
  }
  const first = box.querySelector('.primary'); if (first) first.focus();
  const report = () => { try { window.dlgApi.size($('card').offsetHeight); } catch (_) { /* 무시 */ } };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => requestAnimationFrame(report)); else requestAnimationFrame(report);
});
