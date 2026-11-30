import React, { useState } from 'react';
import {
  Sparkles,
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
  onAnalyzeWithLlm
}) {
  const [showLlmSettings, setShowLlmSettings] = useState(false);

  const isConnected = llmStatus?.connected;
  const isAnalyzing = llmStatus?.analyzing;
  const isChecking = llmStatus?.checking;
  const availableModels = llmStatus?.models || [];

  return (
    <header className="px-6 py-3 bg-[#0b192c] border-b border-[#1e3a5f] flex flex-wrap items-center justify-between gap-3 shrink-0 relative">
      <div>
        <h1 className="text-lg font-bold text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          ИИ-агент для расчета вентиляции и ХОВС
        </h1>
        <p className="text-xs text-slate-400">
          Высота этажа Δh = {currentNetHeight} м • Локальный анализ плана (Ollama + OCG-слои PDF)
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Настройка и статус локальной LLM (Ollama) */}
        <div className="relative">
          <button
            onClick={() => setShowLlmSettings(!showLlmSettings)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all ${
              isConnected
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                : 'bg-slate-800/80 text-slate-300 border-[#1e3a5f] hover:border-amber-500/50'
            }`}
            title={isConnected ? `Подключено к ${llmStatus.activeEndpoint}` : (llmStatus?.error || 'Ollama не подключена')}
          >
            {isConnected ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>{isConnected ? `Ollama (${llmConfig?.model})` : 'Ollama: офлайн'}</span>
            <SlidersHorizontal className="w-3 h-3 opacity-70" />
          </button>

          {showLlmSettings && (
            <div className="absolute right-0 mt-2 w-80 p-4 rounded-2xl bg-[#0b192c] border border-[#1e3a5f] shadow-2xl z-50 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[#1e3a5f] pb-2">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-purple-400" /> Локальная LLM (Ollama)
                </span>
                <button
                  onClick={onCheckLlm}
                  disabled={isChecking}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-[#1e3a5f] text-[11px] font-semibold flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} /> Проверить
                </button>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Адрес сервера Ollama (прокси /ollama или URL):
                </label>
                <input
                  type="text"
                  value={llmConfig?.endpoint || '/ollama'}
                  onChange={(e) => onUpdateLlmConfig({ endpoint: e.target.value })}
                  placeholder="/ollama или http://localhost:11434"
                  className="w-full bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Модель LLM:
                </label>
                {availableModels.length > 0 ? (
                  <select
                    value={llmConfig?.model || ''}
                    onChange={(e) => onUpdateLlmConfig({ model: e.target.value })}
                    className="w-full bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500"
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
                    className="w-full bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-2.5 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500"
                  />
                )}
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(llmConfig?.autoAnalyzeOnUpload)}
                  onChange={(e) => onUpdateLlmConfig({ autoAnalyzeOnUpload: e.target.checked })}
                  className="rounded accent-purple-500"
                />
                <span>Автоматически запускать LLM при загрузке PDF</span>
              </label>

              <div className={`p-2 rounded-xl text-[11px] border ${
                isConnected
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}>
                {isConnected
                  ? `Подключено (${llmStatus.activeEndpoint}). Доступно моделей: ${availableModels.length}.`
                  : `Сервер недоступен: ${llmStatus?.error || 'Запустите ollama serve локально'}. При офлайне работают OCG-слои PDF.`}
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => setShowLlmSettings(false)}
                  className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                >
                  Готово
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Кнопка запуска LLM-анализа плана */}
        {hasRooms && (
          <button
            onClick={onAnalyzeWithLlm}
            disabled={isAnalyzing}
            className="px-3 py-1.5 rounded-xl font-bold text-xs bg-purple-600/25 hover:bg-purple-600/35 disabled:opacity-60 text-purple-200 border border-purple-500/50 flex items-center gap-1.5 transition-all"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>LLM ({llmStatus?.progress || '...'})</span>
              </>
            ) : (
              <>
                <Bot className="w-3.5 h-3.5" />
                <span>Анализ плана LLM</span>
              </>
            )}
          </button>
        )}

        {/* Селектор этажей */}
        <select
          value={activeFloorId}
          onChange={(e) => onSelectFloorId(e.target.value)}
          className="bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-3 py-1.5 text-xs font-semibold text-emerald-300 outline-none focus:border-emerald-500"
        >
          {floors.map(f => (
            <option key={f.id} value={f.id}>
              {f.name} (Δh = {calcNetHeight(f)} м)
            </option>
          ))}
        </select>

        {/* Кнопка загрузки демо-плана */}
        {!hasRooms && (
          <button
            onClick={onLoadDemoRooms}
            className="px-3 py-1.5 rounded-xl font-semibold text-xs bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 transition-all"
          >
            <Grid className="w-3.5 h-3.5" /> Загрузить демо-план
          </button>
        )}

        {/* Загрузка PDF */}
        <label className="cursor-pointer px-3.5 py-1.5 rounded-xl font-semibold text-xs bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/40 flex items-center gap-1.5 transition-all">
          <UploadCloud className="w-3.5 h-3.5" />
          {cadFile ? cadFile.name.slice(0, 16) + '...' : 'Загрузить PDF-план'}
          <input type="file" accept=".pdf" onChange={onPdfSelect} className="hidden" />
        </label>

        {/* Выгрузка в Excel */}
        <button
          onClick={onExportExcel}
          className="px-4 py-1.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 transition-all"
        >
          <Download className="w-3.5 h-3.5" /> Скачать Excel
        </button>
      </div>
    </header>
  );
}
