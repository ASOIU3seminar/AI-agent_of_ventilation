import React from 'react';
import { FileUp } from 'lucide-react';
import { getRoomCategory } from '../constants/categories.js';

export function PlanCanvas({
  rooms,
  selectedRoom,
  onSelectRoom,
  activeCategoryFilter,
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
  const layout = rooms.map((r, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const cat = getRoomCategory(r);
    return {
      ...r,
      cat,
      x: 56 + col * 224,
      y: 52 + row * 124,
      w: 204,
      h: 102
    };
  });

  const maxRow = Math.max(3, Math.ceil(rooms.length / 4));
  const svgHeight = Math.max(460, maxRow * 124 + 90);

  return (
    <div
      ref={svgContainerRef}
      onWheel={onWheel}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      className={`flex-1 bg-white relative overflow-hidden select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      {rooms.length === 0 ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8">
          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-3 text-[#0F4C81]">
            <FileUp className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-slate-900">
            Загрузите PDF-план этажа или откройте демонстрационный план
          </p>
          <p className="text-xs text-slate-500 mt-1.5 max-w-md leading-relaxed">
            ИИ-агент извлечет экспликацию помещений, распознает векторные OCG-слои (санприборы, мебель, окна, машиноместа) и сформирует расчет воздухообмена по СП для вашей проверки.
          </p>
          {onLoadDemoRooms && (
            <button
              type="button"
              onClick={onLoadDemoRooms}
              className="mt-4 px-4 py-2 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-xs font-semibold transition-colors"
            >
              Открыть демонстрационный план этажа
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'top left',
            transition: isDragging ? 'none' : 'transform 0.1s ease-out'
          }}
          className="w-full h-full"
        >
          <svg
            viewBox={`0 0 980 ${svgHeight}`}
            className="w-full h-auto block"
          >
            <defs>
              <pattern id="archGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#F1F5F9" strokeWidth="1" />
              </pattern>
            </defs>

            {/* Белая чертежная основа с легкой сеткой */}
            <rect width="980" height={svgHeight} fill="url(#archGrid)" />

            {/* Контур наружных стен этажа */}
            <rect
              x="40"
              y="36"
              width="904"
              height={Math.max(360, maxRow * 124 + 28)}
              fill="#FFFFFF"
              stroke="#334155"
              strokeWidth="2.5"
              rx="4"
            />

            {/* Координационные оси ГОСТ 21.101 (цифровые сверху) */}
            {[56, 280, 504, 728, 932].map((ax, idx) => (
              <g key={`ax-${idx}`}>
                <line
                  x1={ax}
                  y1="20"
                  x2={ax}
                  y2={svgHeight - 24}
                  stroke="#CBD5E1"
                  strokeWidth="1"
                  strokeDasharray="6,4"
                />
                <circle cx={ax} cy="16" r="10" fill="#FFFFFF" stroke="#B91C1C" strokeWidth="1.2" />
                <text
                  x={ax}
                  y="20"
                  fill="#B91C1C"
                  fontSize="9.5"
                  textAnchor="middle"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {idx + 1}
                </text>
              </g>
            ))}

            {/* Координационные оси буквенные слева */}
            {Array.from({ length: maxRow + 1 }).map((_, idx) => {
              const ay = 52 + idx * 124;
              const letter = ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'И'][idx] || `О${idx}`;
              return (
                <g key={`ay-${idx}`}>
                  <line
                    x1="22"
                    y1={ay}
                    x2="958"
                    y2={ay}
                    stroke="#CBD5E1"
                    strokeWidth="1"
                    strokeDasharray="6,4"
                  />
                  <circle cx="16" cy={ay} r="10" fill="#FFFFFF" stroke="#B91C1C" strokeWidth="1.2" />
                  <text
                    x="16"
                    y={ay + 3.5}
                    fill="#B91C1C"
                    fontSize="9.5"
                    textAnchor="middle"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {letter}
                  </text>
                </g>
              );
            })}

            {/* Помещения этажа */}
            {layout.map((r) => {
              const isSelected = selectedRoom?.roomId === r.roomId;
              const isDimmed = activeCategoryFilter && r.cat.id !== activeCategoryFilter;
              const vStatus = r.verificationStatus || 'pending';

              return (
                <g
                  key={r.roomId}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectRoom(r.roomId);
                  }}
                  style={{ opacity: isDimmed ? 0.25 : 1 }}
                  className="cursor-pointer transition-opacity duration-150"
                >
                  {/* Тело помещения */}
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    rx="4"
                    fill={r.cat.fill}
                    stroke={isSelected ? '#0F4C81' : r.cat.border}
                    strokeWidth={isSelected ? '2.5' : '1.25'}
                  />

                  {/* Верхняя строка: номер помещения и статус проверки */}
                  <text
                    x={r.x + 10}
                    y={r.y + 18}
                    fill="#0F172A"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    № {r.number}
                  </text>

                  {/* Маркер верификации человеком в правом верхнем углу */}
                  {vStatus === 'verified' && (
                    <g>
                      <rect
                        x={r.x + r.w - 64}
                        y={r.y + 7}
                        width="55"
                        height="15"
                        rx="3"
                        fill="#DCFCE7"
                        stroke="#15803D"
                        strokeWidth="0.8"
                      />
                      <text
                        x={r.x + r.w - 36.5}
                        y={r.y + 17.5}
                        fill="#15803D"
                        fontSize="8.5"
                        textAnchor="middle"
                        fontWeight="700"
                      >
                        ✓ Принято
                      </text>
                    </g>
                  )}
                  {vStatus === 'flagged' && (
                    <g>
                      <rect
                        x={r.x + r.w - 66}
                        y={r.y + 7}
                        width="57"
                        height="15"
                        rx="3"
                        fill="#FEE2E2"
                        stroke="#B91C1C"
                        strokeWidth="0.8"
                      />
                      <text
                        x={r.x + r.w - 37.5}
                        y={r.y + 17.5}
                        fill="#B91C1C"
                        fontSize="8.5"
                        textAnchor="middle"
                        fontWeight="700"
                      >
                        ! Проверить
                      </text>
                    </g>
                  )}
                  {vStatus === 'pending' && (
                    <text
                      x={r.x + r.w - 10}
                      y={r.y + 18}
                      fill={r.cat.color}
                      fontSize="9"
                      textAnchor="end"
                      fontWeight="600"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {r.systemTag}
                    </text>
                  )}

                  {/* Наименование помещения */}
                  <text
                    x={r.x + 10}
                    y={r.y + 37}
                    fill="#1E293B"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {r.rawName.length > 26 ? r.rawName.slice(0, 25) + '…' : r.rawName}
                  </text>

                  {/* Площадь и объем */}
                  <text
                    x={r.x + 10}
                    y={r.y + 54}
                    fill="#475569"
                    fontSize="9.5"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    S = {r.area} м² · V = {r.volume} м³
                  </text>

                  {/* Расчет ИИ: приток / вытяжка */}
                  <line
                    x1={r.x + 10}
                    y1={r.y + 64}
                    x2={r.x + r.w - 10}
                    y2={r.y + 64}
                    stroke="#CBD5E1"
                    strokeWidth="0.75"
                  />
                  <text
                    x={r.x + 10}
                    y={r.y + 80}
                    fill="#0F4C81"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    П:{r.requiredSupplyAir} / В:{r.requiredExhaustAir} м³/ч
                  </text>
                  <text
                    x={r.x + 10}
                    y={r.y + 94}
                    fill="#64748B"
                    fontSize="8.5"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {(() => {
                      const shortNorm = (r.normCode || '').split('/')[0].split('прил.')[0].split('табл.')[0].split('п.')[0].trim();
                      const line = `K=${r.supplyExchangeRate}/${r.exhaustExchangeRate} · ${shortNorm}`;
                      return line.length > 30 ? line.slice(0, 29) + '…' : line;
                    })()}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
