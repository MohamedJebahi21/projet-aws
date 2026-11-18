@echo off
title Test de Charge et Auto Scaling - CineTrekker AWS 3-Tiers
color 0E

echo ======================================================================
echo    TEST DE CHARGE MULTI-UTILISATEURS ET AUTO SCALING (CINETREKKER)
echo ======================================================================
echo.
echo Ce script bombarde l'infrastructure AWS via l'Application Load Balancer (ALB),
echo sature le CPU des EC2 (t3.micro) et declenche la creation d'une 3eme instance !
echo.
echo [1] Test Auto Scaling COMPLET (Recommande - 40 utilisateurs, 75 secondes)
echo     - Fait monter le CPU a plus de 50%% et declenche la 3eme instance EC2
echo.
echo [2] Test Rapide de resilience ALB (30 utilisateurs, 25 secondes)
echo.
echo [3] Test Personnalise (choisir le nombre d'utilisateurs et la duree)
echo.

set /p CHOIX="Votre choix [1, 2 ou 3 - Defaut: 1] : "
if "%CHOIX%"=="" set CHOIX=1

if "%CHOIX%"=="1" (
    set USERS=40
    set DURATION=75
    goto LANCER
)
if "%CHOIX%"=="2" (
    set USERS=30
    set DURATION=25
    goto LANCER
)

set /p USERS="Nombre d'utilisateurs simultanes [Defaut: 40] : "
if "%USERS%"=="" set USERS=40

set /p DURATION="Duree du test en secondes [Defaut: 75] : "
if "%DURATION%"=="" set DURATION=75

:LANCER
echo.
echo ======================================================================
echo Lancement du test avec %USERS% utilisateurs pendant %DURATION% secondes...
echo ======================================================================
echo.

python "%~dp0scripts\load_test.py" --users %USERS% --duration %DURATION%

echo.
echo ======================================================================
echo Test termine. Appuyez sur une touche pour fermer cette fenetre.
echo ======================================================================
pause
