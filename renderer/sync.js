'use strict';
// 싱크 기록: 저장된 곡 목록. 곡명/가수명 검색, 체크한 곡만 골라 삭제, (검색 결과만) 전체 선택
const $ = (id) => document.getElementById(id);
const TXT = {
  ko: { title: '저장된 싱크', sAll: '전체', sTitle: '곡명', sArtist: '가수명', grab: '여기를 잡고 옮기세요', search: '곡명 또는 가수명으로 검색', searchArtist: '가수명으로 검색', searchTitle: '곡명으로 검색', all: '전체 선택', none: '선택 해제', del: '삭제', sure: '정말 삭제', close: '닫기',
    none0: '저장된 싱크가 없습니다.\n가사 탭에서 싱크를 맞추면 곡마다 저장됩니다.', nomatch: '검색 결과가 없습니다.', unknown: '(제목 없음)' },
  en: { title: 'Saved sync', sAll: 'All', sTitle: 'Song', sArtist: 'Artist', grab: 'Drag here to move', search: 'Search by song or artist', searchArtist: 'Search by artist', searchTitle: 'Search by song', all: 'Select all', none: 'Deselect', del: 'Delete', sure: 'Confirm', close: 'Close',
    none0: 'No saved sync yet.\nAdjust the sync in the lyrics tab and it is saved per song.', nomatch: 'No results.', unknown: '(untitled)' },
};
let lang = 'ko';
let items = [];
const selected = new Set(); // 검색어와 상관없이 선택한 곡 (검색어를 지워도 유지)
let armed = false; let armTimer = null;
const L = () => TXT[lang] || TXT.ko;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const fmt = (o) => (o > 0 ? '+' : '') + Number(o).toFixed(1) + 's';
let scope = 'all'; // all | artist | title
const shownItems = () => {
  const qq = window.YM.query($('search').value); if (!qq) return items;
  return items.filter((x) => (scope === 'title' ? window.YM.titleHit(x.title, qq) : scope === 'artist' ? window.YM.artistHit(x.artist, qq) : window.YM.titleHit(x.title, qq) || window.YM.artistHit(x.artist, qq)));
};
const disarm = () => { armed = false; clearTimeout(armTimer); };

function render() {
  for (const k of [...selected]) if (!items.some((x) => x.key === k)) selected.delete(k); // 사라진 곡은 선택에서 뺌
  const shown = shownItems();
  const list = $('list'); list.textContent = '';
  const n = items.length; const m = selected.size;
  $('count').textContent = '';
  const total = document.createElement('span'); total.textContent = lang === 'ko' ? n + '곡' : n + (n === 1 ? ' song' : ' songs');
  $('count').append(total);
  if (m > 0) { const sel = document.createElement('span'); sel.textContent = lang === 'ko' ? ' 중 ' : ' · '; const b = document.createElement('b'); b.textContent = lang === 'ko' ? m + '곡' : m + ' selected'; $('count').append(sel, b); }
  const allOn = shown.length > 0 && shown.every((x) => selected.has(x.key));
  $('all').textContent = allOn ? L().none : L().all; $('all').disabled = shown.length === 0;
  $('del').disabled = m === 0; $('del').textContent = armed && m > 0 ? L().sure : L().del;
  if (!shown.length) {
    const d = document.createElement('div'); d.id = 'empty'; d.textContent = items.length ? L().nomatch : L().none0; list.appendChild(d);
    return;
  }
  for (const it of shown) {
    const row = document.createElement('div'); row.className = 'row' + (selected.has(it.key) ? ' sel' : '');
    const box = document.createElement('span'); box.className = 'box';
    const info = document.createElement('div'); info.className = 'info';
    const t = document.createElement('div'); t.className = 't'; t.textContent = it.title || L().unknown; t.title = it.title || '';
    const a = document.createElement('div'); a.className = 'a'; a.textContent = it.artist || ''; a.title = it.artist || '';
    info.append(t, a);
    const off = document.createElement('div'); off.className = 'off'; off.textContent = fmt(it.o);
    row.append(box, info, off);
    row.addEventListener('click', () => { if (selected.has(it.key)) selected.delete(it.key); else selected.add(it.key); disarm(); render(); });
    list.appendChild(row);
  }
}
function apply(d) {
  if (!d) return;
  if (d.lang) lang = d.lang === 'en' ? 'en' : 'ko';
  if (Array.isArray(d.aliases)) window.YM.setExtra(d.aliases);
  if (Array.isArray(d.list)) items = d.list;
  document.documentElement.lang = lang;
  $('title').textContent = L().title; $('search').placeholder = scope === 'artist' ? L().searchArtist : scope === 'title' ? L().searchTitle : L().search; $('close').textContent = L().close; $('grab').title = L().grab;
  const sn = { all: L().sAll, title: L().sTitle, artist: L().sArtist }; $('scopeBtn').textContent = sn[scope] + ' ▾';
  for (const b of $('smenu').children) { b.textContent = sn[b.dataset.s]; b.classList.toggle('on', b.dataset.s === scope); }
  render();
}
$('all').addEventListener('click', () => { // 지금 보이는(검색 결과) 곡만 모두 선택, 이미 모두 선택돼 있으면 그 곡들만 해제
  const shown = shownItems(); const allOn = shown.length > 0 && shown.every((x) => selected.has(x.key));
  for (const x of shown) { if (allOn) selected.delete(x.key); else selected.add(x.key); }
  disarm(); render();
});
$('del').addEventListener('click', async () => { // 한 번 더 누르면 체크한 곡 삭제 (2.5초 안에)
  if (!selected.size) return;
  if (!armed) { armed = true; armTimer = setTimeout(() => { armed = false; render(); }, 2500); render(); return; }
  disarm();
  const keys = [...selected];
  try { items = (await window.syncApi.remove(keys)) || []; } catch (_) { /* 무시 */ }
  for (const k of keys) selected.delete(k);
  render();
});
window.syncApi.onInit((d) => { apply(d); $('search').focus(); });
window.syncApi.onList((l) => { if (Array.isArray(l)) { items = l; render(); } });
$('scopeBtn').addEventListener('click', (e) => { e.stopPropagation(); $('smenu').hidden = !$('smenu').hidden; });
for (const b of $('smenu').children) b.addEventListener('click', (e) => { e.stopPropagation(); scope = b.dataset.s; $('smenu').hidden = true; disarm(); apply({}); $('search').focus(); });
document.addEventListener('click', () => { $('smenu').hidden = true; });
$('search').addEventListener('input', () => { disarm(); render(); });
$('close').addEventListener('click', () => window.syncApi.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('smenu').hidden) $('smenu').hidden = true; else window.syncApi.close(); } });
