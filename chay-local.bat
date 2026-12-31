@echo off
rem Mot bam chay cuc bo NANO Loan Gioi: API (wrangler dev), game (vite), mo trinh duyet. Chi tiet: KIEN_THUC.md chuong 5.
rem Them tham so neu can, vi du: chay-local.bat --admin   hoac   chay-local.bat --game-port 5200
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js. Tai ban LTS 22 tro len tai https://nodejs.org roi chay lai.
  pause
  exit /b 1
)
node tools\launch\local.mjs %*
if errorlevel 1 pause
