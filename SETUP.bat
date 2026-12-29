@echo off
cd /d "%~dp0"
python "%~dp0scripts\local.py" setup
if errorlevel 1 echo Operation failed. Check prerequisites and project configuration.
pause
