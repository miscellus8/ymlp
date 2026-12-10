@echo off
cd /d "%~dp0"
echo ================================================
echo  YTM Lyrics Player - build the setup file
echo ================================================
echo.
echo [1/2] Installing packages...
call npm install
if errorlevel 1 goto err
echo.
echo [2/2] Building the setup file...
call npm run dist
if not errorlevel 1 goto built
echo.
echo The build with the custom installer pages failed. Retrying with the basic installer...
call npm run dist:safe
if errorlevel 1 goto err
:built
echo.
echo Done. Your single setup file is here:
echo   %~dp0dist\YTM_Lyrics_Player_Setup.exe
echo Run it, choose an install folder, and install. It also installs an uninstaller.
echo.
if exist "%~dp0dist\YTM_Lyrics_Player_Setup.exe" explorer /select,"%~dp0dist\YTM_Lyrics_Player_Setup.exe"
pause
exit /b 0
:err
echo.
echo An error occurred. Read the messages above.
echo If the build says the output file is locked, quit YTM Lyrics Player from the tray icon and try again.
pause
exit /b 1
