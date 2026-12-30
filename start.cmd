@echo off
cd /d "%~dp0"
set HF_HUB_OFFLINE=1
if not exist frontend\dist\index.html (
 echo Build frontend first. See README.md.
 exit /b 1
)
if not exist .env copy .env.example .env
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --env-file .env
