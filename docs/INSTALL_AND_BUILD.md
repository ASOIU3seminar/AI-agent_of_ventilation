# Руководство по сборке и локальной установке

Документ описывает все способы развертывания **AI Agent of Ventilation**:
1. Автономное настольное приложение (`.exe`, `.dmg`, `.AppImage`, `.deb` для `x64` и `arm64`).
2. Быстрая локальная установка в режиме веб-приложения / PWA.
3. Подключение локальной нейросети **Ollama**.
4. Опциональный запуск серверного стека (.NET 8 + PostgreSQL через Docker).

---

## 1. Предварительные требования

| Компонент | Версия | Зачем нужен |
|---|---|---|
| **Node.js** | `20.x` или `22.x` LTS | Сборка фронтенда, запуск тестов и сборка Electron-установщиков |
| **npm** | `10.x+` (входит в Node.js) | Управление пакетами |
| **Ollama** *(опционально)* | актуальная | Локальный ИИ-анализ чертежей (`qwen2.5:7b`) без отправки данных в облако |
| **Docker** *(опционально)* | `24+` | Только если требуется запуск .NET 8 API + PostgreSQL |

Проверьте установленные версии:
```bash
node -v
npm -v
```

Первичная установка зависимостей веб-приложения в корне проекта:
```bash
npm install
```

---

## 2. Сборка настольных установщиков (`.exe` / `.dmg` / `arm64` / `.AppImage`)

Настольная версия упаковывает собранный интерфейс (`frontend/dist`) внутрь **Electron**, поднимает встроенный локальный HTTP-сервер на `127.0.0.1` со случайным портом и автоматически проксирует запросы `/ollama/*` на локальный порт `11434`.

Все внешние ссылки на официальные нормативы (`docs.cntd.ru`, `base.garant.ru`, `consultant.ru`) открываются в системном браузере.

### Шаг 1. Установка инструментов Electron-сборки (однократно)
```bash
npm run desktop:install
```
> **Примечание:** Зависимости `electron` и `electron-builder` изолированы в папке `desktop/node_modules/`, чтобы не утяжелять веб-версию.

### Шаг 2. Локальный пробный запуск в окне Electron (без сборки установщика)
```bash
npm run desktop:start
```

### Шаг 3. Сборка установщиков под целевые платформы

Все готовые артефакты сохраняются в папку **`desktop/release/`**.

#### Windows (`.exe` — установщик NSIS и портативная версия)
```bash
# Сразу обе архитектуры (x64 + ARM64):
npm run desktop:build:win

# Только классический Windows x64 (Intel / AMD):
npm run desktop:build:win-x64

# Только Windows on ARM (Snapdragon X / ARM64):
npm run desktop:build:win-arm64
```
Выходные файлы в `desktop/release/`:
- `AI-Agent-Ventilation-2.0.0-win-x64.exe` — мастер установки NSIS с выбором папки и ярлыком на рабочем столе.
- `AI-Agent-Ventilation-2.0.0-win-arm64.exe` — нативная версия для Windows ARM64.

#### macOS (`.dmg` и `.zip` — Apple Silicon `arm64` и Intel `x64`)
> Сборку `.dmg` рекомендуется выполнять на macOS (Xcode Command Line Tools).
```bash
# Обе архитектуры (Apple Silicon + Intel):
npm run desktop:build:mac

# Только Apple Silicon (M1 / M2 / M3 / M4 — arm64):
npm run desktop:build:mac-arm64

# Только Intel Mac (x64):
npm run desktop:build:mac-x64
```
Выходные файлы в `desktop/release/`:
- `AI-Agent-Ventilation-2.0.0-mac-arm64.dmg`
- `AI-Agent-Ventilation-2.0.0-mac-x64.dmg`

**Запуск неподписанного `.dmg` на macOS (Gatekeeper):**
Если приложение не подписано Apple Developer ID, при первом запуске macOS может показать предупреждение. Чтобы разрешить запуск:
```bash
xattr -cr "/Applications/AI Agent of Ventilation.app"
```
либо откройте *Системные настройки → Конфиденциальность и безопасность → Все равно открыть*.

#### Linux (`.AppImage` и `.deb` — `x64` и `arm64`)
```bash
# Обе архитектуры (x64 + ARM64):
npm run desktop:build:linux

# Только x64 (обычные ПК и рабочие станции):
npm run desktop:build:linux-x64

# Только ARM64 (Raspberry Pi, ARM-ноутбуки и серверы):
npm run desktop:build:linux-arm64
```
Установка `.deb` пакета:
```bash
sudo dpkg -i desktop/release/AI-Agent-Ventilation-2.0.0-linux-amd64.deb
```
Запуск `.AppImage`:
```bash
chmod +x desktop/release/AI-Agent-Ventilation-2.0.0-linux-x64.AppImage
./desktop/release/AI-Agent-Ventilation-2.0.0-linux-x64.AppImage
```

---

## 3. Установка как PWA (без Electron)

Если вам не нужен `.exe`/`.dmg`, достаточно запустить локальный сервер и установить приложение через браузер (Chrome / Edge / Safari):

- **macOS / Linux:** `./install.sh`
- **Windows:** `install.bat`

Затем в левой боковой панели нажмите **«Установить приложение»** — браузер создаст отдельный системный ярлык и откроет инструмент в собственном окне с поддержкой офлайн-кэширования (Service Worker).

---

## 4. Настройка локальной нейросети Ollama (опционально)

Приложение полностью работоспособно и **без Ollama** (используются CAD-слои PDF, геометрический распознаватель санприборов и встроенный нормативный движок СП/ГОСТ).

Для подключения локального ИИ-агента:
1. Установите Ollama с [https://ollama.com](https://ollama.com).
2. Загрузите рекомендуемую модель (оптимальный баланс точности и скорости для ОВиК):
   ```bash
   ollama pull qwen2.5:7b
   ```
   *(Альтернативы для мощных ПК: `qwen2.5:14b`, `llama3.1:8b`, `deepseek-r1:8b`.)*
3. Убедитесь, что служба запущена:
   ```bash
   ollama serve
   ```
4. В приложении нажмите кнопку **«Локальная ИИ»** в шапке — индикатор перейдет в статус *«Подключено»*, и модель автоматически появится в списке.

Если Ollama работает на другом хосте или порте, перед запуском Electron-приложения можно задать переменные окружения:
```bash
OLLAMA_HOST=127.0.0.1 OLLAMA_PORT=11434 npm run desktop:start
```

---

## 5. Проверка качества (тесты и линтер)

Перед публикацией или сборкой установщика рекомендуется прогнать весь набор проверок:
```bash
npm test         # 213 автоматических тестов (нормы СП, матрица помещений, парсер PDF, смета, история)
npm run lint     # Проверка кода ESLint
npm run build    # Контрольная production-сборка Vite + PWA
```

---

## 6. Опциональный запуск .NET 8 Backend + PostgreSQL (Docker)

Если требуется корпоративное хранение проектов в PostgreSQL:
```bash
cd infrastructure
docker compose up --build -d
```
После запуска API доступен на порту, указанном в `infrastructure/docker-compose.yml`.

---

## 7. Решение частых проблем

| Проблема | Решение |
|---|---|
| `frontend/dist не найден` при запуске Electron | Сначала выполните `npm run build` в корне проекта (команды `npm run desktop:build:*` делают это автоматически). |
| В Electron не видна Ollama | Проверьте, запущена ли служба (`curl http://127.0.0.1:11434/api/tags`). Встроенный прокси обращается к `127.0.0.1:11434`. |
| Ошибка кросс-сборки Windows `.exe` на Linux/macOS | Установите `wine` (для NSIS) или собирайте Windows-версию непосредственно на Windows / через GitHub Actions `windows-latest`. |
| Ссылки ГОСТ/СП не открываются | В настольном режиме требуется доступ к интернету для перехода на `docs.cntd.ru` / `base.garant.ru`; сами таблицы кратностей и выдержки внутри раздела «История и ГОСТ/СП» работают **полностью офлайн**. |
