'use strict';
// 청취 통계: 최근 7일/30일 세로 막대 그래프, 이번 달/누적/오늘, 많이 들은 곡
const $ = (id) => document.getElementById(id);
const TXT = {
  ko: { title: '청취 통계', m30: '최근 30일', total: '누적', today: '오늘', chart: '일별 청취 시간', d7: '7일', d30: '30일', top: '많이 들은 곡', tsearch: '곡명 또는 가수명 검색', times: '회', none: '아직 기록이 없습니다.', nomatch: '검색 결과가 없습니다.', close: '닫기',
    note: '재생 횟수는 곡 길이의 일정 이상을 들어야 합니다. 재생 위치를 옮겨 건너 뛴 구간은 포함하지 않습니다.', h: '시간', m: '분', s: '초', day: (d) => String(d.getDate()), min: '분' },
  en: { title: 'Listening stats', m30: 'Last 30 days', total: 'Total', today: 'Today', chart: 'Daily listening time', d7: '7 days', d30: '30 days', top: 'Most played', tsearch: 'Search song or artist', times: ' plays', none: 'No records yet.', nomatch: 'No results.', close: 'Close',
    note: 'A play counts only after you listen to a certain part of the song. Parts skipped by seeking are not included.', h: 'h', m: 'm', s: 's', day: (d) => String(d.getDate()), min: 'm' },
};
let lang = 'ko'; let data = null; let range = 7;
const L = () => TXT[lang] || TXT.ko;
const pad = (n) => String(n).padStart(2, '0');
const dkey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
function fmt(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; const o = [];
  if (h) o.push(h + L().h); if (h || m) o.push(m + L().m); if (!h) o.push(s + L().s);
  return o.join(' ');
}
function fmtShort(sec) { sec = Math.floor(sec || 0); if (sec <= 0) return ''; if (sec >= 3600) return (Math.round(sec / 360) / 10) + L().h; return Math.max(1, Math.round(sec / 60)) + L().min; }
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
function render() {
  if (!data) return;
  document.documentElement.lang = lang;
  $('title').textContent = L().title; $('close').textContent = L().close; $('cn').textContent = L().chart; $('tn').textContent = L().top; $('note').textContent = L().note;
  const sb = $('seg').children; sb[0].textContent = L().d7; sb[1].textContent = L().d30; for (const b of sb) b.classList.toggle('on', Number(b.dataset.n) === range);
  const today = new Date(); const tk = dkey(today);
  let month = 0; for (let i = 0; i < 30; i++) month += data.days[dkey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i))] || 0; // 오늘 포함 최근 30일
  const sum = $('sum'); sum.textContent = '';
  for (const [k, v] of [[L().total, data.total], [L().m30, month], [L().today, data.days[tk] || 0]]) { const t = el('div', 'tile'); t.append(el('div', 'k', k), el('div', 'v', fmt(v))); sum.append(t); }
  const days = []; for (let i = range - 1; i >= 0; i--) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); days.push({ d, key: dkey(d), s: data.days[dkey(d)] || 0 }); }
  const max = Math.max(60, ...days.map((x) => x.s));
  const chart = $('chart'); chart.textContent = ''; chart.classList.toggle('many', range > 7); const axis = $('axis'); axis.textContent = '';
  days.forEach((x, i) => {
    const col = el('div', 'col' + (x.key === tk ? ' today' : '')); // 7일: 막대 위에 항상 표시, 30일: 마우스를 올렸을 때만 표시
    col.append(el('div', 'val', fmtShort(x.s) || (range > 7 ? '0' + L().min : '')));
    const bar = el('div', 'bar'); bar.style.height = Math.max(2, Math.round((x.s / max) * 108)) + 'px'; if (range > 7) col.firstChild.style.bottom = (parseInt(bar.style.height, 10) + 3) + 'px'; col.append(bar); chart.append(col); // 30일 말풍선은 막대 바로 위
    const lab = el('span', x.key === tk ? 'today' : '', range <= 7 ? ['일', '월', '화', '수', '목', '금', '토'][x.d.getDay()] + (lang === 'ko' ? '' : '') : (i % 5 === 0 || x.key === tk ? L().day(x.d) : ''));
    if (lang === 'en' && range <= 7) lab.textContent = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][x.d.getDay()];
    if (range <= 7) lab.append(el('small', null, (x.d.getMonth() + 1) + '/' + x.d.getDate())); // 요일 아래에 월/날짜
    if (range > 7 && lab.textContent) { const t = lab.textContent; lab.textContent = ''; lab.append(el('b', null, t)); }
    axis.append(lab);
  });
  $('tsearch').placeholder = L().tsearch;
  const tr = $('tracks'); tr.textContent = '';
  const qq = window.YM.query($('tsearch').value);
  const all = data.plays || [];
  const list = qq ? all.filter((x) => window.YM.titleHit(x.title, qq) || window.YM.artistHit(x.artist, qq)) : all.slice(0, 3); // 검색어가 없으면 많이 들은 3곡, 있으면 검색 결과 전체
  if (!list.length) { const e = el('div', null, qq ? L().nomatch : L().none); e.id = 'empty'; tr.append(e); }
  list.forEach((x, i) => {
    const r = el('div', 'trk'); const nm = el('div', 'nm', x.title || '-'); if (x.artist) nm.append(el('small', null, x.artist));
    r.append(el('div', 'no', String(i + 1)), nm, el('div', 'tm', x.c + L().times)); tr.append(r);
  });
}
window.statsApi.onInit((d) => { if (!d) return; data = d; if (Array.isArray(d.aliases)) window.YM.setExtra(d.aliases); lang = d.lang === 'en' ? 'en' : 'ko'; render(); });
for (const b of $('seg').children) b.addEventListener('click', () => { range = Number(b.dataset.n) === 30 ? 30 : 7; render(); });
$('tsearch').addEventListener('input', render);
$('close').addEventListener('click', () => window.statsApi.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.statsApi.close(); });
setInterval(async () => { try { const d = await window.statsApi.get(); if (d) { data = d; if (Array.isArray(d.aliases)) window.YM.setExtra(d.aliases); lang = d.lang === 'en' ? 'en' : 'ko'; render(); } } catch (_) { /* 무시 */ } }, 5000); // 열려 있는 동안 5초마다 갱신
