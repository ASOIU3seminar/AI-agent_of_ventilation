import React from 'react';
import {
  Wind,
  Map as MapIcon,
  Sliders,
  Table2,
  Calculator,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Maximize2
} from 'lucide-react';
import { PWAInstallButton } from '../common/PWAInstallButton.jsx';

export function Sidebar({
  isCollapsed,
  onToggleCollapse,
  activeTab,
  onSelectTab,
  roomsCount,
  verifiedCount,
  flaggedCount,
  floorsCount,
  systemsCount,
  projectsCount,
  activeFloor,
  currentNetHeight
}) {
  const navItems = [
    {
      id: 'map',
      label: '2D-План и проверка',
      title: '2D-План и проверка расчетов ИИ',
      icon: MapIcon,
      meta: `${roomsCount}`
    },
    {
      id: 'plan',
      label: 'Большой план',
      title: 'Отдельная страница архитектурного плана с маркерами и расчётами',
      icon: Maximize2,
      meta: `${roomsCount}`
    },
    {
      id: 'floors',
      label: 'Этажи и Δh',
      title: 'Этажи и высотные отметки',
      icon: Sliders,
      meta: `${floorsCount} эт.`
    },
    {
      id: 'table',
      label: 'Экспликация СП',
      title: 'Сводная ведомость и проверка по СП',
      icon: Table2,
      meta: 'ХОВС'
    },
    {
      id: 'estimate',
      label: 'Смета ОВиК',
      title: 'Группировка систем и смета ОВиК',
      icon: Calculator,
      meta: `${systemsCount} с.`
    },
    {
      id: 'history',
      label: 'Проекты и нормативы',
      title: 'Сохраненные проекты и документы нормативов ГОСТ и СП',
      icon: BookOpenCheck,
      meta: `${projectsCount}`
    }
  ];

  const verifiedPct = roomsCount > 0 ? Math.round((verifiedCount / roomsCount) * 100) : 0;

  return (
    <aside
      className={`${
        isCollapsed ? 'w-16' : 'w-60'
      } bg-[#F8FAFC] border-r border-slate-200 flex flex-col justify-between shrink-0 p-3 transition-all duration-200 select-none`}
    >
      <div>
        {/* Бренд */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-[#0369A1] flex items-center justify-center text-white shrink-0 relative">
              <Wind className="w-4 h-4" />
              <span className="w-2 h-2 rounded-full bg-orange-400 border border-white absolute -top-0.5 -right-0.5" />
            </div>
            {!isCollapsed && (
              <div className="leading-tight truncate">
                <div className="font-bold text-xs text-slate-900 tracking-tight truncate">
                  AI Ventilation
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  Верификация ИИ · ОВиК
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            title={isCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
            aria-label={isCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Навигация */}
        <nav className="mt-4 space-y-1" aria-label="Основные разделы">
          {!isCollapsed && (
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2.5 mb-2">
              Контроль расчетов ИИ
            </div>
          )}

          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={item.title}
                className={`w-full flex items-center ${
                  isCollapsed ? 'justify-center p-2.5' : 'justify-between py-2 px-2.5'
                } rounded-lg text-xs font-semibold transition-colors border ${
                  isActive
                    ? 'bg-white text-sky-700 border-sky-200 shadow-sm'
                    : 'border-transparent text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-sky-600' : 'text-slate-400'
                    }`}
                  />
                  {!isCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!isCollapsed && (
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      isActive ? 'text-sky-700 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {item.meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Нижний блок: статус верификации + установка приложения */}
      <div className="space-y-2.5 pt-3 border-t border-slate-200">
        {!isCollapsed && (
          <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
                Проверка ИИ
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {verifiedCount}/{roomsCount}
              </span>
            </div>

            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all duration-300"
                style={{ width: `${verifiedPct}%` }}
              />
            </div>

            <div className="text-[11px] text-slate-500 flex items-center justify-between">
              <span className="truncate">{activeFloor?.name}</span>
              <span className="font-mono tabular-nums text-slate-700 shrink-0 ml-1">
                Δh {currentNetHeight} м
              </span>
            </div>
            {flaggedCount > 0 && (
              <div className="text-[11px] font-semibold text-orange-600">
                Расхождений: {flaggedCount}
              </div>
            )}
          </div>
        )}

        <PWAInstallButton compact={isCollapsed} />
      </div>
    </aside>
  );
}
