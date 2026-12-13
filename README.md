<p align="center">
  <a href="#korean"><img src="https://flagcdn.com/24x18/kr.png" height="16" align="absmiddle" alt="KR"> <b>한국어</b></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#english"><img src="https://flagcdn.com/24x18/us.png" height="16" align="absmiddle" alt="US"> <b>English</b></a>
</p>

<img width="2560" height="1440" alt="ymlp synced" src="https://github.com/user-attachments/assets/173fe0d9-a438-449b-987c-11755a176605" />
<img width="420" height="170" alt="ymlp mini tray" src="https://github.com/user-attachments/assets/190d0835-0b0d-47a5-ad2f-c64e5c51b5eb" />

# YTM Lyrics Player


<a id="korean"></a>

## 한국어

싱크 가사를 지원하는 윈도우 PC용 유튜브 뮤직 플레이어

### 업데이트 (1.4.0)
- 곡마다 싱크 저장: 가사 탭에서 싱크를 맞추면 앞으로 그 곡에 맞게 자동으로 저장되고, 다시 들어도 자동으로 적용
- [설정]-[싱크 기록] 추가: 저장된 싱크 목록을 확인하고, 선택해서 삭제할 수 있음
- [설정]-[청취 시간]-[자세히] 추가: 누적 / 최근 30일 / 오늘 들은 시간을 확인할 수 있음 많이 들은 곡(재생 횟수)와 곡을 찾아볼 수 있음
- [설정]-[종료]가 [시작/종료]로 변경: 윈도우 시작시 자동 실행, 미니 창으로 시작을 선택할 수 있음

#### 이전 업데이트 (1.3.2)
- 새 버전이 출시되면 '새로운 업데이트가 있습니다.' 창을 프로그램 실행 후 5초 뒤에 띄웁니다. [업데이트] 버튼을 누르면 GitHub 릴리즈의 파일을 받아 스스로 업데이트합니다.
- 처음 로그인할 때 뜨는 '브라우저 창에서 로그인합니다.' 안내 창도 플레이어 스타일로 변경
- 새 버전이 있는 동안에는 [정보] → [GitHub]가 계속 깜박임 (눌러도 멈추지 않고, 업데이트하면 사라짐)
- 패치 설치 파일: `make-patch.bat`으로 바뀐 파일(`app.asar`)만 담은 작은 업데이트 파일(`YTM_Lyrics_Player_Patch_<버전>_electron-<Electron 버전>.exe`)을 만들 수 있음 (설정·로그인·청취 시간 기록 유지)
- 앰비언트 모드에서 재생 화면 검색 시, 검색어 제안과 검색 결과가 표지 위에 겹쳐 보이지 않던 버그 수정

### 기능
- 로그인: 프로그램 내 브라우저로 로그인하거나, 우측 상단 [브라우저로 로그인]으로 로그인
- [설정]-[시작/종료]: 바로 종료(창을 닫으면 즉시 종료), 백그라운드로 이동(창이 닫히고 숨겨진 아이콘으로 이동), 미니 창 활성화(최소화하면 미니 창으로 전환). 윈도우 시작시 자동 실행, 미니 창으로 시작을 선택
- [설정]-[언어]: 한국어 / English
- [설정]-[가사]: LRCLIB(베트남 / 싱크 지원), KuGou(중국 / 싱크 지원), LyricFind(캐나다 / 싱크 미지원)
- [설정]-[앰비언트 모드]: 활성화하면 재생 중인 음원의 표지에 맞춰 배경과 컨트롤바 색상이 바뀜 (홈 화면은 미지원)
- [설정]-[오버레이]: 활성화하면 미니 창이 항상 다른 프로그램 위에 표시됨
- [설정]-[청취 시간]: 이 플레이어로 음악을 들은 누적 시간과 오늘 시간을 표시. 플레이어가 켜져 있고 음원이 재생 중일 때만 집계하며, 일시정지·음소거·볼륨 0·광고 구간에서는 집계하지 않음. [자세히]를 통해 누적 통계를 확인할 수 있음
- [설정]-[싱크 기록]: 저장된 싱크 목록을 확인하고, 선택해서 삭제할 수 있음
- 가사 탭에서 원하는 싱크 가사를 선택할 수 있음
- 가사 탭의 새로고침(↻)으로 싱크 가사를 다시 불러올 수 있음
- 새 버전이 출시되면 프로그램을 켤 때마다 안내 창(업데이트 / 닫기)이 표시되고(로그인한 경우), [정보]-[GitHub]는 업데이트할 때까지 계속 깜박임 ([업데이트]를 누르면 자동으로 받아 설치)

### 설치 (1.4.0)
- 설치 파일(`YTM_Lyrics_Player_Setup.exe`)을 실행하면 설치 경로를 정해 설치합니다.
- 삭제 프로그램(`Uninstall YTM Lyrics Player.exe`)이 함께 설치됩니다.
- 설치 중 '바탕화면 바로가기', '시작 화면에 고정'을 선택할 수 있으며, 설치가 끝나면 바로 실행할 수 있습니다.
- 이전 버전을 쓰고 있다면 작은 패치 파일(`YTM_Lyrics_Player_Patch_<버전>_electron-<Electron 버전>.exe`)로 바뀐 부분만 업데이트할 수도 있습니다. 설치된 폴더를 자동으로 찾으며, 직접 실행할 때는 먼저 프로그램을 종료하세요. (프로그램의 [업데이트] 버튼은 이 과정을 자동으로 합니다.) 프로그램 구성(Electron)이 바뀐 버전에서는 전체 설치 파일을 사용하세요.

### 삭제 (1.4.0)
- Windows 설정 → 앱 → 설치된 앱 → YTM Lyrics Player → 제거
- Windows 설정(또는 제어판)에서 삭제하면, 저장된 데이터(설정·청취 시간 기록 등)를 함께 삭제할지 선택할 수 있습니다.

### 알려진 버그 (1.4.0)
- 현재 확인된 버그: 없음

### 공개 제한사항
- 곡 정보는 유튜브 뮤직 화면의 재생 정보를 읽어 오므로, 유튜브 쪽 구조가 바뀌면 `main.js`의 스크립트 수정이 필요할 수 있습니다.
- LRCLIB, KuGou의 싱크 가사를 지원하며, 해당 음원과 100% 일치하지 않을 수 있습니다. 싱크 속도는 조절할 수 있지만, 틀린 가사나 음원 시간과 맞지 않는 가사는 해결할 수 없습니다. 일치하는 싱크 가사가 없으면 LyricFind 가사를 제공합니다.
- 창의 최소 크기는 1000px × 620px 입니다. 이보다 작으면 유튜브 뮤직이 모바일 화면으로 바뀌어 막아 두었으며, 더 작은 창은 향후 지원할 예정입니다.
- 구글 로그인이 Electron 환경에서 차단될 수 있습니다. 프로그램 내 브라우저에서 로그인이 되지 않으면 우측 상단 [브라우저로 로그인]을 이용해 주세요.

### 구조
- `main.js` — 실제 유튜브 뮤직(music.youtube.com) 화면, 로그인, 트레이, 음원 확인, 청취 시간 집계
- `src/page-lyrics.js` — 유튜브 뮤직 플레이어의 '가사' 탭 안에 싱크 가사를 그려 넣는 스크립트
- `src/lyrics.js` — LRCLIB · KuGou에서 싱크 가사 후보를 모은 뒤, 유튜브 뮤직 가사와 비교해 가장 알맞은 것을 선택
- `renderer/` — 최상단 바(설정, 정보), 미니 창(트레이), 업데이트 안내 창 화면

### 강조
- 이 프로그램은 비공식이며 YouTube Music, Google과 무관합니다. 싱크 가사는 LRCLIB, KuGou 등 외부 서비스에서 실행 중에 가져오며, 이 저장소에는 가사 데이터가 들어 있지 않습니다.
- 설치 파일은 코드 서명이 없어 Windows SmartScreen 경고가 나올 수 있습니다.

[⬆ 맨 위로](#top)

---
<a id="english"></a>
## English

A YouTube Music player for Windows PC with synced lyrics support

### Updates (1.4.0)
- Per-song sync memory: when you adjust the sync in the Lyrics tab, it is saved for that song from then on and applied automatically when you play it again
- Added [Settings]-[Sync history]: view the saved syncs and delete the ones you select
- Added [Settings]-[Listening time]-[Details]: see your Total / Last 30 days / Today listening time, and browse your most-played songs (play counts) and search for songs
- [Settings]-[Exit] is now [Start / Exit]: choose to launch at Windows startup and to start in the mini window

#### Previous updates (1.3.2)
- When a new version is released, an 'A new update is available.' window is shown 5 seconds after the program starts. Click [Update] to download the file from the GitHub release and update the program by itself.
- The 'Signing in with a browser window.' notice shown at the first sign-in now uses the player's style too
- While a newer version exists, [Info] → [GitHub] keeps blinking (clicking it does not stop it; updating does)
- Patch installer: `make-patch.bat` builds a small update file (`YTM_Lyrics_Player_Patch_<version>_electron-<runtime version>.exe`) that contains only the changed file (`app.asar`); settings, sign-in and listening time are kept
- Fixed a bug where, in Ambient mode, search suggestions and search results were hard to see over the cover art when searching from the playback screen

### Features
- Sign in: sign in with the in-app browser, or use [Sign in with browser] at the top right
- [Settings]-[Start / Exit]: Quit immediately (closing the window exits at once), Move to background (the window closes and the app moves to the hidden icons area), Enable mini window (minimizing switches to the mini window). You can also choose to launch at Windows startup and to start in the mini window
- [Settings]-[Language]: 한국어 / English
- [Settings]-[Lyrics]: LRCLIB (Vietnam / synced supported), KuGou (China / synced supported), LyricFind (Canada / synced not supported)
- [Settings]-[Ambient mode]: When enabled, the background and control bar colors change to match the cover art of the track that is playing (the Home screen is not supported)
- [Settings]-[Overlay]: When enabled, the mini window always stays on top of other programs
- [Settings]-[Listening time]: Shows how long you have listened to music with this player, in total and today. Time is counted only while the player is running and music is playing; paused, muted, volume 0 and ad segments are not counted. Click [Details] to see cumulative statistics
- [Settings]-[Sync history]: View the list of saved syncs and delete the ones you select
- You can choose which synced lyrics to use from within the Lyrics tab
- You can reload synced lyrics with the refresh button (↻) in the Lyrics tab
- When a new version is released, an update window (Update / Close) is shown every time the app starts (if you are signed in), and [Info]-[GitHub] keeps blinking until you update ([Update] downloads and installs automatically)

### Installation (1.4.0)
- Run the installer (`YTM_Lyrics_Player_Setup.exe`) and choose an install location.
- An uninstaller (`Uninstall YTM Lyrics Player.exe`) is installed along with the app.
- During installation you can choose "Desktop shortcut" and "Pin to Start", and you can launch the app right after installation finishes.
- If you already use an older version, you can update only the changed part with the small patch file (`YTM_Lyrics_Player_Patch_<version>_electron-<runtime version>.exe`). It finds the installed folder automatically; quit the app first when running it by hand. (The in-app [Update] button does all of this for you.) When the app's runtime (Electron) changes, use the full installer instead.

### Uninstallation (1.4.0)
- Windows Settings → Apps → Installed apps → YTM Lyrics Player → Uninstall
- When you uninstall from Windows Settings (or Control Panel), you can choose whether to delete saved data (settings, listening time records, etc.) as well.

### Known bugs (1.4.0)
- Currently known bugs: none

### Limitations
- Track information is read from the playback info on the YouTube Music screen, so the scripts in `main.js` may need to be updated if YouTube changes its page structure.
- Synced lyrics are supported through LRCLIB and KuGou, and they may not match a track 100%. You can adjust the sync speed, but incorrect lyrics or lyrics that do not match the track's timing cannot be fixed. If no matching synced lyrics are found, LyricFind lyrics are shown.
- The minimum window size is 1000px × 620px. Smaller sizes are blocked because YouTube Music switches to its mobile interface at those sizes. Support for smaller windows is planned.
- Google sign-in may be blocked in the Electron environment. If you cannot sign in with the in-app browser, please use [Sign in with browser] at the top right.

### Structure
- `main.js` — the actual YouTube Music (music.youtube.com) view, sign-in, tray, track detection, and listening-time counting
- `src/page-lyrics.js` — the script that draws synced lyrics inside the "Lyrics" tab of the YouTube Music player
- `src/lyrics.js` — collects synced lyric candidates from LRCLIB and KuGou, then compares them with the YouTube Music lyrics and picks the best match
- `renderer/` — the top bar (Settings, Info), mini window (tray) and update notice window screens

### Disclaimer
- This program is unofficial and is not affiliated with YouTube Music or Google. Synced lyrics are fetched at runtime from external services such as LRCLIB and KuGou, and this repository contains no lyrics data.
- The installer is not code-signed, so Windows SmartScreen may show a warning.

[⬆ Back to top](#top)
