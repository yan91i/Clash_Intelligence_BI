@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if not errorlevel 1 (
  set "PY=py -3"
) else (
  where python >nul 2>&1
  if errorlevel 1 (
    echo ERROR: Python 3 not found.
    pause
    exit /b 1
  )
  set "PY=python"
)
%PY% -m pip install --user openpyxl cryptography
if errorlevel 1 (
  echo ERROR: openpyxl installation failed.
  pause
  exit /b 1
)
%PY% -c "import openpyxl, cryptography; print('openpyxl', openpyxl.__version__, '/ cryptography', cryptography.__version__)"
pause
endlocal
