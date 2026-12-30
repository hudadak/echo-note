@echo off
setlocal
cd /d "%~dp0"
set HF_HUB_OFFLINE=1
set ECHO_DIST=.venv/echo-live/dist
set MEETING_DB=.venv/echo-live/demo.sqlite
call npm.cmd --prefix frontend run build -- --outDir ../.venv/echo-live/dist
if errorlevel 1 exit /b 1
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8002 --env-file .env --no-access-log
