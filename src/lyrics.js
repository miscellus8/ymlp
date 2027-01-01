'use strict';
// 여러 가사 소스(LRCLIB, Kugou)에서 싱크 가사 "후보"를 모은 뒤, 가장 알맞은 하나를 고릅니다.
// 유튜브 뮤직이 보여주는 가사(reference)가 있으면 그것과 글자 단위로 비교해서,
// 다른 언어 버전이나 다른 곡의 가사가 붙는 일을 막습니다.
// 가사는 실행 중에 각 서비스에서 가져오며, 이 프로젝트에 가사 데이터는 포함되어 있지 않습니다.

const UA = 'YTMLyricsPlayer/1.0 (https://github.com/miscellus8/ymlp)';
const TIMEOUT = 8000;
const MIN_SIMILARITY = 0.35; // 유튜브 가사와 이 정도 이상 비슷해야 같은 가사로 인정

// 일시적인 오류(네트워크, 5xx, 시간 초과)는 한 번 더 시도합니다. 404(결과 없음)는 바로 포기합니다.
async function getJson(url, headers = {}, retries = 1) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, ...headers },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } catch (e) {
    if (retries > 0 && !(e && e.status && e.status < 500)) {
      await new Promise((r) => setTimeout(r, 400));
      return getJson(url, headers, retries - 1);
    }
    throw e;
  }
}

// "(Official Video)", "[MV]", "feat. xxx" 같은 꼬리표를 제거해 검색 적중률을 높입니다.
function cleanTitle(t) {
  return String(t || '')
    .replace(/[\(\[][^\)\]]*(official|video|mv|m\/v|audio|lyrics?|live|ver\.?|version|remaster(ed)?|가사|뮤직비디오)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*[-–]\s*(official|remaster).*$/i, '')
    .replace(/\s+(feat\.?|ft\.?)\s+.*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function firstArtist(a) {
  return String(a || '').split(/,|&| x |×|\//)[0].trim();
}

// [mm:ss.xx] 형식의 LRC 텍스트를 [{t:초, text}] 배열로 변환합니다.
function parseLRC(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const content = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) {
      const frac = m[3] ? Number('0.' + m[3]) : 0;
      out.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text: content });
    }
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

// ---- 글자/유사도 계산 ----
const HANGUL = /[가-힣]/;
const hasHangul = (s) => HANGUL.test(String(s || ''));

function hangulRatio(s) {
  const letters = String(s || '').match(/\p{L}/gu) || [];
  if (!letters.length) return 0;
  return letters.filter((c) => HANGUL.test(c)).length / letters.length;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function bigrams(s) {
  const m = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    m.set(g, (m.get(g) || 0) + 1);
  }
  return m;
}

// 두 글자열의 2-글자 조각이 얼마나 겹치는지 (0~1)
function dice(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a), B = bigrams(b);
  let inter = 0;
  for (const [g, c] of A) {
    const d = B.get(g);
    if (d) inter += Math.min(c, d);
  }
  return (2 * inter) / ((a.length - 1) + (b.length - 1));
}

// ---- 소스별 후보 수집 ----
async function lrclibCandidates(title, artist, duration) {
  const exact = new URLSearchParams({ track_name: title, artist_name: artist });
  if (duration) exact.set('duration', String(Math.round(duration)));
  let errs = 0;
  let lastErr = null;
  const soft = (e) => { if (!(e && e.status === 404)) { errs++; lastErr = e; } return []; }; // 404는 "없음"이지 오류가 아님
  const lists = await Promise.all([
    getJson('https://lrclib.net/api/get?' + exact).then((x) => [x]).catch(soft),
    getJson('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: title, artist_name: artist })).catch(soft),
    getJson('https://lrclib.net/api/search?' + new URLSearchParams({ q: `${artist} ${title}`.trim() })).catch(soft),
    getJson('https://lrclib.net/api/search?' + new URLSearchParams({ q: title })).catch(soft),
  ]);
  if (errs >= 3) throw new Error('LRCLIB unreachable: ' + String((lastErr && (lastErr.cause && lastErr.cause.code || lastErr.message)) || lastErr)); // 대부분 실패 → 호출한 쪽에서 재시도 대상으로 표시
  const synced = [];
  const plain = [];
  const seen = new Set();
  for (const list of lists) {
    for (const x of Array.isArray(list) ? list : []) {
      if (!x || seen.has(x.id)) continue;
      seen.add(x.id);
      const lines = x.syncedLyrics ? parseLRC(x.syncedLyrics) : [];
      if (lines.length) synced.push({ source: 'LRCLIB', synced: lines, duration: x.duration || 0 });
      else if (x.plainLyrics) plain.push({ source: 'LRCLIB (싱크 없음)', plain: x.plainLyrics, duration: x.duration || 0 });
    }
  }
  return { synced: synced.slice(0, 12), plain: plain.slice(0, 6) };
}

async function kugouCandidates(title, artist, duration) {
  const q = new URLSearchParams({
    ver: '1', man: 'yes', client: 'pc',
    keyword: `${artist} - ${title}`.trim(),
    duration: String(Math.round((duration || 0) * 1000)),
  });
  const res = await getJson('https://lyrics.kugou.com/search?' + q);
  const cands = (res && res.candidates) || [];
  const found = await Promise.all(
    cands.slice(0, 4).map(async (c) => {
      try {
        const d = await getJson('https://lyrics.kugou.com/download?' + new URLSearchParams({
          ver: '1', client: 'pc', id: String(c.id), accesskey: String(c.accesskey), fmt: 'lrc', charset: 'utf8',
        }));
        const text = Buffer.from((d && d.content) || '', 'base64').toString('utf8').replace(/^\uFEFF/, '');
        const lines = parseLRC(text);
        return lines.length ? { source: 'Kugou', synced: lines, duration: (c.duration || 0) / 1000 } : null;
      } catch (_) {
        return null;
      }
    })
  );
  return found.filter(Boolean);
}

// ---- 후보 점수 ----
function scoreCandidate(c, ctx) {
  const text = c.synced.map((l) => l.text).join('\n');
  let score = 0;
  let sim = null;
  if (ctx.ref) {
    sim = dice(norm(text), ctx.refNorm);
    score += sim * 10;
  } else if (ctx.preferKorean) {
    score += hangulRatio(text) > 0.3 ? 2 : -2; // 제목/가수가 한글이면 한글 가사를 우선
  }
  if (ctx.duration && c.duration) score -= Math.min(Math.abs(c.duration - ctx.duration), 30) / 5;
  score += Math.min(c.synced.length, 60) / 200; // 줄 수가 충분한(온전한) 쪽을 조금 선호
  return { score, sim };
}

/**
 * 소스(LRCLIB, Kugou)별로 가장 알맞은 싱크 가사를 하나씩 골라서 돌려줍니다.
 * @param {{title:string, artist:string, duration:number, reference?:string}} q
 *   reference: 유튜브 뮤직이 보여주는 같은 곡의 가사 텍스트 (있으면 일치 검증에 사용)
 * @returns {Promise<{options:{source:string, synced:{t:number,text:string}[], score:number}[], plain:string|null, plainSource:string|null}>}
 *   options: 점수 높은 순. 어느 소스를 보여줄지는 chooseOption()으로 정합니다.
 */
async function getLyrics({ title, artist, duration, reference }) {
  const t = cleanTitle(title);
  const a = firstArtist(artist);
  const refNorm = norm(reference);
  const ctx = {
    ref: refNorm.length >= 20 ? reference : null,
    refNorm,
    duration,
    preferKorean: hasHangul(title) || hasHangul(artist),
  };

  const failed = [];
  const errors = {}; // 진단용: 실패 이유
  const run = (name, fn, empty) => fn().catch((e) => {
    failed.push(name);
    errors[name] = String((e && (e.cause && e.cause.code || e.message)) || e);
    return empty;
  });
  const [lr, kg] = await Promise.all([
    run('LRCLIB', () => lrclibCandidates(t, a, duration), { synced: [], plain: [] }),
    run('Kugou', () => kugouCandidates(t, a, duration), []),
  ]);

  // 비교할 기준 가사가 없을 때: 가나가 있는 일본어 원문이 있으면 로마자 표기보다 우선
  const kana = (c) => (c.synced.map((l) => l.text).join('').match(/[\u3041-\u3096\u30a1-\u30fa]/g) || []).length >= 20;
  ctx.preferKana = !ctx.ref && !ctx.preferKorean && [...lr.synced, ...kg].some(kana);
  const scored = [...lr.synced, ...kg].map((c) => { const r = scoreCandidate(c, ctx); if (ctx.preferKana && kana(c)) r.score += 2; return { c, ...r }; }).sort((x, y) => y.score - x.score);
  const durOk = (x, tol) => !ctx.duration || !x.c.duration || Math.abs(x.c.duration - ctx.duration) <= tol;
  const refKorean = ctx.ref && hangulRatio(reference) > 0.3;

  // 단계별로 기준을 낮춰가며 최대한 찾습니다 (앞 단계에서 하나라도 찾으면 거기서 멈춤)
  //  1) 유튜브 가사와 충분히 비슷  2) 어느 정도 비슷  3) 곡 길이가 거의 같고(±4초) 같은 문자권
  let ranked = [];
  let tier = 0;
  if (ctx.ref) {
    ranked = scored.filter((x) => x.sim >= MIN_SIMILARITY); tier = 1;
    if (!ranked.length) { ranked = scored.filter((x) => x.sim >= 0.2); tier = 2; }
    if (!ranked.length) {
      ranked = scored.filter((x) => ctx.duration && x.c.duration && durOk(x, 4) &&
        (!refKorean || hangulRatio(x.c.synced.map((l) => l.text).join('')) > 0.3)); tier = 3;
    }
    // 4) 유튜브 가사와 글자로는 안 맞아도(기준 텍스트가 어긋났거나 다른 언어 표기), 곡 길이가 거의 같으면 후보로 인정
    //    (가사를 아예 못 불러오는 것보다 낫고, 맞지 않으면 사용자가 소스 버튼으로 바꿀 수 있음)
    if (!ranked.length) { ranked = scored.filter((x) => ctx.duration && x.c.duration && durOk(x, 3)); tier = 4; }
  } else {
    ranked = scored.filter((x) => durOk(x, 10)); tier = 5;
  }

  // 소스별로 점수가 가장 높은 후보 하나씩
  const options = [];
  for (const x of ranked) {
    if (!options.some((o) => o.source === x.c.source)) options.push({ source: x.c.source, synced: x.c.synced, score: x.score });
  }
  // 진단용 기록 (Ctrl+Shift+D로 만드는 파일에 들어감)
  const debug = {
    query: { title: t, artist: a, duration: duration || 0, refLen: refNorm.length },
    lrclib: { synced: lr.synced.length, plain: lr.plain.length },
    kugou: kg.length,
    failed,
    errors,
    tier,
    top: scored.slice(0, 8).map((x) => ({ source: x.c.source, sim: x.sim == null ? null : Math.round(x.sim * 100) / 100, dur: Math.round(x.c.duration || 0), lines: x.c.synced.length })),
    chosen: options.map((o) => o.source),
  };
  if (options.length) return { options, plain: null, plainSource: null, failed, debug };

  // 싱크 가사가 없을 때: 유튜브 뮤직에 가사가 있으면 그것을 그대로 쓰도록 비워 둠
  if (ctx.ref) return { options: [], plain: null, plainSource: null, failed, debug };

  const plainPick = lr.plain
    .filter((p) => !ctx.duration || !p.duration || Math.abs(p.duration - ctx.duration) <= 10)
    .sort((x, y) => {
      const kx = ctx.preferKorean && hangulRatio(x.plain) > 0.3 ? 1 : 0;
      const ky = ctx.preferKorean && hangulRatio(y.plain) > 0.3 ? 1 : 0;
      return ky - kx;
    })[0];
  if (plainPick) return { options: [], plain: plainPick.plain, plainSource: plainPick.source, failed, debug };
  return { options: [], plain: null, plainSource: null, failed, debug };
}

/**
 * 보여줄 싱크 가사 선택: 이 곡에서 직접 고른 것 → 설정의 선호 소스 → 가장 점수 높은 것 순.
 * 선호 소스에 이 곡의 가사가 없으면 다른 소스로 넘어갑니다 (최우선일 뿐 강제는 아님).
 */
function chooseOption(options, preferred, override) {
  if (!options || !options.length) return null;
  if (override) {
    const o = options.find((x) => x.source === override);
    if (o) return o;
  }
  if (preferred && preferred !== 'auto') {
    const o = options.find((x) => x.source === preferred);
    if (o) return o;
  }
  return options[0];
}

module.exports = { getLyrics, chooseOption, parseLRC, cleanTitle, firstArtist, dice, norm, hangulRatio, scoreCandidate };
