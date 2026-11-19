@echo off
title Deploiement 1-Clic Infrastructure CineTrekker AWS 3-Tiers
color 0B

echo ======================================================================
echo    LANCEMENT DU DEPLOIEMENT AWS 3-TIERS — CINETREKKER (1-CLIC)
echo ======================================================================
echo.
echo Verification des identifiants AWS temporaires...

python "%~dp0scripts\check_creds.py"
if errorlevel 1 (
    pause
    exit /b 1
)

echo.
echo Demarrage du script de reconstruction complete...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deploy.ps1"

echo.
echo ======================================================================
echo Fin de l'operation. Appuyez sur une touche pour fermer cette fenetre.
echo ======================================================================
pause
