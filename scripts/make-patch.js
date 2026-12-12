'use strict';
// 패치 설치 파일 만들기: 이전 버전을 쓰던 사람이 "바뀐 부분만" 빠르게 올릴 수 있는 작은 설치 파일(YTM_Lyrics_Player_Patch_<버전>.exe)을 만듭니다.
// 이 프로그램의 코드(main.js, renderer, src ...)는 전부 resources\app.asar 한 파일에 들어 있어서, 버전이 올라가면 이 파일만 바뀝니다.
// (Electron 본체 등 수십 MB 짜리 파일은 그대로) → 패치 파일은 app.asar 만 담아서 수백 KB 크기입니다.
// 사용: 먼저 build.bat 으로 새 버전을 빌드한 뒤 make-patch.bat 실행 (또는 npm run patch)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = process.env.YTML_ROOT ? path.resolve(process.env.YTML_ROOT) : path.join(__dirname, '..');
const log = (m) => console.log(m);
const fail = (m) => { console.error('\n[실패] ' + m); process.exit(1); };

function readAsarFile(asarPath, inner) {
  const d = fs.readFileSync(asarPath);
  const jsonLen = d.readUInt32LE(12);
  const header = JSON.parse(d.slice(16, 16 + jsonLen).toString('utf8'));
  const base = 8 + d.readUInt32LE(4);
  let node = header;
  for (const part of inner.split('/')) { node = node.files && node.files[part]; if (!node) return null; }
  if (node.offset === undefined) return null;
  return d.slice(base + Number(node.offset), base + Number(node.offset) + node.size);
}

function findMakensis() {
  const cands = [];
  if (process.env.MAKENSIS) cands.push(process.env.MAKENSIS);
  const la = process.env.LOCALAPPDATA;
  if (la) {
    const cache = path.join(la, 'electron-builder', 'Cache', 'nsis');
    try {
      for (const d of fs.readdirSync(cache)) {
        cands.push(path.join(cache, d, 'Bin', 'makensis.exe'));
        cands.push(path.join(cache, d, 'makensis.exe'));
      }
    } catch (_) { /* 캐시 없음 */ }
  }
  for (const pf of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]) if (pf) cands.push(path.join(pf, 'NSIS', 'makensis.exe'));
  for (const c of cands) { try { if (fs.statSync(c).isFile()) return c; } catch (_) { /* 다음 후보 */ } }
  const r = spawnSync('makensis', ['/VERSION'], { encoding: 'utf8' });
  if (!r.error && r.status === 0) return 'makensis';
  return null;
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = String(pkg.version);
const unpacked = path.join(root, 'dist', 'win-unpacked');
const asar = path.join(unpacked, 'resources', 'app.asar');
const v8 = path.join(unpacked, 'v8_context_snapshot.bin');
if (!fs.existsSync(asar) || !fs.existsSync(v8)) fail('빌드 결과를 찾을 수 없습니다. 먼저 build.bat 으로 새 버전을 빌드한 뒤 다시 실행하세요.\n  (찾은 위치: ' + unpacked + ')');

// dist 안의 앱이 package.json 의 버전과 같은지 확인 (빌드를 안 하고 버전만 바꾼 경우 방지)
const inner = readAsarFile(asar, 'package.json');
let builtVersion = '';
try { builtVersion = String(JSON.parse(inner.toString('utf8')).version); } catch (_) { /* 아래에서 실패 처리 */ }
if (builtVersion !== version) fail('dist 안의 앱 버전(' + (builtVersion || '알 수 없음') + ')이 package.json 의 버전(' + version + ')과 다릅니다.\n  build.bat 으로 다시 빌드한 뒤 실행하세요.');
const v8Size = fs.statSync(v8).size;

const makensis = findMakensis();
if (!makensis) fail('NSIS(makensis.exe)를 찾지 못했습니다.\n  build.bat 을 한 번 실행하면 설치 파일 빌드 도구가 내려받는 캐시(%LOCALAPPDATA%\\electron-builder\\Cache\\nsis)에 들어 있습니다.\n  직접 설치했다면 MAKENSIS 환경 변수에 makensis.exe 경로를 지정하세요.');

// 프로그램의 자동 업데이트가 "같은 Electron 버전용 패치"를 고를 수 있도록 파일 이름에 Electron 버전을 넣음
function electronVersion() {
  const tryRead = (f, fn) => { try { return fn(fs.readFileSync(f, 'utf8')); } catch (_) { return ''; } };
  let v = tryRead(path.join(root, 'dist', 'builder-effective-config.yaml'), (t) => (/electronVersion:\s*['"]?([\d.]+)/.exec(t) || [])[1] || '');
  if (!v) v = tryRead(path.join(root, 'node_modules', 'electron', 'package.json'), (t) => JSON.parse(t).version);
  if (!v) v = tryRead(path.join(root, 'package.json'), (t) => String(((JSON.parse(t).devDependencies || {}).electron || '')).replace(/^[^\d]*/, ''));
  return /^\d+(\.\d+)*$/.test(v) ? v : '';
}
const electronVer = electronVersion();
if (!electronVer) fail('Electron 버전을 알아내지 못했습니다. (dist\\builder-effective-config.yaml 또는 node_modules\\electron 확인)');
const outName = 'YTM_Lyrics_Player_Patch_' + version + '_electron-' + electronVer + '.exe';
const outFile = path.join(root, 'dist', outName);
const tpl = fs.readFileSync(path.join(__dirname, 'patch.nsi.tpl'), 'utf8');
const q = (s) => String(s).replace(/"/g, '$\\"'); // NSIS 문자열 안의 따옴표
const script = tpl
  .replace(/__PATCH_VERSION__/g, q(version))
  .replace(/__V8_SIZE__/g, String(v8Size))
  .replace(/__OUT_FILE__/g, q(outFile))
  .replace(/__ASAR_FILE__/g, q(asar))
  .replace(/__ICON_FILE__/g, q(path.join(root, 'assets', 'icon.ico')));
const nsi = path.join(root, 'dist', 'patch.nsi');
fs.writeFileSync(nsi, '﻿' + script, 'utf8');
try { fs.rmSync(outFile, { force: true }); } catch (_) { /* 무시 */ }

log('패치 설치 파일을 만듭니다: ' + outName + ' (버전 ' + version + ')');
const r = spawnSync(makensis, ['/V2', nsi], { encoding: 'utf8', cwd: path.join(root, 'dist') });
if (r.stdout) log(r.stdout.trim());
if (r.stderr) console.error(r.stderr.trim());
if (r.error || r.status !== 0 || !fs.existsSync(outFile)) fail('NSIS 컴파일에 실패했습니다. 위의 메시지를 확인하세요. (생성된 스크립트: ' + nsi + ')');
const kb = Math.round(fs.statSync(outFile).size / 1024);
log('\n완료: ' + outFile + ' (' + kb + ' KB)');
log('GitHub 릴리즈에 전체 설치 파일(YTM_Lyrics_Player_Setup.exe)과 함께 이 패치 파일도 올려 주세요.');
