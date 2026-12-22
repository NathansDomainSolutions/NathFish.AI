@echo off
cd /d "%~dp0"
where python >nul 2>nul || goto online
start "" http://127.0.0.1:8765/
python -m http.server 8765 --bind 127.0.0.1 --directory site
pause
exit /b
:online
start "" https://nathansdomainsolutions.github.io/NathFish.AI/
