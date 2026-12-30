@echo off
cd /d "%~dp0"
set HF_HUB_OFFLINE=1
set PYTHONUTF8=1
set PYTHONDONTWRITEBYTECODE=1
if not exist frontend\dist\index.html (
 echo Build frontend first. See README.md.
 pause
 exit /b 1
)
if not exist .env copy .env.example .env
set "PY=python"
if exist "..\..\work\env\Scripts\python.exe" set "PY=..\..\work\env\Scripts\python.exe"
if defined VIRTUAL_ENV set "PY=%VIRTUAL_ENV%\Scripts\python.exe"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
echo Open http://127.0.0.1:8000
"%PY%" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --env-file .env
if errorlevel 1 pause
