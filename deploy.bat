@echo off
rem Mot bam deploy NANO Loan Gioi len Cloudflare. Mac dinh production https://game.example.com, them --staging de deploy staging.
rem Chi tiet: KIEN_THUC.md chuong 6.
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js. Tai ban LTS 22 tro len tai https://nodejs.org roi chay lai.
  pause
  exit /b 1
)
node tools\launch\deploy.mjs %*
if errorlevel 1 (
  echo.
  echo Deploy chua xong. Doc dong LOI va Cach sua o tren.
)
pause
