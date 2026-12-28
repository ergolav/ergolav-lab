@echo off
chcp 65001 >nul
if not exist "%~dp0setup.ps1" (
  echo Κάνε πρώτα εξαγωγή του zip: δεξί κλικ στο αρχείο, «Εξαγωγή όλων», και άνοιξέ το από τον νέο φάκελο.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" -Afairesi
echo.
pause
