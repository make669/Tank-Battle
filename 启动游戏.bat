@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动《像素铁甲：肉鸽坦克》本地服务...
echo 启动后将自动打开浏览器；关闭此窗口即可停止服务。
echo.
start "" cmd /c "timeout /t 1 /nobreak >nul && start http://localhost:8080"
node server.js
pause
