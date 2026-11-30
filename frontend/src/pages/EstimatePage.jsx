import React from 'react';
import { FileSpreadsheet } from 'lucide-react';

export function EstimatePage({ estimate, onExportExcel }) {
  return (
    <div className="p-6 space-y-5">
      {/* Сводная таблица систем вентиляции */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Группировка систем вентиляции (П, В, ПД) и аэродинамика
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Магистральные воздуховоды v₁ = 4.5 м/с · Ответвления v₂ = 2.5 м/с · Запас +10% по СП 60.13330 · Аварийная ПД отделена от П1
            </p>
          </div>
          <button
            type="button"
            onClick={onExportExcel}
            className="px-4 py-2 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white font-semibold text-xs flex items-center gap-2 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" /> Выгрузить смету и ХОВС в Excel
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4">Система</th>
                <th className="py-3 px-3">Назначение системы</th>
                <th className="py-3 px-3 text-right">Помещений</th>
                <th className="py-3 px-3 text-right">Расход L (+10%), м³/ч</th>
                <th className="py-3 px-3 text-right">Сечение F₁, м²</th>
                <th className="py-3 px-3 text-right">Площадь стали S, м²</th>
                <th className="py-3 px-4">Толщина стали (СП 60)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {estimate.systems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Загрузите план этажа для автоматического формирования систем П, В и ПД.
                  </td>
                </tr>
              ) : (
                estimate.systems.map((s) => (
                  <tr key={s.code} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-[#0F4C81] whitespace-nowrap">
                      {s.code}
                    </td>
                    <td className="py-3 px-3 text-slate-800 font-medium">{s.type}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {s.count}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {s.flow.toLocaleString('ru-RU')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {s.fMain}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {s.ductArea}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{s.metal}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Детальная сметная ведомость ОВиК */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-bold text-slate-900">
            Сметная ведомость оборудования, воздуховодов, ОЗК, СМР и ПНР
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] text-slate-500 text-[11px] font-semibold uppercase tracking-wider border-b border-slate-200">
                <th className="py-3 px-4">Раздел сметы</th>
                <th className="py-3 px-3">Наименование позиции</th>
                <th className="py-3 px-3">Ед.</th>
                <th className="py-3 px-3 text-right">Кол-во</th>
                <th className="py-3 px-3 text-right">Цена за ед., ₽</th>
                <th className="py-3 px-4 text-right">Сумма, ₽</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {estimate.items.map((item, idx) => (
                <tr key={idx} className="hover:bg-slate-50">
                  <td className="py-3 px-4 text-slate-600 font-medium whitespace-nowrap">
                    {item.category}
                  </td>
                  <td className="py-3 px-3 text-slate-900">{item.name}</td>
                  <td className="py-3 px-3 text-slate-500">{item.unit}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                    {item.qty}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                    {item.price.toLocaleString('ru-RU')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                    {item.total.toLocaleString('ru-RU')}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-[#F8FAFC] font-bold text-sm">
                <td colSpan={5} className="py-3.5 px-4 text-right text-slate-900">
                  ИТОГО ПО СМЕТЕ ОВиК (Оборудование + Сеть + СМР + ПНР):
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F4C81]">
                  {estimate.grandTotal.toLocaleString('ru-RU')} ₽
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
