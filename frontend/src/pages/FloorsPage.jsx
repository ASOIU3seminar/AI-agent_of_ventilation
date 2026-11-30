import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { calcNetHeight } from '../utils/elevations.js';
import { ElevationFormulaCard } from './ElevationFormulaCard.jsx';

export function FloorsPage({
  floors,
  activeFloorId,
  onSelectFloor,
  onUpdateFloor,
  onAddFloorAbove,
  onAddFloorBelow,
  onDeleteFloor
}) {
  const activeFloor = floors.find(f => f.id === activeFloorId) || floors[0];

  return (
    <div className="p-6 space-y-5">
      {/* Верхний блок: управление уровнями и формула чистой высоты */}
      <div className="p-5 rounded-xl bg-white border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Этажи и высотные отметки здания (Δh)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Чистая высота этажа Δh берется из проектного PDF или вычисляется по разности отметок — проверьте корректность распознанной ИИ высоты.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAddFloorAbove}
              className="px-3.5 py-2 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Добавить этаж выше
            </button>
            <button
              type="button"
              onClick={onAddFloorBelow}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Подземный этаж
            </button>
          </div>
        </div>

        <ElevationFormulaCard activeFloor={activeFloor} />
      </div>

      {/* Таблица этажей */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Уровни здания ({floors.length})
          </h3>
          <span className="text-xs text-slate-500">
            Изменение Δh мгновенно пересчитывает строительный объем V = S × Δh и кратности
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4">Активный</th>
                <th className="py-3 px-3">Наименование уровня</th>
                <th className="py-3 px-3">Отметка пола H_bot (м)</th>
                <th className="py-3 px-3">Отметка верха H_top (м)</th>
                <th className="py-3 px-3">Чистая высота Δh (м)</th>
                <th className="py-3 px-4 text-right">Удалить</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {floors.map((f) => {
                const netH = calcNetHeight(f);
                const isSelected = f.id === activeFloorId;

                return (
                  <tr key={f.id} className={isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectFloor(f.id)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                          isSelected
                            ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-[#0F4C81]'
                        }`}
                      >
                        {isSelected ? 'Выбран' : 'Выбрать'}
                      </button>
                    </td>

                    <td className="py-3 px-3">
                      <input
                        value={f.name}
                        onChange={(e) => onUpdateFloor(f.id, 'name', e.target.value)}
                        className="w-full min-w-[220px] bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0F4C81]"
                      />
                    </td>

                    <td className="py-3 px-3">
                      <input
                        type="number"
                        step="0.05"
                        value={f.elevationBottom}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          onUpdateFloor(f.id, 'elevationBottom', val);
                          const delta = Math.abs(f.elevationTop - val);
                          if (delta > 0 && !f.heightLocked) {
                            onUpdateFloor(f.id, 'height', +delta.toFixed(3));
                          }
                        }}
                        className="w-28 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 outline-none focus:border-[#0F4C81]"
                      />
                    </td>

                    <td className="py-3 px-3">
                      <input
                        type="number"
                        step="0.05"
                        value={f.elevationTop}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          onUpdateFloor(f.id, 'elevationTop', val);
                          const delta = Math.abs(val - f.elevationBottom);
                          if (delta > 0 && !f.heightLocked) {
                            onUpdateFloor(f.id, 'height', +delta.toFixed(3));
                          }
                        }}
                        className="w-28 bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 outline-none focus:border-[#0F4C81]"
                      />
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.05"
                          min="2.0"
                          max="12.0"
                          value={f.height || netH}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 3.0;
                            onUpdateFloor(f.id, 'height', val);
                            onUpdateFloor(f.id, 'heightLocked', true);
                          }}
                          className="w-24 bg-white border border-[#0F4C81]/50 rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums font-bold text-[#0F4C81] outline-none focus:border-[#0F4C81]"
                        />
                        <span className="text-slate-500">м</span>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteFloor(f.id)}
                        disabled={floors.length <= 1}
                        title={floors.length <= 1 ? 'Нельзя удалить единственный этаж' : 'Удалить уровень'}
                        className={`p-1.5 rounded-md border transition-colors ${
                          floors.length <= 1
                            ? 'opacity-30 cursor-not-allowed border-slate-200 text-slate-400'
                            : 'border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-700 hover:bg-red-50'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
