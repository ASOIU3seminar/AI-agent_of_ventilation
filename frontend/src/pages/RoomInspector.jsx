import React from 'react';
import {
  ShieldCheck,
  Users,
  Bath,
  Car,
  Flame,
  Cpu,
  SlidersHorizontal,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Info,
  Bot,
  Layers
} from 'lucide-react';

export function RoomInspector({
  selectedRoom,
  onUpdateRoom,
  onAiValidate,
  onGoToEstimate,
  grandTotal
}) {
  const catId = selectedRoom?.categoryId;
  const isSanitary = catId === 'bathroom';
  const isOffice = catId === 'office';
  const isParking = catId === 'parking' && !(selectedRoom?.rawName || '').toLowerCase().includes('рампа');
  const isRamp = catId === 'parking' && (selectedRoom?.rawName || '').toLowerCase().includes('рампа');
  const isThermalTech = catId === 'server' || catId === 'electrical' || (catId === 'technical' && !selectedRoom?.normalizedType?.includes('ДЭС'));
  const isKitchen = catId === 'kitchen';
  const isVentChamber = catId === 'ventilation';
  const isSmokeOrVestibule = catId === 'smokeLock' || (catId === 'common' && (selectedRoom?.rawName || '').toLowerCase().includes('тамбур'));

  const statusBadge = selectedRoom?.auditStatus === 'critical'
    ? { cls: 'bg-red-500/20 text-red-300 border-red-500/40', icon: XCircle, text: 'Критично' }
    : selectedRoom?.auditStatus === 'warning'
    ? { cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40', icon: AlertTriangle, text: 'Замечание' }
    : { cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40', icon: CheckCircle2, text: 'Норма СП' };

  const StatusIcon = statusBadge.icon;

  return (
    <div className="col-span-3 p-4 rounded-2xl bg-[#0b192c] border border-[#1e3a5f] flex flex-col justify-between overflow-y-auto max-h-[680px]">
      {selectedRoom ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-[#1e3a5f] pb-2.5">
            <div className="min-w-0">
              <span className="text-[10px] text-emerald-400 font-bold uppercase block truncate">
                {selectedRoom.systemTag}
              </span>
              <h3 className="text-base font-extrabold text-white truncate">
                Помещение {selectedRoom.number}
              </h3>
            </div>
            <button
              onClick={() => onAiValidate(selectedRoom.roomId)}
              className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 hover:bg-emerald-500/30 transition-all shrink-0"
            >
              <ShieldCheck className="w-3 h-3" /> Норматив
            </button>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Наименование (экспликация)
            </label>
            <textarea
              rows={2}
              className="w-full bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
              value={selectedRoom.rawName}
              onChange={(e) => onUpdateRoom('rawName', e.target.value)}
            />
          </div>

          {/* Геометрия помещения и высота */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-emerald-300 font-semibold mb-1">
                S (м²)
              </label>
              <input
                type="number"
                step="0.01"
                className="w-full bg-[#040d1a] border border-emerald-500/60 rounded-xl px-2 py-1 text-xs font-extrabold text-emerald-300 outline-none"
                value={selectedRoom.area}
                onChange={(e) => onUpdateRoom('area', parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                Высота H (м)
              </label>
              <input
                type="number"
                step="0.1"
                className="w-full bg-[#040d1a] border border-[#1e3a5f] rounded-xl px-2 py-1 text-xs text-white outline-none"
                value={selectedRoom.height}
                onChange={(e) => onUpdateRoom('height', parseFloat(e.target.value) || 3.3)}
              />
            </div>
            <div>
              <label className="block text-[10px] text-sky-300 mb-1">
                Объем V (м³)
              </label>
              <input
                disabled
                className="w-full bg-[#040d1a]/60 border border-[#1e3a5f] rounded-xl px-2 py-1 text-xs font-bold text-sky-300"
                value={selectedRoom.volume}
              />
            </div>
          </div>

          {/* КРАТНОСТЬ ВОЗДУХООБМЕНА ПО СП 60.13330 */}
          <div className="p-3 rounded-xl bg-[#040d1a] border border-emerald-500/40 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-300">
                Кратность воздухообмена (1/ч)
              </span>
              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 ${statusBadge.cls}`}>
                <StatusIcon className="w-3 h-3" /> {statusBadge.text}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Приток Kпр</div>
                <div className="text-sm font-black font-mono text-sky-300">
                  {selectedRoom.supplyExchangeRate} <span className="text-[10px] font-normal text-slate-400">ч⁻¹</span>
                </div>
              </div>
              <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2.5 py-1.5">
                <div className="text-[10px] text-slate-400">Вытяжка Kвыт</div>
                <div className="text-sm font-black font-mono text-emerald-300">
                  {selectedRoom.exhaustExchangeRate} <span className="text-[10px] font-normal text-slate-400">ч⁻¹</span>
                </div>
              </div>
            </div>
            <div className="text-[10px] text-slate-400 flex justify-between">
              <span>Ориентир СП:</span>
              <span className="text-slate-200 font-mono">{selectedRoom.normRangeText}</span>
            </div>
          </div>

          {/* УСЛОВИЯ ДЛЯ САНУЗЛОВ / ДУШЕВЫХ */}
          {isSanitary && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-teal-500/40 text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-teal-300 font-bold text-[11px]">
                <Bath className="w-3.5 h-3.5" /> Условия с/у (СП 118.13330 / СП 44)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400">Унитазы (50 м³/ч):</label>
                  <input
                    type="number"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.toilets ?? 0}
                    onChange={(e) => onUpdateRoom('toilets', parseInt(e.target.value, 10) || 0)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Писсуары (25 м³/ч):</label>
                  <input
                    type="number"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.urinals ?? 0}
                    onChange={(e) => onUpdateRoom('urinals', parseInt(e.target.value, 10) || 0)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Душ. сетки (75 м³/ч):</label>
                  <input
                    type="number"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.showers ?? 0}
                    onChange={(e) => onUpdateRoom('showers', parseInt(e.target.value, 10) || 0)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Раковины (20 м³/ч):</label>
                  <input
                    type="number"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.sinks ?? 0}
                    onChange={(e) => onUpdateRoom('sinks', parseInt(e.target.value, 10) || 0)}
                  />
                </div>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300 pt-1">
                <input
                  type="checkbox"
                  checked={!!selectedRoom.enforceSanitaryMinK}
                  onChange={(e) => onUpdateRoom('enforceSanitaryMinK', e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <span>Контроль мин. кратности (K≥3 / K≥5 душ.)</span>
              </label>
            </div>
          )}

          {/* УСЛОВИЯ ДЛЯ ОФИСОВ / РАБОЧИХ ПОМЕЩЕНИЙ */}
          {isOffice && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-blue-500/40 text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-blue-300 font-bold text-[11px]">
                <Users className="w-3.5 h-3.5" /> Условия офиса (СП 60 прил. Ж)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400">Сотрудники N (чел):</label>
                  <input
                    type="number"
                    min="1"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono font-bold"
                    value={selectedRoom.peopleCount || 1}
                    onChange={(e) => onUpdateRoom('peopleCount', parseInt(e.target.value, 10) || 1)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Режим пребывания:</label>
                  <select
                    value={selectedRoom.occupancyMode || 'permanent'}
                    onChange={(e) => onUpdateRoom('occupancyMode', e.target.value)}
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-1.5 py-1 text-[11px] text-white outline-none"
                  >
                    <option value="permanent">Без окон (60 м³/ч)</option>
                    <option value="natural">С окнами (40 м³/ч)</option>
                    <option value="temporary">Непост. (30 м³/ч)</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
                <input
                  type="checkbox"
                  checked={!!selectedRoom.enforceMinExchange}
                  onChange={(e) => onUpdateRoom('enforceMinExchange', e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <span>Проверять мин. кратность K ≥ 1.0 ч⁻¹</span>
              </label>
            </div>
          )}

          {/* УСЛОВИЯ ДЛЯ АВТОСТОЯНКИ / РАМПЫ */}
          {isParking && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-amber-500/40 text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-amber-300 font-bold text-[11px]">
                <Car className="w-3.5 h-3.5" /> Условия автостоянки (СП 113.13330)
              </div>
              <div>
                <label className="block text-[10px] text-slate-400">Методика расчета:</label>
                <select
                  value={selectedRoom.parkingCalcMode || 'spaces'}
                  onChange={(e) => onUpdateRoom('parkingCalcMode', e.target.value)}
                  className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-[11px] text-white outline-none"
                >
                  <option value="spaces">По м/м (150 м³/ч/м·м, min K=2.0)</option>
                  <option value="k3">Средняя кратность (K=2.4 / 3.0)</option>
                  <option value="k5">Пиковая кратность (K=4.0 / 5.0)</option>
                </select>
              </div>
              {selectedRoom.parkingCalcMode === 'spaces' && (
                <div>
                  <label className="block text-[10px] text-slate-400">Количество машиномест (м/м):</label>
                  <input
                    type="number"
                    min="1"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.parkingSpaces || 1}
                    onChange={(e) => onUpdateRoom('parkingSpaces', parseInt(e.target.value, 10) || 1)}
                  />
                </div>
              )}
            </div>
          )}

          {isRamp && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-amber-500/40 text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-amber-300 font-bold text-[11px]">
                <Car className="w-3.5 h-3.5" /> Условия рампы (СП 113.13330)
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={!!selectedRoom.isEnclosedRamp}
                  onChange={(e) => onUpdateRoom('isEnclosedRamp', e.target.checked)}
                  className="rounded accent-amber-500"
                />
                <span>Закрытая рампа (Kпр=2.0 / Kвыт=2.5)</span>
              </label>
            </div>
          )}

          {/* УСЛОВИЯ ДЛЯ СЕРВЕРНЫХ / ЭЛЕКТРОЩИТОВЫХ / ИТП */}
          {isThermalTech && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-purple-500/40 text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-purple-300 font-bold text-[11px]">
                <Cpu className="w-3.5 h-3.5" /> Теплоизбытки и режим (СП 60 / ПУЭ)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400">Теплоизбытки Q (кВт):</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.heatGainKw ?? 0}
                    onChange={(e) => onUpdateRoom('heatGainKw', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Перепад Δt (°C):</label>
                  <input
                    type="number"
                    step="1"
                    min="2"
                    max="20"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.deltaT ?? 8}
                    onChange={(e) => onUpdateRoom('deltaT', parseFloat(e.target.value) || 8)}
                  />
                </div>
              </div>
              {catId === 'server' && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={!!selectedRoom.hasLocalCooling}
                    onChange={(e) => onUpdateRoom('hasLocalCooling', e.target.checked)}
                    className="rounded accent-purple-500"
                  />
                  <span>Есть кондиционеры (подпор Kпр=1.5)</span>
                </label>
              )}
              {catId === 'electrical' && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={!!selectedRoom.isAcidBattery}
                    onChange={(e) => onUpdateRoom('isAcidBattery', e.target.checked)}
                    className="rounded accent-purple-500"
                  />
                  <span>Кислотные АКБ (взрывозащ. Kвыт=8.0)</span>
                </label>
              )}
            </div>
          )}

          {/* УСЛОВИЯ ДЛЯ КУХНИ / ВЕНТКАМЕРЫ / ТАМБУРА ПД */}
          {isKitchen && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-yellow-500/40 text-xs space-y-2">
              <div className="flex items-center gap-1.5 text-yellow-300 font-bold text-[11px]">
                <Flame className="w-3.5 h-3.5" /> Условия пищеблока
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
                <input
                  type="checkbox"
                  checked={!!selectedRoom.hasCookingEquipment}
                  onChange={(e) => onUpdateRoom('hasCookingEquipment', e.target.checked)}
                  className="rounded accent-yellow-500"
                />
                <span>Тепловое оборудование / плиты (Kвыт=4.0)</span>
              </label>
            </div>
          )}

          {isVentChamber && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-emerald-500/40 text-xs space-y-1.5">
              <div className="text-emerald-300 font-bold text-[11px]">Тип венткамеры (СП 60 п. 7.10)</div>
              <select
                value={selectedRoom.ventChamberRole || 'mixed'}
                onChange={(e) => onUpdateRoom('ventChamberRole', e.target.value)}
                className="w-full bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-[11px] text-white outline-none"
              >
                <option value="supply">Приточная (подпор Kпр=1.5 / Kвыт=0.5)</option>
                <option value="exhaust">Вытяжная (разрежение Kпр=0.5 / Kвыт=1.5)</option>
                <option value="mixed">Смешанная / ХЦ (Kпр=1.0 / Kвыт=1.0)</option>
              </select>
            </div>
          )}

          {isSmokeOrVestibule && !selectedRoom.useManualRates && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-orange-500/40 text-xs space-y-2">
              <div className="text-orange-300 font-bold text-[11px]">Режим тамбура / шлюза</div>
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-slate-300">
                <input
                  type="checkbox"
                  checked={!!selectedRoom.isFireLock}
                  onChange={(e) => onUpdateRoom('isFireLock', e.target.checked)}
                  className="rounded accent-orange-500"
                />
                <span>Противодымный подпор ПД (СП 7.13130)</span>
              </label>
              {selectedRoom.isFireLock && (
                <div>
                  <label className="block text-[10px] text-slate-400">Площадь двери Fдв (м²):</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.8"
                    className="w-full mt-0.5 bg-slate-900 border border-[#1e3a5f] rounded-lg px-2 py-1 text-xs text-white font-mono"
                    value={selectedRoom.doorArea ?? 2.0}
                    onChange={(e) => onUpdateRoom('doorArea', parseFloat(e.target.value) || 2.0)}
                  />
                </div>
              )}
            </div>
          )}

          {/* РУЧНОЕ ПЕРЕОПРЕДЕЛЕНИЕ КРАТНОСТИ */}
          <div className="p-2.5 rounded-xl bg-[#040d1a] border border-[#1e3a5f] text-xs space-y-2">
            <label className="flex items-center justify-between cursor-pointer text-[11px] font-semibold text-slate-300">
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                Ручная кратность (Kпр / Kвыт)
              </span>
              <input
                type="checkbox"
                checked={!!selectedRoom.useManualRates}
                onChange={(e) => onUpdateRoom('useManualRates', e.target.checked)}
                className="rounded accent-sky-500"
              />
            </label>
            {selectedRoom.useManualRates && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400">Kпр (1/ч):</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-sky-500/50 rounded-lg px-2 py-1 text-xs text-sky-300 font-mono font-bold"
                    value={selectedRoom.customSupplyK ?? 1.0}
                    onChange={(e) => onUpdateRoom('customSupplyK', parseFloat(e.target.value) || 0)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400">Kвыт (1/ч):</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    className="w-full mt-0.5 bg-slate-900 border border-emerald-500/50 rounded-lg px-2 py-1 text-xs text-emerald-300 font-mono font-bold"
                    value={selectedRoom.customExhaustK ?? 1.0}
                    onChange={(e) => onUpdateRoom('customExhaustK', parseFloat(e.target.value) || 0)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Карточка категории, формулы и расхода */}
          <div className="p-3 rounded-xl bg-[#040d1a] border border-[#1e3a5f] text-xs space-y-1.5">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-400 text-[11px]">Категория:</span>
              <strong className="text-emerald-300 font-bold text-right">{selectedRoom.normalizedType}</strong>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-400 text-[11px]">СП / Норматив:</span>
              <strong className="text-white text-[10px] text-right">{selectedRoom.normCode}</strong>
            </div>
            <div className="text-[10px] text-slate-400 border-l-2 border-emerald-500 pl-1.5 py-0.5">
              {selectedRoom.normCitation}
            </div>
            <div className="text-[10px] font-mono text-amber-300 bg-slate-900/80 p-1.5 rounded border border-slate-800 break-words">
              {selectedRoom.calculationFormula}
            </div>
            <div className="flex justify-between pt-1 border-t border-[#1e3a5f]/60 text-[11px]">
              <span className="text-slate-400">Приток Lпр / Вытяжка Lвыт:</span>
              <strong className="text-sky-400 font-bold font-mono">
                {selectedRoom.requiredSupplyAir} / {selectedRoom.requiredExhaustAir} м³/ч
              </strong>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Дисбаланс ΔL:</span>
              <strong className={selectedRoom.balance >= 0 ? 'text-blue-400' : 'text-emerald-400'}>
                {selectedRoom.balance > 0 ? `+${selectedRoom.balance}` : selectedRoom.balance} м³/ч
              </strong>
            </div>
          </div>

          {/* ДАННЫЕ OCG-СЛОЕВ ПЛАНА PDF */}
          {selectedRoom.planEvidence?.hasVectorLayers && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-sky-500/35 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-sky-300 font-bold text-[11px]">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" /> Векторные слои плана PDF
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  R={selectedRoom.planEvidence.searchRadius || 0}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2 py-1">
                  <span className="text-slate-400 block">Санприборы</span>
                  <strong className="text-teal-300 font-mono">{selectedRoom.planEvidence.sanitaryClusters || 0}</strong>
                </div>
                <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2 py-1">
                  <span className="text-slate-400 block">Мебель</span>
                  <strong className="text-blue-300 font-mono">{selectedRoom.planEvidence.furnitureClusters || 0}</strong>
                </div>
                <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2 py-1">
                  <span className="text-slate-400 block">Окна / Двери</span>
                  <strong className="text-white font-mono">
                    {selectedRoom.planEvidence.windowCount || 0} / {selectedRoom.planEvidence.doorCount || 0}
                  </strong>
                </div>
                {(selectedRoom.planEvidence.parkingClusters > 0 || selectedRoom.planEvidence.equipmentClusters > 0) && (
                  <>
                    <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2 py-1">
                      <span className="text-slate-400 block">Парковка</span>
                      <strong className="text-amber-300 font-mono">{selectedRoom.planEvidence.parkingClusters || 0}</strong>
                    </div>
                    <div className="bg-slate-900/90 border border-[#1e3a5f] rounded-lg px-2 py-1 col-span-2">
                      <span className="text-slate-400 block">Оборудование / ЭОМ</span>
                      <strong className="text-purple-300 font-mono">{selectedRoom.planEvidence.equipmentClusters || 0}</strong>
                    </div>
                  </>
                )}
              </div>
              {selectedRoom.planEvidence.nearbyNotes?.length > 0 && (
                <div className="text-[10px] text-slate-400 truncate" title={selectedRoom.planEvidence.nearbyNotes.join(' • ')}>
                  Надписи плана: <span className="text-slate-200">{selectedRoom.planEvidence.nearbyNotes.join(' • ')}</span>
                </div>
              )}
            </div>
          )}

          {/* ЗАКЛЮЧЕНИЕ ЛОКАЛЬНОЙ LLM ИЛИ РЕЗЕРВНОГО CAD-РАЗБОРА */}
          {(selectedRoom.llmAnalyzed || selectedRoom.planInferenceNote) && (
            <div className="p-3 rounded-xl bg-[#040d1a] border border-purple-500/40 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-purple-300 font-bold text-[11px]">
                <span className="flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5" />
                  {selectedRoom.llmAnalyzed ? `Заключение LLM (${selectedRoom.llmModel || 'Ollama'})` : 'Определение по CAD-слоям'}
                </span>
              </div>
              <div className="text-[10px] text-slate-200 leading-relaxed">
                {selectedRoom.llmAnalyzed ? selectedRoom.llmReasoning : selectedRoom.planInferenceNote}
              </div>
              {selectedRoom.llmAnalyzed && selectedRoom.llmSupplyK !== undefined && selectedRoom.llmExhaustK !== undefined && (
                <label className="flex items-center gap-1.5 cursor-pointer text-[10px] text-purple-200 pt-1 border-t border-purple-500/20">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedRoom.useLlmRates)}
                    onChange={(e) => onUpdateRoom('useLlmRates', e.target.checked)}
                    className="rounded accent-purple-500"
                  />
                  <span>
                    Применить кратность LLM (Kпр={selectedRoom.llmSupplyK} / Kвыт={selectedRoom.llmExhaustK})
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Замечания инженерного аудита по помещению */}
          {selectedRoom.auditFindings && selectedRoom.auditFindings.length > 0 && (
            <div className="space-y-1.5">
              {selectedRoom.auditFindings.map((f, idx) => (
                <div
                  key={idx}
                  className={`p-2 rounded-xl border text-[10px] flex items-start gap-1.5 ${
                    f.severity === 'critical'
                      ? 'bg-red-500/10 border-red-500/40 text-red-200'
                      : f.severity === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                      : 'bg-sky-500/10 border-sky-500/30 text-sky-200'
                  }`}
                >
                  {f.severity === 'info' ? (
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-bold">{f.title}</div>
                    <div className="opacity-85 mt-0.5">{f.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="text-xs text-slate-400 text-center py-8">
          Выберите помещение на плане для просмотра и настройки условий расчета
        </div>
      )}

      <button
        onClick={onGoToEstimate}
        className="w-full mt-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs border border-emerald-500/30 transition-all shrink-0"
      >
        Смета ОВиК ({grandTotal.toLocaleString('ru-RU')} ₽)
      </button>
    </div>
  );
}
