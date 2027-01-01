'use strict';
// 화면 문구(한국어/영어). 설정 → 언어 에서 바꾸면 설정 바와 미니 창의 문구가 모두 바뀝니다.
(function () {
  const D = {
    ko: {
      'menu.settings': '설정', 'menu.info': '정보',
      'login.btn': '브라우저로 로그인', 'login.title': '구글이 앱 안 로그인을 막을 때, Chrome/Edge 창에서 로그인합니다',
      'spin.title': '싱크 가사를 불러오는 중',
      'close.label': '시작/종료', 'start.auto': '윈도우 시작시 자동 실행', 'start.mini': '미니 창으로 시작', 'close.quit': '바로 종료', 'close.tray': '백그라운드로 이동', 'close.mini': '미니 창 활성화',
      'language.label': '언어',
      'ambient.label': '앰비언트 모드', 'on': '활성화', 'off': '비활성화',
      'overlay.label': '오버레이', 'overlay.desc': '활성화시 항상 미니 창을 프로그램 위에 위치시킵니다.',
      'lyrics.label': '가사', 'lyrics.auto': '자동 (추천)',
      'mini.lyrics': '미니 창에 가사 표시', 'mini.noLyrics': '싱크 가사가 없습니다',
      'time.label': '청취 시간', 'time.desc': '플레이어가 켜져 있고 음악이 재생 중일 때만 집계합니다. (일시정지, 음소거, 볼륨 0 제외)', 'time.total': '누적', 'time.today': '오늘', 'time.h': '시간', 'time.m': '분', 'time.s': '초',
      'time.more': '자세히', 'sync.menu': '싱크 기록', 'sync.title': '곡마다 저장된 싱크 기록을 봅니다', 'reload': '새로고침', 'ver': 'Ver', 'debug.title': 'debug 폴더 열기 (진단 파일: Ctrl+Shift+D)',
      'mini.none': '재생 중인 곡이 없습니다', 'mini.back': '앱 열기', 'mini.shuffle': '셔플 재생', 'mini.shuffleOn': '셔플 재생 (켜짐)',
      'mini.like': '좋아요', 'mini.dislike': '싫어요', 'mini.prev': '이전 곡', 'mini.play': '재생 / 일시정지', 'mini.next': '다음 곡',
      'mini.repeat': '반복 재생', 'mini.repeatAll': '전체 반복', 'mini.repeatOne': '한 곡 반복',
    },
    en: {
      'menu.settings': 'Settings', 'menu.info': 'Info',
      'login.btn': 'Sign in with browser', 'login.title': 'If Google blocks sign-in inside the app, sign in using a Chrome/Edge window',
      'spin.title': 'Loading synced lyrics',
      'close.label': 'Start / Exit', 'start.auto': 'Launch at Windows startup', 'start.mini': 'Start in mini window', 'close.quit': 'Quit immediately', 'close.tray': 'Move to background', 'close.mini': 'Enable mini window',
      'language.label': 'Language',
      'ambient.label': 'Ambient mode', 'on': 'Enabled', 'off': 'Disabled',
      'overlay.label': 'Overlay', 'overlay.desc': 'When enabled, the mini window always stays on top of other windows.',
      'lyrics.label': 'Lyrics', 'lyrics.auto': 'Auto (recommended)',
      'mini.lyrics': 'Show lyrics in the mini window', 'mini.noLyrics': 'No synced lyrics',
      'time.label': 'Listening time', 'time.desc': 'Counted only while the player is running and music is playing. (Paused, muted or volume 0 is not counted)', 'time.total': 'Total', 'time.today': 'Today', 'time.h': 'h', 'time.m': 'm', 'time.s': 's',
      'time.more': 'Details', 'sync.menu': 'Sync history', 'sync.title': 'View the sync saved for each song', 'reload': 'Refresh', 'ver': 'Ver', 'debug.title': 'Open debug folder (diagnostic file: Ctrl+Shift+D)',
      'mini.none': 'No track playing', 'mini.back': 'Open app', 'mini.shuffle': 'Shuffle', 'mini.shuffleOn': 'Shuffle (on)',
      'mini.like': 'Like', 'mini.dislike': 'Dislike', 'mini.prev': 'Previous', 'mini.play': 'Play / Pause', 'mini.next': 'Next',
      'mini.repeat': 'Repeat', 'mini.repeatAll': 'Repeat all', 'mini.repeatOne': 'Repeat one',
    },
  };
  let lang = 'ko';
  window.I18N = {
    dict: D,
    set(l) { lang = D[l] ? l : 'ko'; },
    get() { return lang; },
    t(k) { return (D[lang] && D[lang][k]) || D.ko[k] || k; },
  };
})();
