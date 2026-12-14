@echo off
rem LAN mode: rebuild the site from clash_data, then serve it to colleagues on port 8080.
cd /d "%~dp0"
python build_site.py %*
if errorlevel 1 (pause & exit /b 1)
echo.
echo Serving on http://localhost:8080/  (colleagues: http://THIS-PC-IP:8080/)  - Ctrl+C to stop
cd docs
python -m http.server 8080 --bind 0.0.0.0
pause
