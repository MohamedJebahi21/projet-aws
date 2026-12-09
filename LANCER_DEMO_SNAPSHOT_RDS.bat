@echo off
title Demo L5 : Sauvegarde & Restauration Snapshot RDS PostgreSQL - CineTrekker
color 0A

echo ======================================================================
echo    DEMO L5 : SNAPSHOT & RESTAURATION RDS POSTGRESQL — CINETREKKER
echo ======================================================================
echo.
echo Verification des identifiants AWS temporaires...

python "%~dp0scripts\check_creds.py"
if errorlevel 1 (
    pause
    exit /b 1
)

echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\demo_rds_backup_restore.ps1"

echo.
echo ======================================================================
echo Fin de la demonstration RDS. Appuyez sur une touche pour fermer.
echo ======================================================================
pause
