@echo off
title War Server
echo Starting War server (no-cache) on port 8014...
:: Switch to the folder containing this .bat file
cd /d "%~dp0"
:: serve_nocache.py sends Cache-Control: no-store, so every reload gets fresh code
where python >nul 2>&1
if %errorlevel%==0 (
    start "War Server" python serve_nocache.py 8014
    goto :open
)
where py >nul 2>&1
if %errorlevel%==0 (
    start "War Server" py serve_nocache.py 8014
    goto :open
)
where python3 >nul 2>&1
if %errorlevel%==0 (
    start "War Server" python3 serve_nocache.py 8014
    goto :open
)
:: If all fail
echo ==========================================
echo Python was not found. Please install it.
echo Alternatively, use VS Code Live Server.
echo ==========================================
pause
exit
:open
echo Waiting 2 seconds for server to initialize...
timeout /t 2 /nobreak >nul
start http://localhost:8014/index.html
echo Server is running in a separate window.
echo Close both windows when done.
pause
exit
