'use strict';
// 앨범 아트에서 대표 색 2개를 뽑습니다. (미니 창 배경/세로 막대용)
// px: BGRA 바이트 배열(Electron nativeImage.toBitmap 형식), w*h 픽셀.
function rgb2hsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}

function paletteFromBGRA(px, w, h) {
  const B = new Map();
  const n = Math.min(w * h, Math.floor(px.length / 4));
  for (let i = 0; i < n; i++) {
    const b = px[i * 4], g = px[i * 4 + 1], r = px[i * 4 + 2], a = px[i * 4 + 3];
    if (a < 128) continue;
    const [hh, s, v] = rgb2hsv(r, g, b);
    if (v < 0.1) continue; // 거의 검정은 대표색에서 제외
    const key = (s < 0.2 ? 'g' + Math.floor(v * 4) : Math.floor(hh / 30) + '_' + (s < 0.5 ? 0 : 1) + (v < 0.5 ? 0 : 1));
    let e = B.get(key);
    if (!e) { e = { r: 0, g: 0, b: 0, c: 0, s: 0 }; B.set(key, e); }
    e.r += r; e.g += g; e.b += b; e.c++; e.s += s;
  }
  const list = [];
  for (const e of B.values()) {
    const c = [Math.round(e.r / e.c), Math.round(e.g / e.c), Math.round(e.b / e.c)];
    list.push({ c, score: e.c * (0.35 + e.s / e.c) });
  }
  if (!list.length) return null;
  list.sort((x, y) => y.score - x.score);
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const c1 = list[0].c;
  let c2 = null;
  for (let i = 1; i < list.length; i++) {
    if (dist(list[i].c, c1) > 80) { c2 = list[i].c; break; }
  }
  if (!c2) c2 = c1.map((x) => Math.round(x + (255 - x) * 0.4)); // 비슷한 색뿐이면 밝은 톤으로
  return { c1, c2 };
}

// 유튜브 뮤직 하단 컨트롤바용 앰비언트 CSS (어두운 배경 그라데이션 + 강조색)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function toHsl(r, g, b) {
  const [h, s, v] = rgb2hsv(r, g, b);
  const l = v * (1 - s / 2);
  const sl = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l);
  return [h, sl, l];
}
const hsl = (h, s, l, a) => 'hsl(' + Math.round(h) + ' ' + Math.round(s * 100) + '% ' + Math.round(l * 100) + '%' + (a === undefined ? '' : ' / ' + a) + ')';
function ambientCss(pal, artUrl) {
  if (!pal || !pal.c1 || !pal.c2) return '';
  const [h1, s1, l1] = toHsl(...pal.c1);
  const [h2, s2, l2] = toHsl(...pal.c2);
  const bg1 = hsl(h1, clamp(s1, 0, 0.7), clamp(l1 * 0.55, 0.13, 0.27));
  const bg2 = hsl(h2, clamp(s2, 0, 0.7), clamp(l2 * 0.5, 0.12, 0.25));
  const acc = hsl(h2, clamp(s2, 0, 0.9), clamp(l2, 0.45, 0.62));
  const glow = hsl(h1, clamp(s1, 0.2, 0.9), clamp(l1, 0.4, 0.6), 0.28);
  const grad = 'linear-gradient(90deg, ' + bg1 + ' 0%, ' + bg2 + ' 100%)';
  const out = [
    // 재생바 안에서만 적용 (앱 전체에 퍼지면 재생 버튼 삼각형처럼 이 색 변수를 쓰는 다른 요소까지 투명해짐)
    'ytmusic-player-bar { --ytmusic-player-bar-background: transparent !important; }',
    'ytmusic-app-layout > #player-bar-background, #player-bar-background { background: ' + grad + ' !important; opacity: 1 !important; transition: background .8s; }',
    'ytmusic-player-bar { background: ' + grad + ' !important; box-shadow: 0 -12px 48px -12px ' + glow + '; transition: background .8s, box-shadow .8s;',
    '  --paper-slider-active-color: ' + acc + '; --paper-slider-knob-color: ' + acc + '; --paper-slider-knob-start-color: ' + acc + '; --paper-progress-active-color: ' + acc + '; }',
  ];
  // 본문 배경: 재생 중인 곡의 표지를 크게 흐리게 깔고(그 위에 어두운 막), 본문 요소의 검은 배경은 투명하게
  if (typeof artUrl === 'string' && /^https:\/\/[^\s"'()\\]+$/.test(artUrl)) {
    // 재생 화면(주소가 /watch)일 때만: main.js 가 html 에 data-ytl-np 속성을 붙였다 뗍니다. 홈/둘러보기 등에서는 적용 안 됨
    const N = 'html[data-ytl-np]';
    out.push(
      N + ' { background: #000 !important; }',
      N + ' body { background: transparent !important; }',
      // 표지 배경 층은 항상 만들어 두고(안 보임), 재생 화면이 완전히 열린 뒤에만 서서히 나타나게 함
      'body::before { content: ""; position: fixed; inset: -70px; z-index: -1; pointer-events: none; opacity: 0; transition: opacity .6s;',
      '  background: linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.45)), url("' + artUrl + '") center / cover no-repeat; filter: blur(56px) saturate(1.35); }',
      N + ' body::before { opacity: 1; }',
      N + ' { --ytmusic-background: transparent !important; --ytmusic-general-background-a: transparent !important; --ytmusic-general-background-b: transparent !important; --ytmusic-general-background-c: transparent !important; }',
      ['ytmusic-app', 'ytmusic-app-layout', 'ytmusic-app-layout > [slot="main-content"]', '#main-panel', 'ytmusic-player-page', 'ytmusic-player-page #player-page', '#side-panel', 'ytmusic-tab-renderer'].map((x) => N + ' ' + x).join(', ') + ' { background: transparent !important; background-color: transparent !important; }',
      // 싱크 가사 층(#__ytl)도 같은 표지 배경이 비치게: 층은 투명하게, 위쪽 버튼 줄만 둥근 반투명 어두운 상자(블러).
      // 가사 층이 덮고 있는 유튜브 뮤직 원래 가사 글자는 투명하게 가림(글자 자체는 남겨 둠: 가사 확인용으로 읽기 때문)
      N + ' ytmusic-play-button-renderer { --ytmusic-general-background-a: __ORIG_A__; --ytmusic-general-background-b: __ORIG_B__; --ytmusic-general-background-c: __ORIG_C__; }',
      // 마우스를 올렸을 때 뜨는 재생 버튼(흰 원 + 검은 삼각형): 삼각형 색을 직접 고정 (배경 투명 처리의 영향을 받지 않게)
      // 단, 다음 트랙 목록의 곡 앞 아이콘(어두운 막 위의 재생/소리 모양)은 원래대로 흰색이어야 하므로 제외하고 흰색으로 고정
      N + ' ytmusic-play-button-renderer:not(ytmusic-player-queue-item *) yt-icon, ' + N + ' ytmusic-play-button-renderer:not(ytmusic-player-queue-item *) iron-icon, ' + N + ' ytmusic-play-button-renderer:not(ytmusic-player-queue-item *) svg, ' + N + ' ytmusic-play-button-renderer:not(ytmusic-player-queue-item *) svg path { color: #030303 !important; fill: #030303 !important; }',
      N + ' ytmusic-player-queue-item ytmusic-play-button-renderer yt-icon, ' + N + ' ytmusic-player-queue-item ytmusic-play-button-renderer iron-icon, ' + N + ' ytmusic-player-queue-item ytmusic-play-button-renderer svg, ' + N + ' ytmusic-player-queue-item ytmusic-play-button-renderer svg path { color: #fff !important; fill: #fff !important; }',
      N + ' #__ytl { background: transparent !important; }',
      // 유튜브 뮤직이 아직 가사 탭 내용으로 바꾸기 전(다음 트랙 목록이 아직 보이는 동안)에는 불투명하게 덮음
      N + ' #__ytl.ytl-solid { background: #030303 !important; }',
      N + ' #__ytl .ytl-bar { background: rgba(0,0,0,.52) !important; border-radius: 12px; border: 0 !important; padding: 8px 12px !important; margin: 6px 0 4px; -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); }',
      N + ':has(#__ytl:not([style*="display: none"])) ytmusic-tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"] > * { opacity: 0 !important; }'
    );
  }
  return out.join('\n');
}

module.exports = { paletteFromBGRA, ambientCss };
