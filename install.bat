@echo off
chcp 65001 >nul
setlocal

echo ==================================================================
echo   AI Agent of Ventilation — Установка и запуск (Windows)
echo ==================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ОШИБКА] Node.js не найден. Установите Node.js 20+ с https://nodejs.org/
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js: %NODE_VER%

echo.
echo [1/3] Установка зависимостей проекта...
cd /d "%~dp0"
call npm install
if %errorlevel% neq 0 (
  echo [ОШИБКА] Не удалось установить зависимости npm.
  pause
  exit /b 1
)

echo.
echo [2/3] Сборка приложения (PWA)...
call npm run build
if %errorlevel% neq 0 (
  echo [ОШИБКА] Ошибка сборки приложения.
  pause
  exit /b 1
)

where ollama >nul 2>nul
if %errorlevel% equ 0 (
  echo [OK] Обнаружена локальная Ollama.
) else (
  echo [INFO] Ollama не установлена — будет использоваться анализ OCG-слоев PDF и движок СП/ГОСТ.
  echo        Для подключения ИИ установите https://ollama.com и выполните: ollama pull qwen2.5:7b
)

echo.
echo [3/3] Запуск приложения на http://localhost:3000 ...
echo       В интерфейсе нажмите «Установить приложение», чтобы закрепить ярлык на рабочем столе.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev
endlocal
