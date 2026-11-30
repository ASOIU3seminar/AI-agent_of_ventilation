import React, { useState } from 'react';
import { getRoomCategory } from '../constants/categories.js';

export function ExplicationPage({
  rooms,
  currentNetHeight,
  totalArea,
  totalVol,
  totalSupply,
  totalExhaust,
  onSelectRoom,
  onAiValidate,
  onBalanceAir,
  onAutoCompensateMop
}) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredRooms = rooms.filter(r =>
    r.number.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.rawName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.normalizedType.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-6">
      <div className="p-6 rounded-2xl bg-[#0b192c] border border-[#1e3a5f]">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <input
            type="text"
            placeholder="Поиск по номеру или названию помещения..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-80 bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
          />
          <div className="flex flex-wrap items-center gap-2">
            {onAutoCompensateMop && (
              <button
                onClick={onAutoCompensateMop}
                className="px-4 py-2 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/40 text-xs font-bold hover:bg-sky-500/30 transition-all"
              >
                Сбалансировать переток через МОП
              </button>
            )}
            <button
              onClick={onBalanceAir}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold hover:bg-emerald-500/30 transition-all"
            >
              Проверить воздушный баланс этажа
            </button>
          </div>
        </div>

        <div className="max-h-[560px] overflow-x-auto overflow-y-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="sticky top-0 bg-[#0b192c] z-10 shadow-sm">
              <tr className="text-slate-400 text-xs uppercase border-b border-[#1e3a5f]">
                <th className="py-2.5 px-2.5">№</th>
                <th className="py-2.5 px-2.5">Наименование</th>
                <th className="py-2.5 px-2.5">Категория СП</th>
                <th className="py-2.5 px-2.5">S (м²)</th>
                <th className="py-2.5 px-2.5">H (м)</th>
                <th className="py-2.5 px-2.5">V (м³)</th>
                <th className="py-2.5 px-2.5">Условия расчета</th>
                <th className="py-2.5 px-2.5">Норматив (СП / ГОСТ)</th>
                <th className="py-2.5 px-2.5">Kпр (1/ч)</th>
                <th className="py-2.5 px-2.5">Kвыт (1/ч)</th>
                <th className="py-2.5 px-2.5">Приток Lпр</th>
                <th className="py-2.5 px-2.5">Вытяжка Lвыт</th>
                <th className="py-2.5 px-2.5">ΔL</th>
                <th className="py-2.5 px-2.5">Аудит</th>
                <th className="py-2.5 px-2.5">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1e3a5f]/60">
              {filteredRooms.map((r) => {
                const cat = getRoomCategory(r);
                const auditBadge = r.auditStatus === 'critical'
                  ? 'bg-red-500/20 text-red-300 border-red-500/40'
                  : r.auditStatus === 'warning'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                const auditLabel = r.auditStatus === 'critical'
                  ? 'Критично'
                  : r.auditStatus === 'warning'
                  ? 'Замечание'
                  : 'Норма';

                return (
                  <tr key={r.roomId} className="hover:bg-slate-800/50">
                    <td
                      onClick={() => onSelectRoom(r.roomId)}
                      className="py-2 px-2.5 font-extrabold text-emerald-400 cursor-pointer hover:underline"
                    >
                      {r.number}
                    </td>
                    <td className="py-2 px-2.5 font-medium text-white max-w-xs truncate" title={r.rawName}>
                      {r.rawName}
                    </td>
                    <td className="py-2 px-2.5">
                      <span
                        className="px-2 py-0.5 rounded text-[10px] font-bold"
                        style={{ backgroundColor: cat.fill, color: cat.color, border: `1px solid ${cat.border}` }}
                      >
                        {r.normalizedType}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 font-bold text-white">{r.area}</td>
                    <td className="py-2 px-2.5 text-slate-300 font-mono">{r.height}</td>
                    <td className="py-2 px-2.5 font-semibold text-sky-300 font-mono">{r.volume}</td>
                    <td className="py-2 px-2.5 text-xs text-teal-300 max-w-xs truncate" title={r.conditionsSummary}>
                      {r.conditionsSummary}
                    </td>
                    <td className="py-2 px-2.5 text-xs text-slate-300 font-mono" title={r.calculationFormula}>
                      {r.normCode || 'СП 60.13330.2020'}
                    </td>
                    <td className="py-2 px-2.5 font-mono font-bold text-sky-300">
                      {r.supplyExchangeRate}
                    </td>
                    <td className="py-2 px-2.5 font-mono font-bold text-emerald-300">
                      {r.exhaustExchangeRate}
                    </td>
                    <td className="py-2 px-2.5 font-bold text-blue-400 font-mono">{r.requiredSupplyAir}</td>
                    <td className="py-2 px-2.5 font-bold text-emerald-400 font-mono">{r.requiredExhaustAir}</td>
                    <td className="py-2 px-2.5 font-mono text-xs">
                      {r.balance > 0 ? (
                        <span className="text-blue-400">+{r.balance}</span>
                      ) : r.balance < 0 ? (
                        <span className="text-amber-400">{r.balance}</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="py-2 px-2.5">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${auditBadge}`}>
                        {auditLabel}
                      </span>
                    </td>
                    <td className="py-2 px-2.5">
                      <button
                        onClick={() => onAiValidate(r.roomId)}
                        className="px-2 py-0.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 text-xs font-semibold transition-all"
                      >
                        Валидация
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-[#040d1a] border-t-2 border-emerald-500/40 font-extrabold text-xs sticky bottom-0">
              <tr>
                <td colSpan={3} className="py-2.5 px-2.5 text-white">ИТОГО (Общеобмен без ПД):</td>
                <td className="py-2.5 px-2.5 text-emerald-400">{totalArea} м²</td>
                <td className="py-2.5 px-2.5 text-slate-300">{currentNetHeight} м</td>
                <td className="py-2.5 px-2.5 text-sky-400">{totalVol} м³</td>
                <td colSpan={4} className="py-2.5 px-2.5 text-slate-400">По нормам СП 60.13330 / СП 118.13330 / ГОСТ 21.602</td>
                <td className="py-2.5 px-2.5 text-blue-400">{totalSupply} м³/ч</td>
                <td className="py-2.5 px-2.5 text-emerald-400">{totalExhaust} м³/ч</td>
                <td colSpan={3} className="py-2.5 px-2.5 text-teal-300">
                  ΔL = {totalSupply - totalExhaust} м³/ч
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
