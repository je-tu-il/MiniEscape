@echo off
title MiniEscape - Serveur Local Escape Game
echo ========================================================
echo           MiniEscape - Serveur Local Escape Game
echo ========================================================
echo.
echo Verification des dependances...
if not exist "node_modules\" (
    echo Installation des modules Node.js...
    call npm install
)

echo.
echo Lancement du serveur local sur le port 3000...
start "" http://localhost:3000
start "" http://localhost:3000/admin.html

node server.js
pause
