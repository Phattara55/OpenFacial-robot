@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python serve.py --port 0
) else (
  py -3 serve.py --port 0
)
if errorlevel 1 pause
