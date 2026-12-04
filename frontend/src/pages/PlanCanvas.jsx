import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileUp, Loader2 } from 'lucide-react';
import { getRoomCategory } from '../constants/categories.js';
import { renderPdfPage } from '../utils/pdfPlan.js';

function PdfPlanSurface({ plan, rooms, selectedRoom, onSelectRoom, activeCategoryFilter, showRoomNumbers }) {
  const canvasRef = useRef(null);
  const [pageInfo, setPageInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setPageInfo(null);
    renderPdfPage({
      canvas: canvasRef.current,
      pdfBase64: plan.pdfBase64,
      pageNumber: plan.pageNumber || 1,
      signal: controller.signal
    }).then(info => {
      if (!cancelled) setPageInfo(info);
    }).catch(err => {
      if (!cancelled && err.name !== 'AbortError' && err.name !== 'RenderingCancelledException') {
        setError(err.message || 'Не удалось отобразить PDF');
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [plan.pdfBase64, plan.pageNumber]);

  const mappedRooms = rooms.filter(room => Number.isFinite(Number(room.planX)) && Number.isFinite(Number(room.planY)));
  const unmappedRooms = rooms.filter(room => !Number.isFinite(Number(room.planX)) || !Number.isFinite(Number(room.planY)));
  const aspectRatio = pageInfo?.aspectRatio || 0.7;
  const svgHeight = 1000 * aspectRatio;

  return (
    <div className="bg-slate-100 min-h-full">
      <div className="relative bg-white shadow-sm mx-auto w-full">
        <canvas ref={canvasRef} className="w-full h-auto block" aria-label={`Архитектурный план: ${plan.fileName}`} />
        {loading && (
          <div className="absolute inset-0 min-h-40 flex items-center justify-center gap-2 bg-white/85 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-sky-700" /> Отображаю исходный PDF-план…
          </div>
        )}
        {error && (
          <div className="absolute inset-x-4 top-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}
        {pageInfo && (
          <svg
            viewBox={`0 0 1000 ${svgHeight}`}
            className="absolute inset-0 w-full h-full"
            aria-label="Кликабельные зоны помещений"
          >
            {mappedRooms.map(room => {
              const category = getRoomCategory(room);
              const selected = selectedRoom?.roomId === room.roomId;
              const dimmed = activeCategoryFilter && category.id !== activeCategoryFilter;
              const x = Number(room.planX) * 10;
              const y = Number(room.planY) * 10 * aspectRatio;
              const showLabel = showRoomNumbers || selected;
              const labelWidth = Math.max(34, String(room.number || '—').length * (selected ? 7.2 : 6.1) + 16);
              const labelHeight = selected ? 25 : 20;
              const labelLeft = Math.max(2, Math.min(1000 - labelWidth - 2, x - labelWidth / 2));
              const labelTop = selected
                ? Math.max(2, y - 36)
                : Math.max(2, Math.min(svgHeight - labelHeight - 2, y - labelHeight / 2));
              return (
                <g
                  key={room.roomId}
                  data-room-zone={room.roomId}
                  role="button"
                  tabIndex="0"
                  aria-label={`Помещение ${room.number}: ${room.rawName}`}
                  onClick={event => { event.stopPropagation(); onSelectRoom(room.roomId); }}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectRoom(room.roomId);
                    }
                  }}
                  className="cursor-pointer outline-none focus-visible:opacity-100"
                  style={{ opacity: dimmed ? 0.1 : 1, transition: 'opacity 150ms ease-out' }}
                >
                  <title>{`№ ${room.number} · ${room.rawName}\nS=${room.area} м² · П/В ${room.requiredSupplyAir}/${room.requiredExhaustAir} м³/ч`}</title>
                  <circle cx={x} cy={y} r="14" fill="transparent" />
                  {!showLabel && (
                    <circle
                      cx={x}
                      cy={y}
                      r="5.5"
                      fill={category.border}
                      stroke="#FFFFFF"
                      strokeWidth="1.8"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {selected && (
                    <>
                      <circle cx={x} cy={y} r="7" fill="#075985" stroke="#FFFFFF" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                      <line x1={x} y1={y - 7} x2={x} y2={labelTop + labelHeight} stroke="#075985" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                    </>
                  )}
                  {showLabel && (
                    <>
                      <rect
                        x={labelLeft}
                        y={labelTop}
                        width={labelWidth}
                        height={labelHeight}
                        rx={selected ? 5 : 4}
                        fill={selected ? '#075985' : category.fill}
                        fillOpacity="0.94"
                        stroke={selected ? '#075985' : category.border}
                        strokeWidth={selected ? 2 : 1.2}
                        vectorEffect="non-scaling-stroke"
                      />
                      <text
                        x={labelLeft + labelWidth / 2}
                        y={labelTop + (selected ? 17 : 14)}
                        textAnchor="middle"
                        fill={selected ? '#FFFFFF' : '#172033'}
                        fontSize={selected ? 11 : 9}
                        fontWeight="800"
                        style={{ pointerEvents: 'none' }}
                      >
                        {room.number}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <div className="px-4 py-2.5 bg-white border-y border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
        <span>{plan.fileName} · страница {pageInfo?.pageNumber || plan.pageNumber || 1}{pageInfo?.pagesCount > 1 ? ` из ${pageInfo.pagesCount}` : ''}</span>
        <span>Нажмите на цветную точку — номер, название и расчёт откроются справа. «Номера» включает компактные подписи.</span>
      </div>

      {unmappedRooms.length > 0 && (
        <div className="p-4 bg-amber-50/70 border-b border-amber-200">
          <div className="text-xs font-semibold text-amber-900 mb-2">
            Без точного маркера на этой странице: {unmappedRooms.length}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {unmappedRooms.map(room => (
              <button
                key={room.roomId}
                type="button"
                onClick={() => onSelectRoom(room.roomId)}
                className={`px-2.5 py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                  selectedRoom?.roomId === room.roomId
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-sky-500'
                }`}
              >
                № {room.number} · {room.rawName}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SchematicPlan({ rooms, selectedRoom, onSelectRoom, activeCategoryFilter }) {
  const hasCoordinates = rooms.some(room => Number.isFinite(Number(room.boxX)) && Number.isFinite(Number(room.boxY)));
  const layout = rooms.map((room, index) => {
    const category = getRoomCategory(room);
    return {
      ...room,
      category,
      x: hasCoordinates && Number.isFinite(Number(room.boxX)) ? 40 + Number(room.boxX) * 8.8 : 56 + (index % 4) * 224,
      y: hasCoordinates && Number.isFinite(Number(room.boxY)) ? 36 + Number(room.boxY) * 4.2 : 52 + Math.floor(index / 4) * 124,
      w: 204,
      h: 102
    };
  });
  const maxY = Math.max(460, ...layout.map(room => room.y + 130));

  return (
    <svg viewBox={`0 0 980 ${maxY}`} className="w-full h-auto block bg-white">
      <defs>
        <pattern id="archGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#F1F5F9" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="980" height={maxY} fill="url(#archGrid)" />
      <rect x="40" y="36" width="904" height={maxY - 72} fill="#FFFFFF" fillOpacity="0.8" stroke="#334155" strokeWidth="2.5" rx="4" />
      {layout.map(room => {
        const selected = selectedRoom?.roomId === room.roomId;
        const dimmed = activeCategoryFilter && room.category.id !== activeCategoryFilter;
        return (
          <g
            key={room.roomId}
            data-room-zone={room.roomId}
            role="button"
            tabIndex="0"
            onClick={event => { event.stopPropagation(); onSelectRoom(room.roomId); }}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') onSelectRoom(room.roomId);
            }}
            className="cursor-pointer outline-none"
            style={{ opacity: dimmed ? 0.2 : 1 }}
          >
            <rect x={room.x} y={room.y} width={room.w} height={room.h} rx="4" fill={room.category.fill} stroke={selected ? '#075985' : room.category.border} strokeWidth={selected ? 3 : 1.3} />
            <text x={room.x + 10} y={room.y + 20} fill="#172033" fontSize="12" fontWeight="800">№ {room.number}</text>
            <text x={room.x + 10} y={room.y + 42} fill="#334155" fontSize="11" fontWeight="600">
              {room.rawName.length > 27 ? `${room.rawName.slice(0, 26)}…` : room.rawName}
            </text>
            <text x={room.x + 10} y={room.y + 61} fill="#475569" fontSize="10" fontFamily="monospace">S={room.area} м² · V={room.volume} м³</text>
            <text x={room.x + 10} y={room.y + 84} fill="#075985" fontSize="11" fontWeight="700" fontFamily="monospace">П:{room.requiredSupplyAir} / В:{room.requiredExhaustAir} м³/ч</text>
          </g>
        );
      })}
    </svg>
  );
}

export function PlanCanvas({
  rooms,
  selectedRoom,
  onSelectRoom,
  activeCategoryFilter,
  showRoomNumbers,
  activeFloor,
  zoom,
  pan,
  isDragging,
  onWheel,
  onMouseDown,
  onMouseMove,
  onMouseUp,
  svgContainerRef,
  onLoadDemoRooms
}) {
  const hasPdf = Boolean(activeFloor?.plan?.pdfBase64);

  return (
    <div
      ref={svgContainerRef}
      onWheel={onWheel}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      className={`flex-1 bg-slate-100 relative overflow-auto select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      {rooms.length === 0 && !hasPdf ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8">
          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-3 text-[#0F4C81]">
            <FileUp className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-slate-900">Загрузите один или несколько PDF-планов этажей</p>
          <p className="text-xs text-slate-500 mt-1.5 max-w-md leading-relaxed">
            Расчёт начнётся сразу после загрузки. План, помещения и правки сохранятся отдельно для каждого этажа.
          </p>
          {onLoadDemoRooms && (
            <button type="button" onClick={onLoadDemoRooms} className="mt-4 px-4 py-2 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-xs font-semibold transition-colors">
              Открыть демонстрационный план этажа
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'top left',
            transition: isDragging ? 'none' : 'transform 100ms ease-out'
          }}
          className="w-full min-h-full"
        >
          {hasPdf ? (
            <PdfPlanSurface
              plan={activeFloor.plan}
              rooms={rooms}
              selectedRoom={selectedRoom}
              onSelectRoom={onSelectRoom}
              activeCategoryFilter={activeCategoryFilter}
              showRoomNumbers={showRoomNumbers}
            />
          ) : (
            <SchematicPlan rooms={rooms} selectedRoom={selectedRoom} onSelectRoom={onSelectRoom} activeCategoryFilter={activeCategoryFilter} />
          )}
          {hasPdf && rooms.length === 0 && (
            <div className="m-4 p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>В PDF не найдена читаемая экспликация. Исходный план сохранён, но демонстрационные помещения не подставлялись. Проверьте, что файл содержит текстовый слой, а не только скан.</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
