import test from 'node:test';
import assert from 'node:assert/strict';

import { detectRoomCategoryId, getRoomCategory } from '../constants/categories.js';
import { evaluateRoomNorms, auditFloorVentilation } from './normsEngine.js';
import { buildHvacEstimate } from './estimateCalc.js';
import { calcNetHeight } from './elevations.js';
import { applyPlanEvidenceFallback } from './localLlmClient.js';
import {
  classifyOcgLayer,
  clusterLayerPoints,
  extractFixtureMarksFromNotes,
  classifySanitaryFixtures,
  isPdfExplicationArea
} from './pdfParser.js';
import {
  createHistoryEntry,
  appendHistoryEntry,
  loadHistory,
  filterHistory,
  deleteHistoryEntry,
  clearHistory,
  saveCustomNormative,
  loadCustomNormatives,
  deleteCustomNormative
} from './historyStore.js';
import { NORMATIVE_DOCUMENTS, resolveNormativeSources } from '../constants/normativesLibrary.js';
import { generateDemoRoomsForFloor } from '../constants/mockData.js';

// Вспомогательный mock localStorage для тестов истории и нормативов
function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

// ============================================================================
// 1. ОФИСЫ, КАБИНЕТЫ, ПЕРЕГОВОРНЫЕ, ОХРАНА: ЛЮДИ, МЕБЕЛЬ, ОКНА, МИН. КРАТНОСТЬ
// ============================================================================

test('Офис Open Space без окон (60 м³/ч/чел), авторасчет людей по 6 м²/чел', () => {
  // 60 м² / 6 = 10 чел × 60 = 600 м³/ч; V = 60×3 = 180 м³ (min K=1.0 -> 180 < 600)
  const r = evaluateRoomNorms({ rawName: 'Офис открытого типа Open Space', area: 60 }, 3.0);
  assert.equal(r.categoryId, 'office');
  assert.equal(r.peopleCount, 10);
  assert.equal(r.occupancyMode, 'permanent');
  assert.equal(r.requiredSupplyAir, 600);
  assert.equal(r.requiredExhaustAir, 600);
  assert.equal(r.balance, 0);
  assert.equal(r.systemTag, 'П1 / В1');
});

test('Офис с открываемыми окнами (естественное проветривание 40 м³/ч/чел)', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Офис проектного отдела', area: 60, peopleCount: 10, occupancyMode: 'natural' },
    3.0
  );
  assert.equal(r.requiredSupplyAir, 400);
  assert.equal(r.requiredExhaustAir, 400);
  assert.match(r.calculationFormula, /10×40/);
});

test('Офис с флагом hasNaturalVentilation=true автоматически берет 40 м³/ч/чел', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Административное помещение', area: 48, peopleCount: 8, hasNaturalVentilation: true },
    3.0
  );
  assert.equal(r.occupancyMode, 'natural');
  assert.equal(r.requiredSupplyAir, 320);
  assert.equal(r.requiredExhaustAir, 320);
});

test('Переговорная комната (временное пребывание 20 м³/ч/чел, 2.5 м²/чел)', () => {
  // 25 м² / 2.5 = 10 чел × 20 = 200 м³/ч; V = 25×3 = 75 м³
  const r = evaluateRoomNorms({ rawName: 'Переговорная комната', area: 25 }, 3.0);
  assert.equal(r.categoryId, 'office');
  assert.equal(r.occupancyMode, 'temporary');
  assert.equal(r.peopleCount, 10);
  assert.equal(r.requiredSupplyAir, 200);
  assert.equal(r.requiredExhaustAir, 200);
});

test('Смешанное пребывание: постоянные и временные посетители считаются раздельно', () => {
  const r = evaluateRoomNorms({
    rawName: 'Кабинет руководителя',
    area: 28.8,
    permanentPeople: 1,
    temporaryPeople: 4,
    occupancyMode: 'permanent'
  }, 3.0);
  assert.equal(r.peopleCount, 5);
  assert.equal(r.permanentPeople, 1);
  assert.equal(r.temporaryPeople, 4);
  assert.equal(r.requiredSupplyAir, 140);
  assert.equal(r.requiredExhaustAir, 140);
  assert.match(r.calculationFormula, /1×60 \+ 4×20/);
  assert.ok(r.calculationVariants.find(v => v.id === 'office-mixed')?.selected);
});

test('Кабинет руководителя с переговорной зоной использует постоянный режим (60 м³/ч) и 12 м²/чел', () => {
  // 48 м² / 12 = 4 чел × 60 = 240 м³/ч; V = 48×3.5 = 168 м³
  const r = evaluateRoomNorms({ rawName: 'Кабинет руководителя с переговорной', area: 48 }, 3.5);
  assert.equal(r.occupancyMode, 'permanent');
  assert.equal(r.peopleCount, 4);
  assert.equal(r.requiredSupplyAir, 240);
  assert.equal(r.requiredExhaustAir, 240);
});

test('Просторный кабинет с 1 человеком: срабатывает защита min K=1.0 ч⁻¹ по объему', () => {
  // 1 чел × 60 = 60 м³/ч, но V = 50×4 = 200 м³ -> принято 200 м³/ч
  const r = evaluateRoomNorms({ rawName: 'Кабинет директора', area: 50, peopleCount: 1, enforceMinExchange: true }, 4.0);
  assert.equal(r.requiredSupplyAir, 200);
  assert.equal(r.requiredExhaustAir, 200);
  assert.equal(r.supplyExchangeRate, 1.0);
  assert.match(r.calculationMethod, /Мин\. кратность K=1\.0/);
});

test('Просторный кабинет при отключении enforceMinExchange=false: предупреждение аудита K < 0.8', () => {
  // 1 чел × 60 = 60 м³/ч при V = 200 м³ -> K = 0.30 ч⁻¹ -> warning
  const r = evaluateRoomNorms({ rawName: 'Кабинет директора', area: 50, peopleCount: 1, enforceMinExchange: false }, 4.0);
  assert.equal(r.requiredSupplyAir, 60);
  assert.equal(r.supplyExchangeRate, 0.3);
  assert.equal(r.auditStatus, 'warning');
  assert.ok(r.auditFindings.some(f => f.title.includes('Низкая кратность')));
});

test('Коворкинг с плотной посадкой (30 человек в 80 м², без окон) -> 1800 м³/ч и K=7.5', () => {
  const r = evaluateRoomNorms({ rawName: 'Коворкинг', area: 80, peopleCount: 30, occupancyMode: 'permanent' }, 3.0);
  assert.equal(r.requiredSupplyAir, 1800);
  assert.equal(r.requiredExhaustAir, 1800);
  assert.equal(r.supplyExchangeRate, 7.5);
});

test('Приемная, комната отдыха и кофе-пойнт не классифицируются как склад', () => {
  assert.equal(detectRoomCategoryId({ rawName: 'Приемная руководителя VIP' }), 'office');
  assert.equal(detectRoomCategoryId({ rawName: 'Комната отдыха руководителя VIP' }), 'office');
  assert.equal(detectRoomCategoryId({ rawName: 'Кофе-пойнт' }), 'kitchen');
  assert.equal(detectRoomCategoryId({ rawName: 'Санузел руководителя VIP' }), 'bathroom');
});

test('Диспетчерская и пост охраны распознаются как рабочие помещения с людьми', () => {
  const disp = evaluateRoomNorms({ rawName: 'Диспетчерская пожарного поста', area: 18, peopleCount: 2 }, 3.0);
  const guard = evaluateRoomNorms({ rawName: 'Пост охраны на входе', area: 12, peopleCount: 1 }, 3.0);
  assert.equal(disp.categoryId, 'office');
  assert.equal(disp.requiredSupplyAir, 120);
  assert.equal(guard.categoryId, 'office');
  assert.equal(guard.requiredSupplyAir, 60);
});

// ============================================================================
// 2. САНУЗЛЫ, ДУШЕВЫЕ, ПУИ: КОМБИНАЦИИ ПРИБОРОВ И ПЕРЕТОК (СП 118 / СП 44)
// ============================================================================

test('Одиночный санузел (1 унитаз + 1 раковина): Lвыт = 50 м³/ч, Lпр = 0 (переток)', () => {
  const r = evaluateRoomNorms({ rawName: 'Санузел МГН', area: 4.5, toilets: 1, sinks: 1 }, 3.0);
  assert.equal(r.categoryId, 'bathroom');
  assert.equal(r.requiredSupplyAir, 0);
  assert.equal(r.requiredExhaustAir, 50);
  assert.equal(r.balance, -50);
  assert.equal(r.systemTag, 'В-СУ');
});

test('Мужской санузел: 2 унитаза + 3 писсуара + 2 раковины = 175 м³/ч без отдельной добавки на раковины', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Санузел мужской', area: 16, toilets: 2, urinals: 3, sinks: 2 },
    3.0
  );
  assert.equal(r.requiredSupplyAir, 0);
  assert.equal(r.requiredExhaustAir, 175);
  assert.match(r.calculationFormula, /2 унит×50 \+ 3 писс×25/);
  assert.doesNotMatch(r.calculationFormula, /умыв/);
});

test('Опциональный учет раковин включается только явной проектной настройкой', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Санузел', area: 4.5, toilets: 1, sinks: 1, includeSinkExhaust: true },
    3.0
  );
  assert.equal(r.requiredExhaustAir, 70);
  assert.match(r.calculationFormula, /1 умыв×20/);
});

test('Женский санузел: автооценка приборов по площади (14 м² -> 4 унитаза -> 200 м³/ч)', () => {
  const r = evaluateRoomNorms({ rawName: 'Санузел женский', area: 14 }, 3.0);
  assert.equal(r.toilets, 4);
  assert.equal(r.urinals, 0);
  assert.equal(r.requiredExhaustAir, 200);
  assert.equal(r.requiredSupplyAir, 0);
});

test('Мужской санузел: автооценка унитазов и писсуаров по площади', () => {
  const r = evaluateRoomNorms({ rawName: 'Санузел мужской', area: 15 }, 3.0);
  assert.equal(r.toilets, 3);
  assert.equal(r.urinals, 3);
  assert.equal(r.requiredExhaustAir, 225); // 3*50 + 3*25
});

test('Душевая на 4 сетки (4×75 = 300 м³/ч) без механического притока', () => {
  const r = evaluateRoomNorms({ rawName: 'Душевая персонала', area: 12, showers: 4 }, 3.0);
  assert.equal(r.categoryId, 'bathroom');
  assert.equal(r.normalizedType, 'Душевая');
  assert.equal(r.requiredSupplyAir, 0);
  assert.equal(r.requiredExhaustAir, 300);
  assert.equal(r.systemTag, 'В-СУ');
});

test('Совмещенный санузел с душевой (1 унитаз + 1 душ + 1 раковина = 125 м³/ч)', () => {
  const r = evaluateRoomNorms({ rawName: 'Санузел с душем', area: 6, toilets: 1, showers: 1, sinks: 1 }, 3.0);
  assert.equal(r.requiredExhaustAir, 125);
  assert.equal(r.requiredSupplyAir, 0);
});

test('Контроль минимальной кратности в большом санузле (enforceSanitaryMinK=true -> K≥3.0)', () => {
  // 1 унитаз = 50 м³/ч, но V = 15×3.5 = 52.5 м³ -> 3.0×52.5 = 158 м³/ч
  const r = evaluateRoomNorms(
    { rawName: 'Санузел VIP', area: 15, toilets: 1, enforceSanitaryMinK: true },
    3.5
  );
  assert.equal(r.requiredExhaustAir, 158);
});

test('Контроль минимальной кратности в просторной душевой (enforceSanitaryMinK=true -> K≥5.0)', () => {
  // 1 душ = 75 м³/ч, но V = 12×3 = 36 м³ -> 5.0×36 = 180 м³/ч
  const r = evaluateRoomNorms(
    { rawName: 'Душевая кабина', area: 12, showers: 1, enforceSanitaryMinK: true },
    3.0
  );
  assert.equal(r.requiredExhaustAir, 180);
});

test('Санузел с одной раковиной получает проектный минимум 50 м³/ч', () => {
  const r = evaluateRoomNorms({ rawName: 'Уборная с умывальником', area: 3, sinks: 1 }, 3.0);
  assert.equal(r.requiredExhaustAir, 50);
});

test('ПУИ малой площади (4 м², V=12 м³): минимальная вытяжка 100 м³/ч, приток 0', () => {
  // 5.0 × 12 = 60 < 100 -> принято 100 м³/ч
  const r = evaluateRoomNorms({ rawName: 'Помещение уборочного инвентаря (ПУИ)', area: 4 }, 3.0);
  assert.equal(r.categoryId, 'cleaning');
  assert.equal(r.requiredSupplyAir, 0);
  assert.equal(r.requiredExhaustAir, 100);
  assert.equal(r.systemTag, 'В-СУ');
});

test('Крупная уборочная (10 м², H=3.5 м, V=35 м³): K=5.0 -> 175 м³/ч > 100', () => {
  const r = evaluateRoomNorms({ rawName: 'Уборочная клининга', area: 10 }, 3.5);
  assert.equal(r.requiredExhaustAir, 175);
  assert.equal(r.requiredSupplyAir, 0);
});

// ============================================================================
// 3. ПАРКИНГ, МАШИНОМЕСТА И РАМПЫ (СП 113.13330.2023)
// ============================================================================

test('Основной расчет автостоянки по CO: 40 м/м, LCO=3553, проверочный минимум 6000 м³/ч', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Подземная автостоянка', area: 800, parkingSpaces: 40 },
    3.0
  );
  assert.equal(r.categoryId, 'parking');
  assert.equal(r.parkingCalcMode, 'co');
  assert.ok(Math.abs(r.parkingCo.massGS - 0.0197368889) < 1e-9);
  assert.equal(r.parkingCo.byCo, 3553);
  assert.equal(r.parkingCo.bySpaces, 6000);
  assert.equal(r.requiredExhaustAir, 6000);
  assert.equal(r.requiredSupplyAir, 5000);
  assert.equal(r.balance, -1000);
  assert.equal(r.systemTag, 'П-Паркинг / В-Паркинг');
});

test('Хранение автомобилей: 74 м/м из названия определяют паркинг и основной расчет', () => {
  const r = evaluateRoomNorms({ rawName: 'Помещение хранения автомобилей на 74 м/м', area: 2815.8 }, 3.6);
  assert.equal(r.categoryId, 'parking');
  assert.equal(r.parkingSpaces, 74);
  assert.equal(r.requiredExhaustAir, 11100);
  assert.equal(r.requiredSupplyAir, 9250);
  assert.ok(r.normCode.includes('СП 113.13330'));
});

test('Количество машиномест из названия применяется ко всем зонам хранения автомобилей', () => {
  for (const [spaces, area, supply, exhaust] of [
    [24, 900, 3000, 3600],
    [57, 1800, 7125, 8550]
  ]) {
    const r = evaluateRoomNorms({ rawName: `Помещение хранения автомобилей на ${spaces} м/м`, area }, 3.6);
    assert.equal(r.categoryId, 'parking');
    assert.equal(r.parkingSpaces, spaces);
    assert.equal(r.requiredSupplyAir, supply);
    assert.equal(r.requiredExhaustAir, exhaust);
  }
});

test('Явно заданное число машиномест имеет приоритет над числом в названии', () => {
  const r = evaluateRoomNorms({
    rawName: 'Помещение хранения автомобилей на 74 м/м',
    area: 2815.8,
    parkingSpaces: 60
  }, 3.6);
  assert.equal(r.parkingSpaces, 60);
  assert.equal(r.requiredExhaustAir, 9000);
  assert.equal(r.requiredSupplyAir, 7500);
});

test('Сравнительный расчет по числу машиномест: 40 м/м × 150 = 6000, приток = вытяжка / 1.2', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Подземная автостоянка', area: 800, parkingCalcMode: 'spaces', parkingSpaces: 40 },
    3.0
  );
  assert.equal(r.requiredExhaustAir, 6000);
  assert.equal(r.requiredSupplyAir, 5000);
});

test('Сравнительный режим spaces для 10 м/м не добавляет произвольный минимум по кратности', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Паркинг легковых автомобилей', area: 600, parkingCalcMode: 'spaces', parkingSpaces: 10 },
    3.6
  );
  assert.equal(r.requiredExhaustAir, 1500);
  assert.equal(r.requiredSupplyAir, 1250);
});

test('Автостоянка в сравнительном режиме k3 (Kвыт=3.0, Lпр=Lвыт/1.2)', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Подземный паркинг', area: 500, parkingCalcMode: 'k3' },
    3.0
  );
  assert.equal(r.requiredExhaustAir, 4500);
  assert.equal(r.requiredSupplyAir, 3750);
});

test('Автостоянка в сравнительном режиме k5 выдает предупреждение аудита', () => {
  const r = evaluateRoomNorms(
    { rawName: 'Подземная автостоянка', area: 500, parkingCalcMode: 'k5' },
    3.0
  );
  assert.equal(r.requiredExhaustAir, 7500);
  assert.equal(r.requiredSupplyAir, 6250);
  assert.equal(r.auditStatus, 'warning');
  assert.ok(r.auditFindings.some(f => f.title.includes('Сравнительная кратность')));
});

test('Закрытая рампа автостоянки: Kвыт=2.5, Kпр=2.0 (разрежение -20%)', () => {
  const r = evaluateRoomNorms({ rawName: 'Рампа въезда-выезда', area: 120, isEnclosedRamp: true }, 3.0);
  assert.equal(r.requiredExhaustAir, 900);
  assert.equal(r.requiredSupplyAir, 720);
  assert.equal(r.systemTag, 'П-Паркинг / В-Паркинг');
});

test('Открытая рампа автостоянки: общеобменная П/В не требуется (0 / 0, ВТЗ)', () => {
  const r = evaluateRoomNorms({ rawName: 'Рампа въезда-выезда', area: 120, isEnclosedRamp: false }, 3.0);
  assert.equal(r.requiredExhaustAir, 0);
  assert.equal(r.requiredSupplyAir, 0);
  assert.equal(r.systemTag, 'ВТЗ');
});

// ============================================================================
// 4. ТЕХНИЧЕСКИЕ ПОМЕЩЕНИЯ: СЕРВЕРНЫЕ, ГРЩ, АКБ, ИТП, НАСОСНЫЕ, ДЭС, ВЕНТКАМЕРЫ
// ============================================================================

test('Серверная с местным кондиционированием (hasLocalCooling=true): подпор Kпр=1.5 / Kвыт=1.0', () => {
  const r = evaluateRoomNorms({ rawName: 'Серверная и кроссовая', area: 20, hasLocalCooling: true }, 3.0);
  assert.equal(r.categoryId, 'server');
  assert.equal(r.requiredSupplyAir, 90);
  assert.equal(r.requiredExhaustAir, 60);
  assert.ok(r.balance > 0, 'В серверной с кондиционером должен быть положительный подпор от пыли');
});

test('Серверная без кондиционирования с теплоизбытками Q=10 кВт при Δt=8°C', () => {
  // L = 3600 * 10 / (1.005 * 1.2 * 8) = 3731 м³/ч; вытяжка 0.9 * 3731 = 3358 м³/ч
  const r = evaluateRoomNorms(
    { rawName: 'Серверная ЦОД', area: 20, hasLocalCooling: false, heatGainKw: 10, deltaT: 8 },
    3.0
  );
  assert.equal(r.requiredSupplyAir, 3731);
  assert.equal(r.requiredExhaustAir, 3358);
  assert.equal(r.systemTag, 'П-Тех / В-Тех');
});

test('Электрощитовая / ГРЩ без теплоизбытков: вытяжка K=1.5 (min 30), приток 0', () => {
  const r = evaluateRoomNorms({ rawName: 'Главный распределительный щит (ГРЩ)', area: 40 }, 3.0);
  assert.equal(r.categoryId, 'electrical');
  assert.equal(r.requiredSupplyAir, 0);
  assert.equal(r.requiredExhaustAir, 180);
  assert.equal(r.systemTag, 'В1-Тех');
});

test('Электрощитовая / ГРЩ с теплоизбытками Q=5 кВт и Δt=10°C: расчет по теплоизбыткам', () => {
  // Lвыт = 3600 * 5 / (1.005 * 1.2 * 10) = 1493 м³/ч; приток = 0.9 * 1493 = 1344
  const r = evaluateRoomNorms(
    { rawName: 'Электрощитовая ГРЩ', area: 30, heatGainKw: 5, deltaT: 10, hasLocalCooling: false },
    3.0
  );
  assert.equal(r.requiredExhaustAir, 1493);
  assert.equal(r.requiredSupplyAir, 1344);
  assert.equal(r.systemTag, 'П-Тех / В1-Тех');
});

test('Аккумуляторная (кислотные АКБ, ПУЭ гл. 4.4): взрывозащищенная Kвыт=8.0 / Kпр=6.0', () => {
  const r = evaluateRoomNorms({ rawName: 'Аккумуляторная батарейная', area: 15 }, 3.0);
  assert.equal(r.categoryId, 'electrical');
  assert.equal(r.isAcidBattery, true);
  assert.equal(r.requiredExhaustAir, 360);
  assert.equal(r.requiredSupplyAir, 270);
  assert.equal(r.systemTag, 'П-АКБ / В-АКБ');
  assert.equal(r.auditStatus, 'ok', 'Для кислотных АКБ K=8 не должно считаться ошибкой');
});

test('ИТП базовый (без явных теплоизбытков): Kпр=3.0 / Kвыт=3.0 (СП 41-101-95)', () => {
  const r = evaluateRoomNorms({ rawName: 'ИТП (Индивидуальный тепловой пункт)', area: 50 }, 3.0);
  assert.equal(r.categoryId, 'technical');
  assert.equal(r.requiredSupplyAir, 450);
  assert.equal(r.requiredExhaustAir, 450);
});

test('ИТП с высокими теплоизбытками Q=12 кВт, Δt=10°C: ассимиляция превышает K=3.0', () => {
  // 3600*12/(1.206*10) = 3582 > 450
  const r = evaluateRoomNorms({ rawName: 'Тепловой пункт ИТП', area: 50, heatGainKw: 12, deltaT: 10 }, 3.0);
  assert.equal(r.requiredSupplyAir, 3582);
  assert.equal(r.requiredExhaustAir, 3582);
});

test('Холодная насосная пожаротушения / водомерный узел: Kпр=1.5 / Kвыт=1.5', () => {
  const pump = evaluateRoomNorms({ rawName: 'Насосная станция пожаротушения', area: 40 }, 3.0);
  const water = evaluateRoomNorms({ rawName: 'Водомерный узел', area: 20 }, 3.0);
  assert.equal(pump.requiredSupplyAir, 180);
  assert.equal(pump.requiredExhaustAir, 180);
  assert.equal(water.requiredSupplyAir, 90);
  assert.equal(water.requiredExhaustAir, 90);
});

test('ДЭС / топливная: технологический обмен Kпр=5.0 / Kвыт=6.0', () => {
  const r = evaluateRoomNorms({ rawName: 'Дизель-генераторная (ДЭС)', area: 30 }, 4.0);
  assert.equal(r.categoryId, 'technical');
  assert.equal(r.requiredSupplyAir, 600);
  assert.equal(r.requiredExhaustAir, 720);
  assert.equal(r.systemTag, 'П-ДЭС / В-ДЭС');
});

test('Венткамеры: приточная (подпор), вытяжная (разрежение), смешанная (баланс)', () => {
  const sup = evaluateRoomNorms({ rawName: 'Венткамера приточных систем П1', area: 40 }, 3.0);
  const exh = evaluateRoomNorms({ rawName: 'Венткамера вытяжных систем В1', area: 40 }, 3.0);
  const mix = evaluateRoomNorms({ rawName: 'Венткамера этажная (П1 / В1)', area: 40 }, 3.0);

  assert.equal(sup.requiredSupplyAir, 180);
  assert.equal(sup.requiredExhaustAir, 60);
  assert.equal(exh.requiredSupplyAir, 60);
  assert.equal(exh.requiredExhaustAir, 180);
  assert.equal(mix.requiredSupplyAir, 120);
  assert.equal(mix.requiredExhaustAir, 120);
});

// ============================================================================
// 5. КУХНИ, БУФЕТЫ, МУСОРОКАМЕРЫ, СКЛАДЫ, АРХИВЫ, МОП И ПОЖАРНЫЕ ШЛЮЗЫ (ПД)
// ============================================================================

test('Кухня с плитами (hasCookingEquipment=true) vs буфет без плит (hasCookingEquipment=false)', () => {
  const hot = evaluateRoomNorms({ rawName: 'Кухня горячий цех', area: 30 }, 3.0);
  const buffet = evaluateRoomNorms({ rawName: 'Буфет для сотрудников', area: 30 }, 3.0);
  assert.equal(hot.requiredSupplyAir, 270); // K=3
  assert.equal(hot.requiredExhaustAir, 360); // K=4
  assert.equal(hot.systemTag, 'П1 / В-Кухня');

  assert.equal(buffet.requiredSupplyAir, 180); // K=2
  assert.equal(buffet.requiredExhaustAir, 270); // K=3
  assert.equal(buffet.systemTag, 'П1 / В-Кухня');
});

test('Мусорокамера: строго изолированная В-Мусор, K=2.0 (min 100), приток 0', () => {
  const small = evaluateRoomNorms({ rawName: 'Мусорокамера', area: 10 }, 3.0); // V=30 -> 2*30=60 < 100
  const large = evaluateRoomNorms({ rawName: 'Мусоросборная камера', area: 25 }, 3.0); // V=75 -> 2*75=150
  assert.equal(small.requiredSupplyAir, 0);
  assert.equal(small.requiredExhaustAir, 100);
  assert.equal(small.systemTag, 'В-Мусор');
  assert.equal(large.requiredExhaustAir, 150);
});

test('Тамбур-шлюз ПД при пожаре (СП 7.13130): L = 3600 × Fдв × 1.3 и флаг isSmokeProtection=true', () => {
  const r = evaluateRoomNorms({ rawName: 'Тамбур-шлюз с подпором воздуха при пожаре', area: 10, doorArea: 2.0 }, 3.0);
  assert.equal(r.categoryId, 'smokeLock');
  assert.equal(r.isSmokeProtection, true);
  assert.equal(r.requiredSupplyAir, 9360); // 3600 * 2.0 * 1.3
  assert.equal(r.requiredExhaustAir, 0);
  assert.equal(r.systemTag, 'ПД-Подпор');
});

test('Тамбур-шлюз ПД с широкой двупольной дверью Fдв=2.8 м² -> 13104 м³/ч', () => {
  const r = evaluateRoomNorms({ rawName: 'Лифтовый холл подземного этажа', area: 20, doorArea: 2.8 }, 3.0);
  assert.equal(r.isSmokeProtection, true);
  assert.equal(r.requiredSupplyAir, 13104);
});

test('Обычный входной тамбур с ВТЗ и лестничная клетка: общеобмен 0 / 0', () => {
  const tambur = evaluateRoomNorms({ rawName: 'Тамбур главного входа с тепловой завесой', area: 18 }, 3.6);
  const stairs = evaluateRoomNorms({ rawName: 'Лестничная клетка Л1', area: 22 }, 3.6);
  assert.equal(tambur.categoryId, 'common');
  assert.equal(tambur.isSmokeProtection, false);
  assert.equal(tambur.requiredSupplyAir, 0);
  assert.equal(tambur.requiredExhaustAir, 0);
  assert.equal(stairs.requiredSupplyAir, 0);
  assert.equal(stairs.requiredExhaustAir, 0);
});

test('Вестибюль (подпор Kпр=1.5 / Kвыт=0.5) и Коридор МОП (K=0.5 + компенсация перетока)', () => {
  const lobby = evaluateRoomNorms({ rawName: 'Главный вестибюль', area: 100 }, 3.0);
  const corr = evaluateRoomNorms({ rawName: 'Коридор распределительный', area: 60, compensatedSupplyAdd: 250 }, 3.0);
  assert.equal(lobby.requiredSupplyAir, 450);
  assert.equal(lobby.requiredExhaustAir, 150);
  assert.equal(corr.requiredSupplyAir, 90 + 250);
  assert.equal(corr.requiredExhaustAir, 0);
});

test('Архив (K=0.5/0.5), Кладовая (K=1.0/1.5) и нераспознанное помещение (дефолт K=1.0 + warning)', () => {
  const arch = evaluateRoomNorms({ rawName: 'Архив документации', area: 40 }, 3.0);
  const store = evaluateRoomNorms({ rawName: 'Кладовая инвентаря', area: 40, fireCategory: 'В2' }, 3.0);
  const unk = evaluateRoomNorms({ rawName: 'Помещение свободного назначения №99', area: 40 }, 3.0);

  assert.equal(arch.requiredSupplyAir, 60);
  assert.equal(arch.requiredExhaustAir, 60);
  assert.equal(store.requiredSupplyAir, 120);
  assert.equal(store.requiredExhaustAir, 180);
  assert.ok(store.auditFindings.some(f => f.title.includes('Пожарная категория В2')));
  assert.equal(unk.requiredSupplyAir, 120);
  assert.equal(unk.auditStatus, 'warning');
});

// ============================================================================
// 6. РЕЖИМЫ ПЕРЕОПРЕДЕЛЕНИЯ (РУЧНАЯ КРАТНОСТЬ, LLM-КРАТНОСТЬ) И ГРАНИЦЫ СЛОВ
// ============================================================================

test('Ручная кратность (useManualRates) перекрывает типовой расчет и LLM', () => {
  const r = evaluateRoomNorms(
    {
      rawName: 'Санузел',
      area: 10,
      toilets: 3,
      useManualRates: true,
      customSupplyK: 2.0,
      customExhaustK: 4.0,
      useLlmRates: true,
      llmAnalyzed: true,
      llmSupplyK: 9,
      llmExhaustK: 9
    },
    3.0
  );
  assert.equal(r.requiredSupplyAir, 60);
  assert.equal(r.requiredExhaustAir, 120);
  assert.match(r.normCode, /Ручная уставка/);
});

test('Кратность от локальной LLM (useLlmRates) применяется для нестандартных помещений', () => {
  const r = evaluateRoomNorms(
    {
      rawName: 'Покрасочная камера экспериментальная',
      area: 20,
      llmAnalyzed: true,
      useLlmRates: true,
      llmSupplyK: 4.0,
      llmExhaustK: 5.0,
      llmModel: 'qwen2.5:7b',
      llmNormCode: 'СП 60.13330 (Технология)',
      llmSystemTag: 'П-Тех / В-Тех'
    },
    3.0
  );
  assert.equal(r.requiredSupplyAir, 240);
  assert.equal(r.requiredExhaustAir, 300);
  assert.equal(r.systemTag, 'П-Тех / В-Тех');
});

test('Ловушки подстрок: "Санузел персонала автостоянки", "Кроссовая" и "Постоянное хранение" классифицируются верно', () => {
  assert.equal(detectRoomCategoryId({ rawName: 'Санузел персонала автостоянки' }), 'bathroom');
  assert.equal(detectRoomCategoryId({ rawName: 'Кроссовая связи' }), 'server');
  assert.equal(detectRoomCategoryId({ rawName: 'Помещение СС (слаботочные сети)' }), 'electrical');
  assert.equal(detectRoomCategoryId({ rawName: 'Кладовая постоянного хранения' }), 'storage');
  assert.equal(detectRoomCategoryId({ rawName: 'Пост охраны' }), 'office');
  assert.equal(getRoomCategory({ rawName: 'ИТП' }).id, 'technical');
});

test('Граничные случаи геометрии: нулевая площадь -> critical, высота H > 5 м -> info-подсказка СП 60', () => {
  const zero = evaluateRoomNorms({ rawName: 'Офис', area: 0 }, 3.0);
  const tall = evaluateRoomNorms({ rawName: 'Офис двусветный', area: 80, peopleCount: 10 }, 6.2);
  assert.equal(zero.auditStatus, 'critical');
  assert.ok(zero.auditFindings.some(f => f.severity === 'critical'));
  assert.ok(tall.auditFindings.some(f => f.title.includes('Высокое помещение')));
});

// ============================================================================
// 7. ВЕКТОРНЫЕ OCG-СЛОИ PDF (applyPlanEvidenceFallback): РАЗМЕЩЕНИЕ ВЕЩЕЙ И ЛЮДЕЙ
// ============================================================================

test('OCG fallback: мужской с/у с 5 санприборами -> 2 умывальника, 2 унитаза, 1 писсуар', () => {
  const [res] = applyPlanEvidenceFallback([
    {
      roomId: 'r1',
      rawName: 'Санузел мужской',
      area: 15,
      planEvidence: { hasVectorLayers: true, sanitaryClusters: 5 }
    }
  ]);
  assert.equal(res.sinks, 2);
  assert.equal(res.toilets, 2);
  assert.equal(res.urinals, 1);
  const calc = evaluateRoomNorms(res, 3.0);
  // Раковины не добавляют отдельные 20 м³/ч без явной проектной настройки.
  assert.equal(calc.requiredExhaustAir, 125);
});

test('OCG fallback: санузел МГН с 2 санприборами -> 1 унитаз + 1 раковина (50 м³/ч)', () => {
  const [res] = applyPlanEvidenceFallback([
    {
      roomId: 'r2',
      rawName: 'Санузел МГН',
      area: 5,
      planEvidence: { hasVectorLayers: true, sanitaryClusters: 2 }
    }
  ]);
  assert.equal(res.toilets, 1);
  assert.equal(res.sinks, 1);
  const calc = evaluateRoomNorms(res, 3.0);
  assert.equal(calc.requiredExhaustAir, 50);
});

test('OCG fallback: душевая с 3 кластерами сантехники -> 3 душ. сетки (225 м³/ч)', () => {
  const [res] = applyPlanEvidenceFallback([
    {
      roomId: 'r3',
      rawName: 'Душевая',
      area: 10,
      planEvidence: { hasVectorLayers: true, sanitaryClusters: 3 }
    }
  ]);
  assert.equal(res.showers, 3);
  const calc = evaluateRoomNorms(res, 3.0);
  assert.equal(calc.requiredExhaustAir, 225);
});

test('OCG fallback: офис с 7 группами мебели и 3 окнами -> 7 чел., режим natural (40 м³/ч -> 280 м³/ч)', () => {
  const [res] = applyPlanEvidenceFallback([
    {
      roomId: 'r4',
      rawName: 'Офис отдела продаж',
      area: 45,
      planEvidence: { hasVectorLayers: true, furnitureClusters: 7, windowCount: 3 }
    }
  ]);
  assert.equal(res.peopleCount, 7);
  assert.equal(res.occupancyMode, 'natural');
  assert.equal(res.hasNaturalVentilation, true);
  const calc = evaluateRoomNorms(res, 3.0);
  assert.equal(calc.requiredSupplyAir, 280);
  assert.equal(calc.requiredExhaustAir, 280);
});

test('OCG fallback: паркинг с текстовым примечанием "28 м/м" в nearbyNotes', () => {
  const [res] = applyPlanEvidenceFallback([
    {
      roomId: 'r5',
      rawName: 'Подземная автостоянка',
      area: 700,
      planEvidence: { hasVectorLayers: true, nearbyNotes: ['Зона хранения 28 м/м'] }
    }
  ]);
  assert.equal(res.parkingSpaces, 28);
  const calc = evaluateRoomNorms(res, 3.0);
  // Проверочный минимум 28×150=4200 превышает расчетный LCO; приток = 4200/1.2.
  assert.equal(calc.requiredExhaustAir, 4200);
  assert.equal(calc.requiredSupplyAir, 3500);
});

// ============================================================================
// 8. АУДИТ БАЛАНСА ЭТАЖА, СМЕТА ОВиК (РАЗДЕЛЕНИЕ СИСТЕМ) И ВЫСОТЫ ЭТАЖЕЙ
// ============================================================================

test('Аудит этажа отделяет аварийный подпор ПД от общеобменного баланса П1/В1', () => {
  const rooms = [
    evaluateRoomNorms({ rawName: 'Офис', area: 60, peopleCount: 10 }, 3.0), // 600 / 600
    evaluateRoomNorms({ rawName: 'Санузел', area: 8, toilets: 2 }, 3.0),   // 0 / 100
    evaluateRoomNorms({ rawName: 'Тамбур-шлюз ПД', area: 10, doorArea: 2.0 }, 3.0) // ПД: 9360 / 0
  ];
  const audit = auditFloorVentilation(rooms);
  assert.equal(audit.generalSupply, 600);
  assert.equal(audit.generalExhaust, 700);
  assert.equal(audit.generalBalance, -100);
  assert.equal(audit.smokeSupply, 9360);
  assert.ok(audit.checks.some(c => c.id === 'smoke-separated'));
});

test('Смета ОВиК при пустом списке помещений возвращает 0 ₽ и пустые таблицы', () => {
  const emptyEst = buildHvacEstimate([]);
  assert.equal(emptyEst.grandTotal, 0);
  assert.equal(emptyEst.systems.length, 0);
  assert.equal(emptyEst.items.length, 0);
});

test('Смета ОВиК строго разделяет П1, П2 (паркинг), В1, В2 (В-СУ), В3 (паркинг), В4 (кухня), В5 (мусор), ПД1', () => {
  const rooms = [
    evaluateRoomNorms({ rawName: 'Офис', area: 80, peopleCount: 12 }, 3.0),
    evaluateRoomNorms({ rawName: 'Подземная автостоянка', area: 500, parkingSpaces: 20 }, 3.0),
    evaluateRoomNorms({ rawName: 'Санузел женский', area: 12, toilets: 3 }, 3.0),
    evaluateRoomNorms({ rawName: 'Кухня столовая', area: 25 }, 3.0),
    evaluateRoomNorms({ rawName: 'Мусорокамера', area: 10 }, 3.0),
    evaluateRoomNorms({ rawName: 'Тамбур-шлюз ПД', area: 10, doorArea: 2.0 }, 3.0)
  ];
  const est = buildHvacEstimate(rooms);
  const codes = est.systems.map(s => s.code);
  assert.ok(codes.includes('П1'));
  assert.ok(codes.includes('П2'));
  assert.ok(codes.includes('В1'));
  assert.ok(codes.includes('В2 (В-СУ)'));
  assert.ok(codes.includes('В3'));
  assert.ok(codes.includes('В4 (Кухня)'));
  assert.ok(codes.includes('В5 (Мусор)'));
  assert.ok(codes.includes('ПД1'));
  assert.ok(est.grandTotal > 0);
  assert.equal(est.grandTotal, est.equipCost + est.matCost + est.installCost + est.pnrCost);
});

test('Высота этажа calcNetHeight: приоритет явной высоты, иначе |H_top - H_bottom|, защита от <= 0', () => {
  assert.equal(calcNetHeight({ height: 3.6, elevationBottom: 0, elevationTop: 3.6 }), 3.6);
  assert.equal(calcNetHeight({ elevationBottom: -7.2, elevationTop: -3.6 }), 3.6);
  assert.equal(calcNetHeight({ elevationBottom: 0, elevationTop: 0 }), 3.3);
  assert.equal(calcNetHeight(null), 3.3);
});

test('Демо-генератор формирует валидные этажи для надземного и подземного уровней без критических ошибок', () => {
  const above = generateDemoRoomsForFloor({ code: '1', elevationBottom: 0 }).map(r => evaluateRoomNorms(r, 3.6));
  const under = generateDemoRoomsForFloor({ code: '-2', elevationBottom: -7.2 }).map(r => evaluateRoomNorms(r, 3.6));
  assert.equal(above.length, 12);
  assert.equal(under.length, 12);
  assert.equal(above.filter(r => r.auditStatus === 'critical').length, 0);
  assert.equal(under.filter(r => r.auditStatus === 'critical').length, 0);
  assert.ok(under.some(r => r.categoryId === 'parking'));
  assert.ok(under.some(r => r.isSmokeProtection));
});

// ============================================================================
// 9. ЖУРНАЛ ИСТОРИИ ЗАПРОСОВ И БИБЛИОТЕКА НОРМАТИВОВ ГОСТ / СП
// ============================================================================

test('История запросов: создание, добавление, фильтрация, удаление и очистка', () => {
  const store = createMemoryStorage();
  const e1 = createHistoryEntry({ type: 'pdf_upload', title: 'План 1 этажа.pdf', status: 'success', fileName: 'plan1.pdf', roomsCount: 12 });
  const e2 = createHistoryEntry({ type: 'llm_analysis', title: 'Анализ qwen2.5', status: 'warning', model: 'qwen2.5:7b', summary: 'Офлайн фолбэк' });
  const e3 = createHistoryEntry({ type: 'verification', title: 'Подтвержден №1.01', status: 'success', floorName: '1-й этаж' });

  appendHistoryEntry(e1, store);
  appendHistoryEntry(e2, store);
  const all = appendHistoryEntry(e3, store);
  assert.equal(all.length, 3);
  assert.equal(loadHistory(store).length, 3);

  assert.equal(filterHistory(all, { type: 'llm_analysis' }).length, 1);
  assert.equal(filterHistory(all, { query: 'plan1.pdf' }).length, 1);
  assert.equal(filterHistory(all, { status: 'warning' }).length, 1);

  const afterDel = deleteHistoryEntry(e2.id, store);
  assert.equal(afterDel.length, 2);
  assert.equal(clearHistory(store).length, 0);
});

test('Библиотека нормативов ГОСТ и СП содержит ключевые документы и поддерживает загрузку пользовательских', () => {
  const codes = NORMATIVE_DOCUMENTS.map(d => d.code);
  assert.ok(codes.some(c => c.includes('СП 60.13330')));
  assert.ok(codes.some(c => c.includes('СП 118.13330')));
  assert.ok(codes.some(c => c.includes('СП 113.13330')));
  assert.ok(codes.some(c => c.includes('СП 7.13130')));
  assert.ok(codes.some(c => c.includes('ГОСТ 21.602')));
  assert.ok(codes.some(c => c.includes('СанПиН 1.2.3685')));

  const store = createMemoryStorage();
  const saved = saveCustomNormative({ code: 'СТО АВОК 2.1', title: 'Внутренний регламент', content: 'Тестовая выдержка' }, store);
  assert.equal(saved.length, 1);
  assert.equal(loadCustomNormatives(store)[0].code, 'СТО АВОК 2.1');
  assert.equal(deleteCustomNormative(saved[0].id, store).length, 0);
});

// ============================================================================
// 10. ОБЯЗАТЕЛЬНЫЕ ВАРИАНТЫ РАСЧЕТА (ФОРМУЛЫ С ЧИСЛАМИ) И ССЫЛКИ НА ИСТОЧНИКИ
// ============================================================================

const ALL_ROOM_VARIANT_CASES = [
  { rawName: 'Офис Open Space', area: 60, peopleCount: 10, occupancyMode: 'permanent' },
  { rawName: 'Офис с окнами', area: 45, peopleCount: 6, occupancyMode: 'natural' },
  { rawName: 'Переговорная', area: 25, peopleCount: 8, occupancyMode: 'temporary' },
  { rawName: 'Санузел мужской', area: 14, toilets: 2, urinals: 2, sinks: 2 },
  { rawName: 'Душевая персонала', area: 12, showers: 3, enforceSanitaryMinK: true },
  { rawName: 'ПУИ (уборочный инвентарь)', area: 4.5 },
  { rawName: 'Подземная автостоянка', area: 500, parkingSpaces: 20, parkingCalcMode: 'spaces' },
  { rawName: 'Подземная автостоянка (К=5)', area: 400, parkingCalcMode: 'k5' },
  { rawName: 'Рампа въезда закрытая', area: 80, isEnclosedRamp: true },
  { rawName: 'Мусорокамера', area: 9 },
  { rawName: 'Серверная ЦОД', area: 18, hasLocalCooling: true },
  { rawName: 'Серверная без кондиционера', area: 18, hasLocalCooling: false, heatGainKw: 4.5 },
  { rawName: 'Электрощитовая ГРЩ', area: 16 },
  { rawName: 'Аккумуляторная АКБ', area: 12, isAcidBattery: true },
  { rawName: 'ИТП тепловой пункт', area: 30, heatGainKw: 6 },
  { rawName: 'Насосная пожаротушения', area: 24 },
  { rawName: 'Дизель-генераторная ДЭС', area: 35 },
  { rawName: 'Венткамера приточная', area: 22, ventChamberRole: 'supply' },
  { rawName: 'Венткамера вытяжная', area: 22, ventChamberRole: 'exhaust' },
  { rawName: 'Тамбур-шлюз ПД', area: 10, doorArea: 2.0 },
  { rawName: 'Кухня горячий цех', area: 28, hasCookingEquipment: true },
  { rawName: 'Буфет', area: 16, hasCookingEquipment: false },
  { rawName: 'Главный вестибюль', area: 85 },
  { rawName: 'Коридор МОП', area: 50, compensatedSupplyAdd: 120 },
  { rawName: 'Лестничная клетка Н2', area: 18 },
  { rawName: 'Тамбур входа', area: 12 },
  { rawName: 'Кладовая инвентаря', area: 20 },
  { rawName: 'Архив документации', area: 32 },
  { rawName: 'Неизвестное помещение №77', area: 25 }
];

for (const tc of ALL_ROOM_VARIANT_CASES) {
  test(`Обязательные варианты расчета (формулы с числами) и источники: ${tc.rawName}`, () => {
    const res = evaluateRoomNorms(tc, 3.3);
    assert.ok(Array.isArray(res.calculationVariants), 'calculationVariants должен быть массивом');
    assert.ok(
      res.calculationVariants.length >= 2,
      `Ожидалось >= 2 вариантов расчета для "${tc.rawName}", получено ${res.calculationVariants.length}`
    );

    for (const v of res.calculationVariants) {
      assert.ok(typeof v.formula === 'string' && v.formula.includes('=') && /\d/.test(v.formula), `Формула должна содержать числа и "=": ${v.formula}`);
      assert.ok(typeof v.label === 'string' && v.label.length > 0);
      assert.ok(typeof v.normRef === 'string' && v.normRef.length > 0);
      assert.ok(Number.isFinite(v.supply) && Number.isFinite(v.exhaust));
    }

    const selected = res.calculationVariants.filter(v => v.selected);
    assert.equal(selected.length, 1, `Должен быть ровно 1 выбранный вариант для "${tc.rawName}"`);
    assert.equal(selected[0].supply, res.requiredSupplyAir);
    assert.equal(selected[0].exhaust, res.requiredExhaustAir);

    assert.ok(Array.isArray(res.normSources) && res.normSources.length >= 1, `Отсутствуют ссылки на источники для "${tc.rawName}"`);
    for (const src of res.normSources) {
      assert.match(src.url, /^https?:\/\//);
      assert.ok(src.label && src.publisher);
    }
  });
}

test('Дополнительные формулы от локальной LLM (llmCalculationVariants) добавляются в список вариантов', () => {
  const res = evaluateRoomNorms(
    {
      rawName: 'Офис аналитиков',
      area: 40,
      peopleCount: 6,
      llmCalculationVariants: [
        {
          label: 'Усиленный режим (80 м³/ч/чел)',
          formula: 'Lпр = Lвыт = 6 × 80 = 480 м³/ч',
          supply: 480,
          exhaust: 480,
          normRef: 'СТО АВОК 2.1'
        }
      ]
    },
    3.0
  );
  assert.ok(res.calculationVariants.some(v => v.label.startsWith('LLM:') && v.supply === 480));
});

test('Все 10 документов в NORMATIVE_DOCUMENTS имеют валидные официальные ссылки sources, таблицы кратностей ratesTable и resolveNormativeSources работает', () => {
  for (const doc of NORMATIVE_DOCUMENTS) {
    assert.ok(Array.isArray(doc.sources) && doc.sources.length >= 1, `У ${doc.code} отсутствуют официальные источники`);
    for (const s of doc.sources) {
      assert.match(s.url, /^https:\/\//);
      assert.ok(!s.url.includes('minstroyrf.gov.ru/docs/137168'), `Устаревшая битая ссылка: ${s.url}`);
      assert.ok(s.label.length > 5 && s.publisher.length > 3);
    }
    assert.ok(Array.isArray(doc.ratesTable) && doc.ratesTable.length >= 3, `У ${doc.code} должна быть таблица кратностей ratesTable`);
    for (const row of doc.ratesTable) {
      assert.ok(row.roomType && row.supplyRate && row.exhaustRate && row.clause);
    }
  }
  const parkingSources = resolveNormativeSources('СП 113.13330.2016', 'parking');
  assert.ok(parkingSources.some(s => s.code.includes('113.13330')));
  const fallbackSources = resolveNormativeSources('Неизвестный код', 'storage');
  assert.ok(fallbackSources.length >= 1);
});

// ============================================================================
// 11. РАСПОЗНАВАНИЕ САНПРИБОРОВ НА ПЛАНЕ PDF (УНИТАЗЫ / ПИССУАРЫ / ДУШ / РАКОВИНЫ)
// ============================================================================

test('PDF экспликация: не принимает номер другого помещения или оси за площадь', () => {
  const roomNumbers = new Set(['2.14', '4.05', '4.09', '4.16']);
  assert.equal(isPdfExplicationArea('4.09', roomNumbers), false);
  assert.equal(isPdfExplicationArea('2,14', new Set(['2.14'])), false);
  assert.equal(isPdfExplicationArea('240.80', roomNumbers), true);
  assert.equal(isPdfExplicationArea('5.90', new Set(['-4.34'])), true);
});

test('PDF OCG-слои: корректное разделение подслоев унитазов, писсуаров, душевых и раковин', () => {
  assert.equal(classifyOcgLayer('AR_Унитазы'), 'sanitary_toilet');
  assert.equal(classifyOcgLayer('VK-Urinal-Fixtures'), 'sanitary_urinal');
  assert.equal(classifyOcgLayer('Сантехника_Душевые_поддоны'), 'sanitary_shower');
  assert.equal(classifyOcgLayer('Умывальники и раковины'), 'sanitary_sink');
  assert.equal(classifyOcgLayer('Сантехнические приборы'), 'sanitary');
  assert.equal(classifyOcgLayer('Мебель и оборудование'), 'furniture');
});

test('PDF марки плана: извлечение явных количеств ("2 унит., 3 писс., 2 рак.") и одиночных CAD-марок ("У, У, П, Ум, Дш")', () => {
  const explicit = extractFixtureMarksFromNotes(['2 унитаза', '3 писс.', '2 раковины', '1 душ.']);
  assert.equal(explicit.toilets, 2);
  assert.equal(explicit.urinals, 3);
  assert.equal(explicit.sinks, 2);
  assert.equal(explicit.showers, 1);

  const symbols = extractFixtureMarksFromNotes(['У', 'У', 'П', 'П', 'П', 'Ум', 'Ум', 'Дш']);
  assert.equal(symbols.toilets, 2);
  assert.equal(symbols.urinals, 3);
  assert.equal(symbols.sinks, 2);
  assert.equal(symbols.showers, 1);
});

test('PDF геометрия кластеров: различает унитазы (вытянутый bbox), писсуары (компактный малый), раковины (средний) и душевые (крупный квадрат)', () => {
  // Имитируем реальные пропорции CAD-блоков в условных единицах PDF:
  // 2 унитаза: 38 x 68 (AR=1.79, S=2584)
  // 2 писсуара: 30 x 30 (AR=1.00, S=900)
  // 2 раковины: 52 x 44 (AR=1.18, S=2288)
  // 1 душевой поддон: 90 x 90 (AR=1.00, S=8100)
  const makeBoxPts = (ox, oy, w, h) => [
    [ox, oy], [ox + w, oy], [ox, oy + h], [ox + w, oy + h], [ox + w / 2, oy + h / 2]
  ];
  const rawPts = [
    ...makeBoxPts(0, 0, 38, 68),
    ...makeBoxPts(300, 0, 38, 68),
    ...makeBoxPts(600, 0, 30, 30),
    ...makeBoxPts(900, 0, 30, 30),
    ...makeBoxPts(1200, 0, 52, 44),
    ...makeBoxPts(1500, 0, 52, 44),
    ...makeBoxPts(1800, 0, 90, 90)
  ];
  const clusters = clusterLayerPoints(rawPts, 100);
  assert.equal(clusters.length, 7);

  const fb = classifySanitaryFixtures({
    genericClusters: clusters,
    roomName: 'Санузел мужской с душевой'
  });
  assert.equal(fb.method, 'vector_geometry');
  assert.equal(fb.toilets, 2);
  assert.equal(fb.urinals, 2);
  assert.equal(fb.sinks, 2);
  assert.equal(fb.showers, 1);
});

test('PDF приоритет OCG-подслоев: точный подсчет по раздельным CAD-подслоям и расчет вытяжки по СП 118.13330', () => {
  const fb = classifySanitaryFixtures({
    subLayerCounts: {
      sanitary_toilet: 3,
      sanitary_urinal: 2,
      sanitary_shower: 1,
      sanitary_sink: 2
    },
    roomName: 'Санузел мужской'
  });
  assert.equal(fb.method, 'ocg_sublayers');
  assert.equal(fb.toilets, 3);
  assert.equal(fb.urinals, 2);
  assert.equal(fb.showers, 1);
  assert.equal(fb.sinks, 2);

  const [enriched] = applyPlanEvidenceFallback([
    {
      roomId: 'wc-geo-1',
      rawName: 'Санузел мужской',
      area: 18,
      planEvidence: {
        hasVectorLayers: true,
        sanitaryClusters: 8,
        fixtureBreakdown: fb
      }
    }
  ]);
  const calc = evaluateRoomNorms(enriched, 3.0);
  // 3×50 + 2×25 + 1×75 = 275 м³/ч; раковины без отдельной добавки.
  assert.equal(calc.requiredExhaustAir, 275);
  assert.match(enriched.planInferenceNote, /3 унит\., 2 писс\., 1 душ\., 2 раков\./);
});

test('applyPlanEvidenceFallback распознает текстовые марки санприборов в nearbyNotes даже без OCG-геометрии', () => {
  const [enriched] = applyPlanEvidenceFallback([
    {
      roomId: 'wc-marks-1',
      rawName: 'Уборная мужская',
      area: 14,
      planEvidence: {
        hasVectorLayers: false,
        nearbyNotes: ['3 унитаза', '2 писсуара', '2 раковины']
      }
    }
  ]);
  assert.equal(enriched.toilets, 3);
  assert.equal(enriched.urinals, 2);
  assert.equal(enriched.sinks, 2);
  const calc = evaluateRoomNorms(enriched, 3.0);
  // 3×50 + 2×25 = 200 м³/ч; раковины учитываются в составе приборов.
  assert.equal(calc.requiredExhaustAir, 200);
});


