import React, { useState } from 'react';
import {
  Grid,
  UploadCloud,
  Download,
  Bot,
  SlidersHorizontal,
  Loader2,
  RefreshCw,
  CheckCircle2,
  WifiOff
} from 'lucide-react';
import { calcNetHeight } from '../../utils/elevations.js';

export function Header({
  activeFloorId,
  onSelectFloorId,
  floors,
  currentNetHeight,
  cadFile,
  onPdfSelect,
  onLoadDemoRooms,
  onExportExcel,
  hasRooms,
  llmConfig,
  llmStatus,
  onUpdateLlmConfig,
  onCheckLlm,
  onAnalyzeWithLlm,
  projectName,
  projectSaveState
}) {
  const [showLlmSettings, setShowLlmSettings] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const isConnected = llmStatus?.connected;
  const isAnalyzing = llmStatus?.analyzing;
  const isChecking = llmStatus?.checking;
  const availableModels = llmStatus?.models || [];

  const handleFileInput = async (event) => {
    if (!event.target.files?.length) return;
    setIsUploading(true);
    try {
      await onPdfSelect(event);
    } finally {
      event.target.value = '';
      setIsUploading(false);
    }
  };

  return (
    <header className="px-6 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 relative">
      <div className="min-w-0">
        <h1 className="text-base font-bold text-slate-900 tracking-tight truncate">
          Проверка расчетов ИИ-агента вентиляции
        </h1>
        <p className="text-xs text-slate-500 mt-0.5 truncate">
          <span className="font-semibold text-slate-700">{projectName || 'Новый проект'}</span> · Этаж Δh = <span className="font-mono tabular-nums text-slate-700">{currentNetHeight} м</span> · {projectSaveState === 'saving' ? 'Сохранение…' : projectSaveState === 'saved' ? 'Сохранено локально' : 'Локальное хранение'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Настройка локальной LLM (Ollama) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLlmSettings(!showLlmSettings)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              isConnected
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
            title={isConnected ? `Подключено к ${llmStatus.activeEndpoint}` : (llmStatus?.error || 'Ollama не подключена')}
          >
            {isConnected ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{isConnected ? `Ollama: ${llmConfig?.model}` : 'Ollama: офлайн'}</span>
            <SlidersHorizontal className="w-3 h-3 text-slate-400" />
          </button>

          {showLlmSettings && (
            <div className="absolute right-0 mt-2 w-80 p-4 rounded-xl bg-white border border-slate-200 shadow-lg z-50 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <span className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-[#0F4C81]" /> Локальный ИИ-агент (Ollama)
                </span>
                <button
                  type="button"
                  onClick={onCheckLlm}
                  disabled={isChecking}
                  className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                >
                  <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} /> Проверить
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Адрес сервера Ollama (/ollama или URL):
                </label>
                <input
                  type="text"
                  value={llmConfig?.endpoint || '/ollama'}
                  onChange={(e) => onUpdateLlmConfig({ endpoint: e.target.value })}
                  placeholder="/ollama или http://localhost:11434"
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-mono outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Модель LLM:
                </label>
                {availableModels.length > 0 ? (
                  <select
                    value={llmConfig?.model || ''}
                    onChange={(e) => onUpdateLlmConfig({ model: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-mono outline-none focus:border-[#0F4C81]"
                  >
                    {availableModels.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                    {!availableModels.includes(llmConfig?.model) && llmConfig?.model && (
                      <option value={llmConfig.model}>{llmConfig.model} (вручную)</option>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={llmConfig?.model || 'qwen2.5:7b'}
                    onChange={(e) => onUpdateLlmConfig({ model: e.target.value })}
                    placeholder="qwen2.5:7b / llama3.1:8b"
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 font-mono outline-none focus:border-[#0F4C81]"
                  />
                )}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-slate-700">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Автоанализ после загрузки включён. Сначала выполняется расчёт по СП, затем — локальная Ollama, если она доступна.</span>
              </div>

              <div className={`p-2.5 rounded-lg text-[11px] border ${
                isConnected
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}>
                {isConnected
                  ? `Подключено (${llmStatus.activeEndpoint}). Доступно моделей: ${availableModels.length}.`
                  : `Сервер недоступен: ${llmStatus?.error || 'Запустите ollama serve локально'}. Доступен детерминированный разбор OCG-слоев PDF.`}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowLlmSettings(false)}
                  className="px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                >
                  Готово
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Кнопка запуска анализа ИИ-агентом */}
        {hasRooms && (
          <button
            type="button"
            onClick={onAnalyzeWithLlm}
            disabled={isAnalyzing}
            className="px-3 py-1.5 rounded-lg font-semibold text-xs bg-orange-50/60 hover:bg-orange-50 disabled:opacity-50 text-orange-800 border border-orange-200/90 flex items-center gap-1.5 transition-colors"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-600" />
                <span>ИИ ({llmStatus?.progress || '...'})</span>
              </>
            ) : (
              <>
                <Bot className="w-3.5 h-3.5 text-orange-600" />
                <span>Запросить ИИ-агент</span>
              </>
            )}
          </button>
        )}

        {/* Селектор этажей */}
        <select
          value={activeFloorId}
          onChange={(e) => onSelectFloorId(e.target.value)}
          aria-label="Выбор этажа"
          className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-sky-600"
        >
          {floors.map(f => (
            <option key={f.id} value={f.id}>
              {f.name} (Δh = {calcNetHeight(f)} м)
            </option>
          ))}
        </select>

        {/* Загрузка демо-плана */}
        {!hasRooms && (
          <button
            type="button"
            onClick={onLoadDemoRooms}
            className="px-3 py-1.5 rounded-lg font-semibold text-xs bg-sky-50/70 hover:bg-sky-50 text-sky-800 border border-sky-200 flex items-center gap-1.5 transition-colors"
          >
            <Grid className="w-3.5 h-3.5 text-sky-600" /> Загрузить демо-план
          </button>
        )}

        {/* Загрузка PDF */}
        <label className={`px-3 py-1.5 rounded-lg font-semibold text-xs bg-white text-slate-800 border border-slate-300 flex items-center gap-1.5 transition-colors ${isUploading ? 'opacity-60 cursor-wait' : 'cursor-pointer hover:bg-sky-50/50'}`}>
          {isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" /> : <UploadCloud className="w-3.5 h-3.5 text-sky-600" />}
          <span className="max-w-[140px] truncate">{isUploading ? 'Анализ PDF…' : (cadFile ? cadFile.name : 'Загрузить PDF-планы')}</span>
          <input type="file" accept=".pdf" multiple disabled={isUploading} onChange={handleFileInput} className="hidden" />
        </label>

        {/* Выгрузка Excel */}
        <button
          type="button"
          onClick={onExportExcel}
          className="px-3.5 py-1.5 rounded-lg font-semibold text-xs bg-[#0369A1] hover:bg-[#075985] text-white flex items-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5" /> Экспорт ХОВС
        </button>
      </div>
    </header>
  );
}
