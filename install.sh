#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# AI Agent of Ventilation — Установщик и запуск настольного приложения (macOS/Linux)
# ==============================================================================

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-3000}"

echo "=================================================================="
echo "  AI Agent of Ventilation — Установка и запуск (macOS / Linux)"
echo "=================================================================="
echo ""

# 1. Проверка Node.js
if ! command -v node >/dev/null 2>&1; then
  echo "[ОШИБКА] Node.js не найден. Установите Node.js 20+ с https://nodejs.org/"
  exit 1
fi

NODE_VER="$(node -v)"
echo "[OK] Node.js: ${NODE_VER}"

# 2. Установка зависимостей
echo ""
echo "[1/3] Установка зависимостей проекта..."
cd "${APP_DIR}"
npm install

# 3. Сборка приложения (PWA + оптимизированный бандл)
echo ""
echo "[2/3] Сборка приложения..."
npm run build

# 4. Проверка локальной Ollama (опционально)
echo ""
if command -v ollama >/dev/null 2>&1; then
  echo "[OK] Обнаружена локальная Ollama ($(ollama --version 2>/dev/null || echo 'installed'))."
  if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
    echo "[INFO] Запускаю фоновую службу ollama serve..."
    nohup ollama serve >/tmp/hvac-ollama.log 2>&1 &
    sleep 2
  fi
else
  echo "[INFO] Ollama не установлена — приложение будет работать с разбором OCG-слоев PDF и базой СП/ГОСТ."
  echo "       Для локальной ИИ-модели установите https://ollama.com и выполните: ollama pull qwen2.5:7b"
fi

# 5. Запуск сервера и открытие окна приложения
echo ""
echo "[3/3] Запуск AI Agent of Ventilation на http://localhost:${PORT} ..."
echo "      Вы можете установить приложение как отдельное окно (PWA) через кнопку «Установить приложение» в меню."
echo ""

(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "http://localhost:${PORT}"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:${PORT}"
  fi
) &

exec npm run dev
