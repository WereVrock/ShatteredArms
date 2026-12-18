@echo off
setlocal
cd /d "%~dp0"
title Push Shattered Arms to GitHub

where git >nul 2>nul
if errorlevel 1 (
    echo Git was not found. Install Git for Windows and try again.
    pause
    exit /b 1
)

echo Current branch:
git branch --show-current
echo.
echo Changes to include:
git status --short
echo.
echo This will stage ALL changes, including new and deleted files,
echo commit them, and push the current branch to origin.
echo Existing staged changes will be included too.
echo.
set /p "confirm=Continue? [y/N]: "
if /i not "%confirm%"=="y" exit /b 0

set /p "message=Commit message: "
if not defined message (
    echo A commit message is required.
    pause
    exit /b 1
)

git add -A
if errorlevel 1 goto error
git diff --cached --quiet
if errorlevel 2 goto error
if errorlevel 1 (
    git commit -m "%message%"
    if errorlevel 1 goto error
) else (
    echo No changes to commit. Existing commits will still be pushed.
)

git push -u origin HEAD
if errorlevel 1 goto error
echo.
echo Push completed successfully.
pause
exit /b 0

:error
echo.
echo The operation failed. See the message above for details.
pause
exit /b 1
