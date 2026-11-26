@echo off
setlocal enabledelayedexpansion
title 关闭Copybook Studio服务
cd /d "%~dp0"

echo ==========================================
echo    关闭Copybook Studio服务
echo ==========================================
echo.

rem 1) 先请服务自己退出（不受进程权限影响）
curl -s -X POST -m 3 http://127.0.0.1:5180/api/shutdown >nul 2>nul
ping -n 2 127.0.0.1 >nul

rem 2) 再按 pid 文件杀进程（兼容没有关闭接口的旧版本）
if exist ".server.pid" (
    set /p PID=<.server.pid
    taskkill /f /pid !PID! >nul 2>nul
)

rem 3) 还占着端口，就按端口查真实进程号再杀
netstat -ano | findstr /c:":5180" | findstr /c:"LISTENING" >nul
if not errorlevel 1 (
    for /f "tokens=5" %%p in ('netstat -ano ^| findstr /c:":5180" ^| findstr /c:"LISTENING"') do (
        if not "%%p"=="0" (
            echo 结束占用端口的进程 %%p
            taskkill /f /pid %%p >nul 2>nul
            if errorlevel 1 (
                powershell -NoProfile -Command "Stop-Process -Id %%p -Force -ErrorAction SilentlyContinue" >nul 2>nul
            )
        )
    )
    ping -n 3 127.0.0.1 >nul
)

del /q ".server.pid" >nul 2>nul

netstat -ano | findstr /c:":5180" | findstr /c:"LISTENING" >nul
if errorlevel 1 (
    echo 已关闭。
) else (
    echo [提示] 端口 5180 仍被占用，该进程权限较高，请用任务管理器结束 node.exe。
)

echo.
pause
