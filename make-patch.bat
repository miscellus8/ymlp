@echo off
cd /d "%~dp0"
echo ================================================
echo  YTM Lyrics Player - build the PATCH installer
echo ================================================
echo  Run build.bat first (the patch is made from dist\win-unpacked).
echo.
call node scripts\make-patch.js
if errorlevel 1 goto err
echo.
if exist "%~dp0dist\YTM_Lyrics_Player_Patch_*.exe" explorer "%~dp0dist"
pause
exit /b 0
:err
echo.
echo The patch could not be made. Read the message above.
pause
exit /b 1
