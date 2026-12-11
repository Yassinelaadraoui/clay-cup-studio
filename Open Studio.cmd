@echo off
rem Opens the built studio. If it has not been built yet, build it first (needs Node.js).
if not exist "%~dp0dist\index.html" (
  echo Building Clay Cup Studio for the first time...
  pushd "%~dp0" && call npm install && call npm run build && popd
)
start "" "%~dp0dist\index.html"
