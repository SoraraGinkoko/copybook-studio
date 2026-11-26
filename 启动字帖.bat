@echo off
setlocal
title Copybook Studio
cd /d "%~dp0"

echo ==========================================
echo    Copybook Studio
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [错误] 没有找到 Node.js。
    echo 请先安装：https://nodejs.org
    echo.
    pause
    exit /b 1
)

if not exist "node_modules\pdf-lib\package.json" (
    echo [1/2] 首次运行，正在安装依赖...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo [错误] 依赖安装失败，请检查网络后重试。
        pause
        exit /b 1
    )
    echo.
)

echo [2/2] 正在启动服务...
echo.
echo    地址：http://127.0.0.1:5180
echo    关闭本窗口即停止服务。
echo.

set ZITIE_OPEN=1
node server.js

echo.
echo 本次启动已结束。如果浏览器能打开，说明服务已在另一个窗口运行中。
pause
