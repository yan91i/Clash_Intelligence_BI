@echo off
chcp 65001 >nul
cd /d "%~dp0"
python -c "import openpyxl" 2>nul || python -m pip install --user openpyxl
python serve_bi.py %1
pause
