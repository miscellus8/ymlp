@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing packages for the first time...
  call npm install
  if errorlevel 1 goto err
)
call npm start
exit /b 0
:err
echo Package install failed. Check that Node.js is installed and you are online.
pause
exit /b 1
