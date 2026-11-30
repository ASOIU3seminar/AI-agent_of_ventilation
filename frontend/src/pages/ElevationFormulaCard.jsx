import React from 'react';
import { calcNetHeight } from '../utils/elevations.js';

export function ElevationFormulaCard({ activeFloor }) {
  const netH = calcNetHeight(activeFloor);

  return (
    <div className="p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 text-[#0F4C81] flex items-center justify-center font-mono font-bold text-base">
          Δh
        </div>
        <div>
          <div className="text-xs font-semibold text-slate-700">
            Определение чистой высоты этажа (СП 60.13330)
          </div>
          <div className="text-xs font-mono text-slate-900 mt-0.5">
            Δh = |H_top − H_bottom| (напрямую из PDF без вычета толщины плиты)
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6 text-xs">
        <div>
          <div className="text-[11px] text-slate-500">Активный уровень</div>
          <div className="font-semibold text-slate-900 mt-0.5">{activeFloor?.name}</div>
        </div>
        <div className="font-mono tabular-nums">
          <div className="text-[11px] font-sans text-slate-500">Отметка H_bot</div>
          <div className="font-semibold text-slate-800 mt-0.5">
            {activeFloor?.elevationBottom ?? 0} м
          </div>
        </div>
        <div className="font-mono tabular-nums">
          <div className="text-[11px] font-sans text-slate-500">Отметка H_top</div>
          <div className="font-semibold text-slate-800 mt-0.5">
            {activeFloor?.elevationTop ?? 3.6} м
          </div>
        </div>
        <div className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 font-mono tabular-nums">
          <div className="text-[11px] font-sans font-semibold text-slate-500">Чистая высота Δh</div>
          <div className="font-bold text-[#0F4C81] text-base">{netH} м</div>
        </div>
      </div>
    </div>
  );
}
