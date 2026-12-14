@echo off
rem Rebuild the static site from clash_data and publish it to GitHub Pages.
cd /d "%~dp0"
python build_site.py %*
if errorlevel 1 (echo Build failed - nothing was pushed. & pause & exit /b 1)
git add docs level_config.json
git commit -m "Update clash data %date% %time%"
git push
echo.
echo Published. GitHub Pages usually updates within a few minutes.
pause
