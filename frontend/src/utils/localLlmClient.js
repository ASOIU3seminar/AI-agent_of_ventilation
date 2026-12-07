// Клиент локальной нейросети (Ollama) для семантического и пространственного анализа плана этажа
// Находит количество сантехнических приборов (унитазы, писсуары, душевые, раковины), рабочих мест, машиномест, наличие окон и режим воздухообмена по СП 60.13330
import { extractFixtureMarksFromNotes } from './pdfParser.js';

const CONFIG_STORAGE_KEY = 'hvac_local_llm_config_v1';

export const DEFAULT_LLM_CONFIG = {
  endpoint: '/ollama',
  model: 'qwen2.5:7b',
  autoAnalyzeOnUpload: true
};

const PREFERRED_MODELS = ['qwen2.5', 'llama3.1', 'llama3', 'deepseek', 'mistral', 'gemma'];

export function loadLlmConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LLM_CONFIG };
    return { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_LLM_CONFIG };
  }
}

export function saveLlmConfig(cfg) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {}
}

function normalizeBaseUrl(endpoint) {
  const clean = (endpoint || '/ollama').trim().replace(/\/+$/, '');
  return clean || '/ollama';
}

function getCandidateEndpoints(endpoint) {
  const primary = normalizeBaseUrl(endpoint);
  if (primary === '/ollama') return ['/ollama'];
  const candidates = [primary];
  if (/^https?:\/\/(localhost|127\.0\.0\.1):11434/i.test(primary)) {
    candidates.push('/ollama');
  }
  return [...new Set(candidates)];
}

export function pickPreferredModel(installedModels, configuredModel) {
  if (!installedModels || installedModels.length === 0) return configuredModel || DEFAULT_LLM_CONFIG.model;
  if (configuredModel && installedModels.includes(configuredModel)) return configuredModel;
  for (const prefix of PREFERRED_MODELS) {
    const found = installedModels.find(m => m.toLowerCase().startsWith(prefix));
    if (found) return found;
  }
  return installedModels[0];
}

export async function checkLocalLlmConnection(endpoint = DEFAULT_LLM_CONFIG.endpoint) {
  const candidates = getCandidateEndpoints(endpoint);
  let lastError = 'Сервер Ollama не отвечает';

  for (const base of candidates) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch(`${base}/api/tags`, { method: 'GET', signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) {
        lastError = `HTTP ${res.status} от ${base}`;
        continue;
      }
      const data = await res.json();
      if (data?.offline) {
        lastError = data.error || 'Локальная Ollama не запущена';
        continue;
      }
      const models = (data?.models || []).map(m => m.name).filter(Boolean);
      return {
        connected: true,
        activeEndpoint: base,
        models,
        error: ''
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err?.name === 'AbortError'
        ? `Таймаут подключения к ${base}`
        : (err?.message || `Ошибка подключения к ${base}`);
    }
  }

  return {
    connected: false,
    activeEndpoint: normalizeBaseUrl(endpoint),
    models: [],
    error: lastError
  };
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {}

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {}
  }
  return null;
}

function buildLlmPrompt(batch, floorInfo) {
  const payload = batch.map(r => ({
    roomId: r.roomId,
    number: r.number,
    rawName: r.rawName,
    area: r.area,
    height: r.height,
    fireCategory: r.fireCategory || '-',
    planEvidence: r.planEvidence || null
  }));

  return [
    'Ты главный инженер-проектировщик ОВиК (СП 60.13330.2020, СП 118.13330.2022, СП 113.13330.2023, СП 7.13130.2013, СанПиН 1.2.3685-21).',
    `Этаж: ${floorInfo?.name || 'План этажа'}, высота H=${floorInfo?.height || 3.3} м.`,
    'Проанализируй каждое помещение с учетом данных векторных CAD-слоев PDF (planEvidence):',
    '- sanitaryClusters и fixtureBreakdown: распознанные на чертеже унитазы (toilets), писсуары (urinals), душевые (showers) и раковины (sinks) по CAD-подслоям, текстовым маркам и геометрии контуров (width/height/aspectRatio). Обязательно опирайся на fixtureBreakdown, если он заполнен.',
    '- furnitureClusters: количество групп мебели (рабочие столы/кресла) на слое "Мебель".',
    '- parkingClusters: объекты слоя "Парковка" внутри зоны. Для автостоянки сначала определи число машиномест; основной расчет по СП 113.13330.2023 п. 8.3.10 выполняет движок по CO, не заменяй его произвольной кратностью K=2/3/5.',
    '- windowCount / doorCount / equipmentClusters / nearbyNotes: окна, двери, электрооборудование и текстовые надписи рядом на чертеже.',
    '',
    'Верни СТРОГО валидный JSON объект вида { "rooms": [ ... ] } со следующими полями для каждого roomId:',
    '{',
    '  "roomId": "id помещения из входа",',
    '  "categoryId": "одно из: parking | bathroom | cleaning | server | electrical | technical | ventilation | smokeLock | kitchen | waste | office | common | storage",',
    '  "normalizedType": "краткое нормативное наименование по СП",',
    '  "normCode": "шифр СП (например СП 118.13330.2022 табл. 7.1)",',
    '  "toilets": число_унитазов_int,',
    '  "urinals": число_писсуаров_int,',
    '  "showers": число_душевых_сеток_int,',
    '  "sinks": число_раковин_int,',
    '  "peopleCount": расчетное_число_людей_int,',
    '  "permanentPeople": число_постоянных_людей_int,',
    '  "temporaryPeople": число_временных_посетителей_int,',
    '  "occupancyMode": "permanent (60 м3/ч без окон) | natural (40 м3/ч с окнами) | temporary (20 м3/ч непостоянно)",',
    '  "parkingSpaces": число_машиномест_int,',
    '  "heatGainKw": теплоизбытки_кВт_number,',
    '  "hasLocalCooling": boolean,',
    '  "isFireLock": boolean,',
    '  "doorArea": площадь_двери_м2_number,',
    '  "supplyK": рекомендуемая_кратность_притока_1_ч_number,',
    '  "exhaustK": рекомендуемая_кратность_вытяжки_1_ч_number,',
    '  "useLlmRates": boolean (true только для нестандартных помещений вне типовых таблиц),',
    '  "systemTag": "код системы (П1/В1, В-СУ, П-Паркинг/В-Паркинг, ПД-Подпор, В-Мусор, В1-Тех)",',
    '  "reasoning": "краткое инженерное обоснование на русском: что найдено на плане и почему выбраны эти приборы/кратность",',
    '  "calculationVariants": [',
    '    {',
    '      "label": "Название варианта расчета (например: По людям без окон 60 м³/ч или По кратности K=1.0)",',
    '      "formula": "ОБЯЗАТЕЛЬНО формула с подставленными числами и итогом (например: Lпр = Lвыт = 10 чел × 60 = 600 м³/ч)",',
    '      "supply": число_притока_м3ч,',
    '      "exhaust": число_вытяжки_м3ч,',
    '      "normRef": "точный пункт СП/ГОСТ/СанПиН",',
    '      "selected": boolean',
    '    }',
    '  ],',
    '  "normSources": ["список шифров и пунктов использованных ГОСТ/СП/СанПиН"]',
    '}',
    'ОБЯЗАТЕЛЬНО заполни calculationVariants минимум 2–3 альтернативными методиками расчета для КАЖДОГО помещения с точными числами в формулах, чтобы проверяющий инженер мог сравнить все варианты.',
    '',
    'Входные помещения и геометрия CAD-слоев:',
    JSON.stringify(payload)
  ].join('\n');
}

const VALID_CATEGORIES = new Set([
  'parking', 'bathroom', 'cleaning', 'server', 'electrical',
  'technical', 'ventilation', 'smokeLock', 'kitchen', 'waste',
  'office', 'common', 'storage'
]);

export async function analyzeRoomsWithLocalLlm({ rooms, floorInfo, config, onProgress }) {
  if (!rooms || rooms.length === 0) {
    return { rooms, analyzedCount: 0, model: config?.model || DEFAULT_LLM_CONFIG.model };
  }

  const conn = await checkLocalLlmConnection(config?.endpoint);
  if (!conn.connected) {
    throw new Error(conn.error || 'Локальная LLM (Ollama) недоступна');
  }

  const activeEndpoint = conn.activeEndpoint;
  const activeModel = pickPreferredModel(conn.models, config?.model);
  const batchSize = 6;
  const resultMap = {};
  let processed = 0;

  for (let i = 0; i < rooms.length; i += batchSize) {
    const batch = rooms.slice(i, i + batchSize);
    if (onProgress) {
      onProgress({ processed, total: rooms.length, model: activeModel, endpoint: activeEndpoint });
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    try {
      const res = await fetch(`${activeEndpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: activeModel,
          prompt: buildLlmPrompt(batch, floorInfo),
          stream: false,
          format: 'json',
          options: {
            temperature: 0.1,
            num_ctx: 8192
          }
        })
      });
      clearTimeout(timer);

      if (!res.ok) {
        throw new Error(`Ollama вернула HTTP ${res.status}`);
      }

      const outer = await res.json();
      if (outer?.offline) {
        throw new Error(outer.error || 'Локальная Ollama не запущена');
      }
      const parsed = extractJsonObject(outer?.response);
      const list = Array.isArray(parsed?.rooms) ? parsed.rooms : (Array.isArray(parsed) ? parsed : []);

      for (const item of list) {
        if (!item) continue;
        const matched = batch.find(b => b.roomId === item.roomId || b.number === item.number);
        if (matched) {
          resultMap[matched.roomId] = item;
        }
      }
    } catch (err) {
      clearTimeout(timer);
      throw new Error(`Ошибка анализа LLM (${activeModel}): ${err.message}`);
    }

    processed += batch.length;
    if (onProgress) {
      onProgress({ processed, total: rooms.length, model: activeModel, endpoint: activeEndpoint });
    }
  }

  let analyzedCount = 0;
  const updatedRooms = rooms.map(r => {
    const ai = resultMap[r.roomId];
    if (!ai) return r;
    analyzedCount += 1;

    const cleanCategory = VALID_CATEGORIES.has(ai.categoryId) ? ai.categoryId : undefined;
    const isSanitary = cleanCategory === 'bathroom' || /санузел|уборн|туалет|с\/у|душ/i.test(r.rawName || '');
    const isOffice = cleanCategory === 'office' || /офис|кабинет|переговор|охрана|пост/i.test(r.rawName || '');
    const isParking = cleanCategory === 'parking' || /автостоянк|паркинг/i.test(r.rawName || '');

    const next = {
      ...r,
      llmAnalyzed: true,
      llmModel: activeModel,
      llmReasoning: ai.reasoning || 'Параметры определены локальной LLM по экспликации и слоям плана',
      categoryIdOverride: cleanCategory,
      llmNormCode: ai.normCode || undefined,
      llmNormalizedType: ai.normalizedType || undefined,
      llmSystemTag: ai.systemTag || undefined,
      llmSupplyK: typeof ai.supplyK === 'number' && ai.supplyK >= 0 ? ai.supplyK : undefined,
      llmExhaustK: typeof ai.exhaustK === 'number' && ai.exhaustK >= 0 ? ai.exhaustK : undefined,
      llmCalculationVariants: Array.isArray(ai.calculationVariants) ? ai.calculationVariants : undefined,
      useLlmRates: Boolean(ai.useLlmRates),
      detectionSource: `${(r.detectionSource || 'План PDF').replace(/\s*\+\s*LLM.*$/i, '')} + LLM (${activeModel})`
    };

    if (isSanitary) {
      if (Number.isFinite(Number(ai.toilets))) next.toilets = Math.max(0, Math.round(Number(ai.toilets)));
      if (Number.isFinite(Number(ai.urinals))) next.urinals = Math.max(0, Math.round(Number(ai.urinals)));
      if (Number.isFinite(Number(ai.showers))) next.showers = Math.max(0, Math.round(Number(ai.showers)));
      if (Number.isFinite(Number(ai.sinks))) next.sinks = Math.max(0, Math.round(Number(ai.sinks)));
    }
    if (isOffice) {
      if (Number.isFinite(Number(ai.peopleCount)) && Number(ai.peopleCount) > 0) {
        next.peopleCount = Math.round(Number(ai.peopleCount));
      }
      if (Number.isFinite(Number(ai.permanentPeople)) || Number.isFinite(Number(ai.temporaryPeople))) {
        next.permanentPeople = Math.max(0, Math.round(Number(ai.permanentPeople) || 0));
        next.temporaryPeople = Math.max(0, Math.round(Number(ai.temporaryPeople) || 0));
        next.peopleCount = next.permanentPeople + next.temporaryPeople;
      }
      if (['permanent', 'natural', 'temporary'].includes(ai.occupancyMode)) {
        next.occupancyMode = ai.occupancyMode;
        next.hasNaturalVentilation = ai.occupancyMode === 'natural';
      }
    }
    if (isParking && Number.isFinite(Number(ai.parkingSpaces)) && Number(ai.parkingSpaces) > 0) {
      next.parkingSpaces = Math.round(Number(ai.parkingSpaces));
    }
    if (Number.isFinite(Number(ai.heatGainKw)) && Number(ai.heatGainKw) >= 0) {
      next.heatGainKw = Number(ai.heatGainKw);
    }
    if (typeof ai.hasLocalCooling === 'boolean') {
      next.hasLocalCooling = ai.hasLocalCooling;
    }
    if (typeof ai.isFireLock === 'boolean') {
      next.isFireLock = ai.isFireLock;
    }
    if (Number.isFinite(Number(ai.doorArea)) && Number(ai.doorArea) >= 0.8) {
      next.doorArea = Number(ai.doorArea);
    }

    return next;
  });

  return {
    rooms: updatedRooms,
    analyzedCount,
    model: activeModel,
    endpoint: activeEndpoint
  };
}

// Детерминированный резервный разбор векторных CAD-слоев (когда локальная Ollama выключена или недоступна)
export function applyPlanEvidenceFallback(rooms) {
  if (!rooms || rooms.length === 0) return rooms;

  return rooms.map(r => {
    const ev = r.planEvidence;
    if (!ev || r.llmAnalyzed) return r;

    const lower = (r.rawName || '').toLowerCase();
    const notesText = (ev.nearbyNotes || []).join(' ');
    const next = { ...r };
    const inferredParts = [];

    // 1. Санприборы: приоритет — распознанный fixtureBreakdown (CAD-подслои / марки плана / геометрия контуров)
    if (/санузел|уборн|туалет|с\/у|душ/i.test(lower)) {
      const fb = ev.fixtureBreakdown;
      const marksOnly = !fb ? extractFixtureMarksFromNotes(ev.nearbyNotes || []) : null;

      if (fb && (fb.toilets + fb.urinals + fb.showers + fb.sinks) > 0) {
        next.toilets = fb.toilets || 0;
        next.urinals = fb.urinals || 0;
        next.showers = fb.showers || 0;
        next.sinks = fb.sinks || 0;
        const parts = [];
        if (next.toilets) parts.push(`${next.toilets} унит.`);
        if (next.urinals) parts.push(`${next.urinals} писс.`);
        if (next.showers) parts.push(`${next.showers} душ.`);
        if (next.sinks) parts.push(`${next.sinks} раков.`);
        inferredParts.push(`${fb.methodLabel || 'CAD-анализ сантехники'}: ${parts.join(', ')}`);
      } else if (marksOnly && marksOnly.hasAny) {
        next.toilets = marksOnly.toilets;
        next.urinals = marksOnly.urinals;
        next.showers = marksOnly.showers;
        next.sinks = marksOnly.sinks;
        const parts = [];
        if (next.toilets) parts.push(`${next.toilets} унит.`);
        if (next.urinals) parts.push(`${next.urinals} писс.`);
        if (next.showers) parts.push(`${next.showers} душ.`);
        if (next.sinks) parts.push(`${next.sinks} раков.`);
        inferredParts.push(`марки на плане: ${parts.join(', ')}`);
      } else if (ev.sanitaryClusters > 0) {
        if (lower.includes('душ')) {
          next.showers = ev.sanitaryClusters;
          next.toilets = 0;
          next.urinals = 0;
          next.sinks = 0;
          inferredParts.push(`слой сантехники: ${ev.sanitaryClusters} душ. зон`);
        } else {
          // Резервное распределение, если геометрия контуров отсутствует
          const totalSan = ev.sanitaryClusters;
          if (lower.includes('мгн') || totalSan <= 2) {
            next.toilets = 1;
            next.sinks = totalSan >= 2 ? 1 : 0;
          } else if (lower.includes('мужск')) {
            const sinksEst = totalSan >= 4 ? 2 : 1;
            const rest = Math.max(1, totalSan - sinksEst);
            next.toilets = Math.max(1, Math.ceil(rest * 0.5));
            next.urinals = Math.max(0, rest - next.toilets);
            next.sinks = sinksEst;
          } else {
            const sinksEst = totalSan >= 5 ? 2 : 1;
            next.toilets = Math.max(1, totalSan - sinksEst);
            next.sinks = sinksEst;
          }
          inferredParts.push(
            `слой «Сантехнические приборы»: ${totalSan} кл. (${next.toilets} унит.${next.urinals ? `, ${next.urinals} писс.` : ''}${next.sinks ? `, ${next.sinks} умыв.` : ''})`
          );
        }
      }
    }

    // 2. Офисная мебель и окна
    if (/офис|кабинет|переговор|диспетчер|охрана|пост|администр/i.test(lower)) {
      if (ev.furnitureClusters > 0 && !r.peopleCount) {
        next.peopleCount = Math.max(1, ev.furnitureClusters);
        inferredParts.push(`слой «Мебель»: ${ev.furnitureClusters} раб. зон`);
      }
      if (ev.windowCount > 0 && !r.occupancyMode) {
        next.occupancyMode = 'natural';
        next.hasNaturalVentilation = true;
        inferredParts.push(`слой «Окна»: ${ev.windowCount} проем. (40 м³/ч)`);
      }
    }

    // 3. Паркинг: текстовые примечания или кластеры парковки
    if (/автостоянк|паркинг/i.test(lower) && !lower.includes('рампа')) {
      const mSpaces = notesText.match(/(\d{1,4})\s*(?:м\/м|маш\.?мест|машиномест)/i);
      if (mSpaces) {
        next.parkingSpaces = Math.max(1, parseInt(mSpaces[1], 10));
        inferredParts.push(`примечание плана: ${next.parkingSpaces} м/м`);
      } else if (ev.parkingClusters > 0) {
        next.parkingSpaces = ev.parkingClusters;
        inferredParts.push(`слой «Парковка»: ${ev.parkingClusters} м/м`);
      }
    }

    if (inferredParts.length > 0) {
      next.planInferenceNote = `CAD-анализ плана (без Ollama): ${inferredParts.join('; ')}`;
    }
    return next;
  });
}
