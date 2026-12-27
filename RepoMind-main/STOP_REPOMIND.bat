@echo off
cd /d "%~dp0"
"%~dp0.venv\Scripts\python.exe" "%~dp0scripts\local.py" stop
if errorlevel 1 echo Operation failed. Check prerequisites and project configuration.
pause
