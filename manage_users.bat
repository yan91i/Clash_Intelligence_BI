@echo off
rem Add / remove accounts and assign projects. Run publish.bat afterwards.
cd /d "%~dp0"
python manage_users.py %*
pause
