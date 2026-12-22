'use strict';
// 청취 통계: 최근 7일/30일 세로 막대 그래프, 이번 달/누적/오늘, 곡 통계
const $ = (id) => document.getElementById(id);
const TXT = {
  ko: { title: '청취 통계', m30: '최근 30일', total: '누적', today: '오늘', chart: '일별 청취 시간', d7: '7일', d30: '30일', wk: '주별', mo: '월별', cw: '주별 청취 시간', cm: '월별 청취 시간', top: '곡 통계', less: '1분 미만', tsearch: '검색', times: '회', none: '아직 기록이 없습니다.', nomatch: '검색 결과가 없습니다.', close: '닫기',
    note: '재생 횟수는 곡 길이의 일정 이상을 들어야 합니다. 재생 위치를 옮겨 건너 뛴 구간은 포함하지 않습니다.', h: '시간', m: '분', s: '초', day: (d) => String(d.getDate()), min: '분' },
  en: { title: 'Listening stats', m30: 'Last 30 days', total: 'Total', today: 'Today', chart: 'Daily listening time', d7: '7 days', d30: '30 days', wk: 'Weekly', mo: 'Monthly', cw: 'Weekly listening time', cm: 'Monthly listening time', top: 'Song stats', less: '<1m', tsearch: 'Search', times: ' plays', none: 'No records yet.', nomatch: 'No results.', close: 'Close',
    note: 'A play counts only after you listen to a certain part of the song. Parts skipped by seeking are not included.', h: 'h', m: 'm', s: 's', day: (d) => String(d.getDate()), min: 'm' },
};
let lang = 'ko'; let data = null; let mode = '7'; // mode: 7 | 30 | w(주별) | m(월별)
const L = () => TXT[lang] || TXT.ko;
const pad = (n) => String(n).padStart(2, '0');
const dkey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
function fmt(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; const o = [];
  if (h) o.push(h + L().h); if (h || m) o.push(m + L().m); if (!h) o.push(s + L().s);
  return o.join(' ');
}
function fmtShort(sec) { // 그래프용: 'n시간 n분' (1시간 미만은 'n분')
  sec = Math.floor(sec || 0); if (sec <= 0) return '';
  const mins = Math.round(sec / 60); if (mins < 1) return L().less;
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? (m ? h + L().h + ' ' + m + L().m : h + L().h) : m + L().m;
}
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const WD = { ko: ['일', '월', '화', '수', '목', '금', '토'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 그래프에 그릴 막대 목록: { s: 초, label, sub, cur(지금 기간) }
function buildBars(today, tk) {
  const sumDays = (from, n) => { let t = 0; for (let i = 0; i < n; i++) t += data.days[dkey(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i))] || 0; return t; };
  const bars = [];
  if (mode === '7' || mode === '30') {
    const n = mode === '7' ? 7 : 30;
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i); const key = dkey(d);
      const b = { s: data.days[key] || 0, cur: key === tk, label: '', sub: '' };
      if (n === 7) { b.label = WD[lang][d.getDay()]; b.sub = (d.getMonth() + 1) + '/' + d.getDate(); }
      else if ((n - 1 - i) % 5 === 0 || key === tk) b.label = L().day(d);
      bars.push(b);
    }
  } else if (mode === 'w') { // 최근 12주 (월요일 시작)
    const ws = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
    for (let i = 11; i >= 0; i--) { const st = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() - 7 * i); bars.push({ s: sumDays(st, 7), cur: i === 0, label: (st.getMonth() + 1) + '/' + st.getDate(), sub: '' }); }
  } else if (mode === 'm') { // 최근 12개월
    for (let i = 11; i >= 0; i--) {
      const st = new Date(today.getFullYear(), today.getMonth() - i, 1); const n = new Date(st.getFullYear(), st.getMonth() + 1, 0).getDate();
      bars.push({ s: sumDays(st, n), cur: i === 0, label: lang === 'ko' ? (st.getMonth() + 1) + '월' : MON_EN[st.getMonth()], sub: (st.getMonth() === 0 || i === 11) ? String(st.getFullYear()) : '' });
    }
  }
  return bars;
}
function render() {
  if (!data) return;
  document.documentElement.lang = lang;
  $('title').textContent = L().title; $('close').textContent = L().close; $('note').textContent = L().note;
  $('cn').textContent = { 7: L().chart, 30: L().chart, w: L().cw, m: L().cm }[mode];
  const sb = $('seg').children; [L().d7, L().d30, L().wk, L().mo].forEach((t, i) => { sb[i].textContent = t; sb[i].classList.toggle('on', sb[i].dataset.n === mode); });
  $('tn').textContent = L().top;
  const today = new Date(); const tk = dkey(today);
  let month = 0; for (let i = 0; i < 30; i++) month += data.days[dkey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i))] || 0; // 오늘 포함 최근 30일
  const sum = $('sum'); sum.textContent = '';
  for (const [k, v] of [[L().total, data.total], [L().m30, month], [L().today, data.days[tk] || 0]]) { const t = el('div', 'tile'); t.append(el('div', 'k', k), el('div', 'v', fmt(v))); sum.append(t); }
  const bars = buildBars(today, tk);
  const max = Math.max(60, ...bars.map((x) => x.s));
  const hover = bars.length > 7; // 막대가 많으면 마우스를 올렸을 때만 시간 표시, 7일은 막대 위에 항상 표시
  const chart = $('chart'); chart.textContent = ''; chart.classList.toggle('many', hover); const axis = $('axis'); axis.textContent = '';
  bars.forEach((x) => {
    const col = el('div', 'col' + (x.cur ? ' today' : ''));
    col.append(el('div', 'val', fmtShort(x.s) || (hover ? '0' + L().min : '')));
    const bar = el('div', 'bar'); bar.style.height = Math.max(2, Math.round((x.s / max) * 108)) + 'px'; if (hover) col.firstChild.style.bottom = (parseInt(bar.style.height, 10) + 3) + 'px'; col.append(bar); chart.append(col);
    const lab = el('span', x.cur ? 'today' : '');
    if (mode === '30' && x.label) lab.append(el('b', null, x.label)); else lab.textContent = x.label; // 30일은 5일마다만 라벨을 가운데 정렬로 표시
    if (x.sub) lab.append(el('small', null, x.sub));
    axis.append(lab);
  });
  $('tsearch').placeholder = L().tsearch;
  const tr = $('tracks'); const keepTop = tr.scrollTop; tr.textContent = ''; // 5초 갱신 때 스크롤 위치 유지
  const qq = window.YM.query($('tsearch').value);
  const all = (data.plays || []).filter((x) => x.c > 0); // 재생 횟수가 많은 순으로 받음
  const list = qq ? all.filter((x) => window.YM.titleHit(x.title, qq) || window.YM.artistHit(x.artist, qq)) : all; // 검색: 곡명·가수명
  if (!list.length) { const e = el('div', null, qq ? L().nomatch : L().none); e.id = 'empty'; tr.append(e); }
  list.forEach((x, i) => {
    const r = el('div', 'trk'); const nm = el('div', 'nm', x.title || '-'); if (x.artist) nm.append(el('small', null, x.artist));
    r.append(el('div', 'no', String(i + 1)), nm, el('div', 'tm', x.c + L().times)); tr.append(r);
  });
  const qs = $('tsearch').value; if (qs !== lastQ) { lastQ = qs; tr.scrollTop = 0; } else tr.scrollTop = keepTop; // 검색어가 바뀌면 맨 위로
}
let lastQ = null;
window.statsApi.onInit((d) => { if (!d) return; data = d; if (Array.isArray(d.aliases)) window.YM.setExtra(d.aliases); lang = d.lang === 'en' ? 'en' : 'ko'; render(); });
for (const b of $('seg').children) b.addEventListener('click', () => { mode = b.dataset.n; render(); });
$('tsearch').addEventListener('input', render);
$('close').addEventListener('click', () => window.statsApi.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.statsApi.close(); });
setInterval(async () => { try { const d = await window.statsApi.get(); if (d) { data = d; if (Array.isArray(d.aliases)) window.YM.setExtra(d.aliases); lang = d.lang === 'en' ? 'en' : 'ko'; render(); } } catch (_) { /* 무시 */ } }, 5000); // 열려 있는 동안 5초마다 갱신
