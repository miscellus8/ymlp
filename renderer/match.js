'use strict';
// 검색 도우미: 띄어쓰기/대소문자/기호를 무시하고, 가수명은 별칭(빅뱅 = BIGBANG 등)까지 함께 찾음
(function () {
  const key = (s) => String(s || '').toLowerCase().replace(/[^0-9a-zㄱ-ㆎ가-힣à-ɏ]+/g, '');
  let extra = []; let idx = null;
  const groups = () => { if (!idx) idx = (window.ARTIST_ALIASES || []).concat(extra).map((g) => g.map(key).filter(Boolean)); return idx; };
  // 검색어 → { nq, terms: [{ w, exact }] }  (3글자 이하 별칭은 가수명과 정확히 같을 때만 맞게 해서 엉뚱한 곡이 걸리지 않게 함)
  function query(q) {
    const nq = key(q); if (!nq) return null;
    const terms = [{ w: nq, exact: false }]; const seen = new Set([nq]);
    // 별칭 그룹 찾기: 한글은 한 글자라도 별칭 안에 들어 있으면('빅', '뱅' → 빅뱅 → BIGBANG), 영문은 2글자 이상이고 긴 별칭 안에 포함될 때('big' → bigbang). 영문 1글자는 너무 넓어서 제외
    const hangul = /[가-힣ㄱ-ㆎ]/.test(nq);
    if (nq.length >= 2 || hangul) for (const g of groups()) if (g.some((a) => (hangul ? a.includes(nq) : (a.startsWith(nq) || (a.length > 3 && a.includes(nq)))))) for (const a of g) if (!seen.has(a)) { seen.add(a); terms.push({ w: a, exact: a.length <= 3 }); }
    return { nq, terms };
  }
  const artistHit = (artist, qq) => { const a = key(artist); return qq.terms.some((t) => (t.exact ? a === t.w : a.includes(t.w))); };
  const titleHit = (title, qq) => key(title).includes(qq.nq);
  window.YM = { key, query, artistHit, titleHit, setExtra(list) { extra = Array.isArray(list) ? list.filter(Array.isArray) : []; idx = null; } };
})();
