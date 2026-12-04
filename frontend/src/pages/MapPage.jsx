import React, { useState, useRef, useMemo, useEffect } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, CheckCheck, Hash, Maximize2, Minimize2 } from 'lucide-react';
import { ROOM_CATEGORIES, detectRoomCategoryId } from '../constants/categories.js';
import { CategoryLegend } from './CategoryLegend.jsx';
import { PlanCanvas } from './PlanCanvas.jsx';
import { RoomInspector } from './RoomInspector.jsx';

export function MapPage({
  rooms,
  selectedId,
  onSelectRoom,
  activeFloor,
  currentNetHeight,
  onUpdateRoom,
  onVerifyRoom,
  onVerifyAllRooms,
  onOpenNormative,
  onAiValidate,
  onGoToEstimate,
  grandTotal,
  onLoadDemoRooms,
  dedicated = false,
  onToggleDedicatedPlan
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [activeCategoryFilter, setActiveCategoryFilter] = useState(null);
  const [showRoomNumbers, setShowRoomNumbers] = useState(false);
  const svgContainerRef = useRef(null);

  const selectedRoom = rooms.find(r => r.roomId === selectedId) || rooms[0];

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    setActiveCategoryFilter(null);
  }, [activeFloor?.id]);

  const activeCategories = useMemo(() => {
    const counts = {};
    rooms.forEach(r => {
      const catId = r.categoryId || detectRoomCategoryId(r);
      counts[catId] = (counts[catId] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([id, count]) => ({ ...ROOM_CATEGORIES[id], count }))
      .sort((a, b) => b.count - a.count);
  }, [rooms]);

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.2 : 0.2;
    setZoom(z => Math.min(Math.max(0.4, +(z + delta).toFixed(2)), 6.0));
  };

  const handleMouseDown = (e) => {
    if (e.button !== 0 || e.target.closest('button, [data-room-zone], input, select, a')) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handleMouseUp = () => setIsDragging(false);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setActiveCategoryFilter(null);
  };

  return (
    <div className={`${dedicated
      ? 'p-4 flex flex-col md:flex-row overflow-auto md:overflow-hidden'
      : 'p-6 grid grid-cols-12'} gap-5 flex-1 min-h-0`}>
      {/* 2D-ЧЕРТЕЖ НА БЕЛОМ ЛИСТЕ */}
      <div className={`rounded-xl bg-white border border-slate-200 flex flex-col overflow-hidden relative ${
        dedicated
          ? 'w-full md:w-auto md:flex-1 min-w-0 h-[55vh] md:h-full min-h-[360px]'
          : 'col-span-12 lg:col-span-8 min-h-[600px]'
      }`}>
        {/* Верхняя панель управления картой */}
        <div className="z-20 bg-[#F8FAFC] border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-bold text-slate-900 truncate">
              {activeFloor?.name || 'План этажа'}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono tabular-nums text-slate-600">
              Δh = {currentNetHeight} м
            </span>
            <span className="hidden sm:inline text-slate-400">·</span>
            <span className="hidden sm:inline text-slate-500">
              {rooms.length} пом.
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {rooms.length > 0 && (
              <button
                type="button"
                onClick={onVerifyAllRooms}
                className="px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 text-emerald-800 border border-slate-200 hover:border-emerald-300 text-[11px] font-semibold flex items-center gap-1 transition-colors mr-1"
                title="Подтвердить расчеты ИИ для всех помещений этажа"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
                Подтвердить все
              </button>
            )}
            {onToggleDedicatedPlan && (
              <button
                type="button"
                onClick={onToggleDedicatedPlan}
                className="px-2.5 py-1.5 rounded-md bg-white hover:bg-sky-50 text-sky-800 border border-slate-200 hover:border-sky-300 text-[11px] font-semibold flex items-center gap-1.5 transition-colors mr-1"
                title={dedicated ? 'Вернуться к обзору и расчётам' : 'Открыть план на отдельной большой странице'}
                aria-label={dedicated ? 'Вернуться к обзору' : 'Открыть большой план'}
              >
                {dedicated ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                {dedicated ? 'Обзор' : 'Большой план'}
              </button>
            )}
            {rooms.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRoomNumbers(value => !value)}
                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-semibold flex items-center gap-1.5 transition-colors mr-1 ${
                  showRoomNumbers
                    ? 'bg-sky-50 text-sky-800 border-sky-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
                title={showRoomNumbers ? 'Скрыть номера и оставить компактные точки' : 'Показать номера помещений на плане'}
                aria-label="Показать номера помещений"
                aria-pressed={showRoomNumbers}
              >
                <Hash className="w-3.5 h-3.5" />
                Номера
              </button>
            )}
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(6.0, +(z + 0.25).toFixed(2)))}
              className="p-1.5 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors"
              title="Приблизить"
              aria-label="Приблизить план"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(0.4, +(z - 0.25).toFixed(2)))}
              className="p-1.5 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors"
              title="Отдалить"
              aria-label="Отдалить план"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="p-1.5 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors"
              title="Сбросить масштаб"
              aria-label="Сбросить масштаб"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 py-1 text-[11px] font-mono tabular-nums text-slate-600">
              {Math.round(zoom * 100)}%
            </span>
          </div>
        </div>

        {/* Фильтр категорий помещений */}
        {rooms.length > 0 && !dedicated && (
          <CategoryLegend
            activeCategories={activeCategories}
            totalRoomsCount={rooms.length}
            activeCategoryFilter={activeCategoryFilter}
            onSelectCategoryFilter={setActiveCategoryFilter}
          />
        )}

        {/* Полотно чертежа */}
        <PlanCanvas
          rooms={rooms}
          selectedRoom={selectedRoom}
          onSelectRoom={onSelectRoom}
          activeCategoryFilter={activeCategoryFilter}
          showRoomNumbers={showRoomNumbers}
          activeFloor={activeFloor}
          zoom={zoom}
          pan={pan}
          isDragging={isDragging}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          svgContainerRef={svgContainerRef}
          onLoadDemoRooms={onLoadDemoRooms}
        />
      </div>

      {/* ИНСПЕКТОР ПРОВЕРКИ РАСЧЕТА ИИ-АГЕНТА */}
      <RoomInspector
        selectedRoom={selectedRoom}
        onUpdateRoom={(field, value) => selectedRoom && onUpdateRoom(selectedRoom.roomId, field, value)}
        onVerifyRoom={(status, note) => selectedRoom && onVerifyRoom(selectedRoom.roomId, status, note)}
        onOpenNormative={onOpenNormative}
        onAiValidate={onAiValidate}
        onGoToEstimate={onGoToEstimate}
        grandTotal={grandTotal}
        dedicated={dedicated}
      />
    </div>
  );
}
