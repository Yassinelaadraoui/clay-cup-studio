@echo off
rem Serves the studio on your home network so a tablet on the same Wi-Fi can open it.
rem Nothing is published to the internet. Close this window to stop.
pushd "%~dp0"
if not exist "dist\index.html" call npm install && call npm run build
node scripts\serve.mjs
pause
