import React from 'react';

export function CategoryLegend({
  activeCategories,
  totalRoomsCount,
  activeCategoryFilter,
  onSelectCategoryFilter
}) {
  return (
    <div className="z-20 bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center gap-1.5 text-[11px] overflow-x-auto">
      <span className="text-slate-500 font-semibold mr-1 shrink-0">Фильтр СП:</span>
      <button
        type="button"
        onClick={() => onSelectCategoryFilter(null)}
        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
          activeCategoryFilter === null
            ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
        }`}
      >
        Все ({totalRoomsCount})
      </button>

      {activeCategories.map(cat => {
        const isActive = activeCategoryFilter === cat.id;
        return (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategoryFilter(isActive ? null : cat.id)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
              isActive
                ? 'ring-1 ring-[#0F4C81] font-semibold text-slate-900'
                : 'text-slate-700 hover:border-slate-400'
            }`}
            style={{
              backgroundColor: isActive ? cat.fill : '#FFFFFF',
              borderColor: isActive ? cat.border : '#E2E8F0'
            }}
          >
            <span
              className="w-2 h-2 rounded-sm shrink-0"
              style={{ backgroundColor: cat.color }}
            />
            <span>{cat.label}</span>
            <span className="font-mono tabular-nums text-slate-400">({cat.count})</span>
          </button>
        );
      })}
    </div>
  );
}
