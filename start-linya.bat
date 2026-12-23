@echo off
title Linya
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and open this file again.
  pause
  exit /b
)
node -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0]>22||(v[0]===22&&v[1]>=13)?0:1)"
if errorlevel 1 (
  echo Your Node.js is too old for Linya. Get the newest one from https://nodejs.org and open this file again.
  pause
  exit /b
)
if not exist node_modules\docx (
  echo Installing Linya. This happens the first time and after an update.
  call npm install
  if errorlevel 1 (
    echo The install failed. Copy the text above and open an issue on GitHub.
    pause
    exit /b
  )
)
if not exist .env.local >.env.local echo GEMINI_API_KEY=
findstr /r /c:"^GEMINI_API_KEY=[A-Z]" .env.local >nul
if errorlevel 1 (
  echo Notepad opens now. Paste your Gemini key right after GEMINI_API_KEY=
  echo press Ctrl+S, and close Notepad. Then Linya starts.
  start /wait notepad .env.local
)
echo.
echo Linya is starting at http://localhost:3456
echo Keep this window open. Close it to stop Linya.
echo.
set PORT=3456
start "" /min cmd /c "timeout /t 8 >nul & start http://localhost:3456"
call npm run dev
echo.
echo Linya stopped. If you did not close it yourself, copy the text above and open an issue on GitHub.
pause
