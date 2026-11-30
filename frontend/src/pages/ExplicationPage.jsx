import React, { useState } from 'react';
import {
  Scale,
  Sparkles,
  Check,
  Flag,
  BookOpen,
  ExternalLink,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { getRoomCategory } from '../constants/categories.js';

export function ExplicationPage({
  rooms,
  currentNetHeight,
  totalArea,
  totalVol,
  totalSupply,
  totalExhaust,
  onSelectRoom,
  onVerifyRoom,
  onOpenNormative,
  onBalanceAir,
  onAutoCompensateMop
}) {
  const [expandedRoomIds, setExpandedRoomIds] = useState({});

  const toggleVariants = (roomId) => {
    setExpandedRoomIds(prev => ({ ...prev, [roomId]: !prev[roomId] }));
  };

  return (
    <div className="p-6">
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Ведомость экспликации и проверка расчетов ИИ (ХОВС)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Высота этажа Δh = <span className="font-mono tabular-nums text-slate-700">{currentNetHeight} м</span> · В каждой строке показаны вариант расчета, подставленные числа для притока и вытяжки и ссылки на СП
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onAutoCompensateMop}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-orange-50/60 text-slate-800 border border-orange-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-orange-600" /> Компенсировать переток (МОП)
            </button>
            <button
              type="button"
              onClick={onBalanceAir}
              className="px-3 py-1.5 rounded-lg bg-[#0369A1] hover:bg-[#075985] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Scale className="w-3.5 h-3.5" /> Сводка баланса этажа
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4">№</th>
                <th className="py-3 px-3">Помещение и категория ИИ</th>
                <th className="py-3 px-3 text-right">S, м²</th>
                <th className="py-3 px-3 text-right">V, м³</th>
                <th className="py-3 px-3">Вариант расчета, вычисление П/В и источник</th>
                <th className="py-3 px-3 text-right text-sky-700">Приток Lпр</th>
                <th className="py-3 px-3 text-right text-orange-700">Вытяжка Lвыт</th>
                <th className="py-3 px-3 text-right">Kпр / Kвыт</th>
                <th className="py-3 px-3">Система</th>
                <th className="py-3 px-4 text-right">Проверка ИИ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rooms.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-500 text-xs">
                    Нет загруженных помещений. Загрузите PDF-план или демонстрационный план этажа.
                  </td>
                </tr>
              ) : (
                rooms.map((r) => {
                  const cat = getRoomCategory(r);
                  const vStatus = r.verificationStatus || 'pending';
                  const variants = r.calculationVariants || [];
                  const isExpanded = Boolean(expandedRoomIds[r.roomId]);

                  return (
                    <React.Fragment key={r.roomId}>
                      <tr
                        className={`hover:bg-slate-50/80 transition-colors align-top ${
                          vStatus === 'flagged' ? 'bg-orange-50/30' : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {r.number}
                        </td>
                        <td className="py-3 px-3 max-w-[210px]">
                          <button
                            type="button"
                            onClick={() => onSelectRoom(r.roomId)}
                            className="font-semibold text-slate-900 hover:text-sky-700 text-left leading-snug block"
                          >
                            {r.rawName}
                          </button>
                          <div className="mt-0.5 text-[11px] text-slate-500 flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-sm shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span>{r.normalizedType}</span>
                          </div>
                          {r.reviewerNote && (
                            <div className="mt-1 text-[11px] text-orange-800 bg-orange-50 border border-orange-200 rounded px-1.5 py-0.5 inline-block">
                              {r.reviewerNote}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {r.area}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {r.volume}
                        </td>
                        <td className="py-3 px-3 min-w-[300px] max-w-[400px]">
                          {/* Норматив + официальная ссылка */}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenNormative && onOpenNormative(r.normCode)}
                              className="text-[11px] font-semibold text-sky-700 hover:underline flex items-center gap-1"
                            >
                              <BookOpen className="w-3 h-3 shrink-0" />
                              <span>{r.normCode}</span>
                            </button>
                            {r.normSources?.[0]?.url && (
                              <a
                                href={r.normSources[0].url}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={r.normSources[0].label}
                                className="inline-flex items-center gap-0.5 text-[10px] font-mono text-sky-600 hover:text-sky-800 hover:underline"
                              >
                                {r.normSources[0].publisher}
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>

                          {/* Выбранный вариант расчета */}
                          <div className="text-[11px] font-semibold text-slate-800 mt-1 leading-snug">
                            Вариант: {r.calculationMethod}
                          </div>

                          {/* Само вычисление притока и вытяжки с подставленными числами */}
                          <div className="mt-1 px-2 py-1 rounded bg-[#F8FAFC] border border-slate-200 font-mono text-[11px] text-slate-900 break-words leading-snug">
                            {r.calculationFormula}
                          </div>

                          {/* Кнопка раскрытия всех альтернативных вариантов с формулами прямо в таблице */}
                          {variants.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                onClick={() => toggleVariants(r.roomId)}
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-700 hover:text-orange-800 hover:underline"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3 h-3" />
                                    Скрыть все варианты ({variants.length})
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3 h-3" />
                                    Все варианты с вычислениями ({variants.length})
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectRoom(r.roomId)}
                                className="text-[10px] font-medium text-sky-700 hover:underline"
                              >
                                Открыть на плане →
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-sky-700 whitespace-nowrap">
                          {r.requiredSupplyAir}
                          {r.isSmokeProtection && (
                            <span className="block text-[10px] font-sans font-medium text-orange-700">
                              аварийный ПД
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-orange-700 whitespace-nowrap">
                          {r.requiredExhaustAir}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          <span className="text-sky-700">{r.supplyExchangeRate}</span>
                          {' / '}
                          <span className="text-orange-700">{r.exhaustExchangeRate}</span>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {r.systemTag}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onVerifyRoom(r.roomId, vStatus === 'verified' ? 'pending' : 'verified')}
                              title="Подтвердить расчет ИИ"
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                                vStatus === 'verified'
                                  ? 'bg-[#15803D] text-white border-[#15803D]'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-500 hover:text-emerald-800'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              {vStatus === 'verified' ? 'Принято' : 'Ок'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onVerifyRoom(r.roomId, vStatus === 'flagged' ? 'pending' : 'flagged')}
                              title="Отметить расхождение"
                              className={`p-1 rounded-md border transition-colors ${
                                vStatus === 'flagged'
                                  ? 'bg-orange-600 text-white border-orange-600'
                                  : 'bg-white text-slate-400 border-slate-200 hover:border-orange-400 hover:text-orange-700'
                              }`}
                            >
                              <Flag className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Раскрываемая строка со всеми вариантами вычислений притока и вытяжки */}
                      {isExpanded && variants.length > 0 && (
                        <tr className="bg-[#F8FAFC]">
                          <td colSpan={10} className="px-6 py-3">
                            <div className="text-[11px] font-bold text-slate-800 mb-2">
                              Все варианты вычисления притока и вытяжки для пом. № {r.number} ({r.rawName})
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {variants.map((v, idx) => (
                                <div
                                  key={v.id || idx}
                                  className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
                                    v.selected
                                      ? 'bg-sky-50/60 border-sky-300'
                                      : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="font-semibold text-slate-900">
                                      {idx + 1}. {v.label}
                                    </span>
                                    {v.selected ? (
                                      <span className="px-1.5 py-0.5 rounded bg-sky-700 text-white text-[10px] font-semibold shrink-0">
                                        Принято ИИ
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 text-[10px] font-semibold shrink-0">
                                        Альтернатива
                                      </span>
                                    )}
                                  </div>
                                  <div className="px-2 py-1 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-900 break-words">
                                    {v.formula}
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                                    <span>
                                      <span className="text-sky-700 font-semibold">Приток: {v.supply} м³/ч</span> (K={v.supplyK})
                                      {' · '}
                                      <span className="text-orange-700 font-semibold">Вытяжка: {v.exhaust} м³/ч</span> (K={v.exhaustK})
                                    </span>
                                    <span className="text-slate-500">{v.normRef}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
            {rooms.length > 0 && (
              <tfoot>
                <tr className="bg-[#F8FAFC] border-t border-slate-300 font-bold text-xs text-slate-900">
                  <td colSpan={2} className="py-3 px-4 text-right">
                    ИТОГО ОБЩЕОБМЕН ПО ЭТАЖУ (без аварийного ПД):
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{totalArea}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{totalVol}</td>
                  <td className="py-3 px-3 text-[11px] font-normal text-slate-500">
                    ΔL = {totalSupply - totalExhaust > 0 ? `+${totalSupply - totalExhaust}` : totalSupply - totalExhaust} м³/ч
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-sky-700">
                    {totalSupply.toLocaleString('ru-RU')}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-orange-700">
                    {totalExhaust.toLocaleString('ru-RU')}
                  </td>
                  <td colSpan={3} className="py-3 px-4 text-right text-[11px] font-normal text-slate-500">
                    м³/ч
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
