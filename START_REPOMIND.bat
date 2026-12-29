@echo off
cd /d "%~dp0"
if not exist "%~dp0.venv\Scripts\python.exe" (
  echo Project virtual environment is missing. Run SETUP.bat first.
  pause
  exit /b 1
)
rem Keep service supervision in a visible independent console. /k retains errors.
start "RepoMind Services - keep this window open" /D "%~dp0" "%ComSpec%" /d /k ""%~dp0.venv\Scripts\python.exe" "%~dp0scripts\local.py" serve"
