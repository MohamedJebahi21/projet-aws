@echo off
title Test de Charge Haute Intensite - Auto Scaling CineTrekker

call :MAIN
echo.
echo Appuyez sur une touche pour fermer cette fenetre...
pause >nul
exit /b 0

:MAIN
echo.
echo ================================================================
echo       TEST DE CHARGE HAUT DEBIT -- CINETREKKER AWS 3-TIERS
echo ================================================================
echo.

set "ALB_URL=http://cinetrekker-dev-alb-366775901.us-east-1.elb.amazonaws.com"
set "ASG_NAME=cinetrekker-dev-asg-20261119131002376400000008"

echo   URL cible  : %ALB_URL%
echo   Groupe ASG : %ASG_NAME%
echo.

python --version >nul 2>&1
if errorlevel 1 (
    echo [ERREUR] Python introuvable dans le PATH.
    echo Installez Python depuis https://python.org
    goto :EOF
)

echo ================================================================
echo   Choisissez le scenario de test :
echo ================================================================
echo.
echo   [1] DEMO PROFESSEUR : FORCAGE AUTO-SCALING (Recommande)
echo       - 60 workers continus pendant 75 secondes
echo       - Sature la cible ALB (50 req/min) et force le scale-out
echo       - Affiche l'apparition des nouvelles instances en direct
echo.
echo   [2] CHARGE NOMINALE : 20 workers, 30 secondes (Verification)
echo   [3] TEST RAPIDE     : 10 workers, 15 secondes
echo   [4] MANUEL          : Saisir les parametres
echo.
set "CHOIX=1"
set /p "CHOIX=  Votre choix [1/2/3/4] (defaut 1) : "

if "%CHOIX%"=="1" goto FORCAGE_SCALING
if "%CHOIX%"=="2" goto NOMINAL
if "%CHOIX%"=="3" goto RAPIDE
if "%CHOIX%"=="4" goto MANUEL
goto FORCAGE_SCALING

:FORCAGE_SCALING
set "USERS=60"
set "DURATION=75"
goto RUN

:NOMINAL
set "USERS=20"
set "DURATION=30"
goto RUN

:RAPIDE
set "USERS=10"
set "DURATION=15"
goto RUN

:MANUEL
set /p "USERS=  Nombre de workers continus : "
set /p "DURATION=  Duree du test en secondes : "
goto RUN

:RUN
echo.
echo ================================================================
echo   Demarrage du bombardement : %USERS% workers x %DURATION% secondes...
echo ================================================================
echo.
python -u "%~dp0scripts\load_test.py" --url "%ALB_URL%" --users %USERS% --duration %DURATION% --asg "%ASG_NAME%"
goto :EOF
