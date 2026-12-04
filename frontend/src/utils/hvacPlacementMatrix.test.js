import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluateRoomNorms, auditFloorVentilation } from './normsEngine.js';
import { applyPlanEvidenceFallback } from './localLlmClient.js';
import { buildHvacEstimate } from './estimateCalc.js';
import { detectRoomCategoryId } from '../constants/categories.js';

// ============================================================================
// ПАРАМЕТРИЧЕСКАЯ МАТРИЦА ПОМЕЩЕНИЙ И РАЗМЕЩЕНИЯ ЛЮДЕЙ / ПРИБОРОВ / ОБОРУДОВАНИЯ
// ============================================================================

test('Матрица офисов: размещение 1..60 чел. × режимы (без окон / с окнами / непост.) × высоты 2.7..6.0 м', async (t) => {
  const peopleCounts = [1, 2, 5, 12, 25, 60];
  const modes = [
    { mode: 'permanent', rate: 60 },
    { mode: 'natural', rate: 40 },
    { mode: 'temporary', rate: 30 }
  ];
  const heights = [2.7, 3.3, 6.0];

  for (const h of heights) {
    for (const { mode, rate } of modes) {
      let prevFlow = 0;
      for (const n of peopleCounts) {
        await t.test(`Офис 50 м², H=${h} м, ${n} чел., режим=${mode}`, () => {
          const r = evaluateRoomNorms(
            {
              rawName: 'Офисное помещение',
              area: 50,
              peopleCount: n,
              occupancyMode: mode,
              enforceMinExchange: true
            },
            h
          );
          const vol = +(50 * h).toFixed(2);
          const expected = Math.max(n * rate, Math.round(vol * 1.0));
          assert.equal(r.requiredSupplyAir, expected);
          assert.equal(r.requiredExhaustAir, expected);
          assert.equal(r.balance, 0);
          assert.ok(r.requiredSupplyAir >= prevFlow, 'Расход должен монотонно расти с числом людей');
          prevFlow = r.requiredSupplyAir;
          if (h > 5.0) {
            assert.ok(r.auditFindings.some(f => f.title.includes('Высокое помещение')));
          }
        });
      }
    }
  }
});

test('Матрица сантехнических приборов: все комбинации унитазов, писсуаров, душевых и раковин', async (t) => {
  const combos = [
    { name: 'Санузел 1у', toilets: 1, urinals: 0, showers: 0, sinks: 0, expected: 50 },
    { name: 'Санузел 1у+1р', toilets: 1, urinals: 0, showers: 0, sinks: 1, expected: 50 },
    { name: 'Санузел 2у+2р', toilets: 2, urinals: 0, showers: 0, sinks: 2, expected: 100 },
    { name: 'Санузел муж. 2у+2п+2р', toilets: 2, urinals: 2, showers: 0, sinks: 2, expected: 150 },
    { name: 'Санузел муж. 4у+4п+3р', toilets: 4, urinals: 4, showers: 0, sinks: 3, expected: 300 },
    { name: 'Санузел жен. 6у+4р', toilets: 6, urinals: 0, showers: 0, sinks: 4, expected: 300 },
    { name: 'Душевая 1 сетка', toilets: 0, urinals: 0, showers: 1, sinks: 0, expected: 75 },
    { name: 'Душевая 3 сетки + 1 раковина', toilets: 0, urinals: 0, showers: 3, sinks: 1, expected: 225 },
    { name: 'Душевая 6 сеток + 2 раковины', toilets: 0, urinals: 0, showers: 6, sinks: 2, expected: 450 },
    { name: 'Совмещенный с/у 1у+1д+1р', toilets: 1, urinals: 0, showers: 1, sinks: 1, expected: 125 },
    { name: 'Только раковины (3 шт, проектный min 50)', toilets: 0, urinals: 0, showers: 0, sinks: 3, expected: 50 },
    { name: 'Только 1 писсуар (25 -> min 50)', toilets: 0, urinals: 1, showers: 0, sinks: 0, expected: 50 }
  ];

  for (const c of combos) {
    await t.test(c.name, () => {
      const r = evaluateRoomNorms(
        {
          rawName: c.name,
          area: 12,
          toilets: c.toilets,
          urinals: c.urinals,
          showers: c.showers,
          sinks: c.sinks,
          enforceSanitaryMinK: false
        },
        3.0
      );
      assert.equal(r.categoryId, 'bathroom');
      assert.equal(r.requiredSupplyAir, 0, 'Механический приток в с/у должен быть 0 (переток)');
      assert.equal(r.requiredExhaustAir, c.expected);
      assert.equal(r.systemTag, 'В-СУ');
    });
  }
});

test('Матрица тепловыделяющего оборудования: серверные, ГРЩ, ИТП при разных Q (кВт) и Δt (°C)', async (t) => {
  const cases = [
    { name: 'Серверная (Q=4 кВт, Δt=6°C, без конд.)', area: 18, hasLocalCooling: false, heatGainKw: 4, deltaT: 6, cat: 'server' },
    { name: 'Серверная ЦОД (Q=25 кВт, Δt=8°C, без конд.)', area: 40, hasLocalCooling: false, heatGainKw: 25, deltaT: 8, cat: 'server' },
    { name: 'Серверная (Q=25 кВт, с конд. -> подпор K=1.5/1.0)', area: 40, hasLocalCooling: true, heatGainKw: 25, deltaT: 8, cat: 'server' },
    { name: 'Электрощитовая ГРЩ (Q=0 кВт -> Kвыт=1.5, Lпр=0)', area: 25, hasLocalCooling: false, heatGainKw: 0, deltaT: 8, cat: 'electrical' },
    { name: 'Электрощитовая ГРЩ (Q=8 кВт, Δt=10°C)', area: 25, hasLocalCooling: false, heatGainKw: 8, deltaT: 10, cat: 'electrical' },
    { name: 'ИТП (Q=0 кВт -> K=3.0)', area: 60, hasLocalCooling: false, heatGainKw: 0, deltaT: 8, cat: 'technical' },
    { name: 'ИТП (Q=18 кВт, Δt=10°C -> по теплу)', area: 60, hasLocalCooling: false, heatGainKw: 18, deltaT: 10, cat: 'technical' }
  ];

  for (const c of cases) {
    await t.test(c.name, () => {
      const r = evaluateRoomNorms(
        {
          rawName: c.name,
          area: c.area,
          hasLocalCooling: c.hasLocalCooling,
          heatGainKw: c.heatGainKw,
          deltaT: c.deltaT
        },
        3.0
      );
      assert.equal(r.categoryId, c.cat);
      if (c.cat === 'server') {
        assert.ok(r.requiredSupplyAir > r.requiredExhaustAir, 'В серверной всегда положительный подпор от пыли');
      } else if (c.cat === 'electrical' && c.heatGainKw === 0) {
        assert.equal(r.requiredSupplyAir, 0);
        assert.equal(r.requiredExhaustAir, Math.max(30, Math.round(c.area * 3 * 1.5)));
      } else if (c.cat === 'electrical' && c.heatGainKw > 0) {
        assert.ok(r.requiredExhaustAir > r.requiredSupplyAir, 'В ГРЩ с теплоизбытками вытяжка преобладает');
      } else if (c.cat === 'technical') {
        assert.equal(r.requiredSupplyAir, r.requiredExhaustAir);
      }
    });
  }
});

test('Матрица автостоянок: плотность машиномест, режимы spaces/k3/k5 и соотношение Lпр=Lвыт/1.2', async (t) => {
  const parkingScenarios = [
    { area: 300, spaces: 8, mode: 'spaces' },
    { area: 1200, spaces: 50, mode: 'spaces' },
    { area: 2500, spaces: 120, mode: 'spaces' },
    { area: 900, spaces: 30, mode: 'k3' },
    { area: 900, spaces: 30, mode: 'k5' }
  ];

  for (const sc of parkingScenarios) {
    await t.test(`Паркинг ${sc.area} м², ${sc.spaces} м/м, режим=${sc.mode}`, () => {
      const r = evaluateRoomNorms(
        {
          rawName: 'Подземная автостоянка',
          area: sc.area,
          parkingSpaces: sc.spaces,
          parkingCalcMode: sc.mode
        },
        3.5
      );
      assert.equal(r.categoryId, 'parking');
      assert.equal(r.requiredSupplyAir, Math.round(r.requiredExhaustAir / 1.2));
      assert.ok(r.balance < 0, 'В автостоянке вытяжка должна преобладать над притоком');
    });
  }
});

test('Матрица противодымных тамбур-шлюзов ПД при разных проемах дверей (0.8..4.0 м²)', async (t) => {
  const doorAreas = [0.8, 1.8, 2.0, 2.4, 3.2, 4.0];
  for (const fDoor of doorAreas) {
    await t.test(`Тамбур-шлюз ПД, Fдв=${fDoor} м²`, () => {
      const r = evaluateRoomNorms(
        { rawName: 'Тамбур-шлюз ПД', area: 12, doorArea: fDoor },
        3.3
      );
      assert.equal(r.isSmokeProtection, true);
      assert.equal(r.requiredSupplyAir, Math.round(3600 * fDoor * 1.3));
      assert.equal(r.requiredExhaustAir, 0);
      assert.equal(r.systemTag, 'ПД-Подпор');
    });
  }
});

test('Матрица классификации 26 типовых и сложных наименований помещений из реальных чертежей', async (t) => {
  const mapping = [
    ['Мусорокамера с промывкой', 'waste'],
    ['Мусоросборная', 'waste'],
    ['С/У для МГН', 'bathroom'],
    ['Туалет мужской', 'bathroom'],
    ['Душевая при спортзале', 'bathroom'],
    ['Уборная персонала паркинга', 'bathroom'],
    ['ПУИ 1-го этажа', 'cleaning'],
    ['Кладовая уборочного инвентаря', 'cleaning'],
    ['Серверная основного узла', 'server'],
    ['ЦОД (зал стоек)', 'server'],
    ['Кроссовая этажная', 'server'],
    ['АТС', 'server'],
    ['Электрощитовая', 'electrical'],
    ['Помещение ГРЩ', 'electrical'],
    ['Помещение ИБП', 'electrical'],
    ['Слаботочная (СС)', 'electrical'],
    ['Аккумуляторная', 'electrical'],
    ['ИТП', 'technical'],
    ['КНС хозяйственно-бытовая', 'technical'],
    ['Водомерный узел', 'technical'],
    ['ДЭС резервная', 'technical'],
    ['Венткамера П1', 'ventilation'],
    ['Холодильный центр (ХЦ)', 'ventilation'],
    ['Тамбур-шлюз 1-го типа', 'smokeLock'],
    ['Комната приема пищи', 'kitchen'],
    ['Архивохранилище', 'storage']
  ];

  for (const [name, expectedCat] of mapping) {
    await t.test(`"${name}" -> ${expectedCat}`, () => {
      assert.equal(detectRoomCategoryId({ rawName: name }), expectedCat);
    });
  }
});

test('Матрица OCG-слоев PDF: проверка приоритета LLM над фолбэком и раскладки приборов', () => {
  const input = [
    {
      roomId: 'llm-done',
      rawName: 'Офис',
      area: 40,
      llmAnalyzed: true,
      peopleCount: 9,
      planEvidence: { hasVectorLayers: true, furnitureClusters: 2, windowCount: 4 }
    },
    {
      roomId: 'female-wc',
      rawName: 'Санузел женский',
      area: 18,
      planEvidence: { hasVectorLayers: true, sanitaryClusters: 6 }
    },
    {
      roomId: 'office-no-win',
      rawName: 'Кабинет бухгалтерии',
      area: 30,
      planEvidence: { hasVectorLayers: true, furnitureClusters: 4, windowCount: 0 }
    },
    {
      roomId: 'parking-clusters',
      rawName: 'Подземный паркинг',
      area: 600,
      planEvidence: { hasVectorLayers: true, parkingClusters: 22 }
    }
  ];

  const out = applyPlanEvidenceFallback(input);

  // 1. Уже проанализированное LLM помещение не затирается фолбэком
  assert.equal(out[0].peopleCount, 9);
  assert.equal(out[0].planInferenceNote, undefined);

  // 2. Женский с/у с 6 кластерами -> 2 раковины + 4 унитаза = 4×50 = 200 м³/ч
  assert.equal(out[1].sinks, 2);
  assert.equal(out[1].toilets, 4);
  assert.equal(evaluateRoomNorms(out[1], 3.0).requiredExhaustAir, 200);

  // 3. Офис с 4 группами мебели и 0 окнами -> 4 чел × 60 = 240 м³/ч (permanent)
  assert.equal(out[2].peopleCount, 4);
  assert.equal(out[2].occupancyMode, undefined);
  assert.equal(evaluateRoomNorms(out[2], 3.0).requiredSupplyAir, 240);

  // 4. Паркинг по кластерам парковки -> 22 м/м
  assert.equal(out[3].parkingSpaces, 22);
});

test('Полный многофункциональный этаж: проверка баланса, компенсации перетока и отсутствия смешивания систем в смете', () => {
  const floorRaw = [
    { roomId: '1', rawName: 'Офис Open Space', area: 200, peopleCount: 30, occupancyMode: 'natural' }, // 1200/1200
    { roomId: '2', rawName: 'Переговорная', area: 30, peopleCount: 10, occupancyMode: 'temporary' },   // 300/300
    { roomId: '3', rawName: 'Серверная', area: 20, hasLocalCooling: true },                             // 90/60
    { roomId: '4', rawName: 'Санузел мужской', area: 16, toilets: 2, urinals: 2, sinks: 2 },            // 0/190
    { roomId: '5', rawName: 'Санузел женский', area: 16, toilets: 3, sinks: 2 },                        // 0/190
    { roomId: '6', rawName: 'ПУИ', area: 5 },                                                           // 0/100
    { roomId: '7', rawName: 'Кухня с плитами', area: 24, hasCookingEquipment: true },                   // 216/288
    { roomId: '8', rawName: 'Мусорокамера', area: 12 },                                                 // 0/100
    { roomId: '9', rawName: 'Коридор МОП', area: 90 },                                                  // 135/135
    { roomId: '10', rawName: 'Тамбур входа с ВТЗ', area: 15 },                                          // 0/0
    { roomId: '11', rawName: 'Тамбур-шлюз ПД при пожаре', area: 10, doorArea: 2.0 }                     // ПД: 9360/0
  ];

  const evaluated = floorRaw.map(r => evaluateRoomNorms(r, 3.0));
  const auditBefore = auditFloorVentilation(evaluated);

  // Проверяем, что есть дефицит притока из-за с/у, ПУИ, кухни и мусорокамеры
  assert.ok(auditBefore.generalBalance < 0);
  const deficit = auditBefore.generalExhaust - auditBefore.generalSupply;
  assert.ok(deficit > 500);

  // Компенсируем дефицит через коридор МОП
  const compensated = floorRaw.map(r =>
    r.roomId === '9' ? { ...r, compensatedSupplyAdd: deficit } : r
  ).map(r => evaluateRoomNorms(r, 3.0));

  const auditAfter = auditFloorVentilation(compensated);
  assert.equal(auditAfter.generalBalance, 0, 'После компенсации через МОП баланс этажа должен стать 0');
  assert.equal(auditAfter.smokeSupply, 9360, 'Аварийный ПД остается отдельно от общеобменного баланса');

  const estimate = buildHvacEstimate(compensated);
  const sysCodes = new Set(estimate.systems.map(s => s.code));
  assert.ok(sysCodes.has('П1'));
  assert.ok(sysCodes.has('В1'));
  assert.ok(sysCodes.has('В2 (В-СУ)'));
  assert.ok(sysCodes.has('В4 (Кухня)'));
  assert.ok(sysCodes.has('В5 (Мусор)'));
  assert.ok(sysCodes.has('ПД1'));
  assert.equal(estimate.systems.find(s => s.code === 'ПД1').isSmoke, true);
});
