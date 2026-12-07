import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  Bot,
  Layers,
  BookOpen,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Flag,
  Check,
  Sigma
} from 'lucide-react';

export function RoomInspector({
  selectedRoom,
  onUpdateRoom,
  onVerifyRoom,
  onOpenNormative,
  onAiValidate,
  onGoToEstimate,
  grandTotal,
  dedicated = false
}) {
  const [showOverridePanel, setShowOverridePanel] = useState(false);

  const catId = selectedRoom?.categoryId;
  const isSanitary = catId === 'bathroom';
  const isOffice = catId === 'office';
  const hasOccupancyBreakdown = selectedRoom?.permanentPeople !== undefined || selectedRoom?.temporaryPeople !== undefined;
  const legacyPeople = Math.max(0, Number(selectedRoom?.peopleCount) || 0);
  const displayedPermanentPeople = selectedRoom?.permanentPeople ?? (hasOccupancyBreakdown || selectedRoom?.occupancyMode === 'temporary' ? 0 : legacyPeople);
  const displayedTemporaryPeople = selectedRoom?.temporaryPeople ?? (hasOccupancyBreakdown || selectedRoom?.occupancyMode !== 'temporary' ? 0 : legacyPeople);
  const isParking = catId === 'parking' && !(selectedRoom?.rawName || '').toLowerCase().includes('рампа');
  const isRamp = catId === 'parking' && (selectedRoom?.rawName || '').toLowerCase().includes('рампа');
  const isThermalTech = catId === 'server' || catId === 'electrical' || (catId === 'technical' && !selectedRoom?.normalizedType?.includes('ДЭС'));
  const isKitchen = catId === 'kitchen';
  const isVentChamber = catId === 'ventilation';
  const isSmokeOrVestibule = catId === 'smokeLock' || (catId === 'common' && (selectedRoom?.rawName || '').toLowerCase().includes('тамбур'));

  const vStatus = selectedRoom?.verificationStatus || 'pending';
  const variants = selectedRoom?.calculationVariants || [];
  const normSources = selectedRoom?.normSources || [];
  const areaSourceLabel = {
    explication: 'Экспликация PDF',
    plan: 'Подпись на плане',
    manual: 'Ручная правка инженера',
    estimated: 'Оценка по геометрии — требует подтверждения'
  }[selectedRoom?.areaSource] || 'Источник не указан — проверьте по экспликации';

  const auditStyle = selectedRoom?.auditStatus === 'critical'
    ? { cls: 'bg-red-50 text-red-800 border-red-200', icon: XCircle, text: 'Критично' }
    : selectedRoom?.auditStatus === 'warning'
    ? { cls: 'bg-orange-50 text-orange-800 border-orange-200', icon: AlertTriangle, text: 'Требует внимания' }
    : { cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', icon: CheckCircle2, text: 'Соответствует СП' };

  const AuditIcon = auditStyle.icon;

  return (
    <div className={`rounded-xl bg-white border border-slate-200 flex flex-col justify-between overflow-y-auto ${
      dedicated
        ? 'w-full md:w-80 lg:w-96 md:h-full shrink-0'
        : 'col-span-12 lg:col-span-4 max-h-[760px]'
    }`}>
      {selectedRoom ? (
        <div className="p-5 space-y-4">
          {/* Заголовок проверяемого помещения */}
          <div className="border-b border-slate-200 pb-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                Проверка ИИ · {selectedRoom.systemTag}
              </span>
              <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold flex items-center gap-1 ${auditStyle.cls}`}>
                <AuditIcon className="w-3 h-3" /> {auditStyle.text}
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-1">
              Помещение № {selectedRoom.number}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-snug">
              {selectedRoom.rawName}
            </p>
            <div className="mt-2 flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500">
              <span>S = {selectedRoom.area} м²</span>
              <span>·</span>
              <span>H = {selectedRoom.height} м</span>
              <span>·</span>
              <span>V = {selectedRoom.volume} м³</span>
            </div>
            <div className={`mt-2 text-[11px] ${selectedRoom.areaSource === 'estimated' || !selectedRoom.areaSource ? 'text-amber-700' : 'text-slate-500'}`}>
              Источник площади: <span className="font-semibold">{areaSourceLabel}</span>
            </div>
          </div>

          {/* 1. ВЕРДИКТ ПРОВЕРЯЮЩЕГО (ГЛАВНОЕ ДЕЙСТВИЕ ЧЕЛОВЕКА) */}
          <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                Вердикт проверки расчета ИИ
              </span>
              <span className={`text-[11px] font-semibold ${
                vStatus === 'verified'
                  ? 'text-emerald-700'
                  : vStatus === 'flagged'
                  ? 'text-orange-700'
                  : 'text-slate-500'
              }`}>
                {vStatus === 'verified'
                  ? 'Подтверждено'
                  : vStatus === 'flagged'
                  ? 'Отмечено расхождение'
                  : 'Ожидает проверки'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onVerifyRoom('verified', selectedRoom.reviewerNote || '')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                  vStatus === 'verified'
                    ? 'bg-[#15803D] text-white border-[#15803D]'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-800'
                }`}
              >
                <Check className="w-3.5 h-3.5" /> Подтвердить
              </button>
              <button
                type="button"
                onClick={() => {
                  onVerifyRoom('flagged', selectedRoom.reviewerNote || '');
                  setShowOverridePanel(true);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors ${
                  vStatus === 'flagged'
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-orange-400 hover:text-orange-700'
                }`}
              >
                <Flag className="w-3.5 h-3.5" /> Расхождение
              </button>
            </div>

            <input
              type="text"
              value={selectedRoom.reviewerNote || ''}
              onChange={(e) => onUpdateRoom('reviewerNote', e.target.value)}
              placeholder="Комментарий проверяющего (например: на плане 2 унитаза, а не 3)..."
              className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-sky-500"
            />
          </div>

          {/* 2. ИТОГОВЫЙ РАСЧЕТ ИИ-АГЕНТА (ПРИТОК ГОЛУБОЙ / ВЫТЯЖКА ОРАНЖЕВАЯ) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                Принятый расчет ИИ-агента
              </span>
              <button
                type="button"
                onClick={() => onOpenNormative && onOpenNormative(selectedRoom.normCode)}
                className="text-[11px] font-semibold text-sky-700 hover:underline flex items-center gap-1"
              >
                <BookOpen className="w-3 h-3" /> Сверить в ГОСТ/СП
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-lg bg-sky-50/60 border border-sky-200/80">
                <div className="text-[11px] font-medium text-sky-800/80">Приток (Lпр / Kпр)</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-sky-700">
                  {selectedRoom.requiredSupplyAir} <span className="text-xs font-normal text-sky-700/70">м³/ч</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-600">
                  Kпр = {selectedRoom.supplyExchangeRate} ч⁻¹
                </div>
              </div>
              <div className="p-3 rounded-lg bg-orange-50/60 border border-orange-200/80">
                <div className="text-[11px] font-medium text-orange-800/80">Вытяжка (Lвыт / Kвыт)</div>
                <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-orange-700">
                  {selectedRoom.requiredExhaustAir} <span className="text-xs font-normal text-orange-700/70">м³/ч</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-600">
                  Kвыт = {selectedRoom.exhaustExchangeRate} ч⁻¹
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Категория ИИ:</span>
                <span className="font-semibold text-slate-900 text-right">{selectedRoom.normalizedType}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Норматив:</span>
                <span className="font-semibold text-sky-700 text-right">{selectedRoom.normCode}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Принятые условия:</span>
                <span className="text-slate-700 text-right">{selectedRoom.conditionsSummary}</span>
              </div>
              <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 leading-relaxed">
                {selectedRoom.normCitation}
              </div>
              <div className="p-2 rounded-md bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-900 break-words">
                {selectedRoom.calculationFormula}
              </div>

              {/* Официальные ссылки на источники */}
              {normSources.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Ссылки на официальные источники
                  </div>
                  <div className="space-y-1">
                    {normSources.slice(0, 3).map((src, idx) => (
                      <a
                        key={`${src.url}-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-sky-50/40 hover:bg-sky-50 border border-sky-200/70 text-[11px] text-sky-800 transition-colors"
                      >
                        <span className="truncate font-medium">
                          <span className="font-mono font-semibold text-sky-900">{src.code}</span>
                          {' · '}
                          {src.label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-600 shrink-0">
                          {src.publisher}
                          <ExternalLink className="w-3 h-3" />
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. ОБЯЗАТЕЛЬНЫЙ БЛОК: ВСЕ ВАРИАНТЫ РАСЧЕТА ИИ (ФОРМУЛЫ С ЧИСЛАМИ) */}
          {variants.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Sigma className="w-3.5 h-3.5 text-orange-600" />
                  Все варианты расчета ({variants.length})
                </span>
                <span className="text-[10px] font-medium text-slate-500">
                  Формулы с числами
                </span>
              </div>

              <div className="space-y-2">
                {variants.map((v, idx) => (
                  <div
                    key={v.id || idx}
                    className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                      v.selected
                        ? 'bg-sky-50/50 border-sky-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-slate-900 text-[11px] leading-snug">
                        <span className="font-mono text-slate-400 mr-1">{idx + 1}.</span>
                        {v.label}
                      </div>
                      {v.selected ? (
                        <span className="px-1.5 py-0.5 rounded bg-sky-700 text-white text-[10px] font-semibold shrink-0">
                          Принято ИИ
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200/80 text-[10px] font-semibold shrink-0">
                          Альтернатива
                        </span>
                      )}
                    </div>

                    <div className="p-2 rounded bg-white border border-slate-200/90 font-mono text-[11px] text-slate-900 break-words leading-relaxed">
                      {v.formula}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2.5 font-mono tabular-nums">
                        <span className="text-sky-700 font-semibold">
                          П: {v.supply} м³/ч <span className="text-slate-400 font-normal">(K={v.supplyK})</span>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span className="text-orange-700 font-semibold">
                          В: {v.exhaust} м³/ч <span className="text-slate-400 font-normal">(K={v.exhaustK})</span>
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {v.normRef}
                      </span>
                    </div>

                    {v.note && (
                      <div className="text-[10px] text-slate-500 leading-snug">
                        {v.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. ДОКАЗАТЕЛЬНАЯ БАЗА ИИ (ВЕКТОРНЫЕ СЛОИ PDF + ОТВЕТ OLLAMA) */}
          {selectedRoom.planEvidence?.hasVectorLayers && (
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs space-y-2">
              <div className="flex items-center justify-between text-slate-800 font-semibold text-[11px]">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-sky-600" /> Распознано на слоях PDF
                </span>
                <span className="font-mono text-slate-400">
                  R={selectedRoom.planEvidence.searchRadius || 0}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <div className="bg-white border border-slate-200 rounded-md px-2 py-1">
                  <span className="text-slate-500 block text-[10px]">Санприборы</span>
                  <strong className="text-slate-900 font-mono">{selectedRoom.planEvidence.sanitaryClusters || 0}</strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-md px-2 py-1">
                  <span className="text-slate-500 block text-[10px]">Мебель</span>
                  <strong className="text-slate-900 font-mono">{selectedRoom.planEvidence.furnitureClusters || 0}</strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-md px-2 py-1">
                  <span className="text-slate-500 block text-[10px]">Окна / Двери</span>
                  <strong className="text-slate-900 font-mono">
                    {selectedRoom.planEvidence.windowCount || 0} / {selectedRoom.planEvidence.doorCount || 0}
                  </strong>
                </div>
              </div>
              {selectedRoom.planEvidence.fixtureBreakdown && (
                <div className="bg-white border border-sky-200/80 rounded-md px-2.5 py-2 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-sky-800">
                    <span>Распознанные приборы по плану</span>
                    <span className="text-slate-400 font-normal">
                      {selectedRoom.planEvidence.fixtureBreakdown.method === 'ocg_sublayers'
                        ? 'CAD-подслои'
                        : selectedRoom.planEvidence.fixtureBreakdown.method === 'plan_marks'
                        ? 'Марки плана'
                        : selectedRoom.planEvidence.fixtureBreakdown.method === 'vector_geometry'
                        ? 'Геометрия bbox'
                        : 'Кластеры'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-800">
                    <span>Унит.: <strong>{selectedRoom.planEvidence.fixtureBreakdown.toilets || 0}</strong></span>
                    <span>Писс.: <strong>{selectedRoom.planEvidence.fixtureBreakdown.urinals || 0}</strong></span>
                    <span>Душ.: <strong>{selectedRoom.planEvidence.fixtureBreakdown.showers || 0}</strong></span>
                    <span>Раков.: <strong>{selectedRoom.planEvidence.fixtureBreakdown.sinks || 0}</strong></span>
                  </div>
                </div>
              )}
              {selectedRoom.planEvidence.nearbyNotes?.length > 0 && (
                <div className="text-[11px] text-slate-500 truncate" title={selectedRoom.planEvidence.nearbyNotes.join(' · ')}>
                  Надписи плана: <span className="text-slate-700">{selectedRoom.planEvidence.nearbyNotes.join(' · ')}</span>
                </div>
              )}
            </div>
          )}

          {(selectedRoom.llmAnalyzed || selectedRoom.planInferenceNote) && (
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-[11px]">
                <Bot className="w-3.5 h-3.5 text-orange-600" />
                {selectedRoom.llmAnalyzed ? `Комментарий LLM (${selectedRoom.llmModel || 'Ollama'})` : 'Вывод по CAD-слоям'}
              </div>
              <div className="text-[11px] text-slate-700 leading-relaxed">
                {selectedRoom.llmAnalyzed ? selectedRoom.llmReasoning : selectedRoom.planInferenceNote}
              </div>
              {selectedRoom.llmAnalyzed && selectedRoom.llmSupplyK !== undefined && selectedRoom.llmExhaustK !== undefined && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 pt-1.5 border-t border-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedRoom.useLlmRates)}
                    onChange={(e) => onUpdateRoom('useLlmRates', e.target.checked)}
                    className="rounded accent-sky-700"
                  />
                  <span>
                    Применить кратность LLM (Kпр={selectedRoom.llmSupplyK} / Kвыт={selectedRoom.llmExhaustK})
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Замечания автоматической самопроверки */}
          {selectedRoom.auditFindings && selectedRoom.auditFindings.length > 0 && (
            <div className="space-y-1.5">
              {selectedRoom.auditFindings.map((f, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                    f.severity === 'critical'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : f.severity === 'warning'
                      ? 'bg-orange-50 border-orange-200 text-orange-900'
                      : 'bg-sky-50/40 border-sky-200/70 text-slate-700'
                  }`}
                >
                  {f.severity === 'info' ? (
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-600" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-orange-600" />
                  )}
                  <div>
                    <div className="font-semibold">{f.title}</div>
                    <div className="opacity-90 mt-0.5 leading-snug">{f.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 5. СКЛАДНАЯ ПАНЕЛЬ КОРРЕКТИРОВКИ (ТОЛЬКО ЕСЛИ ЧЕЛОВЕК НАШЕЛ ОШИБКУ ИИ) */}
          <div className="border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setShowOverridePanel(!showOverridePanel)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-sky-700 py-1 transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Скорректировать исходные данные ИИ
              </span>
              {showOverridePanel ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showOverridePanel && (
              <div className="mt-3 space-y-3 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Наименование помещения
                  </label>
                  <input
                    type="text"
                    className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-600"
                    value={selectedRoom.rawName}
                    onChange={(e) => onUpdateRoom('rawName', e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Площадь S (м²)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-900 outline-none focus:border-sky-600"
                      value={selectedRoom.area}
                      onChange={(e) => onUpdateRoom('area', parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Высота H (м)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-900 outline-none focus:border-sky-600"
                      value={selectedRoom.height}
                      onChange={(e) => onUpdateRoom('height', parseFloat(e.target.value) || 3.3)}
                    />
                  </div>
                </div>

                {isSanitary && !selectedRoom.useManualRates && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-semibold text-[11px] text-slate-800">Приборы в санузле (СП 118.13330)</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Унитазы (50 м³/ч)</label>
                        <input type="number" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.toilets ?? 0} onChange={(e) => onUpdateRoom('toilets', parseInt(e.target.value, 10) || 0)} />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Писсуары (25 м³/ч)</label>
                        <input type="number" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.urinals ?? 0} onChange={(e) => onUpdateRoom('urinals', parseInt(e.target.value, 10) || 0)} />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Душевые (75 м³/ч)</label>
                        <input type="number" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.showers ?? 0} onChange={(e) => onUpdateRoom('showers', parseInt(e.target.value, 10) || 0)} />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Раковины (распознано)</label>
                        <input type="number" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.sinks ?? 0} onChange={(e) => onUpdateRoom('sinks', parseInt(e.target.value, 10) || 0)} />
                      </div>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                      <input type="checkbox" checked={!!selectedRoom.includeSinkExhaust} onChange={(e) => onUpdateRoom('includeSinkExhaust', e.target.checked)} className="rounded accent-sky-700" />
                      <span>Отдельно учитывать 20 м³/ч на раковину (проектное допущение)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                      <input type="checkbox" checked={!!selectedRoom.enforceSanitaryMinK} onChange={(e) => onUpdateRoom('enforceSanitaryMinK', e.target.checked)} className="rounded accent-sky-700" />
                      <span>Контроль мин. кратности (K≥3 / K≥5 душ.)</span>
                    </label>
                  </div>
                )}

                {isOffice && !selectedRoom.useManualRates && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-semibold text-[11px] text-slate-800">Люди и окна (СП 60 прил. В)</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Постоянные (чел.)</label>
                        <input type="number" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={displayedPermanentPeople} onChange={(e) => onUpdateRoom('permanentPeople', e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Временные, 20 м³/ч (чел.)</label>
                        <input type="number" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={displayedTemporaryPeople} onChange={(e) => onUpdateRoom('temporaryPeople', e.target.value)} />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500">Постоянные рабочие места</label>
                      <select value={selectedRoom.occupancyMode === 'natural' ? 'natural' : 'permanent'} onChange={(e) => onUpdateRoom('occupancyMode', e.target.value)} className="w-full mt-0.5 bg-white border border-slate-300 rounded px-1.5 py-1 text-xs">
                        <option value="permanent">Без окон (60 м³/ч на чел.)</option>
                        <option value="natural">С окнами (40 м³/ч на чел.)</option>
                      </select>
                    </div>
                    <p className="text-[10px] text-slate-500">При смешанном пребывании расходы суммируются: Nпост. × 60/40 + Nвремен. × 20.</p>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                      <input type="checkbox" checked={selectedRoom.enforceMinExchange !== false} onChange={(e) => onUpdateRoom('enforceMinExchange', e.target.checked)} className="rounded accent-sky-700" />
                      <span>Контроль мин. кратности K ≥ 1.0 ч⁻¹</span>
                    </label>
                  </div>
                )}

                {isParking && !selectedRoom.useManualRates && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="font-semibold text-[11px] text-slate-800">Автостоянка: CO и машиноместа (СП 113.13330.2023)</div>
                    <select value={selectedRoom.parkingCalcMode || 'co'} onChange={(e) => onUpdateRoom('parkingCalcMode', e.target.value)} className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs">
                      <option value="co">Основной: CO + проверка N×150</option>
                      <option value="spaces">Сравнение: только N×150</option>
                      <option value="k3">Сравнение: Kвыт=3.0</option>
                      <option value="k5">Сравнение: Kвыт=5.0</option>
                    </select>
                    {(selectedRoom.parkingCalcMode || 'co') === 'co' || selectedRoom.parkingCalcMode === 'spaces' ? (
                      <div>
                        <label className="block text-[10px] text-slate-500">Машиноместа N (шт.)</label>
                        <input type="number" min="1" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingSpaces || 1} onChange={(e) => onUpdateRoom('parkingSpaces', parseInt(e.target.value, 10) || 1)} />
                      </div>
                    ) : null}
                    {(selectedRoom.parkingCalcMode || 'co') === 'co' && (
                      <>
                        <div className="p-2 rounded-md bg-white border border-slate-200 text-[11px] text-slate-700 font-mono">
                          Въезды: {selectedRoom.parkingCo?.entries.toFixed(2)} авт/ч · Выезды: {selectedRoom.parkingCo?.exits.toFixed(2)} авт/ч<br />
                          LCO: {selectedRoom.parkingCo?.byCo} м³/ч · N×150: {selectedRoom.parkingCo?.bySpaces} м³/ч
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div><label className="block text-[10px] text-slate-500">q (г/км)</label><input type="number" step="0.1" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.emissionGPerKm ?? 20.8} onChange={(e) => onUpdateRoom('parkingCoEmissionGPerKm', parseFloat(e.target.value) || 0)} /></div>
                          <div><label className="block text-[10px] text-slate-500">Kc двигателя</label><input type="number" step="0.1" min="0.1" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.engineCoefficient ?? 1.4} onChange={(e) => onUpdateRoom('parkingEngineCoefficient', parseFloat(e.target.value) || 1.4)} /></div>
                          <div><label className="block text-[10px] text-slate-500">Пробег въезда (км)</label><input type="number" step="0.05" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.entryDistanceKm ?? 0.25} onChange={(e) => onUpdateRoom('parkingEntryDistanceKm', parseFloat(e.target.value) || 0)} /></div>
                          <div><label className="block text-[10px] text-slate-500">Пробег выезда (км)</label><input type="number" step="0.05" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.exitDistanceKm ?? 0.7} onChange={(e) => onUpdateRoom('parkingExitDistanceKm', parseFloat(e.target.value) || 0)} /></div>
                          <div><label className="block text-[10px] text-slate-500">CO снаружи (мг/м³)</label><input type="number" step="0.5" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.outdoorCoMgM3 ?? 0} onChange={(e) => onUpdateRoom('parkingOutdoorCoMgM3', parseFloat(e.target.value) || 0)} /></div>
                          <div><label className="block text-[10px] text-slate-500">CO внутри (мг/м³)</label><input type="number" step="1" min="0.1" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.indoorCoMgM3 ?? 20} onChange={(e) => onUpdateRoom('parkingIndoorCoMgM3', parseFloat(e.target.value) || 20)} /></div>
                        </div>
                        <p className="text-[10px] text-slate-500 leading-relaxed">Допущения 2 % въездов и 8 % выездов в час, t=1 ч. Минимум на машиноместо можно изменить полем ниже.</p>
                        <div><label className="block text-[10px] text-slate-500">Проверочный минимум (м³/ч на м/м)</label><input type="number" step="10" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.parkingCo?.minFlowPerSpace ?? 150} onChange={(e) => onUpdateRoom('parkingMinFlowPerSpace', parseFloat(e.target.value) || 0)} /></div>
                      </>
                    )}
                  </div>
                )}

                {isRamp && !selectedRoom.useManualRates && (
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                    <input type="checkbox" checked={!!selectedRoom.isEnclosedRamp} onChange={(e) => onUpdateRoom('isEnclosedRamp', e.target.checked)} className="rounded accent-sky-700" />
                    <span>Закрытая отапливаемая рампа (Kпр=2.0 / Kвыт=2.5)</span>
                  </label>
                )}

                {isThermalTech && !selectedRoom.useManualRates && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-semibold text-[11px] text-slate-800">Теплоизбытки и охлаждение</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Q (кВт)</label>
                        <input type="number" step="0.5" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.heatGainKw ?? 0} onChange={(e) => onUpdateRoom('heatGainKw', parseFloat(e.target.value) || 0)} />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Δt (°C)</label>
                        <input type="number" step="1" min="2" max="20" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.deltaT ?? 8} onChange={(e) => onUpdateRoom('deltaT', parseFloat(e.target.value) || 8)} />
                      </div>
                    </div>
                    {catId === 'server' && (
                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                        <input type="checkbox" checked={!!selectedRoom.hasLocalCooling} onChange={(e) => onUpdateRoom('hasLocalCooling', e.target.checked)} className="rounded accent-sky-700" />
                        <span>Местные кондиционеры (подпор Kпр=1.5)</span>
                      </label>
                    )}
                    {catId === 'electrical' && (
                      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                        <input type="checkbox" checked={!!selectedRoom.isAcidBattery} onChange={(e) => onUpdateRoom('isAcidBattery', e.target.checked)} className="rounded accent-sky-700" />
                        <span>Кислотные АКБ (взрывозащ. Kвыт=8.0)</span>
                      </label>
                    )}
                  </div>
                )}

                {isKitchen && !selectedRoom.useManualRates && (
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                    <input type="checkbox" checked={!!selectedRoom.hasCookingEquipment} onChange={(e) => onUpdateRoom('hasCookingEquipment', e.target.checked)} className="rounded accent-sky-700" />
                    <span>Тепловое оборудование / плиты (Kвыт=4.0)</span>
                  </label>
                )}

                {isVentChamber && !selectedRoom.useManualRates && (
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Тип венткамеры</label>
                    <select value={selectedRoom.ventChamberRole || 'mixed'} onChange={(e) => onUpdateRoom('ventChamberRole', e.target.value)} className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs">
                      <option value="supply">Приточная (подпор Kпр=1.5 / Kвыт=0.5)</option>
                      <option value="exhaust">Вытяжная (разрежение Kпр=0.5 / Kвыт=1.5)</option>
                      <option value="mixed">Смешанная / ХЦ (Kпр=1.0 / Kвыт=1.0)</option>
                    </select>
                  </div>
                )}

                {isSmokeOrVestibule && !selectedRoom.useManualRates && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700">
                      <input type="checkbox" checked={!!selectedRoom.isFireLock} onChange={(e) => onUpdateRoom('isFireLock', e.target.checked)} className="rounded accent-sky-700" />
                      <span>Противодымный подпор ПД (СП 7.13130)</span>
                    </label>
                    {selectedRoom.isFireLock && (
                      <div>
                        <label className="block text-[10px] text-slate-500">Площадь двери Fдв (м²)</label>
                        <input type="number" step="0.1" min="0.8" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.doorArea ?? 2.0} onChange={(e) => onUpdateRoom('doorArea', parseFloat(e.target.value) || 2.0)} />
                      </div>
                    )}
                  </div>
                )}

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer text-[11px] font-medium text-slate-700">
                    <span>Ручная уставка кратности (Kпр / Kвыт)</span>
                    <input type="checkbox" checked={!!selectedRoom.useManualRates} onChange={(e) => onUpdateRoom('useManualRates', e.target.checked)} className="rounded accent-sky-700" />
                  </label>
                  {selectedRoom.useManualRates && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Kпр (1/ч)</label>
                        <input type="number" step="0.5" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.customSupplyK ?? 1.0} onChange={(e) => onUpdateRoom('customSupplyK', parseFloat(e.target.value) || 0)} />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Kвыт (1/ч)</label>
                        <input type="number" step="0.5" min="0" className="w-full mt-0.5 bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono" value={selectedRoom.customExhaustK ?? 1.0} onChange={(e) => onUpdateRoom('customExhaustK', parseFloat(e.target.value) || 0)} />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="p-8 text-xs text-slate-500 text-center">
          Выберите помещение на плане, чтобы проверить расчет ИИ-агента, сверить все варианты формул и официальные источники ГОСТ/СП.
        </div>
      )}

      {/* Нижняя кнопка перехода к смете */}
      <div className="p-4 border-t border-slate-200 bg-[#F8FAFC] flex items-center gap-2">
        {selectedRoom && (
          <button
            type="button"
            onClick={() => onAiValidate(selectedRoom.roomId)}
            className="px-3 py-2 rounded-lg bg-white hover:bg-sky-50 text-sky-700 font-semibold text-xs border border-sky-200 transition-colors"
          >
            Сводка СП
          </button>
        )}
        <button
          type="button"
          onClick={onGoToEstimate}
          className="flex-1 py-2 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-800 font-semibold text-xs border border-slate-300 transition-colors font-mono tabular-nums"
        >
          Смета ОВиК · {grandTotal.toLocaleString('ru-RU')} ₽
        </button>
      </div>
    </div>
  );
}
