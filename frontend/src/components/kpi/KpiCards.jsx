import React from 'react';

export function KpiCards({
  roomsCount,
  verifiedCount,
  flaggedCount,
  currentNetHeight,
  totalArea,
  totalVol,
  totalSupply,
  totalExhaust,
  grandTotal
}) {
  const balance = totalSupply - totalExhaust;
  const pendingCount = Math.max(0, roomsCount - verifiedCount - flaggedCount);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-6 pt-4 shrink-0">
      {/* 1. Статус верификации расчетов ИИ-агента */}
      <div className="p-4 rounded-xl bg-white border border-slate-200">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Проверка расчетов ИИ
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {verifiedCount}
          </span>
          <span className="text-sm font-mono tabular-nums text-slate-400">
            / {roomsCount} пом.
          </span>
        </div>
        <div className="mt-1 text-xs text-slate-500 flex items-center gap-2">
          <span className={flaggedCount > 0 ? 'text-orange-600 font-semibold' : 'text-slate-500'}>
            Расхождений: {flaggedCount}
          </span>
          <span>·</span>
          <span>Ожидают: {pendingCount}</span>
        </div>
      </div>

      {/* 2. Геометрия этажа */}
      <div className="p-4 rounded-xl bg-white border border-slate-200">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Площадь и объем этажа
        </div>
        <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
          {totalArea} <span className="text-sm font-normal text-slate-500">м²</span>
        </div>
        <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
          V = {totalVol} м³ · Δh = {currentNetHeight} м
        </div>
      </div>

      {/* 3. Воздушный баланс */}
      <div className="p-4 rounded-xl bg-white border border-slate-200">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Расчетный воздухообмен ИИ
        </div>
        <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums">
          <span className="text-sky-600">{totalSupply.toLocaleString('ru-RU')}</span>
          <span className="text-slate-300 mx-1.5">/</span>
          <span className="text-orange-600">{totalExhaust.toLocaleString('ru-RU')}</span>
        </div>
        <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
          <span className="text-sky-700 font-sans font-medium">Приток</span>
          {' / '}
          <span className="text-orange-700 font-sans font-medium">Вытяжка</span>
          {' · ΔL '}
          {balance > 0 ? `+${balance}` : balance}
        </div>
      </div>

      {/* 4. Смета ОВиК */}
      <div className="p-4 rounded-xl bg-white border border-slate-200">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Оценка сметы ОВиК
        </div>
        <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
          {grandTotal.toLocaleString('ru-RU')} <span className="text-sm font-normal text-slate-500">₽</span>
        </div>
        <div className="mt-1 text-xs text-slate-500">
          Оборудование, сеть (+10%), СМР и ПНР
        </div>
      </div>
    </div>
  );
}
