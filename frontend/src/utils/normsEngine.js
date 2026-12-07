import { detectRoomCategoryId } from '../constants/categories.js';
import { resolveNormativeSources } from '../constants/normativesLibrary.js';

// Нормативный движок расчета воздухообмена и кратностей:
// СП 60.13330.2020, СП 118.13330.2022, СП 113.13330.2023, СП 7.13130.2013, СП 41-101-95, СанПиН 1.2.3685-21

function hasWord(text, word) {
  return new RegExp(`(^|[^а-яёa-z0-9])${word}([^а-яёa-z0-9]|$)`, 'i').test(text);
}

// Формула ассимиляции теплоизбытков: L = 3600 * Q / (c * rho * dt) = 3600 * Q / (1.005 * 1.2 * dt)
function calcHeatAssimilationFlow(heatGainKw, deltaT) {
  const q = Math.max(0, Number(heatGainKw) || 0);
  const dt = Math.max(2, Number(deltaT) || 8);
  return Math.round((3600 * q) / (1.005 * 1.2 * dt));
}

export const PARKING_CO_DEFAULTS = {
  emissionGPerKm: 20.8,
  entryDistanceKm: 0.25,
  exitDistanceKm: 0.7,
  engineCoefficient: 1.4,
  calculationHours: 1,
  entryShare: 0.02,
  exitShare: 0.08,
  indoorCoMgM3: 20,
  outdoorCoMgM3: 0,
  minFlowPerSpace: 150
};

// ОНТП-01-91 / практика расчета ассимиляции CO по СП 113.13330.2023 п. 8.3.10.
// M, г/с = 10^-3 × q × L × A × Kc / (3.6 × t); Lco = 3.6×10^6 × M / ΔC.
export function calculateParkingCo(rawRoom = {}, spacesInput = 0) {
  const value = (key, fallback) => Number.isFinite(Number(rawRoom[key])) ? Number(rawRoom[key]) : fallback;
  const spaces = Math.max(0, Number(spacesInput) || 0);
  const params = {
    emissionGPerKm: Math.max(0, value('parkingCoEmissionGPerKm', PARKING_CO_DEFAULTS.emissionGPerKm)),
    entryDistanceKm: Math.max(0, value('parkingEntryDistanceKm', PARKING_CO_DEFAULTS.entryDistanceKm)),
    exitDistanceKm: Math.max(0, value('parkingExitDistanceKm', PARKING_CO_DEFAULTS.exitDistanceKm)),
    engineCoefficient: Math.max(0.1, value('parkingEngineCoefficient', PARKING_CO_DEFAULTS.engineCoefficient)),
    calculationHours: Math.max(0.1, value('parkingCalculationHours', PARKING_CO_DEFAULTS.calculationHours)),
    entryShare: Math.max(0, value('parkingEntryShare', PARKING_CO_DEFAULTS.entryShare)),
    exitShare: Math.max(0, value('parkingExitShare', PARKING_CO_DEFAULTS.exitShare)),
    indoorCoMgM3: Math.max(0.1, value('parkingIndoorCoMgM3', PARKING_CO_DEFAULTS.indoorCoMgM3)),
    outdoorCoMgM3: Math.max(0, value('parkingOutdoorCoMgM3', PARKING_CO_DEFAULTS.outdoorCoMgM3)),
    minFlowPerSpace: Math.max(0, value('parkingMinFlowPerSpace', PARKING_CO_DEFAULTS.minFlowPerSpace))
  };
  const entries = spaces * params.entryShare;
  const exits = spaces * params.exitShare;
  const entryMassGS = (1e-3 * params.emissionGPerKm * params.entryDistanceKm * entries * params.engineCoefficient) / (3.6 * params.calculationHours);
  const exitMassGS = (1e-3 * params.emissionGPerKm * params.exitDistanceKm * exits * params.engineCoefficient) / (3.6 * params.calculationHours);
  const massGS = entryMassGS + exitMassGS;
  const deltaCo = Math.max(0.1, params.indoorCoMgM3 - params.outdoorCoMgM3);
  const byCo = Math.round((3.6e6 * massGS) / deltaCo);
  const bySpaces = Math.round(spaces * params.minFlowPerSpace);
  return { ...params, spaces, entries, exits, entryMassGS, exitMassGS, massGS, deltaCo, byCo, bySpaces, exhaust: Math.max(byCo, bySpaces) };
}

export function evaluateRoomNorms(rawRoom, netHeight) {
  const area = +(Number(rawRoom.area) || 0).toFixed(2);
  const height = +(Number(rawRoom.height || netHeight) || 3.3).toFixed(2);
  const volume = +(area * height).toFixed(2);
  const lower = (rawRoom.rawName || '').toLowerCase();
  const catId = rawRoom.categoryIdOverride || detectRoomCategoryId(rawRoom);

  let normalizedType = 'Тех. помещение';
  let normCode = 'СП 60.13330.2020';
  let normCitation = 'Базовая кратность тех. помещений K=1.0 1/ч';
  let normRangeText = 'Kпр=1.0 / Kвыт=1.0 ч⁻¹';
  let calculationMethod = 'По кратности (K=1.0)';
  let inflowRate = Math.round(volume * 1.0);
  let exhaustRate = Math.round(volume * 1.0);
  let calculationFormula = `Lпр = 1.0 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.0 × ${volume} = ${exhaustRate} м³/ч`;
  let systemTag = 'П1 / В1';
  let isSmokeProtection = false;
  let conditionsSummary = `V = ${volume} м³ (H = ${height} м)`;

  // Настраиваемые условия помещения
  let peopleCount = Math.max(0, Math.round(Number(rawRoom.peopleCount) || 0));
  let hasNaturalVentilation = !!rawRoom.hasNaturalVentilation;
  const occupancyMode = rawRoom.occupancyMode || (hasNaturalVentilation ? 'natural' : (lower.includes('переговор') && !lower.includes('кабинет') ? 'temporary' : 'permanent'));
  const hasOccupancyBreakdown = rawRoom.permanentPeople !== undefined || rawRoom.temporaryPeople !== undefined;
  let permanentPeople = hasOccupancyBreakdown
    ? Math.max(0, Math.round(Number(rawRoom.permanentPeople) || 0))
    : (occupancyMode === 'temporary' ? 0 : peopleCount);
  let temporaryPeople = hasOccupancyBreakdown
    ? Math.max(0, Math.round(Number(rawRoom.temporaryPeople) || 0))
    : (occupancyMode === 'temporary' ? peopleCount : 0);
  const enforceMinExchange = rawRoom.enforceMinExchange !== undefined ? !!rawRoom.enforceMinExchange : true;

  let toilets = rawRoom.toilets !== undefined ? rawRoom.toilets : 0;
  let urinals = rawRoom.urinals !== undefined ? rawRoom.urinals : 0;
  let showers = rawRoom.showers !== undefined ? rawRoom.showers : 0;
  let sinks = rawRoom.sinks !== undefined ? rawRoom.sinks : 0;
  const enforceSanitaryMinK = rawRoom.enforceSanitaryMinK !== undefined ? !!rawRoom.enforceSanitaryMinK : false;
  const includeSinkExhaust = rawRoom.includeSinkExhaust !== undefined ? !!rawRoom.includeSinkExhaust : false;

  const parkingCalcMode = rawRoom.parkingCalcMode || 'co'; // 'co' | 'spaces' | 'k3' | 'k5'
  const parkingSpacesMatch = catId === 'parking'
    ? lower.match(/(\d{1,4})\s*(?:м\/м|маш\.?мест|машиномест)/i)
    : null;
  const parkingSpaces = rawRoom.parkingSpaces !== undefined
    ? Math.max(0, Math.round(Number(rawRoom.parkingSpaces) || 0))
    : parkingSpacesMatch
      ? Math.max(1, parseInt(parkingSpacesMatch[1], 10))
      : Math.max(1, Math.round(area / 28));
  const parkingCo = calculateParkingCo(rawRoom, parkingSpaces);
  const isEnclosedRamp = rawRoom.isEnclosedRamp !== undefined ? !!rawRoom.isEnclosedRamp : true;

  const heatGainKw = rawRoom.heatGainKw !== undefined ? Number(rawRoom.heatGainKw) : 0;
  const deltaT = rawRoom.deltaT !== undefined ? Number(rawRoom.deltaT) : 8;
  const hasLocalCooling = rawRoom.hasLocalCooling !== undefined ? !!rawRoom.hasLocalCooling : (catId === 'server' && heatGainKw === 0);
  const isAcidBattery = rawRoom.isAcidBattery !== undefined ? !!rawRoom.isAcidBattery : lower.includes('аккумулятор');

  const isFireLock = rawRoom.isFireLock !== undefined
    ? !!rawRoom.isFireLock
    : (catId === 'smokeLock');
  const doorArea = rawRoom.doorArea !== undefined ? Number(rawRoom.doorArea) : 2.0; // м² (0.9x2.1 ≈ 1.9..2.0)

  const hasCookingEquipment = rawRoom.hasCookingEquipment !== undefined
    ? !!rawRoom.hasCookingEquipment
    : (lower.includes('кухн') || lower.includes('горяч'));

  const ventChamberRole = rawRoom.ventChamberRole || (
    lower.includes('приточ') ? 'supply' : (lower.includes('вытяж') ? 'exhaust' : 'mixed')
  );

  const useManualRates = !!rawRoom.useManualRates;
  const customSupplyK = rawRoom.customSupplyK !== undefined ? Number(rawRoom.customSupplyK) : 1.0;
  const customExhaustK = rawRoom.customExhaustK !== undefined ? Number(rawRoom.customExhaustK) : 1.0;
  const useLlmRates = Boolean(rawRoom.useLlmRates && rawRoom.llmAnalyzed && rawRoom.llmSupplyK !== undefined && rawRoom.llmExhaustK !== undefined);

  // --- РУЧНОЙ РЕЖИМ КРАТНОСТИ (ИМЕЕТ ПРИОРИТЕТ ПРИ ВКЛЮЧЕНИИ ИНЖЕНЕРОМ) ---
  if (useManualRates) {
    normalizedType = rawRoom.normalizedType || 'Ручной норматив';
    normCode = 'СП 60.13330.2020 (Ручная уставка)';
    normCitation = `Пользовательская кратность инженера: Kпр = ${customSupplyK} ч⁻¹, Kвыт = ${customExhaustK} ч⁻¹`;
    normRangeText = `Задано: Kпр=${customSupplyK} / Kвыт=${customExhaustK} ч⁻¹`;
    calculationMethod = `Ручная кратность (Kпр=${customSupplyK}, Kвыт=${customExhaustK})`;
    inflowRate = Math.round(volume * Math.max(0, customSupplyK));
    exhaustRate = Math.round(volume * Math.max(0, customExhaustK));
    calculationFormula = `Lпр = ${customSupplyK} × ${volume} = ${inflowRate} м³/ч; Lвыт = ${customExhaustK} × ${volume} = ${exhaustRate} м³/ч`;
    conditionsSummary = `Ручная кратность Kпр=${customSupplyK} / Kвыт=${customExhaustK} ч⁻¹`;
  }
  // --- НЕСТАНДАРТНЫЙ РЕЖИМ ПО КРАТНОСТИ ЛОКАЛЬНОЙ LLM ---
  else if (useLlmRates) {
    const lsk = Math.max(0, Number(rawRoom.llmSupplyK) || 0);
    const lek = Math.max(0, Number(rawRoom.llmExhaustK) || 0);
    normalizedType = rawRoom.llmNormalizedType || 'Анализ LLM';
    normCode = rawRoom.llmNormCode || 'СП 60.13330.2020 (LLM)';
    normCitation = rawRoom.llmReasoning || `Параметры определены локальной LLM (${rawRoom.llmModel || 'Ollama'})`;
    normRangeText = `LLM: Kпр=${lsk} / Kвыт=${lek} ч⁻¹`;
    calculationMethod = `Локальная LLM (Kпр=${lsk}, Kвыт=${lek})`;
    inflowRate = Math.round(volume * lsk);
    exhaustRate = Math.round(volume * lek);
    calculationFormula = `Lпр = ${lsk} × ${volume} = ${inflowRate} м³/ч; Lвыт = ${lek} × ${volume} = ${exhaustRate} м³/ч`;
    systemTag = rawRoom.llmSystemTag || 'П1 / В1';
    conditionsSummary = `LLM (${rawRoom.llmModel || 'Ollama'}): Kпр=${lsk} / Kвыт=${lek}`;
  }
  // 1. РАМПА ВЪЕЗДА-ВЫЕЗДА АВТОСТОЯНКИ
  else if (lower.includes('рампа')) {
    normalizedType = 'Рампа автостоянки';
    normCode = 'СП 113.13330.2023 п. 6.3';
    if (isEnclosedRamp) {
      normCitation = 'Закрытая рампа: приток K=2.0, вытяжка K=2.5 ч⁻¹ (разрежение 20%)';
      normRangeText = 'Kпр=2.0 / Kвыт=2.5 ч⁻¹';
      calculationMethod = 'Закрытая рампа (Kпр=2.0, Kвыт=2.5)';
      exhaustRate = Math.round(volume * 2.5);
      inflowRate = Math.round(volume * 2.0);
      calculationFormula = `Lвыт = 2.5 × ${volume} = ${exhaustRate} м³/ч; Lпр = 2.0 × ${volume} = ${inflowRate} м³/ч`;
      systemTag = 'П-Паркинг / В-Паркинг';
      conditionsSummary = 'Закрытая отапливаемая рампа (разрежение -20%)';
    } else {
      normCitation = 'Открытая/сообщающаяся с улицей рампа: общеобменная мех. вентиляция не требуется (ВТЗ)';
      normRangeText = 'K=0 (воздушно-тепловая завеса)';
      calculationMethod = 'Открытая рампа (без мех. вентиляции)';
      inflowRate = 0;
      exhaustRate = 0;
      calculationFormula = 'Lпр = 0 м³/ч; Lвыт = 0 м³/ч (естественное проветривание / ВТЗ)';
      systemTag = 'ВТЗ';
      conditionsSummary = 'Открытый въезд с тепловой завесой';
    }
  }
  // 2. ПОДЗЕМНАЯ АВТОСТОЯНКА (ХРАНЕНИЕ АВТОМОБИЛЕЙ)
  else if (catId === 'parking') {
    normalizedType = 'Автостоянка';
    normCode = 'СП 113.13330.2023 п. 8.3.10 / ОНТП-01-91';
    systemTag = 'П-Паркинг / В-Паркинг';

    if (parkingCalcMode === 'co') {
      exhaustRate = parkingCo.exhaust;
      inflowRate = Math.round(exhaustRate / 1.2);
      normCitation = 'Основной расчет по ассимиляции CO от въезжающих и выезжающих автомобилей; 150 м³/ч на м/м — проверочный минимум ОНТП/МГСН';
      normRangeText = 'max(LCO, N×150), Lпр=Lвыт/1.2';
      calculationMethod = `По CO и машиноместам (${parkingSpaces} м/м)`;
      calculationFormula = `M = ${parkingCo.massGS.toFixed(6)} г/с; LCO = ${parkingCo.byCo} м³/ч; Lвыт = max(${parkingCo.byCo}, ${parkingSpaces}×${parkingCo.minFlowPerSpace}=${parkingCo.bySpaces}) = ${exhaustRate} м³/ч; Lпр = ${exhaustRate}/1.2 = ${inflowRate} м³/ч`;
      conditionsSummary = `${parkingSpaces} м/м; въезды ${parkingCo.entries.toFixed(2)}, выезды ${parkingCo.exits.toFixed(2)} авт/ч; CO ${parkingCo.outdoorCoMgM3}→${parkingCo.indoorCoMgM3} мг/м³`;
    } else if (parkingCalcMode === 'spaces') {
      exhaustRate = parkingCo.bySpaces;
      inflowRate = Math.round(exhaustRate / 1.2);
      normCitation = 'Сравнительный упрощенный вариант только по проверочному минимуму 150 м³/ч на м/м; основной расчет — по CO';
      normRangeText = 'N×150, Lпр=Lвыт/1.2';
      calculationMethod = `Упрощенно по машиноместам (${parkingSpaces} м/м)`;
      calculationFormula = `Lвыт = ${parkingSpaces}×${parkingCo.minFlowPerSpace} = ${exhaustRate} м³/ч; Lпр = ${exhaustRate}/1.2 = ${inflowRate} м³/ч`;
      conditionsSummary = `${parkingSpaces} м/м, сравнительный режим без расчета CO`;
    } else if (parkingCalcMode === 'k3') {
      exhaustRate = Math.round(volume * 3.0);
      inflowRate = Math.round(exhaustRate / 1.2);
      normCitation = 'Сравнительная оценка по кратности Kвыт=3.0 ч⁻¹; не заменяет основной расчет по CO';
      normRangeText = 'Kвыт=3.0 ч⁻¹, Lпр=Lвыт/1.2';
      calculationMethod = 'Сравнение по кратности (Kвыт=3.0)';
      calculationFormula = `Lвыт = 3.0 × ${volume} = ${exhaustRate} м³/ч; Lпр = ${exhaustRate}/1.2 = ${inflowRate} м³/ч`;
      conditionsSummary = 'Сравнительный режим Kвыт=3.0 ч⁻¹';
    } else {
      exhaustRate = Math.round(volume * 5.0);
      inflowRate = Math.round(exhaustRate / 1.2);
      normCitation = 'Сравнительная оценка по кратности Kвыт=5.0 ч⁻¹; не заменяет основной расчет по CO';
      normRangeText = 'Kвыт=5.0 ч⁻¹, Lпр=Lвыт/1.2';
      calculationMethod = 'Сравнение по кратности (Kвыт=5.0)';
      calculationFormula = `Lвыт = 5.0 × ${volume} = ${exhaustRate} м³/ч; Lпр = ${exhaustRate}/1.2 = ${inflowRate} м³/ч`;
      conditionsSummary = 'Сравнительный режим Kвыт=5.0 ч⁻¹';
    }
  }
  // 3. МУСОРОКАМЕРА (СТРОГО ИЗОЛИРОВАННАЯ ВЫТЯЖКА)
  else if (catId === 'waste') {
    normalizedType = 'Мусорокамера';
    normCode = 'СП 54.13330.2022 / СП 31-108-2002';
    normCitation = 'Автономная изолированная вытяжка K=2.0 ч⁻¹ (не менее 100 м³/ч), приток не подается';
    normRangeText = 'Kпр=0 / Kвыт≥2.0 ч⁻¹ (min 100 м³/ч)';
    calculationMethod = 'Изолированная вытяжка (K=2.0, min 100)';
    inflowRate = 0;
    exhaustRate = Math.max(100, Math.round(volume * 2.0));
    calculationFormula = `Lвыт = max(100, 2.0 × ${volume}) = ${exhaustRate} м³/ч; Lпр = 0 (изолированная В-Мусор)`;
    systemTag = 'В-Мусор';
    conditionsSummary = 'Изолированная вытяжка (запрет объединения с В1)';
  }
  // 4. САНУЗЛЫ И ДУШЕВЫЕ (СП 118.13330.2022 табл. 7.1 / СП 44.13330.2011)
  else if (catId === 'bathroom') {
    normalizedType = lower.includes('душ') ? 'Душевая' : 'Санузел';
    normCode = 'СП 44.13330.2011 табл. 2 / СП 118.13330.2022';
    normCitation = 'Административно-бытовой сценарий: 50 м³/ч на унитаз, 25 м³/ч на писсуар, 75 м³/ч на душевую сетку. Раковины не добавляют автоматически 20 м³/ч.';
    normRangeText = lower.includes('душ') ? '75 м³/ч/душ (K≥5.0 ч⁻¹)' : '50 м³/ч/унит, 25/писс (K≥3.0 ч⁻¹)';
    calculationMethod = 'По сан. приборам (СП 44.13330.2011)';

    if (toilets === 0 && urinals === 0 && showers === 0 && sinks === 0) {
      if (lower.includes('душ')) {
        showers = Math.max(1, Math.round(area / 3.0));
      } else if (lower.includes('женск')) {
        toilets = Math.max(1, Math.round(area / 3.5));
      } else if (lower.includes('мужск')) {
        toilets = Math.max(1, Math.round(area / 5.0));
        urinals = Math.max(1, Math.round(area / 5.0));
      } else {
        toilets = Math.max(1, Math.floor(area / 6.0) || 1);
      }
    }

    inflowRate = 0;
    const byFixtures = (toilets * 50) + (urinals * 25) + (showers * 75) + (includeSinkExhaust ? sinks * 20 : 0);
    const minRate = lower.includes('душ') ? Math.round(volume * 5.0) : Math.round(volume * 3.0);
    exhaustRate = enforceSanitaryMinK ? Math.max(50, byFixtures, minRate) : Math.max(50, byFixtures);

    const parts = [];
    if (toilets > 0) parts.push(`${toilets} унит×50`);
    if (urinals > 0) parts.push(`${urinals} писс×25`);
    if (showers > 0) parts.push(`${showers} душ×75`);
    if (includeSinkExhaust && sinks > 0) parts.push(`${sinks} умыв×20`);
    const fixtureFormula = parts.length > 0 ? parts.join(' + ') : '50';

    calculationFormula = enforceSanitaryMinK && minRate > byFixtures
      ? `Lвыт = max(${fixtureFormula}, ${lower.includes('душ') ? '5.0' : '3.0'}×${volume}) = ${exhaustRate} м³/ч; Lпр = 0`
      : `Lвыт = ${fixtureFormula} = ${exhaustRate} м³/ч; Lпр = 0 (переток по СП 44.13330)`;
    systemTag = 'В-СУ';
    conditionsSummary = `${parts.join(', ') || '1 прибор'}${enforceSanitaryMinK ? ' + контроль min K' : ''}`;
  }
  // 5. ПУИ / УБОРОЧНЫЙ ИНВЕНТАРЬ
  else if (catId === 'cleaning') {
    normalizedType = 'ПУИ / Инвентарь';
    normCode = 'СП 118.13330.2022 п. 7.2';
    normCitation = 'Вытяжка K=5.0 ч⁻¹, но не менее 100 м³/ч (приток перетоком из коридора)';
    normRangeText = 'Kпр=0 / Kвыт=5.0 ч⁻¹ (min 100 м³/ч)';
    calculationMethod = 'По кратности K=5.0 (min 100 м³/ч)';
    inflowRate = 0;
    exhaustRate = Math.max(100, Math.round(volume * 5.0));
    calculationFormula = `Lвыт = max(100, 5.0 × ${volume}) = ${exhaustRate} м³/ч; Lпр = 0 (переток)`;
    systemTag = 'В-СУ';
    conditionsSummary = 'Санитарная вытяжка ПУИ (min 100 м³/ч)';
  }
  // 6. СЕРВЕРНАЯ / ЦОД / КРОССОВАЯ / АТС
  else if (catId === 'server') {
    normalizedType = 'Серверная / ЦОД';
    normCode = 'СП 60.13330.2020 прил. И / СН 512-78';
    const effectiveQ = heatGainKw > 0 ? heatGainKw : +(area * 0.25).toFixed(1); // базовая удельная оценка 250 Вт/м² если не задано

    if (hasLocalCooling) {
      // Режим прецизионного/сплит-охлаждения: санитарный подпор + вытяжка (избыточное давление от пыли)
      inflowRate = Math.max(60, Math.round(volume * 1.5));
      exhaustRate = Math.max(40, Math.round(volume * 1.0));
      normCitation = 'С местным охлаждением: санитарный подпор Kпр=1.5 / Kвыт=1.0 ч⁻¹ (подпор от пыли)';
      normRangeText = 'Kпр=1.5 / Kвыт=1.0 ч⁻¹ (подпор)';
      calculationMethod = 'Подпор при наличии кондиционеров';
      calculationFormula = `Lпр = 1.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.0 × ${volume} = ${exhaustRate} м³/ч (подпор +50%)`;
      systemTag = 'П1 / В1';
      conditionsSummary = `Местное охлаждение (${effectiveQ} кВт), подпор от пыли`;
    } else {
      const flowByHeat = calcHeatAssimilationFlow(effectiveQ, deltaT);
      const minFlow = Math.round(volume * 2.0);
      inflowRate = Math.max(minFlow, flowByHeat);
      exhaustRate = Math.round(inflowRate * 0.9); // легкий подпор 10% от пыли
      normCitation = `Ассимиляция теплоизбытков Q=${effectiveQ} кВт при Δt=${deltaT}°C (легкий подпор от пыли)`;
      normRangeText = 'По теплоизбыткам (min K=2.0 ч⁻¹)';
      calculationMethod = `По теплоизбыткам (Q=${effectiveQ} кВт, Δt=${deltaT}°C)`;
      calculationFormula = `Lпр = max(2×V, 3600×${effectiveQ}/(1.206×${deltaT})) = ${inflowRate} м³/ч; Lвыт = 0.9×Lпр = ${exhaustRate} м³/ч`;
      systemTag = 'П-Тех / В-Тех';
      conditionsSummary = `Qизб = ${effectiveQ} кВт, Δt = ${deltaT}°C, без кондиц.`;
    }
  }
  // 7. ЭЛЕКТРОЩИТОВАЯ / ГРЩ / ИБП / АКБ
  else if (catId === 'electrical') {
    normalizedType = isAcidBattery ? 'Аккумуляторная (АКБ)' : 'Электрощитовая / СС';
    normCode = isAcidBattery ? 'ПУЭ гл. 4.4 / СП 60.13330.2020' : 'СП 60.13330.2020 / ПУЭ';
    if (isAcidBattery) {
      inflowRate = Math.round(volume * 6.0);
      exhaustRate = Math.round(volume * 8.0);
      normCitation = 'Кислотные АКБ: взрывозащищенная вытяжка K=8.0, приток K=6.0 ч⁻¹ (удаление H₂)';
      normRangeText = 'Kпр=6.0 / Kвыт=8.0 ч⁻¹ (Взрывозащ.)';
      calculationMethod = 'Удаление водорода (Kпр=6.0, Kвыт=8.0)';
      calculationFormula = `Lвыт = 8.0 × ${volume} = ${exhaustRate} м³/ч; Lпр = 6.0 × ${volume} = ${inflowRate} м³/ч`;
      systemTag = 'П-АКБ / В-АКБ';
      conditionsSummary = 'Кислотные АКБ (взрывозащита, разрежение)';
    } else if (heatGainKw > 0 && !hasLocalCooling) {
      const flowByHeat = calcHeatAssimilationFlow(heatGainKw, deltaT);
      exhaustRate = Math.max(Math.round(volume * 1.5), flowByHeat);
      inflowRate = Math.round(exhaustRate * 0.9);
      normCitation = `Ассимиляция теплоизбытков оборудования Q=${heatGainKw} кВт при Δt=${deltaT}°C`;
      normRangeText = 'По теплоизбыткам (min K=1.5 ч⁻¹)';
      calculationMethod = `Теплоизбытки ГРЩ (Q=${heatGainKw} кВт)`;
      calculationFormula = `Lвыт = max(1.5×V, 3600×${heatGainKw}/(1.206×${deltaT})) = ${exhaustRate} м³/ч; Lпр = ${inflowRate} м³/ч`;
      systemTag = 'П-Тех / В1-Тех';
      conditionsSummary = `Qизб = ${heatGainKw} кВт, Δt = ${deltaT}°C`;
    } else {
      normCitation = 'Без значимых тепловыделений: вытяжка K=1.5 ч⁻¹ (min 30 м³/ч), мех. приток не требуется';
      normRangeText = 'Kпр=0 / Kвыт=1.0..1.5 ч⁻¹';
      calculationMethod = 'Вытяжка тех. электропомещений (K=1.5)';
      inflowRate = 0;
      exhaustRate = Math.max(30, Math.round(volume * 1.5));
      calculationFormula = `Lвыт = max(30, 1.5 × ${volume}) = ${exhaustRate} м³/ч; Lпр = 0 (переток/естеств.)`;
      systemTag = 'В1-Тех';
      conditionsSummary = 'Герметичные щиты/ИБП, тепловыделения < 10 Вт/м³';
    }
  }
  // 8. ДЭС / ТОПЛИВНАЯ / ИТП / НАСОСНАЯ
  else if (catId === 'technical') {
    if (lower.includes('дизель') || hasWord(lower, 'дэс') || lower.includes('топлив')) {
      normalizedType = 'ДЭС / Топливная';
      normCode = 'СП 60.13330.2020 / НТП ДЭС';
      normCitation = 'Технологический воздухообмен ДЭС: приток K=5.0, вытяжка K=6.0 ч⁻¹';
      normRangeText = 'Kпр=5.0 / Kвыт=6.0 ч⁻¹';
      calculationMethod = 'Технологический (Kпр=5.0, Kвыт=6.0)';
      inflowRate = Math.round(volume * 5.0);
      exhaustRate = Math.round(volume * 6.0);
      calculationFormula = `Lпр = 5.0 × ${volume} = ${inflowRate} м³/ч; Lвыт = 6.0 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П-ДЭС / В-ДЭС';
      conditionsSummary = 'Режим работы ДЭС (компенсация сгорания и охлаждения)';
    } else if (lower.includes('пожаротуш') || lower.includes('водомер') || lower.includes('холодн')) {
      normalizedType = 'Насосная / Водомерный узел';
      normCode = 'СП 60.13330.2020 / СП 10.13130';
      normCitation = 'Холодная насосная / водомерная без теплоизбытков: Kпр=1.5, Kвыт=1.5 ч⁻¹';
      normRangeText = 'Kпр=1.5 / Kвыт=1.5 ч⁻¹';
      calculationMethod = 'Холодная насосная (K=1.5)';
      inflowRate = Math.round(volume * 1.5);
      exhaustRate = Math.round(volume * 1.5);
      calculationFormula = `Lпр = 1.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.5 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П1 / В1';
      conditionsSummary = 'Без тепловыделений (водоснабжение / АУПТ)';
    } else {
      normalizedType = 'ИТП / Насосная';
      normCode = 'СП 41-101-95 / СП 60.13330.2020';
      const baseK = Math.round(volume * 3.0);
      const byHeat = heatGainKw > 0 ? calcHeatAssimilationFlow(heatGainKw, deltaT) : 0;
      const finalFlow = Math.max(baseK, byHeat);
      normCitation = heatGainKw > 0
        ? `ИТП с тепловыделениями Q=${heatGainKw} кВт: max(K=3.0, теплоизбытки)`
        : 'ИТП / КНС: расчетный воздухообмен приток K=3.0, вытяжка K=3.0 ч⁻¹';
      normRangeText = 'Kпр=3.0..5.0 / Kвыт=3.0..5.0 ч⁻¹';
      calculationMethod = heatGainKw > 0 ? `ИТП: max(K=3.0, Q=${heatGainKw} кВт)` : 'По кратности ИТП (K=3.0)';
      inflowRate = finalFlow;
      exhaustRate = finalFlow;
      calculationFormula = heatGainKw > 0
        ? `Lпр = Lвыт = max(3.0×${volume}, Q=${heatGainKw} кВт) = ${finalFlow} м³/ч`
        : `Lпр = 3.0 × ${volume} = ${inflowRate} м³/ч; Lвыт = 3.0 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П1 / В1';
      conditionsSummary = heatGainKw > 0 ? `Qизб = ${heatGainKw} кВт, Δt = ${deltaT}°C` : 'Базовый режим ИТП (K=3.0)';
    }
  }
  // 9. ВЕНТКАМЕРА / ХЦ / АУПТ
  else if (catId === 'ventilation') {
    normalizedType = 'Венткамера';
    normCode = 'СП 60.13330.2020 п. 7.10';
    if (ventChamberRole === 'supply') {
      inflowRate = Math.round(volume * 1.5);
      exhaustRate = Math.round(volume * 0.5);
      normCitation = 'Приточная венткамера: подпор Kпр=1.5 / Kвыт=0.5 ч⁻¹ (защита от подсоса пыли)';
      normRangeText = 'Kпр=1.5 / Kвыт=0.5 ч⁻¹ (подпор)';
      calculationMethod = 'Приточная венткамера (подпор)';
      calculationFormula = `Lпр = 1.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 0.5 × ${volume} = ${exhaustRate} м³/ч`;
      conditionsSummary = 'Приточная камера (положительный дисбаланс)';
    } else if (ventChamberRole === 'exhaust') {
      inflowRate = Math.round(volume * 0.5);
      exhaustRate = Math.round(volume * 1.5);
      normCitation = 'Вытяжная венткамера: разрежение Kпр=0.5 / Kвыт=1.5 ч⁻¹ (исключение перетока запахов)';
      normRangeText = 'Kпр=0.5 / Kвыт=1.5 ч⁻¹ (разрежение)';
      calculationMethod = 'Вытяжная венткамера (разрежение)';
      calculationFormula = `Lпр = 0.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.5 × ${volume} = ${exhaustRate} м³/ч`;
      conditionsSummary = 'Вытяжная камера (отрицательный дисбаланс)';
    } else {
      inflowRate = Math.round(volume * 1.0);
      exhaustRate = Math.round(volume * 1.0);
      normCitation = 'Смешанная венткамера / ХЦ: сбалансированный воздухообмен K=1.0 ч⁻¹';
      normRangeText = 'Kпр=1.0 / Kвыт=1.0 ч⁻¹';
      calculationMethod = 'По кратности (K=1.0)';
      calculationFormula = `Lпр = 1.0 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.0 × ${volume} = ${exhaustRate} м³/ч`;
      conditionsSummary = 'Сбалансированная венткамера';
    }
    systemTag = 'П1 / В1';
  }
  // 10. ТАМБУР-ШЛЮЗ ПОДПОРА ПРИ ПОЖАРЕ (ПРОТИВОДЫМНАЯ СИСТЕМА ПД)
  else if (catId === 'smokeLock' && isFireLock) {
    normalizedType = 'Тамбур-шлюз ПД';
    normCode = 'СП 7.13130.2013 п. 7.14';
    isSmokeProtection = true;
    // Расход подпора при пожаре на открытую дверь при v = 1.3 м/с: L = 3600 * Fдв * 1.3
    const pdFlow = Math.round(3600 * Math.max(0.8, doorArea) * 1.3);
    inflowRate = pdFlow;
    exhaustRate = 0;
    normCitation = `Противодымный подпор при пожаре (v=1.3 м/с через дверь F=${doorArea} м², ΔP≥20 Па). В общеобмен П1 не входит!`;
    normRangeText = 'Аварийная ПД (v=1.3 м/с через дверь)';
    calculationMethod = `Противодымный подпор ПД (Fдв=${doorArea} м²)`;
    calculationFormula = `L_ПД = 3600 × ${doorArea} м² × 1.3 м/с = ${pdFlow} м³/ч (работает только при пожаре)`;
    systemTag = 'ПД-Подпор';
    conditionsSummary = `Аварийный подпор ПД (Fдв=${doorArea} м², ΔP≥20 Па)`;
  }
  // 11. КУХНЯ / СТОЛОВАЯ / БУФЕТ
  else if (catId === 'kitchen') {
    normalizedType = hasCookingEquipment ? 'Кухня / Горячий цех' : 'Столовая / Буфет';
    normCode = 'СП 60.13330.2020 / СП 118.13330.2022';
    const kSup = hasCookingEquipment ? 3.0 : 2.0;
    const kExh = hasCookingEquipment ? 4.0 : 3.0;
    inflowRate = Math.round(volume * kSup);
    exhaustRate = Math.round(volume * kExh);
    normCitation = hasCookingEquipment
      ? 'Кухня с тепловым оборудованием: приток K=3.0, изолированная вытяжка K=4.0 ч⁻¹ (разрежение)'
      : 'Буфет / комната приема пищи: приток K=2.0, вытяжка K=3.0 ч⁻¹ (разрежение от запахов)';
    normRangeText = `Kпр=${kSup.toFixed(1)} / Kвыт=${kExh.toFixed(1)} ч⁻¹`;
    calculationMethod = `По кратности (Kпр=${kSup}, Kвыт=${kExh})`;
    calculationFormula = `Lпр = ${kSup} × ${volume} = ${inflowRate} м³/ч; Lвыт = ${kExh} × ${volume} = ${exhaustRate} м³/ч`;
    systemTag = 'П1 / В-Кухня';
    conditionsSummary = hasCookingEquipment ? 'С тепловым оборудованием (разрежение -25%)' : 'Буфет / обеденная зона';
  }
  // 12. ОФИСЫ / КАБИНЕТЫ (СП 60.13330.2020 Прил. В)
  else if (catId === 'office') {
    normalizedType = 'Офис / Рабочее помещение';
    normCode = 'СП 60.13330.2020 прил. В / СанПиН 1.2.3685-21';

    if (hasOccupancyBreakdown) peopleCount = permanentPeople + temporaryPeople;
    if (peopleCount <= 0) {
      const sqPerPerson = (lower.includes('руковод') || lower.includes('кабинет')) ? 12.0 : (lower.includes('переговор') ? 2.5 : 6.0);
      peopleCount = Math.max(1, Math.ceil(area / sqPerPerson));
      permanentPeople = occupancyMode === 'temporary' ? 0 : peopleCount;
      temporaryPeople = occupancyMode === 'temporary' ? peopleCount : 0;
    }

    const permanentRate = occupancyMode === 'natural' ? 40 : 60;
    const temporaryRate = 20;
    const hasMixedOccupancy = permanentPeople > 0 && temporaryPeople > 0;
    const byPeople = permanentPeople * permanentRate + temporaryPeople * temporaryRate;
    const peopleTerms = [
      permanentPeople > 0 ? `${permanentPeople}×${permanentRate}` : '',
      temporaryPeople > 0 ? `${temporaryPeople}×${temporaryRate}` : ''
    ].filter(Boolean).join(' + ');
    const minByExchange = Math.round(volume * 1.0); // проверка мин. 1.0 ч⁻¹ для просторных кабинетов
    const finalFlow = enforceMinExchange ? Math.max(byPeople, minByExchange) : byPeople;
    const minKApplied = enforceMinExchange && minByExchange > byPeople;

    inflowRate = finalFlow;
    exhaustRate = finalFlow;
    normCitation = minKApplied
      ? `По людям (${byPeople} м³/ч) ниже минимума K=1.0 ч⁻¹ — принято по кратности 1.0 ч⁻¹`
      : hasMixedOccupancy
        ? `Санитарная норма раздельно: постоянные места ${permanentRate} м³/ч/чел, временные посетители ${temporaryRate} м³/ч/чел`
        : `Санитарная норма: ${occupancyMode === 'temporary' ? temporaryRate : permanentRate} м³/ч на чел (${peopleCount} чел), баланс П=В`;
    normRangeText = hasMixedOccupancy
      ? `${permanentRate} м³/ч/чел пост. + ${temporaryRate} м³/ч/чел времен.`
      : `${occupancyMode === 'temporary' ? temporaryRate : permanentRate} м³/ч/чел${enforceMinExchange ? ' (min K=1.0 ч⁻¹)' : ''}`;
    calculationMethod = minKApplied
      ? `Мин. кратность K=1.0 (по людям ${byPeople} < ${minByExchange})`
      : hasMixedOccupancy
        ? `По группам людей (${peopleTerms} м³/ч)`
        : `По числу людей (${peopleTerms} м³/ч)`;
    calculationFormula = enforceMinExchange
      ? `Lпр = Lвыт = max(${peopleTerms}, 1.0×${volume}) = ${finalFlow} м³/ч`
      : `Lпр = Lвыт = ${peopleTerms} = ${finalFlow} м³/ч`;
    systemTag = 'П1 / В1';
    const modeLabel = hasMixedOccupancy
      ? `смешанное ${permanentRate}+${temporaryRate} м³/ч`
      : occupancyMode === 'natural' ? 'Окна 40 м³/ч' : (occupancyMode === 'temporary' ? 'Непост. 20 м³/ч' : 'Пост. места 60 м³/ч');
    conditionsSummary = `${peopleCount} чел. (${permanentPeople} пост. + ${temporaryPeople} времен.), ${modeLabel}${enforceMinExchange ? ', min K=1.0' : ''}`;
  }
  // 13. МОП / КОРИДОРЫ / ВЕСТИБЮЛИ / ЛЕСТНИЦЫ / ОБЫЧНЫЕ ТАМБУРЫ
  else if (catId === 'common') {
    if (lower.includes('лестнич')) {
      normalizedType = 'Лестничная клетка';
      normCode = 'СП 60.13330.2020 / СП 7.13130.2013';
      normCitation = 'Общеобменная мех. вентиляция лестниц не требуется (при пожаре — ДУ/ПД)';
      normRangeText = 'K=0 (общеобмен не требуется)';
      calculationMethod = 'Без общеобменной мех. вентиляции';
      inflowRate = 0;
      exhaustRate = 0;
      calculationFormula = 'Lпр = 0 м³/ч; Lвыт = 0 м³/ч (не нормируется для штатного режима)';
      systemTag = 'Естеств. / ПД';
      conditionsSummary = 'Штатный режим без мех. вентиляции';
    } else if (lower.includes('тамбур')) {
      normalizedType = 'Тамбур входа (с ВТЗ)';
      normCode = 'СП 60.13330.2020 п. 7.7';
      normCitation = 'Тамбур главного входа с воздушно-тепловой завесой: общеобменная приточно-вытяжная не требуется';
      normRangeText = 'K=0 (тепловая завеса ВТЗ)';
      calculationMethod = 'Входной тамбур с ВТЗ (без П/В)';
      inflowRate = 0;
      exhaustRate = 0;
      calculationFormula = 'Lпр = 0 м³/ч; Lвыт = 0 м³/ч (защита тепловой завесой ВТЗ)';
      systemTag = 'ВТЗ';
      conditionsSummary = 'Входной тамбур (тепловая завеса)';
    } else if (lower.includes('вестибюл')) {
      normalizedType = 'Вестибюль / Ресепшн';
      normCode = 'СП 60.13330.2020';
      normCitation = 'Вестибюль: подпор Kпр=1.5, вытяжка Kвыт=0.5 ч⁻¹ (отсечка холодного воздуха)';
      normRangeText = 'Kпр=1.5 / Kвыт=0.5 ч⁻¹';
      calculationMethod = 'Подпор вестибюля (Kпр=1.5, Kвыт=0.5)';
      inflowRate = Math.round(volume * 1.5);
      exhaustRate = Math.round(volume * 0.5);
      calculationFormula = `Lпр = 1.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 0.5 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П1 / В1';
      conditionsSummary = 'Подпор входной зоны (+1.0 ч⁻¹)';
    } else {
      normalizedType = 'МОП / Коридор';
      normCode = 'СП 60.13330.2020';
      normCitation = 'Коридор / холл: базовый приток K=0.5 ч⁻¹; вытяжка через смежные санузлы/ПУИ при организованном перетоке';
      normRangeText = 'Kпр=0.5..1.0 / Kвыт=0 (переток)';
      calculationMethod = 'МОП (Kпр=0.5 + компенсация перетока)';
      inflowRate = Math.round(volume * 0.5);
      exhaustRate = 0;
      calculationFormula = `Lпр = 0.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 0 м³/ч (переток в смежные помещения)`;
      systemTag = 'П1 / переток';
      conditionsSummary = 'Зона компенсации перетока';
    }
  }
  // 14. КЛАДОВЫЕ / СКЛАДЫ / АРХИВЫ
  else {
    if (lower.includes('архив')) {
      normalizedType = 'Архив / Хранение';
      normCode = 'СП 60.13330.2020 / Приказ Росархива';
      normCitation = 'Архивохранилище: сбалансированный обмен Kпр=0.5, Kвыт=0.5 ч⁻¹ (или 1.0)';
      normRangeText = 'Kпр=0.5 / Kвыт=0.5 ч⁻¹';
      calculationMethod = 'По кратности архива (K=0.5)';
      inflowRate = Math.round(volume * 0.5);
      exhaustRate = Math.round(volume * 0.5);
      calculationFormula = `Lпр = 0.5 × ${volume} = ${inflowRate} м³/ч; Lвыт = 0.5 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П1 / В1';
      conditionsSummary = 'Режим архивного хранения (K=0.5)';
    } else if (lower.includes('кладов') || lower.includes('склад') || lower.includes('хранен') || lower.includes('инвентар')) {
      normalizedType = 'Кладовая / Склад';
      normCode = 'СП 60.13330.2020 / СП 54.13330.2022';
      normCitation = 'Складские помещения: приток K=1.0, вытяжка K=1.5 ч⁻¹ (легкое разрежение)';
      normRangeText = 'Kпр=1.0 / Kвыт=1.5 ч⁻¹';
      calculationMethod = 'По кратности (Kпр=1.0, Kвыт=1.5)';
      inflowRate = Math.round(volume * 1.0);
      exhaustRate = Math.round(volume * 1.5);
      calculationFormula = `Lпр = 1.0 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.5 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П1 / В1';
      conditionsSummary = `Складская зона (Кат. ${rawRoom.fireCategory || '-'})`;
    } else {
      normalizedType = 'Прочее помещение';
      normCode = 'СП 60.13330.2020';
      normCitation = 'Базовый санитарный воздухообмен по умолчанию: Kпр=1.0, Kвыт=1.0 ч⁻¹';
      normRangeText = 'Kпр=1.0 / Kвыт=1.0 ч⁻¹';
      calculationMethod = 'Базовая кратность (K=1.0)';
      inflowRate = Math.round(volume * 1.0);
      exhaustRate = Math.round(volume * 1.0);
      calculationFormula = `Lпр = 1.0 × ${volume} = ${inflowRate} м³/ч; Lвыт = 1.0 × ${volume} = ${exhaustRate} м³/ч`;
      systemTag = 'П1 / В1';
      conditionsSummary = 'Требуется уточнение назначения (дефолт K=1.0)';
    }
  }

  // Применяем компенсационную добавку перетока, если она рассчитана балансировщиком этажа
  const compAdd = Math.round(Number(rawRoom.compensatedSupplyAdd) || 0);
  if (compAdd > 0) {
    inflowRate += compAdd;
    calculationFormula += ` + ${compAdd} (компенс. перетока МОП)`;
    conditionsSummary += ` + компенс. +${compAdd} м³/ч`;
  }

  if (rawRoom.llmAnalyzed && !useManualRates && !useLlmRates) {
    conditionsSummary += ' • [LLM]';
  } else if (rawRoom.planInferenceNote && !useManualRates) {
    conditionsSummary += ' • [План PDF]';
  }

  // Расчет фактической кратности воздухообмена K = L / V (1/ч)
  const supplyExchangeRate = volume > 0 ? +(inflowRate / volume).toFixed(2) : 0;
  const exhaustExchangeRate = volume > 0 ? +(exhaustRate / volume).toFixed(2) : 0;

  // Инженерный аудит конкретного помещения
  const auditFindings = [];

  if (area <= 0 || height <= 0) {
    auditFindings.push({
      severity: 'critical',
      title: 'Некорректная геометрия',
      detail: 'Площадь или высота помещения ≤ 0. Проверьте экспликацию и высоту этажа Δh.'
    });
  }
  if (!isSmokeProtection && catId === 'office' && supplyExchangeRate > 0 && supplyExchangeRate < 0.8) {
    auditFindings.push({
      severity: 'warning',
      title: `Низкая кратность притока (${supplyExchangeRate} ч⁻¹)`,
      detail: 'При K < 0.8 ч⁻¹ возможен застой воздуха в верхней зоне. Рекомендуется включить контроль min K=1.0.'
    });
  }
  if (!isSmokeProtection && exhaustExchangeRate > 8.0 && !isAcidBattery) {
    auditFindings.push({
      severity: 'warning',
      title: `Высокая кратность (${exhaustExchangeRate} ч⁻¹)`,
      detail: 'Проверьте скорость воздуха в рабочей зоне (риск шума и сквозняков, завышение сечений).'
    });
  }
  if (catId === 'parking' && parkingCalcMode === 'k5') {
    auditFindings.push({
      severity: 'warning',
      title: 'Сравнительная кратность паркинга K=5.0',
      detail: `При высоте ${height} м кратность K=5 дает ~${Math.round(exhaustRate / Math.max(1, parkingSpaces))} м³/ч на м/м. Вернитесь к основному расчету по CO и машиноместам: кратность K=5 не является основным требованием СП 113.13330.2023.`
    });
  }
  if (rawRoom.fireCategory && /^В[1-3]$/i.test(rawRoom.fireCategory) && (inflowRate > 0 || exhaustRate > 0)) {
    auditFindings.push({
      severity: 'info',
      title: `Пожарная категория ${rawRoom.fireCategory}`,
      detail: 'Требуется установка противопожарных клапанов ОЗК (EI 60) на пересечении ограждающих конструкций.'
    });
  }
  if (catId === 'storage' && normalizedType === 'Прочее помещение') {
    auditFindings.push({
      severity: 'warning',
      title: 'Неопределенный тип помещения',
      detail: 'Назначение не распознано автоматически — применена базовая кратность K=1.0. Уточните тип или задайте кратность вручную.'
    });
  }
  if (height > 5.0 && !isSmokeProtection && (inflowRate > 0 || exhaustRate > 0)) {
    auditFindings.push({
      severity: 'info',
      title: `Высокое помещение (H=${height} м)`,
      detail: 'По СП 60.13330 при H > 5 м рассмотрите подачу воздуха непосредственно в рабочую зону.'
    });
  }

  const hasCritical = auditFindings.some(f => f.severity === 'critical');
  const hasWarning = auditFindings.some(f => f.severity === 'warning');
  const auditStatus = hasCritical ? 'critical' : (hasWarning ? 'warning' : 'ok');

  // --- ВСЕ ВАРИАНТЫ РАСЧЕТА (ФОРМУЛЫ С ПОДСТАВЛЕННЫМИ ЧИСЛАМИ) ДЛЯ ПРОВЕРКИ ИИ-АГЕНТА ---
  const makeVariant = (id, label, formula, sup, exh, normRef, selected = false, note = '') => ({
    id,
    label,
    formula,
    supply: Math.round(sup),
    exhaust: Math.round(exh),
    supplyK: volume > 0 ? +(sup / volume).toFixed(2) : 0,
    exhaustK: volume > 0 ? +(exh / volume).toFixed(2) : 0,
    normRef,
    selected: Boolean(selected),
    note
  });

  const calculationVariants = [];

  if (useManualRates) {
    calculationVariants.push(
      makeVariant(
        'manual',
        'Ручная уставка проверяющего',
        `Lпр = ${customSupplyK} × ${volume} = ${Math.round(volume * Math.max(0, customSupplyK))} м³/ч; Lвыт = ${customExhaustK} × ${volume} = ${Math.round(volume * Math.max(0, customExhaustK))} м³/ч`,
        Math.round(volume * Math.max(0, customSupplyK)),
        Math.round(volume * Math.max(0, customExhaustK)),
        'СП 60.13330.2020 (ручная корректировка)',
        true,
        'Применена ручная кратность поверх автоматического расчета ИИ'
      )
    );
  }
  if (useLlmRates) {
    const lsk = Math.max(0, Number(rawRoom.llmSupplyK) || 0);
    const lek = Math.max(0, Number(rawRoom.llmExhaustK) || 0);
    calculationVariants.push(
      makeVariant(
        'llm',
        `Расчет локальной LLM (${rawRoom.llmModel || 'Ollama'})`,
        `Lпр = ${lsk} × ${volume} = ${Math.round(volume * lsk)} м³/ч; Lвыт = ${lek} × ${volume} = ${Math.round(volume * lek)} м³/ч`,
        Math.round(volume * lsk),
        Math.round(volume * lek),
        rawRoom.llmNormCode || 'СП 60.13330.2020 (LLM)',
        !useManualRates,
        rawRoom.llmReasoning || 'Кратность предложена локальной LLM'
      )
    );
  }

  const autoSelected = !useManualRates && !useLlmRates;

  if (lower.includes('рампа')) {
    const encExh = Math.round(volume * 2.5);
    const encSup = Math.round(volume * 2.0);
    calculationVariants.push(
      makeVariant(
        'ramp-enclosed',
        'Закрытая отапливаемая рампа (разрежение -20%)',
        `Lвыт = 2.5 × ${volume} = ${encExh} м³/ч; Lпр = 2.0 × ${volume} = ${encSup} м³/ч`,
        encSup,
        encExh,
        'СП 113.13330.2023 п. 6.3',
        autoSelected && isEnclosedRamp
      ),
      makeVariant(
        'ramp-open',
        'Открытая рампа с воздушно-тепловой завесой (ВТЗ)',
        'Lпр = 0 м³/ч; Lвыт = 0 м³/ч (естественное проветривание + ВТЗ)',
        0,
        0,
        'СП 113.13330.2023 п. 6.3',
        autoSelected && !isEnclosedRamp
      )
    );
  } else if (catId === 'parking') {
    const coExh = parkingCo.exhaust;
    const coSup = Math.round(coExh / 1.2);
    const spExh = parkingCo.bySpaces;
    const spSup = Math.round(spExh / 1.2);
    const k3Exh = Math.round(volume * 3.0);
    const k3Sup = Math.round(k3Exh / 1.2);
    const k5Exh = Math.round(volume * 5.0);
    const k5Sup = Math.round(k5Exh / 1.2);
    calculationVariants.push(
      makeVariant(
        'parking-co',
        `Основной: по CO и машиноместам (${parkingSpaces} м/м)`,
        `M = ${parkingCo.massGS.toFixed(6)} г/с; LCO = 3.6×10^6×M/(${parkingCo.indoorCoMgM3}-${parkingCo.outdoorCoMgM3}) = ${parkingCo.byCo}; Lвыт = max(LCO, ${parkingCo.bySpaces}) = ${coExh} м³/ч; Lпр = ${coExh}/1.2 = ${coSup} м³/ч`,
        coSup,
        coExh,
        'СП 113.13330.2023 п. 8.3.10 / ОНТП-01-91',
        autoSelected && parkingCalcMode === 'co',
        '150 м³/ч на м/м — проверочный минимум, а не требование п. 8.3.10'
      ),
      makeVariant(
        'parking-spaces',
        `Сравнение: только проверочный минимум (${parkingSpaces} м/м × 150)`,
        `Lвыт = ${parkingSpaces}×${parkingCo.minFlowPerSpace} = ${spExh} м³/ч; Lпр = ${spExh}/1.2 = ${spSup} м³/ч`,
        spSup,
        spExh,
        'ОНТП-01-91 / МГСН (проверочный минимум)',
        autoSelected && parkingCalcMode === 'spaces',
        'Упрощенная оценка без расчета массы CO'
      ),
      makeVariant(
        'parking-k3',
        'Сравнение: кратность Kвыт=3.0 ч⁻¹',
        `Lвыт = 3.0 × ${volume} = ${k3Exh} м³/ч; Lпр = ${k3Exh}/1.2 = ${k3Sup} м³/ч`,
        k3Sup,
        k3Exh,
        'Сравнительный инженерный расчет (не основной метод СП 113)',
        autoSelected && parkingCalcMode === 'k3'
      ),
      makeVariant(
        'parking-k5',
        'Сравнение: кратность Kвыт=5.0 ч⁻¹',
        `Lвыт = 5.0 × ${volume} = ${k5Exh} м³/ч; Lпр = ${k5Exh}/1.2 = ${k5Sup} м³/ч`,
        k5Sup,
        k5Exh,
        'Сравнительный инженерный расчет (не основной метод СП 113)',
        autoSelected && parkingCalcMode === 'k5'
      )
    );
  } else if (catId === 'waste') {
    const byK2 = Math.round(volume * 2.0);
    const finalW = Math.max(100, byK2);
    calculationVariants.push(
      makeVariant(
        'waste-norm',
        'Изолированная вытяжка с порогом min 100 м³/ч',
        `Lвыт = max(100, 2.0 × ${volume} = ${byK2}) = ${finalW} м³/ч; Lпр = 0 м³/ч`,
        0,
        finalW,
        'СП 54.13330.2022 / СП 31-108-2002',
        autoSelected
      ),
      makeVariant(
        'waste-k2',
        'Чистая кратность K=2.0 ч⁻¹ (без порога 100 м³/ч)',
        `Lвыт = 2.0 × ${volume} = ${byK2} м³/ч; Lпр = 0 м³/ч`,
        0,
        byK2,
        'СП 54.13330.2022',
        false,
        byK2 < 100 ? 'Ниже нормативного минимума 100 м³/ч' : 'Совпадает с итоговым значением'
      )
    );
  } else if (catId === 'bathroom') {
    const byFix = (toilets * 50) + (urinals * 25) + (showers * 75) + (includeSinkExhaust ? sinks * 20 : 0);
    const fixClamped = Math.max(50, byFix);
    const minKVal = lower.includes('душ') ? 5.0 : 3.0;
    const byMinK = Math.round(volume * minKVal);
    const combined = Math.max(fixClamped, byMinK);
    const parts = [];
    if (toilets > 0) parts.push(`${toilets}×50`);
    if (urinals > 0) parts.push(`${urinals}×25`);
    if (showers > 0) parts.push(`${showers}×75`);
    if (includeSinkExhaust && sinks > 0) parts.push(`${sinks}×20`);
    const sumExpr = parts.length > 0 ? parts.join(' + ') : '0';
    calculationVariants.push(
      makeVariant(
        'bath-fixtures',
        'По санитарным приборам (СП 44, min 50 м³/ч)',
        `Lвыт = max(50, ${sumExpr} = ${byFix}) = ${fixClamped} м³/ч; Lпр = 0 (переток)`,
        0,
        fixClamped,
        'СП 44.13330.2011 табл. 2',
        autoSelected && (!enforceSanitaryMinK || fixClamped >= byMinK)
      ),
      makeVariant(
        'bath-mink',
        `По минимальной кратности объема (K=${minKVal.toFixed(1)} ч⁻¹)`,
        `Lвыт = ${minKVal.toFixed(1)} × ${volume} = ${byMinK} м³/ч; Lпр = 0 (переток)`,
        0,
        byMinK,
        'СП 44.13330.2011 табл. 2',
        autoSelected && enforceSanitaryMinK && byMinK > fixClamped
      ),
      makeVariant(
        'bath-combined',
        `Комбинированный с контролем min K=${minKVal.toFixed(1)}`,
        `Lвыт = max(${fixClamped}, ${byMinK}) = ${combined} м³/ч; Lпр = 0`,
        0,
        combined,
        'СП 118.13330.2022 / СП 44.13330.2011',
        false,
        enforceSanitaryMinK ? 'Контроль min K включен' : 'Для сравнения при просторном объеме'
      )
    );
  } else if (catId === 'cleaning') {
    const byK5 = Math.round(volume * 5.0);
    const finalPui = Math.max(100, byK5);
    calculationVariants.push(
      makeVariant(
        'cleaning-norm',
        'По кратности K=5.0 ч⁻¹ с порогом min 100 м³/ч',
        `Lвыт = max(100, 5.0 × ${volume} = ${byK5}) = ${finalPui} м³/ч; Lпр = 0 (переток)`,
        0,
        finalPui,
        'СП 118.13330.2022 п. 7.2',
        autoSelected
      ),
      makeVariant(
        'cleaning-k5',
        'Чистая кратность K=5.0 ч⁻¹ (без порога 100 м³/ч)',
        `Lвыт = 5.0 × ${volume} = ${byK5} м³/ч; Lпр = 0`,
        0,
        byK5,
        'СП 118.13330.2022 п. 7.2',
        false,
        byK5 < 100 ? 'Недостаточно по нормативу (требуется ≥ 100 м³/ч)' : 'Выше порога 100 м³/ч'
      )
    );
  } else if (catId === 'server') {
    const effQ = heatGainKw > 0 ? heatGainKw : +(area * 0.25).toFixed(1);
    const coolSup = Math.max(60, Math.round(volume * 1.5));
    const coolExh = Math.max(40, Math.round(volume * 1.0));
    const heatRaw = calcHeatAssimilationFlow(effQ, deltaT);
    const minK2 = Math.round(volume * 2.0);
    const heatSup = Math.max(minK2, heatRaw);
    const heatExh = Math.round(heatSup * 0.9);
    calculationVariants.push(
      makeVariant(
        'server-cooling',
        'С местным кондиционированием (подпор от пыли K=1.5/1.0)',
        `Lпр = max(60, 1.5 × ${volume}) = ${coolSup} м³/ч; Lвыт = max(40, 1.0 × ${volume}) = ${coolExh} м³/ч`,
        coolSup,
        coolExh,
        'СН 512-78 / СП 60.13330.2020',
        autoSelected && hasLocalCooling
      ),
      makeVariant(
        'server-heat',
        `Ассимиляция теплоизбытков без кондиц. (Q=${effQ} кВт, Δt=${deltaT}°C)`,
        `Lпр = max(2.0×${volume} = ${minK2}, 3600×${effQ}/(1.005×1.2×${deltaT}) = ${heatRaw}) = ${heatSup} м³/ч; Lвыт = 0.9×${heatSup} = ${heatExh} м³/ч`,
        heatSup,
        heatExh,
        'СП 60.13330.2020 прил. И',
        autoSelected && !hasLocalCooling
      )
    );
  } else if (catId === 'electrical') {
    const passiveExh = Math.max(30, Math.round(volume * 1.5));
    const qRef = heatGainKw > 0 ? heatGainKw : +(Math.max(1, area * 0.08)).toFixed(1);
    const heatRaw = calcHeatAssimilationFlow(qRef, deltaT);
    const heatExh = Math.max(Math.round(volume * 1.5), heatRaw);
    const heatSup = Math.round(heatExh * 0.9);
    const akbSup = Math.round(volume * 6.0);
    const akbExh = Math.round(volume * 8.0);
    calculationVariants.push(
      makeVariant(
        'elec-passive',
        'Без значимых теплоизбытков (герметичные щиты, Kвыт=1.5)',
        `Lвыт = max(30, 1.5 × ${volume}) = ${passiveExh} м³/ч; Lпр = 0 м³/ч`,
        0,
        passiveExh,
        'СП 60.13330.2020 / ПУЭ',
        autoSelected && !isAcidBattery && !(heatGainKw > 0 && !hasLocalCooling)
      ),
      makeVariant(
        'elec-heat',
        `По теплоизбыткам ГРЩ (Q=${qRef} кВт, Δt=${deltaT}°C)`,
        `Lвыт = max(1.5×${volume}, 3600×${qRef}/(1.206×${deltaT}) = ${heatRaw}) = ${heatExh} м³/ч; Lпр = 0.9×${heatExh} = ${heatSup} м³/ч`,
        heatSup,
        heatExh,
        'СП 60.13330.2020 прил. И',
        autoSelected && !isAcidBattery && heatGainKw > 0 && !hasLocalCooling
      ),
      makeVariant(
        'elec-akb',
        'Кислотные АКБ (взрывозащита, удаление H₂ K=6.0/8.0)',
        `Lвыт = 8.0 × ${volume} = ${akbExh} м³/ч; Lпр = 6.0 × ${volume} = ${akbSup} м³/ч`,
        akbSup,
        akbExh,
        'ПУЭ гл. 4.4 п. 4.4.40',
        autoSelected && isAcidBattery
      )
    );
  } else if (catId === 'technical') {
    const isDes = lower.includes('дизель') || hasWord(lower, 'дэс') || lower.includes('топлив');
    const isColdPump = lower.includes('пожаротуш') || lower.includes('водомер') || lower.includes('холодн');
    const itpK3 = Math.round(volume * 3.0);
    const qRef = heatGainKw > 0 ? heatGainKw : +(Math.max(2, area * 0.15)).toFixed(1);
    const itpHeat = calcHeatAssimilationFlow(qRef, deltaT);
    const coldFlow = Math.round(volume * 1.5);
    const desSup = Math.round(volume * 5.0);
    const desExh = Math.round(volume * 6.0);
    calculationVariants.push(
      makeVariant(
        'tech-itp-k3',
        'ИТП / КНС по минимальной кратности (K=3.0 ч⁻¹)',
        `Lпр = Lвыт = 3.0 × ${volume} = ${itpK3} м³/ч`,
        itpK3,
        itpK3,
        'СП 41-101-95 разд. 6',
        autoSelected && !isDes && !isColdPump && !(heatGainKw > 0 && itpHeat > itpK3)
      ),
      makeVariant(
        'tech-itp-heat',
        `ИТП по теплоизбыткам оборудования (Q=${qRef} кВт, Δt=${deltaT}°C)`,
        `Lпр = Lвыт = 3600 × ${qRef} / (1.005 × 1.2 × ${deltaT}) = ${itpHeat} м³/ч`,
        itpHeat,
        itpHeat,
        'СП 41-101-95 / СП 60.13330.2020',
        autoSelected && !isDes && !isColdPump && heatGainKw > 0 && itpHeat > itpK3
      ),
      makeVariant(
        'tech-cold-pump',
        'Холодная насосная / водомерный узел (K=1.5 ч⁻¹)',
        `Lпр = Lвыт = 1.5 × ${volume} = ${coldFlow} м³/ч`,
        coldFlow,
        coldFlow,
        'СП 60.13330.2020 / СП 10.13130',
        autoSelected && !isDes && isColdPump
      ),
      makeVariant(
        'tech-des',
        'ДЭС / Топливная (технологический Kпр=5.0 / Kвыт=6.0)',
        `Lпр = 5.0 × ${volume} = ${desSup} м³/ч; Lвыт = 6.0 × ${volume} = ${desExh} м³/ч`,
        desSup,
        desExh,
        'СП 60.13330.2020 / НТП ДЭС',
        autoSelected && isDes
      )
    );
  } else if (catId === 'ventilation') {
    const sSup = Math.round(volume * 1.5);
    const sExh = Math.round(volume * 0.5);
    const mFlow = Math.round(volume * 1.0);
    calculationVariants.push(
      makeVariant(
        'vent-supply',
        'Приточная венткамера (подпор от пыли K=1.5/0.5)',
        `Lпр = 1.5 × ${volume} = ${sSup} м³/ч; Lвыт = 0.5 × ${volume} = ${sExh} м³/ч`,
        sSup,
        sExh,
        'СП 60.13330.2020 п. 7.10',
        autoSelected && ventChamberRole === 'supply'
      ),
      makeVariant(
        'vent-exhaust',
        'Вытяжная венткамера (разрежение K=0.5/1.5)',
        `Lпр = 0.5 × ${volume} = ${sExh} м³/ч; Lвыт = 1.5 × ${volume} = ${sSup} м³/ч`,
        sExh,
        sSup,
        'СП 60.13330.2020 п. 7.10',
        autoSelected && ventChamberRole === 'exhaust'
      ),
      makeVariant(
        'vent-mixed',
        'Смешанная венткамера / ХЦ (баланс K=1.0/1.0)',
        `Lпр = Lвыт = 1.0 × ${volume} = ${mFlow} м³/ч`,
        mFlow,
        mFlow,
        'СП 60.13330.2020 п. 7.10',
        autoSelected && ventChamberRole === 'mixed'
      )
    );
  } else if (catId === 'smokeLock' && isFireLock) {
    const fCurr = Math.max(0.8, doorArea);
    const pdCurr = Math.round(3600 * fCurr * 1.3);
    const pdStd = Math.round(3600 * 2.0 * 1.3);
    const pdWide = Math.round(3600 * 2.8 * 1.3);
    calculationVariants.push(
      makeVariant(
        'pd-current',
        `Аварийный подпор ПД (принятая дверь Fдв=${fCurr} м², v=1.3 м/с)`,
        `L_ПД = 3600 × ${fCurr} × 1.3 = ${pdCurr} м³/ч; Lвыт = 0 (ΔP ≥ 20 Па)`,
        pdCurr,
        0,
        'СП 7.13130.2013 п. 7.14',
        autoSelected
      ),
      makeVariant(
        'pd-double',
        'Сравнение: двупольная дверь Fдв=2.8 м² (стандартная 2.0 м² = 9360 м³/ч)',
        `L_ПД(2.8) = 3600 × 2.8 × 1.3 = ${pdWide} м³/ч; L_ПД(2.0) = 3600 × 2.0 × 1.3 = ${pdStd} м³/ч`,
        pdWide,
        0,
        'СП 7.13130.2013 п. 7.14',
        false
      ),
      makeVariant(
        'pd-steady',
        'Штатный общеобменный режим П1/В1 (без пожара)',
        'Lпр(П1) = 0 м³/ч; Lвыт(В1) = 0 м³/ч (ПД в общеобмен не включается)',
        0,
        0,
        'СП 7.13130.2013',
        false
      )
    );
  } else if (catId === 'kitchen') {
    const hotSup = Math.round(volume * 3.0);
    const hotExh = Math.round(volume * 4.0);
    const bufSup = Math.round(volume * 2.0);
    const bufExh = Math.round(volume * 3.0);
    calculationVariants.push(
      makeVariant(
        'kitchen-hot',
        'Кухня / горячий цех с плитами (разрежение K=3.0/4.0)',
        `Lпр = 3.0 × ${volume} = ${hotSup} м³/ч; Lвыт = 4.0 × ${volume} = ${hotExh} м³/ч`,
        hotSup,
        hotExh,
        'СП 60.13330.2020 / СП 118.13330.2022',
        autoSelected && hasCookingEquipment
      ),
      makeVariant(
        'kitchen-buffet',
        'Буфет / комната приема пищи без плит (K=2.0/3.0)',
        `Lпр = 2.0 × ${volume} = ${bufSup} м³/ч; Lвыт = 3.0 × ${volume} = ${bufExh} м³/ч`,
        bufSup,
        bufExh,
        'СП 118.13330.2022 разд. 7',
        autoSelected && !hasCookingEquipment
      )
    );
  } else if (catId === 'office') {
    const f60 = peopleCount * 60;
    const f40 = peopleCount * 40;
    const f20 = peopleCount * 20;
    const fMinK = Math.round(volume * 1.0);
    const permanentRate = occupancyMode === 'natural' ? 40 : 60;
    const hasMixedOccupancy = permanentPeople > 0 && temporaryPeople > 0;
    const activeByPeople = permanentPeople * permanentRate + temporaryPeople * 20;
    const minKWon = enforceMinExchange && fMinK > activeByPeople;
    if (hasMixedOccupancy) {
      calculationVariants.push(
        makeVariant(
          'office-mixed',
          `Смешанное пребывание (${permanentPeople} пост. + ${temporaryPeople} времен.)`,
          `Lпр = Lвыт = ${permanentPeople}×${permanentRate} + ${temporaryPeople}×20 = ${activeByPeople} м³/ч`,
          activeByPeople,
          activeByPeople,
          'СП 60.13330.2020 прил. В табл. В.1',
          autoSelected && !minKWon,
          'Постоянные и временные посетители учитываются раздельно'
        )
      );
    }
    calculationVariants.push(
      makeVariant(
        'office-60',
        `По людям без окон — пост. места (${peopleCount} чел × 60 м³/ч)`,
        `Lпр = Lвыт = ${peopleCount} × 60 = ${f60} м³/ч`,
        f60,
        f60,
        'СП 60.13330.2020 прил. В / СанПиН 1.2.3685-21',
        autoSelected && !hasMixedOccupancy && occupancyMode === 'permanent' && !minKWon
      ),
      makeVariant(
        'office-40',
        `По людям с открываемыми окнами (${peopleCount} чел × 40 м³/ч)`,
        `Lпр = Lвыт = ${peopleCount} × 40 = ${f40} м³/ч`,
        f40,
        f40,
        'СП 60.13330.2020 прил. В табл. В.1',
        autoSelected && !hasMixedOccupancy && occupancyMode === 'natural' && !minKWon
      ),
      makeVariant(
        'office-20',
        `Временное пребывание / переговорная (${peopleCount} чел × 20 м³/ч)`,
        `Lпр = Lвыт = ${peopleCount} × 20 = ${f20} м³/ч`,
        f20,
        f20,
        'СП 60.13330.2020 прил. В табл. В.1',
        autoSelected && !hasMixedOccupancy && occupancyMode === 'temporary' && !minKWon
      ),
      makeVariant(
        'office-mink',
        'По минимальной кратности объема (контроль K=1.0 ч⁻¹)',
        `Lпр = Lвыт = 1.0 × ${volume} = ${fMinK} м³/ч`,
        fMinK,
        fMinK,
        'СП 60.13330.2020',
        autoSelected && minKWon,
        minKWon ? 'Превышает норму по людям — принято по объему' : 'Ниже санитарной нормы по людям'
      )
    );
  } else if (catId === 'common') {
    const corrFlow = Math.round(volume * 0.5);
    const lobSup = Math.round(volume * 1.5);
    const lobExh = Math.round(volume * 0.5);
    calculationVariants.push(
      makeVariant(
        'common-corridor',
        'Коридор / МОП (базовый приток K=0.5 + компенсация перетока)',
        `Lпр = 0.5 × ${volume}${compAdd > 0 ? ` + ${compAdd}` : ''} = ${corrFlow + compAdd} м³/ч; Lвыт = 0 м³/ч (переток)`,
        corrFlow + compAdd,
        0,
        'СП 60.13330.2020 п. 7.1',
        autoSelected && !lower.includes('лестнич') && !lower.includes('тамбур') && !lower.includes('вестибюл')
      ),
      makeVariant(
        'common-lobby',
        'Вестибюль / Ресепшн (подпор от холода K=1.5/0.5)',
        `Lпр = 1.5 × ${volume} = ${lobSup} м³/ч; Lвыт = 0.5 × ${volume} = ${lobExh} м³/ч`,
        lobSup,
        lobExh,
        'СП 60.13330.2020',
        autoSelected && lower.includes('вестибюл')
      ),
      makeVariant(
        'common-vtz',
        'Входной тамбур с ВТЗ / Лестничная клетка (общеобмен 0)',
        'Lпр = 0 м³/ч; Lвыт = 0 м³/ч (тепловая завеса ВТЗ / при пожаре ДУ/ПД)',
        0,
        0,
        'СП 60.13330.2020 п. 7.7 / СП 7.13130.2013',
        autoSelected && (lower.includes('лестнич') || lower.includes('тамбур'))
      )
    );
  } else {
    const stSup = Math.round(volume * 1.0);
    const stExh = Math.round(volume * 1.5);
    const archFlow = Math.round(volume * 0.5);
    const defFlow = Math.round(volume * 1.0);
    const isArch = lower.includes('архив');
    const isStore = lower.includes('кладов') || lower.includes('склад') || lower.includes('хранен') || lower.includes('инвентар');
    calculationVariants.push(
      makeVariant(
        'storage-warehouse',
        'Кладовая / Склад (легкое разрежение K=1.0/1.5)',
        `Lпр = 1.0 × ${volume} = ${stSup} м³/ч; Lвыт = 1.5 × ${volume} = ${stExh} м³/ч`,
        stSup,
        stExh,
        'СП 60.13330.2020 / СП 54.13330.2022',
        autoSelected && !isArch && isStore
      ),
      makeVariant(
        'storage-archive',
        'Архивохранилище (сбалансированный обмен K=0.5/0.5)',
        `Lпр = Lвыт = 0.5 × ${volume} = ${archFlow} м³/ч`,
        archFlow,
        archFlow,
        'СП 60.13330.2020 / Приказ Росархива',
        autoSelected && isArch
      ),
      makeVariant(
        'storage-default',
        'Базовая санитарная кратность по умолчанию (K=1.0/1.0)',
        `Lпр = Lвыт = 1.0 × ${volume} = ${defFlow} м³/ч`,
        defFlow,
        defFlow,
        'СП 60.13330.2020',
        autoSelected && !isArch && !isStore
      )
    );
  }

  // Если локальная LLM вернула собственные дополнительные формулы — добавляем их в список сравнения
  if (Array.isArray(rawRoom.llmCalculationVariants) && rawRoom.llmCalculationVariants.length > 0) {
    rawRoom.llmCalculationVariants.forEach((v, idx) => {
      if (v && v.formula) {
        calculationVariants.push(
          makeVariant(
            `llm-alt-${idx}`,
            `LLM: ${v.label || `Вариант ${idx + 1}`}`,
            String(v.formula),
            Number(v.supply) || 0,
            Number(v.exhaust) || 0,
            v.normRef || rawRoom.llmNormCode || 'Ollama LLM',
            false,
            'Предложено локальной языковой моделью'
          )
        );
      }
    });
  }

  const normSources = resolveNormativeSources(normCode, catId);

  return {
    ...rawRoom,
    categoryId: catId,
    area,
    height,
    volume,
    peopleCount,
    permanentPeople,
    temporaryPeople,
    hasNaturalVentilation,
    occupancyMode,
    enforceMinExchange,
    toilets,
    urinals,
    showers,
    sinks,
    enforceSanitaryMinK,
    includeSinkExhaust,
    parkingCalcMode,
    parkingSpaces,
    parkingCo,
    isEnclosedRamp,
    heatGainKw,
    deltaT,
    hasLocalCooling,
    isAcidBattery,
    isFireLock,
    doorArea,
    hasCookingEquipment,
    ventChamberRole,
    useManualRates,
    customSupplyK,
    customExhaustK,
    compensatedSupplyAdd: compAdd,
    normalizedType,
    normCode,
    normCitation,
    normRangeText,
    calculationMethod,
    calculationFormula,
    calculationVariants,
    normSources,
    conditionsSummary,
    requiredSupplyAir: inflowRate,
    requiredExhaustAir: exhaustRate,
    supplyExchangeRate,
    exhaustExchangeRate,
    balance: +(inflowRate - exhaustRate).toFixed(1),
    isSmokeProtection,
    systemTag,
    auditFindings,
    auditStatus
  };
}

// Инженерный аудит всего этажа (воздушный баланс, кратность, пожарная безопасность)
export function auditFloorVentilation(rooms) {
  const steadyRooms = rooms.filter(r => !r.isSmokeProtection);
  const smokeRooms = rooms.filter(r => r.isSmokeProtection);

  const generalSupply = steadyRooms.reduce((s, r) => s + (r.requiredSupplyAir || 0), 0);
  const generalExhaust = steadyRooms.reduce((s, r) => s + (r.requiredExhaustAir || 0), 0);
  const generalBalance = generalSupply - generalExhaust;
  const maxFlow = Math.max(generalSupply, generalExhaust, 1);
  const imbalancePct = +((Math.abs(generalBalance) / maxFlow) * 100).toFixed(1);

  const smokeSupply = smokeRooms.reduce((s, r) => s + (r.requiredSupplyAir || 0), 0);

  const totalArea = rooms.reduce((s, r) => s + (r.area || 0), 0);
  const totalVolume = rooms.reduce((s, r) => s + (r.volume || 0), 0);
  const avgSupplyK = totalVolume > 0 ? +(generalSupply / totalVolume).toFixed(2) : 0;
  const avgExhaustK = totalVolume > 0 ? +(generalExhaust / totalVolume).toFixed(2) : 0;

  const summaryCounts = {
    total: rooms.length,
    ok: rooms.filter(r => r.auditStatus === 'ok').length,
    warning: rooms.filter(r => r.auditStatus === 'warning').length,
    critical: rooms.filter(r => r.auditStatus === 'critical').length
  };

  const mopRooms = steadyRooms.filter(r => r.categoryId === 'common' && !r.normalizedType.includes('Лестниц') && !r.normalizedType.includes('Тамбур входа'));
  const hasParking = steadyRooms.some(r => r.categoryId === 'parking');

  const checks = [];

  // 1. Проверка общего воздушного баланса этажа (исключая аварийный ПД)
  if (rooms.length === 0) {
    checks.push({
      id: 'empty',
      domain: 'Исходные данные',
      severity: 'info',
      norm: 'СП 60.13330.2020',
      title: 'Помещения не загружены',
      detail: 'Загрузите PDF-план или демонстрационный план этажа для проведения инженерного аудита.'
    });
  } else {
    if (generalBalance < -50 && imbalancePct > 10) {
      checks.push({
        id: 'balance-deficit',
        domain: 'Воздушный баланс',
        severity: hasParking && generalBalance < 0 ? 'warning' : 'critical',
        norm: 'СП 60.13330.2020 п. 7.1',
        title: `Дефицит притока на этаже ΔL = ${generalBalance} м³/ч (${imbalancePct}%)`,
        detail: mopRooms.length > 0
          ? `Вытяжка превышает приток (типично из-за с/у, ПУИ или паркинга). Можно компенсировать переток через коридоры/МОП (${mopRooms.length} зон).`
          : 'Вытяжка превышает приток, а коридоров/МОП на этаже для перетока не найдено — требуется компенсационный приток.'
      });
    } else if (generalBalance > 100 && imbalancePct > 15) {
      checks.push({
        id: 'balance-excess',
        domain: 'Воздушный баланс',
        severity: 'warning',
        norm: 'СП 60.13330.2020 п. 7.1',
        title: `Избыточный подпор на этаже ΔL = +${generalBalance} м³/ч (${imbalancePct}%)`,
        detail: 'Приток заметно превышает вытяжку — проверьте наличие переточных решеток или сбалансируйте вытяжку.'
      });
    } else {
      checks.push({
        id: 'balance-ok',
        domain: 'Воздушный баланс',
        severity: 'ok',
        norm: 'СП 60.13330.2020 п. 7.1',
        title: `Воздушный баланс этажа в норме (ΔL = ${generalBalance > 0 ? `+${generalBalance}` : generalBalance} м³/ч, ${imbalancePct}%)`,
        detail: hasParking
          ? 'Допустимое разрежение/баланс с учетом зоны автостоянки.'
          : 'Общеобменный приток и вытяжка сбалансированы в пределах инженерного допуска.'
      });
    }

    // 2. Разделение противодымной (ПД) и общеобменной (П1)
    if (smokeRooms.length > 0) {
      checks.push({
        id: 'smoke-separated',
        domain: 'Пожарная безопасность',
        severity: 'ok',
        norm: 'СП 7.13130.2013 п. 7.14',
        title: `Аварийный подпор ПД (${smokeRooms.length} зон, ${smokeSupply.toLocaleString('ru-RU')} м³/ч) отделен от П1`,
        detail: 'Системы ПД работают только при пожаре и корректно исключены из штатного тепловоздушного баланса и калорифера П1.'
      });
    }

    // 3. Проверка изоляции санузлов / ПУИ / мусорокамер / кухонь
    const isolatedCount = rooms.filter(r => r.systemTag === 'В-СУ' || r.systemTag === 'В-Мусор' || r.systemTag.includes('В-Кухня')).length;
    if (isolatedCount > 0) {
      checks.push({
        id: 'isolated-exhaust',
        domain: 'Изоляция систем',
        severity: 'ok',
        norm: 'СП 60.13330.2020 / СП 118.13330',
        title: `Выделены изолированные вытяжные системы (${isolatedCount} пом.)`,
        detail: 'Санузлы, ПУИ, мусорокамеры и кухни вынесены из общеобменной системы В1 для исключения перетока запахов.'
      });
    }

    // 4. Проверка паркинга
    const k5Parking = rooms.filter(r => r.categoryId === 'parking' && r.parkingCalcMode === 'k5');
    if (k5Parking.length > 0) {
      checks.push({
        id: 'parking-k5',
        domain: 'Кратность и экономика',
        severity: 'warning',
        norm: 'СП 113.13330.2023 п. 8.3.10',
        title: `В ${k5Parking.length} зоне(ах) паркинга применена сравнительная кратность K=5.0`,
        detail: 'Для основного расчета используйте ассимиляцию CO с контролем минимума 150 м³/ч на машиноместо и притоком Lвыт/1.2.'
      });
    }

    // 5. Проверка ОЗК по категориям пожароопасности В1-В4
    const fireCatRooms = rooms.filter(r => r.fireCategory && /^В[1-4]$/i.test(r.fireCategory));
    if (fireCatRooms.length > 0) {
      checks.push({
        id: 'ozk-check',
        domain: 'Пожарная безопасность',
        severity: 'info',
        norm: 'СП 7.13130.2013 п. 6.10',
        title: `Обнаружено ${fireCatRooms.length} пом. категорий В1–В4`,
        detail: 'При пересечении противопожарных преград в смете автоматически учтены огнезадерживающие клапаны ОЗК (EI 60).'
      });
    }

    // 6. Нераспознанные помещения
    const unknownRooms = rooms.filter(r => r.normalizedType === 'Прочее помещение');
    if (unknownRooms.length > 0) {
      checks.push({
        id: 'unknown-types',
        domain: 'Классификация СП',
        severity: 'warning',
        norm: 'СП 60.13330.2020',
        title: `${unknownRooms.length} пом. рассчитаны по дефолту K=1.0`,
        detail: 'Запустите локальный анализ LLM или уточните назначение / задайте кратность вручную в инспекторе.'
      });
    }

    // 7. Покрытие локальной LLM и разбором OCG-слоев плана
    const llmCount = rooms.filter(r => r.llmAnalyzed).length;
    const cadEvidenceCount = rooms.filter(r => r.planEvidence?.hasVectorLayers && r.hasPlanCoord).length;
    checks.push({
      id: 'llm-coverage',
      domain: 'ИИ и геометрия плана',
      severity: llmCount === rooms.length ? 'ok' : (cadEvidenceCount > 0 ? 'info' : 'warning'),
      norm: 'Ollama / OCG-слои PDF',
      title: llmCount > 0
        ? `Локальная LLM проанализировала ${llmCount} из ${rooms.length} помещений`
        : (cadEvidenceCount > 0
          ? `Извлечены OCG-слои плана (${cadEvidenceCount} пом.), локальная LLM не запущена`
          : 'Геометрические OCG-слои и локальная LLM не применены'),
      detail: llmCount > 0
        ? 'Сантехнические приборы, рабочие места, окна и кратности подтверждены локальной языковой моделью на основе слоев чертежа.'
        : 'Для автономного распознавания количества унитазов, мебели и режимов по плану подключите локальный сервер Ollama и нажмите «Анализ плана LLM».'
    });
  }

  return {
    generalSupply,
    generalExhaust,
    generalBalance,
    imbalancePct,
    smokeSupply,
    totalArea: +totalArea.toFixed(2),
    totalVolume: +totalVolume.toFixed(1),
    avgSupplyK,
    avgExhaustK,
    canCompensateMop: mopRooms.length > 0 && generalBalance < 0,
    mopCount: mopRooms.length,
    summaryCounts,
    checks
  };
}
