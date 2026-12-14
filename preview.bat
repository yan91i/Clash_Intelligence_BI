@echo off
rem Preview the built site locally at http://localhost:8000 (run build_site.py first).
cd /d "%~dp0docs"
start "" http://localhost:8000/
python -m http.server 8000
