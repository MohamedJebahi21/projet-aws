@echo off
title Demonstration en Direct Livrable L6 - Supervision, Alarmes, SGs & Secrets
color 0B

echo ======================================================================
echo    LIVRABLE L6 — DEMONSTRATION EN DIRECT (CLOUDWATCH, SGs, SECRETS)
echo ======================================================================
echo.
python "%~dp0scripts\check_creds.py"
if errorlevel 1 (
    pause
    exit /b 1
)

python "%~dp0scripts\demo_l6_live.py" menu
pause
