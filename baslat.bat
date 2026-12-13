@echo off
rem gatsavida-launcher
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (py -3 -I baslat.py) else (python -I baslat.py)
if errorlevel 1 pause
