@echo off
cd /d "%~dp0"
where node >nul 2>nul || goto missing
where agy >nul 2>nul || goto missing
agy login --status >nul 2>nul || agy login
if errorlevel 1 goto missing
start "" https://nathansdomainsolutions.github.io/NathFish.AI/
node companion.mjs
pause
exit /b
:missing
echo Install Node.js 22+ and the official Antigravity CLI, then sign in with agy login.
pause
