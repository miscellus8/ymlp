@echo off
setlocal
title YTM Lyrics Player - Uninstall
echo ================================================
echo  YTM Lyrics Player - Uninstall
echo ================================================
echo.
echo Closing the app if it is running...
taskkill /IM "YTM Lyrics Player.exe" /F >nul 2>&1

set "UN="
if exist "%LOCALAPPDATA%\Programs\YTM Lyrics Player\Uninstall YTM Lyrics Player.exe" set "UN=%LOCALAPPDATA%\Programs\YTM Lyrics Player\Uninstall YTM Lyrics Player.exe"
if exist "%LOCALAPPDATA%\Programs\ytm-lyrics-player\Uninstall YTM Lyrics Player.exe" set "UN=%LOCALAPPDATA%\Programs\ytm-lyrics-player\Uninstall YTM Lyrics Player.exe"
if exist "%ProgramFiles%\YTM Lyrics Player\Uninstall YTM Lyrics Player.exe" set "UN=%ProgramFiles%\YTM Lyrics Player\Uninstall YTM Lyrics Player.exe"
if exist "%~dp0Uninstall YTM Lyrics Player.exe" set "UN=%~dp0Uninstall YTM Lyrics Player.exe"

if not defined UN goto notfound
echo Starting the uninstaller:
echo   %UN%
echo Follow the uninstaller window, then come back here.
start /wait "" "%UN%"
echo.
echo Waiting for the uninstaller to finish...
timeout /t 8 /nobreak >nul
goto userdata

:notfound
echo The installed program was not found in the default locations.
echo - If you installed to another folder, run "Uninstall YTM Lyrics Player.exe" in that folder.
echo - You can also remove it from Windows Settings - Apps - Installed apps.
echo.

:userdata
echo.
echo Saved settings and the YouTube Music login of this app are kept in:
echo   %APPDATA%\YTM Lyrics Player
choice /C YN /M "Delete these saved settings and login data too"
if errorlevel 2 goto end
if exist "%APPDATA%\YTM Lyrics Player" rmdir /s /q "%APPDATA%\YTM Lyrics Player"
if exist "%APPDATA%\ytm-lyrics-player" rmdir /s /q "%APPDATA%\ytm-lyrics-player"
echo Saved data deleted.

:end
echo.
echo Finished.
pause
endlocal
exit /b 0
