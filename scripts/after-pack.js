'use strict';
// electron-builder가 앱을 묶은 직후 실행: exe에 우리 아이콘과 정보를 넣습니다.
// (기본 방식은 winCodeSign 도구를 내려받다가 Windows에서 실패하는 경우가 있어, 가벼운 rcedit 패키지를 직접 사용합니다.)
const path = require('path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exe = path.join(context.appOutDir, context.packager.appInfo.productFilename + '.exe');
  const icon = path.join(context.packager.projectDir, 'assets', 'icon.ico');
  const version = context.packager.appInfo.version;
  try {
    let mod;
    try { mod = require('rcedit'); } catch (_) { mod = await import('rcedit'); }
    const rcedit = typeof mod === 'function' ? mod : mod.rcedit || mod.default;
    await rcedit(exe, {
      icon,
      'file-version': version,
      'product-version': version,
      'version-string': {
        ProductName: 'YTM Lyrics Player',
        FileDescription: 'YTM Lyrics Player',
        OriginalFilename: path.basename(exe),
      },
    });
    console.log('  • exe icon applied: ' + path.basename(exe));
  } catch (err) {
    // 아이콘 적용에 실패해도 빌드는 계속 (설치 파일은 만들어지지만 exe 아이콘이 기본값일 수 있음)
    console.warn('  ! could not apply the exe icon: ' + (err && err.message ? err.message : err));
  }
};
