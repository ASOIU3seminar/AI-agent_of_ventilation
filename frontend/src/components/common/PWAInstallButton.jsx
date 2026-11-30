import React, { useState } from 'react';
import { Download, MonitorDown, X, CheckCircle2, Terminal, Share } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall.js';

export function PWAInstallButton({ compact = false }) {
  const { canNativeInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  const handleClick = async () => {
    if (canNativeInstall) {
      await promptInstall();
      return;
    }
    setShowModal(true);
  };

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
        <span className="truncate">Установлено как приложение</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Установить приложение на устройство"
        className={`w-full flex items-center ${
          compact ? 'justify-center p-2' : 'justify-center gap-2 px-3 py-2'
        } rounded-lg text-xs font-semibold border border-[#0F4C81] bg-[#0F4C81] text-white hover:bg-[#0B3A63] transition-colors`}
      >
        <MonitorDown className="w-4 h-4 shrink-0" />
        {!compact && <span>Установить приложение</span>}
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0F4C81]/10 text-[#0F4C81] flex items-center justify-center">
                  <MonitorDown className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Установка AI Agent of Ventilation
                  </h3>
                  <p className="text-xs text-slate-500">
                    Настольное PWA-приложение или локальный установщик с Ollama
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="Закрыть окно установки"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              {isIOS ? (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Share className="w-3.5 h-3.5 text-[#0F4C81]" /> Установка на iPhone / iPad (Safari)
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600">
                    <li>Нажмите кнопку «Поделиться» в нижней панели Safari.</li>
                    <li>Выберите пункт «На экран «Домой»».</li>
                    <li>Подтвердите — приложение откроется как отдельная программа.</li>
                  </ol>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-[#0F4C81]" /> Быстрая установка через браузер (Chrome / Edge)
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Откройте приложение в отдельной вкладке браузера и нажмите значок установки в адресной строке (справа) — система создаст ярлык на рабочем столе и в меню «Пуск» / Applications с поддержкой офлайн-работы.
                  </p>
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-2.5">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#0F4C81]" /> Локальный установщик (Windows / macOS / Linux)
                </div>
                <p className="text-slate-600 leading-relaxed">
                  В корне репозитория подготовлены готовые скрипты автоустановки, которые проверяют Node.js, ставят зависимости, собирают PWA и подключают локальную Ollama:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500 font-sans text-[10px] font-semibold uppercase mb-1">Windows</div>
                    <div className="text-slate-900 font-semibold">install.bat</div>
                    <div className="text-slate-500 font-sans text-[10px] mt-0.5">Двойной клик в папке проекта</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-500 font-sans text-[10px] font-semibold uppercase mb-1">macOS / Linux</div>
                    <div className="text-slate-900 font-semibold">./install.sh</div>
                    <div className="text-slate-500 font-sans text-[10px] mt-0.5">Запуск в терминале</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-1.5 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-xs font-semibold transition-colors"
              >
                Понятно
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
