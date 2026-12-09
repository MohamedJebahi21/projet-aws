@echo off
title Test de Charge et Auto Scaling - CineTrekker AWS 3-Tiers
color 0E

echo ======================================================================
echo    TEST DE CHARGE MULTI-UTILISATEURS ET AUTO SCALING (CINETREKKER)
echo ======================================================================
echo.
echo Ce script bombarde l'infrastructure AWS via l'Application Load Balancer (ALB),
echo sature le CPU des EC2 (t3.micro) et declenche l'Auto Scaling.
echo.

set /p USERS="Nombre d'utilisateurs simultanes [Defaut: 50] : "
if "%USERS%"=="" set USERS=50

set /p DURATION="Duree du test en secondes [Defaut: 75] : "
if "%DURATION%"=="" set DURATION=75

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
