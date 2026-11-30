@echo off
cd /d "%~dp0"
title mpde - course reader
set "PY=C:\Users\19932\AppData\Local\Programs\Python\Python312\python.exe"
if not exist "%PY%" set "PY=python"

"%PY%" bridge.py --open
echo.
echo [bridge stopped]
pause
