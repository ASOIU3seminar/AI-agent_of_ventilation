import { inflate } from 'pako';

// Нативный парсер PDF с извлечением CAD-координат, OCG-слоев (унитазы, писсуары, душевые, раковины,
// мебель, парковка, окна, двери, оборудование), таблицы экспликации и высотных отметок

export function classifyOcgLayer(layerName) {
  if (!layerName) return null;
  // Специфические подслои сантехники (Revit / AutoCAD)
  if (/унитаз|toilet|water\s*closet|\bwc\b/i.test(layerName)) return 'sanitary_toilet';
  if (/писсуар|urinal/i.test(layerName)) return 'sanitary_urinal';
  if (/душ|shower|поддон/i.test(layerName)) return 'sanitary_shower';
  if (/умываль|раковин|мойк|sink|basin|lavatory/i.test(layerName)) return 'sanitary_sink';
  // Общий слой сантехнических приборов
  if (/сантех|сануз|прибор.*вк|(^|[\s._-])вк([\s._-]|$)/i.test(layerName)) return 'sanitary';
  if (/мебел|шкаф|стол|desk|furn/i.test(layerName)) return 'furniture';
  if (/парков|машиномест|parking/i.test(layerName)) return 'parking';
  if (/окн|витраж|window/i.test(layerName)) return 'windows';
  if (/двер|door/i.test(layerName)) return 'doors';
  if (/электр|оборуд|щит|сервер|equip/i.test(layerName)) return 'equipment';
  return null;
}

// Кластеризация векторных точек слоя с сохранением габаритов (bounding box) каждого CAD-объекта
export function clusterLayerPoints(pts, radius) {
  if (!pts || pts.length === 0) return [];
  const r2 = radius * radius;
  const clusters = [];
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0];
    const py = pts[i][1];
    let matched = null;
    for (let j = clusters.length - 1; j >= 0; j--) {
      const c = clusters[j];
      const dx = px < c.minX ? c.minX - px : px > c.maxX ? px - c.maxX : 0;
      const dy = py < c.minY ? c.minY - py : py > c.maxY ? py - c.maxY : 0;
      if (dx * dx + dy * dy <= r2) {
        matched = c;
        break;
      }
    }
    if (matched) {
      const n = matched.count + 1;
      matched.cx = (matched.cx * matched.count + px) / n;
      matched.cy = (matched.cy * matched.count + py) / n;
      matched.count = n;
      if (px < matched.minX) matched.minX = px;
      if (px > matched.maxX) matched.maxX = px;
      if (py < matched.minY) matched.minY = py;
      if (py > matched.maxY) matched.maxY = py;
    } else {
      clusters.push({
        cx: px,
        cy: py,
        minX: px,
        maxX: px,
        minY: py,
        maxY: py,
        count: 1
      });
    }
  }

  for (const c of clusters) {
    c.width = +(c.maxX - c.minX).toFixed(2);
    c.height = +(c.maxY - c.minY).toFixed(2);
    const shortSide = Math.min(c.width, c.height);
    const longSide = Math.max(c.width, c.height);
    c.aspectRatio = shortSide > 0.01 ? +(longSide / shortSide).toFixed(2) : 1;
    c.bboxArea = +(c.width * c.height).toFixed(2);
  }
  return clusters;
}

// Извлечение явных обозначений и количеств санприборов из текстовых надписей/марок на плане
export function extractFixtureMarksFromNotes(notes = []) {
  const result = {
    toilets: 0,
    urinals: 0,
    showers: 0,
    sinks: 0,
    matchedTokens: [],
    hasAny: false
  };
  if (!Array.isArray(notes) || notes.length === 0) return result;

  let explicitToiletQty = 0;
  let explicitUrinalQty = 0;
  let explicitShowerQty = 0;
  let explicitSinkQty = 0;

  let symbolToilets = 0;
  let symbolUrinals = 0;
  let symbolShowers = 0;
  let symbolSinks = 0;

  for (const raw of notes) {
    if (!raw || typeof raw !== 'string') continue;
    const text = raw.trim();
    if (!text) continue;

    // 1. Явные фразы вида "2 унитаза", "3 унит.", "унитаз - 2", "2 писс.", "3 душ.", "2 рак.", "2 умыв."
    const patterns = [
      { key: 'toilets', re: /(?:(\d{1,2})\s*(?:шт\.?\s*)?(?:унитаз\w*|унит\.?)|(?:унитаз\w*|унит\.?)\s*(?:-|:|×|x)?\s*(\d{1,2}))/gi },
      { key: 'urinals', re: /(?:(\d{1,2})\s*(?:шт\.?\s*)?(?:писсуар\w*|писс?\.?)|(?:писсуар\w*|писс?\.?)\s*(?:-|:|×|x)?\s*(\d{1,2}))/gi },
      { key: 'showers', re: /(?:(\d{1,2})\s*(?:шт\.?\s*)?(?:душев\w*|душ\.?)|(?:душев\w*|душ\.?)\s*(?:-|:|×|x)?\s*(\d{1,2}))/gi },
      { key: 'sinks', re: /(?:(\d{1,2})\s*(?:шт\.?\s*)?(?:раковин\w*|рак\.?|умывальн\w*|умыв\.?)|(?:раковин\w*|рак\.?|умывальн\w*|умыв\.?)\s*(?:-|:|×|x)?\s*(\d{1,2}))/gi }
    ];

    let matchedPhrase = false;
    for (const p of patterns) {
      let m;
      while ((m = p.re.exec(text)) !== null) {
        const qty = parseInt(m[1] || m[2], 10);
        if (Number.isFinite(qty) && qty > 0 && qty <= 50) {
          if (p.key === 'toilets') explicitToiletQty += qty;
          if (p.key === 'urinals') explicitUrinalQty += qty;
          if (p.key === 'showers') explicitShowerQty += qty;
          if (p.key === 'sinks') explicitSinkQty += qty;
          result.matchedTokens.push(m[0].trim());
          matchedPhrase = true;
        }
      }
    }
    if (matchedPhrase) continue;

    // 2. Одиночные CAD-марки на плане (разделенные пробелами/запятыми или отдельные токены)
    const parts = text.split(/[,;/\s]+/).filter(Boolean);
    for (const tok of parts) {
      if (/^(?:У|Ун|УН|Унит\.?|WC|У\d+)$/i.test(tok) && tok !== 'у') {
        symbolToilets += 1;
        result.matchedTokens.push(tok);
      } else if (/^(?:П|Пис\.?|ПИС|UR|П\d+)$/i.test(tok) && tok !== 'п') {
        symbolUrinals += 1;
        result.matchedTokens.push(tok);
      } else if (/^(?:Дш|ДШ|Душ\.?|ДУШ|SH|Дш\d+)$/i.test(tok)) {
        symbolShowers += 1;
        result.matchedTokens.push(tok);
      } else if (/^(?:Р|Ум|УМ|Рак\.?|Умыв\.?|WHB|Ум\d+)$/i.test(tok) && tok !== 'р') {
        symbolSinks += 1;
        result.matchedTokens.push(tok);
      }
    }
  }

  result.toilets = explicitToiletQty > 0 ? explicitToiletQty : symbolToilets;
  result.urinals = explicitUrinalQty > 0 ? explicitUrinalQty : symbolUrinals;
  result.showers = explicitShowerQty > 0 ? explicitShowerQty : symbolShowers;
  result.sinks = explicitSinkQty > 0 ? explicitSinkQty : symbolSinks;
  result.hasAny = (result.toilets + result.urinals + result.showers + result.sinks) > 0;
  return result;
}

// Классификация сантехнических приборов помещения по 4 приоритетам:
// 1) Специализированные OCG-подслои CAD (унитазы / писсуары / душевые / раковины)
// 2) Текстовые марки и выноски на плане внутри помещения
// 3) Геометрические габариты векторных кластеров (соотношение сторон и площадь bbox)
// 4) Резервная эвристика по типу помещения (если геометрия вырождена в точки)
export function classifySanitaryFixtures({
  genericClusters = [],
  subLayerCounts = {},
  nearbyNotes = [],
  roomName = ''
} = {}) {
  const lower = (roomName || '').toLowerCase();
  const isShowerRoom = lower.includes('душ');
  const isShowerOnly = isShowerRoom && !/сануз|уборн|туалет|с\/у/i.test(lower);
  const isMaleRoom = /мужск|м\.?с\/у|с\/у\s*м\b/i.test(lower);
  const isFemaleRoom = /женск|ж\.?с\/у|с\/у\s*ж\b/i.test(lower);
  const isMgnRoom = lower.includes('мгн') || lower.includes('инвалид');

  const subToilets = subLayerCounts.sanitary_toilet || 0;
  const subUrinals = subLayerCounts.sanitary_urinal || 0;
  const subShowers = subLayerCounts.sanitary_shower || 0;
  const subSinks = subLayerCounts.sanitary_sink || 0;
  const hasSubLayers = (subToilets + subUrinals + subShowers + subSinks) > 0;

  // Вспомогательная геометрическая классификация массива кластеров
  function classifyByGeometry(clusters) {
    const valid = clusters.filter(c => c && c.width > 0.01 && c.height > 0.01 && c.bboxArea > 0);
    if (valid.length === 0) return null;

    const areas = valid.map(c => c.bboxArea).sort((a, b) => a - b);
    const medianArea = areas[Math.floor(areas.length / 2)];
    const maxArea = areas[areas.length - 1];

    // Ищем ориентир по вытянутым кластерам (унитазы ~380x660 мм, AR >= 1.42)
    const elongated = valid.filter(c => c.aspectRatio >= 1.42);
    const avgElongatedArea = elongated.length > 0
      ? elongated.reduce((s, c) => s + c.bboxArea, 0) / elongated.length
      : medianArea;

    let toilets = 0;
    let urinals = 0;
    let showers = 0;
    let sinks = 0;
    const classified = [];

    for (const c of valid) {
      let kind = 'sink';

      // Душевой поддон: крупный почти квадратный контур (~800x800..1000x1000 мм)
      const isLargeSquare =
        c.aspectRatio <= 1.32 &&
        ((valid.length >= 2 && c.bboxArea >= Math.max(medianArea * 1.85, avgElongatedArea * 1.65)) ||
         (isShowerOnly && c.bboxArea >= maxArea * 0.6));

      if (isLargeSquare) {
        kind = 'shower';
        showers += 1;
      } else if (c.aspectRatio >= 1.42 && c.aspectRatio <= 2.65) {
        // Унитаз: вытянутый прямоугольно-овальный контур (бачок + чаша, ~380x660 мм)
        kind = 'toilet';
        toilets += 1;
      } else if (
        !isFemaleRoom &&
        !isMgnRoom &&
        !isShowerOnly &&
        c.aspectRatio < 1.42 &&
        (
          (elongated.length > 0 && c.bboxArea <= avgElongatedArea * 0.56) ||
          (valid.length >= 2 && c.bboxArea <= maxArea * 0.42 && c.bboxArea < medianArea * 0.72)
        )
      ) {
        // Писсуар: самый компактный настенный прибор (~300x320 мм)
        kind = 'urinal';
        urinals += 1;
      } else {
        // Раковина / умывальник: среднеразмерный компактный контур (~500x420 мм)
        kind = 'sink';
        sinks += 1;
      }

      classified.push({
        kind,
        width: c.width,
        height: c.height,
        aspectRatio: c.aspectRatio,
        bboxArea: c.bboxArea,
        points: c.count
      });
    }

    // Если в душевой не оказалось ни одного классифицированного поддона, но есть квадратные кластеры
    if (isShowerRoom && showers === 0 && toilets === 0 && urinals === 0 && sinks > 0) {
      showers = sinks;
      sinks = 0;
    }

    return { toilets, urinals, showers, sinks, classified };
  }

  // Приоритет 1: Раздельные OCG-подслои CAD
  if (hasSubLayers) {
    let toilets = subToilets;
    let urinals = subUrinals;
    let showers = subShowers;
    let sinks = subSinks;
    let details = [];
    if (genericClusters.length > 0) {
      const geoExtra = classifyByGeometry(genericClusters);
      if (geoExtra) {
        toilets += geoExtra.toilets;
        urinals += geoExtra.urinals;
        showers += geoExtra.showers;
        sinks += geoExtra.sinks;
        details = geoExtra.classified;
      }
    }
    return {
      toilets,
      urinals,
      showers,
      sinks,
      totalClusters: toilets + urinals + showers + sinks,
      method: 'ocg_sublayers',
      methodLabel: 'Специализированные CAD-слои сантехники',
      details
    };
  }

  // Приоритет 2: Текстовые марки и выноски на плане
  const marks = extractFixtureMarksFromNotes(nearbyNotes);
  if (marks.hasAny) {
    return {
      toilets: marks.toilets,
      urinals: marks.urinals,
      showers: marks.showers,
      sinks: marks.sinks,
      totalClusters: marks.toilets + marks.urinals + marks.showers + marks.sinks,
      method: 'plan_marks',
      methodLabel: `Текстовые марки на плане (${marks.matchedTokens.slice(0, 6).join(', ')})`,
      details: []
    };
  }

  // Приоритет 3: Геометрия контуров векторного слоя «Сантехнические приборы»
  if (genericClusters.length > 0) {
    const geo = classifyByGeometry(genericClusters);
    if (geo && (geo.toilets + geo.urinals + geo.showers + geo.sinks) > 0) {
      return {
        toilets: geo.toilets,
        urinals: geo.urinals,
        showers: geo.showers,
        sinks: geo.sinks,
        totalClusters: genericClusters.length,
        method: 'vector_geometry',
        methodLabel: 'Геометрия контуров на векторном слое PDF (bbox + пропорции)',
        details: geo.classified
      };
    }
  }

  // Приоритет 4: Резервная эвристика по количеству кластеров (если bbox вырожден)
  const totalSan = genericClusters.length;
  if (totalSan > 0) {
    if (isShowerRoom) {
      return {
        toilets: 0,
        urinals: 0,
        showers: totalSan,
        sinks: 0,
        totalClusters: totalSan,
        method: 'cluster_heuristic',
        methodLabel: 'Распределение по числу кластеров слоя сантехники',
        details: []
      };
    }
    if (isMgnRoom || totalSan <= 2) {
      return {
        toilets: 1,
        urinals: 0,
        showers: 0,
        sinks: totalSan >= 2 ? 1 : 0,
        totalClusters: totalSan,
        method: 'cluster_heuristic',
        methodLabel: 'Распределение по числу кластеров слоя сантехники',
        details: []
      };
    }
    if (isMaleRoom) {
      const sinksEst = totalSan >= 4 ? 2 : 1;
      const rest = Math.max(1, totalSan - sinksEst);
      const toilets = Math.max(1, Math.ceil(rest * 0.5));
      const urinals = Math.max(0, rest - toilets);
      return {
        toilets,
        urinals,
        showers: 0,
        sinks: sinksEst,
        totalClusters: totalSan,
        method: 'cluster_heuristic',
        methodLabel: 'Распределение по числу кластеров слоя сантехники',
        details: []
      };
    }
    const sinksEst = totalSan >= 5 ? 2 : 1;
    return {
      toilets: Math.max(1, totalSan - sinksEst),
      urinals: 0,
      showers: 0,
      sinks: sinksEst,
      totalClusters: totalSan,
      method: 'cluster_heuristic',
      methodLabel: 'Распределение по числу кластеров слоя сантехники',
      details: []
    };
  }

  return null;
}

export function isPdfExplicationArea(value, roomNumberValues = new Set()) {
  const text = String(value || '').trim();
  return /^[0-9]{1,5}[,.][0-9]{2}$/.test(text)
    && !roomNumberValues.has(text.replace(',', '.'));
}

export async function extractExplicationFromPdfBuffer(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const latin = new TextDecoder('latin1').decode(bytes);

  const objDict = {};
  const objRegex = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj/g;
  let m;
  while ((m = objRegex.exec(latin)) !== null) {
    objDict[Number(m[1])] = { body: m[2], offset: m.index + m[0].indexOf(m[2]) };
  }

  function readObjectStream(obj) {
    if (!obj) return '';
    const sIdx = obj.body.indexOf('stream');
    if (sIdx < 0) return obj.body;
    let start = obj.offset + sIdx + 6;
    if (bytes[start] === 13) start++;
    if (bytes[start] === 10) start++;
    const eIdx = latin.indexOf('endstream', start);
    if (eIdx < 0) return '';
    const slice = bytes.subarray(start, eIdx);

    if (obj.body.includes('/FlateDecode')) {
      try {
        const decompressed = inflate(slice);
        return new TextDecoder('latin1').decode(decompressed);
      } catch {
        return '';
      }
    }
    return new TextDecoder('latin1').decode(slice);
  }

  // --- 0. Извлечение OCG-слоев чертежа Revit/AutoCAD ---
  const ocgNamesByObjId = {};
  for (const id in objDict) {
    const body = objDict[id].body;
    if (!body.includes('/OCG')) continue;
    const hexM = /\/Name\s*<([0-9a-fA-F]+)>/.exec(body);
    const litM = /\/Name\s*\(([^)]+)\)/.exec(body);
    let name = '';
    if (hexM) {
      const h = hexM[1];
      const offset = h.toUpperCase().startsWith('FEFF') ? 4 : 0;
      for (let i = offset; i + 4 <= h.length; i += 4) {
        name += String.fromCharCode(parseInt(h.slice(i, i + 4), 16));
      }
    } else if (litM) {
      name = litM[1];
    }
    if (name.trim()) {
      ocgNamesByObjId[Number(id)] = name.trim();
    }
  }

  const ocTagToLayerName = {};
  const ocPropRegex = /\/(oc\d+|MC\d+)\s+(\d+)\s+0\s+R/g;
  for (const id in objDict) {
    const body = objDict[id].body;
    if (!body.includes('/Properties') && !body.includes('/oc')) continue;
    let pm;
    while ((pm = ocPropRegex.exec(body)) !== null) {
      const objId = Number(pm[2]);
      if (ocgNamesByObjId[objId]) {
        ocTagToLayerName[pm[1]] = ocgNamesByObjId[objId];
      }
    }
  }

  const ocTagToCategory = {};
  for (const tag in ocTagToLayerName) {
    const cat = classifyOcgLayer(ocTagToLayerName[tag]);
    if (cat) ocTagToCategory[tag] = cat;
  }

  // --- 0.1 Таблица шрифтов и ToUnicode CMap ---
  const fontToObj = {};
  const fontMapRegex = /\/(F\d+)\s+(\d+)\s+0\s+R/g;
  for (const k in objDict) {
    if (objDict[k].body.includes('/Font')) {
      let fm;
      while ((fm = fontMapRegex.exec(objDict[k].body)) !== null) {
        fontToObj[fm[1]] = Number(fm[2]);
      }
    }
  }

  const fontCmaps = {};
  const tuRegex = /\/ToUnicode\s+(\d+)\s+0\s+R/;
  const bfRegex = /<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]{4})>/g;
  for (const fName in fontToObj) {
    const fObj = objDict[fontToObj[fName]];
    if (!fObj) continue;
    const tuMatch = tuRegex.exec(fObj.body);
    if (!tuMatch) continue;
    const cmapStream = readObjectStream(objDict[Number(tuMatch[1])]);
    const cmap = {};
    let bfm;
    while ((bfm = bfRegex.exec(cmapStream)) !== null) {
      cmap[parseInt(bfm[1], 16)] = String.fromCharCode(parseInt(bfm[2], 16));
    }
    fontCmaps[fName] = cmap;
  }

  // --- 0.2 Сканирование потоков: текст + векторные примитивы (отрезки, кривые Безье, прямоугольники) ---
  const tfRegex = /\/(F\d+)\s+[0-9.]+\s+Tf/;
  const tmRegex = /([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+Tm/;
  const hexTjRegex = /<([0-9a-fA-F]+)>\s*Tj/;
  const litTjRegex = /\(([^()\\]+)\)\s*Tj/;

  const layerPoints = {
    sanitary: [],
    sanitary_toilet: [],
    sanitary_urinal: [],
    sanitary_shower: [],
    sanitary_sink: [],
    furniture: [],
    parking: [],
    windows: [],
    doors: [],
    equipment: []
  };

  function mulMat(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }

  function applyMat(m, x, y) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  function pushPoint(cat, mat, x, y) {
    const [gx, gy] = applyMat(mat, x, y);
    if (Number.isFinite(gx) && Number.isFinite(gy)) {
      layerPoints[cat].push([gx, gy]);
    }
  }

  const tokens = [];
  const hasOcgMappings = Object.keys(ocTagToCategory).length > 0;
  const pdfTokRegex = /\/([A-Za-z0-9_]+)|(-?\d+(?:\.\d+)?)|([a-zA-Z*']+)/g;

  for (const k in objDict) {
    if (!objDict[k].body.includes('stream')) continue;
    const stream = readObjectStream(objDict[k]);
    if (!stream) continue;

    // Текстовые токены
    if (stream.includes('Tj') || stream.includes('TJ')) {
      let curFont = 'F1';
      let curX = 0;
      let curY = 0;
      const lines = stream.split(/\r?\n/);
      for (const line of lines) {
        const tfM = tfRegex.exec(line);
        if (tfM) curFont = tfM[1];

        const tmM = tmRegex.exec(line);
        if (tmM) {
          curX = parseFloat(tmM[5]) || 0;
          curY = parseFloat(tmM[6]) || 0;
        }

        const hexM = hexTjRegex.exec(line);
        if (hexM) {
          const hex = hexM[1];
          const cmap = fontCmaps[curFont] || {};
          let decoded = '';
          for (let i = 0; i + 4 <= hex.length; i += 4) {
            const cid = parseInt(hex.substring(i, i + 4), 16);
            decoded += cmap[cid] || '';
          }
          if (decoded.trim()) {
            tokens.push({ x: curX, y: curY, text: decoded.trim() });
          }
        } else {
          const litM = litTjRegex.exec(line);
          if (litM && litM[1].trim()) {
            tokens.push({ x: curX, y: curY, text: litM[1].trim() });
          }
        }
      }
    }

    // Векторные примитивы внутри релевантных OCG-слоев
    if (hasOcgMappings && stream.includes('/OC')) {
      const ctmStack = [[1, 0, 0, 1, 0, 0]];
      const ocStack = [];
      const bmcStack = [];
      const numBuf = [];
      let prevName = null;
      let prevPrevName = null;

      pdfTokRegex.lastIndex = 0;
      let tm;
      while ((tm = pdfTokRegex.exec(stream)) !== null) {
        if (tm[1]) {
          prevPrevName = prevName;
          prevName = tm[1];
          numBuf.length = 0;
        } else if (tm[2]) {
          numBuf.push(parseFloat(tm[2]));
          if (numBuf.length > 8) numBuf.shift();
        } else if (tm[3]) {
          const op = tm[3];
          if (op === 'q') {
            ctmStack.push([...ctmStack[ctmStack.length - 1]]);
          } else if (op === 'Q') {
            if (ctmStack.length > 1) ctmStack.pop();
          } else if (op === 'cm' && numBuf.length >= 6) {
            const mat = numBuf.slice(-6);
            // Пропускаем корневое масштабирование листа (напр. 0.12 0 0 0.12 0 0 cm),
            // чтобы координаты примитивов совпадали с неразделенной CAD-сеткой текста (Tm)
            const isRootDownscale =
              ctmStack.length === 1 &&
              Math.abs(mat[0]) < 0.5 &&
              Math.abs(mat[3]) < 0.5 &&
              mat[4] === 0 &&
              mat[5] === 0;
            if (!isRootDownscale) {
              ctmStack[ctmStack.length - 1] = mulMat(ctmStack[ctmStack.length - 1], mat);
            }
          } else if (op === 'BDC') {
            const isOc = prevPrevName === 'OC';
            bmcStack.push(isOc);
            if (isOc && prevName) {
              ocStack.push(ocTagToCategory[prevName] || null);
            }
            prevName = null;
            prevPrevName = null;
          } else if (op === 'BMC') {
            bmcStack.push(false);
            prevName = null;
            prevPrevName = null;
          } else if (op === 'EMC') {
            const wasOc = bmcStack.pop();
            if (wasOc && ocStack.length > 0) ocStack.pop();
          } else if ((op === 'm' || op === 'l') && numBuf.length >= 2) {
            const cat = ocStack[ocStack.length - 1];
            if (cat && layerPoints[cat]) {
              pushPoint(cat, ctmStack[ctmStack.length - 1], numBuf[numBuf.length - 2], numBuf[numBuf.length - 1]);
            }
          } else if (op === 'c' && numBuf.length >= 6) {
            // Кривая Безье (чаши унитазов, раковины, писсуары в AutoCAD/Revit)
            const cat = ocStack[ocStack.length - 1];
            if (cat && layerPoints[cat]) {
              const mat = ctmStack[ctmStack.length - 1];
              const pts6 = numBuf.slice(-6);
              pushPoint(cat, mat, pts6[0], pts6[1]);
              pushPoint(cat, mat, pts6[2], pts6[3]);
              pushPoint(cat, mat, pts6[4], pts6[5]);
            }
          } else if ((op === 'v' || op === 'y') && numBuf.length >= 4) {
            const cat = ocStack[ocStack.length - 1];
            if (cat && layerPoints[cat]) {
              const mat = ctmStack[ctmStack.length - 1];
              const pts4 = numBuf.slice(-4);
              pushPoint(cat, mat, pts4[0], pts4[1]);
              pushPoint(cat, mat, pts4[2], pts4[3]);
            }
          } else if (op === 're' && numBuf.length >= 4) {
            const cat = ocStack[ocStack.length - 1];
            if (cat && layerPoints[cat]) {
              const mat = ctmStack[ctmStack.length - 1];
              const [x, y, w, h] = numBuf.slice(-4);
              pushPoint(cat, mat, x, y);
              pushPoint(cat, mat, x + w, y);
              pushPoint(cat, mat, x, y + h);
              pushPoint(cat, mat, x + w, y + h);
            }
          }
          numBuf.length = 0;
        }
      }
    }
  }

  const clusteredLayers = {
    sanitary: clusterLayerPoints(layerPoints.sanitary, 120),
    sanitary_toilet: clusterLayerPoints(layerPoints.sanitary_toilet, 120),
    sanitary_urinal: clusterLayerPoints(layerPoints.sanitary_urinal, 100),
    sanitary_shower: clusterLayerPoints(layerPoints.sanitary_shower, 160),
    sanitary_sink: clusterLayerPoints(layerPoints.sanitary_sink, 110),
    furniture: clusterLayerPoints(layerPoints.furniture, 220),
    parking: clusterLayerPoints(layerPoints.parking, 350),
    windows: clusterLayerPoints(layerPoints.windows, 250),
    doors: clusterLayerPoints(layerPoints.doors, 180),
    equipment: clusterLayerPoints(layerPoints.equipment, 220)
  };

  // --- 1. Определение высоты и номера этажа из чертежа PDF ---
  let detectedFloor = null;
  let detectedElevation = null;
  let detectedHeight = 3.6;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/план/i.test(t.text)) {
      const nearby = tokens.filter(n => Math.abs(n.x - t.x) <= 250 && Math.abs(n.y - t.y) <= 1500);
      const combined = nearby.map(n => n.text).join(' ');
      const mPlan = combined.match(/План\s*(-?\d+)\s*этажа(?:\s*на\s*отметке\s*([+-]?\d+[,.]\d+))?/i);
      if (mPlan) {
        detectedFloor = mPlan[1];
        if (mPlan[2]) {
          detectedElevation = parseFloat(mPlan[2].replace(',', '.'));
        }
        break;
      }
    }
  }

  if (detectedElevation === null) {
    const otmTok = tokens.find(t => /отметке/i.test(t.text));
    if (otmTok) {
      const nearVal = tokens.find(t => Math.abs(t.x - otmTok.x) <= 300 && Math.abs(t.y - otmTok.y) <= 600 && /^[-+]?\d+[,.]\d{3}$/.test(t.text));
      if (nearVal) {
        detectedElevation = parseFloat(nearVal.text.replace(',', '.'));
      }
    }
  }

  if (detectedElevation !== null) {
    if (Math.abs(detectedElevation - (-18.6)) < 0.1) {
      detectedFloor = '-5';
      detectedHeight = 3.6;
    } else if (Math.abs(detectedElevation - (-15.0)) < 0.1) {
      detectedFloor = '-4';
      detectedHeight = 3.6;
    } else if (Math.abs(detectedElevation - (-11.4)) < 0.1) {
      detectedFloor = '-3';
      detectedHeight = 3.6;
    } else if (Math.abs(detectedElevation - (-8.1)) < 0.1) {
      detectedFloor = '-2';
      detectedHeight = 3.3;
    } else if (Math.abs(detectedElevation - (-4.8)) < 0.1) {
      detectedFloor = '-1';
      detectedHeight = 3.3;
    }
  }

  const totalSanitaryClusters =
    clusteredLayers.sanitary.length +
    clusteredLayers.sanitary_toilet.length +
    clusteredLayers.sanitary_urinal.length +
    clusteredLayers.sanitary_shower.length +
    clusteredLayers.sanitary_sink.length;

  const floorInfo = {
    floorCode: detectedFloor,
    name: detectedFloor
      ? `${Number(detectedFloor) < 0 ? 'Подземный' : 'Надземный'} ${detectedFloor} этаж${detectedElevation !== null ? ` (отм. ${detectedElevation.toFixed(3)} м)` : ''}`
      : 'План этажа (номер не распознан)',
    elevation: detectedElevation,
    height: detectedHeight,
    detectedLayers: Object.values(ocgNamesByObjId),
    layerStats: {
      sanitary: totalSanitaryClusters,
      sanitaryToilets: clusteredLayers.sanitary_toilet.length,
      sanitaryUrinals: clusteredLayers.sanitary_urinal.length,
      sanitaryShowers: clusteredLayers.sanitary_shower.length,
      sanitarySinks: clusteredLayers.sanitary_sink.length,
      furniture: clusteredLayers.furniture.length,
      parking: clusteredLayers.parking.length,
      windows: clusteredLayers.windows.length,
      doors: clusteredLayers.doors.length,
      equipment: clusteredLayers.equipment.length
    }
  };

  // --- 2. Извлечение помещений и координат ---
  const roomPattern = /^(-?[0-9]{1,2}\.[0-9]{2}[а-яА-Яa-zA-Z]?|-[0-9]{2}\.[A-Za-zА-Яа-я0-9]{2}\.[0-9]{1,3}|[0-9]{1,2}\.[A-Za-z0-9]+\.[0-9]{1,3})$/;
  const datePattern = /^\d{2}\.\d{2}\.\d{2,4}$/;
  const codePattern = /^\d+\.\d+\.\d+$/;
  const areaPattern = /^[0-9]{1,5}[,.][0-9]{2}$/;

  const allRoomTokens = tokens.filter(t => roomPattern.test(t.text) && !datePattern.test(t.text) && !codePattern.test(t.text));
  const roomNumberValues = new Set(allRoomTokens.map(t => t.text.replace(',', '.')));

  // На архитектурном плане номер другого помещения или оси может стоять рядом с комнатой
  // и выглядеть как число с двумя знаками после точки. Такой токен нельзя считать площадью:
  // иначе, например, ось 2.14 превращается в помещение площадью 2.14 м².
  const isAreaToken = (token) => isPdfExplicationArea(token.text, roomNumberValues);

  const planCoords = {};
  const expCandidates = [];

  for (const rt of allRoomTokens) {
    const hasNearbyArea = tokens.some(t =>
      t !== rt && isAreaToken(t) &&
      ((Math.abs(t.x - rt.x) <= 85 && Math.abs(t.y - rt.y) < 4200) ||
       (Math.abs(t.y - rt.y) <= 85 && Math.abs(t.x - rt.x) < 4200))
    );
    if (hasNearbyArea) {
      expCandidates.push(rt);
    } else if (!planCoords[rt.text]) {
      planCoords[rt.text] = { x: rt.x, y: rt.y };
    }
  }

  const rooms = [];
  const seen = {};

  for (const numTok of expCandidates) {
    if (seen[numTok.text]) continue;

    const colItems = tokens.filter(t => Math.abs(t.x - numTok.x) <= 85 && Math.abs(t.y - numTok.y) < 4200);
    let areaTok = colItems.find(t => t !== numTok && isAreaToken(t));
    let rowItems = colItems;

    if (!areaTok) {
      rowItems = tokens.filter(t => Math.abs(t.y - numTok.y) <= 85 && Math.abs(t.x - numTok.x) < 4200);
      areaTok = rowItems.find(t => t !== numTok && isAreaToken(t));
    }
    if (!areaTok) continue;

    const area = parseFloat(areaTok.text.replace(',', '.')) || 0;
    const nameParts = rowItems
      .filter(t =>
        t !== numTok && t !== areaTok && t.text.length > 2 &&
        !areaPattern.test(t.text) &&
        !/^(В[1-4]|Д|А|Б|Г|-)$/.test(t.text) &&
        !roomPattern.test(t.text) &&
        !/^[-+]?\d+([.,]\d+)?$/.test(t.text) &&
        !/^\d+:\d+$/.test(t.text) &&
        !/^\d{2}\.\d{2}\.\d{2}$/.test(t.text)
      )
      .sort((a, b) => (b.y - a.y) || (a.x - b.x))
      .map(t => t.text);

    if (nameParts.length === 0) continue;
    seen[numTok.text] = true;

    const catTok = rowItems.find(t => /^(В[1-4]|Д|А|Б|Г|-)$/.test(t.text));
    const fireCat = catTok ? catTok.text : '-';
    const pt = planCoords[numTok.text];
    const idx = rooms.length;

    rooms.push({
      roomId: `exp-${idx + 1}`,
      number: numTok.text,
      rawName: nameParts.join(' '),
      fireCategory: fireCat,
      area: +area.toFixed(2),
      areaSource: 'explication',
      height: floorInfo.height,
      cadX: pt ? pt.x : null,
      cadY: pt ? pt.y : null,
      hasPlanCoord: Boolean(pt),
      detectionSource: pt ? `Экспликация PDF + План (Кат. ${fireCat})` : `Экспликация PDF (Кат. ${fireCat})`
    });
  }

  // --- 3. Пространственная привязка OCG-кластеров и примечаний чертежа к помещениям ---
  const coordRooms = rooms.filter(r => r.hasPlanCoord && r.cadX !== null && r.cadY !== null);

  function calcSearchRadius(room) {
    const base = Math.max(480, Math.sqrt(Math.max(1, room.area)) * 210);
    const isLargeZone = room.area > 150 || /автостоянк|паркинг|рампа/i.test(room.rawName);
    return isLargeZone ? Math.min(8500, Math.max(base, 2500)) : Math.min(2400, base);
  }

  const roomGenericSanitaryClusters = {};
  const roomSubLayerSanitary = {};

  for (const r of rooms) {
    roomGenericSanitaryClusters[r.roomId] = [];
    roomSubLayerSanitary[r.roomId] = {
      sanitary_toilet: 0,
      sanitary_urinal: 0,
      sanitary_shower: 0,
      sanitary_sink: 0
    };
    r.planEvidence = {
      hasVectorLayers: hasOcgMappings,
      hasPlanCoord: r.hasPlanCoord,
      searchRadius: r.hasPlanCoord ? Math.round(calcSearchRadius(r)) : 0,
      sanitaryClusters: 0,
      sanitaryPointCount: 0,
      fixtureBreakdown: null,
      furnitureClusters: 0,
      parkingClusters: 0,
      windowCount: 0,
      doorCount: 0,
      equipmentClusters: 0,
      nearbyNotes: []
    };
  }

  // Привязываем объекты к ближайшему помещению в радиусе, чтобы смежные комнаты не дублировали приборы
  function assignUniqueClusters(clusters, onAssign) {
    for (const c of clusters) {
      let bestRoom = null;
      let bestDist2 = Infinity;
      for (const r of coordRooms) {
        const maxR = calcSearchRadius(r);
        const dx = c.cx - r.cadX;
        const dy = c.cy - r.cadY;
        const d2 = dx * dx + dy * dy;
        if (d2 <= maxR * maxR && d2 < bestDist2) {
          bestDist2 = d2;
          bestRoom = r;
        }
      }
      if (bestRoom) {
        onAssign(bestRoom, c);
      }
    }
  }

  if (coordRooms.length > 0) {
    assignUniqueClusters(clusteredLayers.sanitary, (r, c) => {
      r.planEvidence.sanitaryClusters += 1;
      r.planEvidence.sanitaryPointCount += c.count;
      roomGenericSanitaryClusters[r.roomId].push(c);
    });

    for (const subKey of ['sanitary_toilet', 'sanitary_urinal', 'sanitary_shower', 'sanitary_sink']) {
      assignUniqueClusters(clusteredLayers[subKey], (r, c) => {
        r.planEvidence.sanitaryClusters += 1;
        r.planEvidence.sanitaryPointCount += c.count;
        roomSubLayerSanitary[r.roomId][subKey] += 1;
      });
    }

    assignUniqueClusters(clusteredLayers.furniture, (r) => {
      r.planEvidence.furnitureClusters += 1;
    });
    assignUniqueClusters(clusteredLayers.parking, (r) => {
      r.planEvidence.parkingClusters += 1;
    });
    assignUniqueClusters(clusteredLayers.equipment, (r) => {
      r.planEvidence.equipmentClusters += 1;
    });

    // Окна, двери, текстовые примечания (включая короткие марки санприборов У/П/Р/Ум/Дш)
    for (const r of coordRooms) {
      const maxR = calcSearchRadius(r);
      const r2 = maxR * maxR;
      r.planEvidence.windowCount = clusteredLayers.windows.filter(
        c => (c.cx - r.cadX) ** 2 + (c.cy - r.cadY) ** 2 <= r2
      ).length;
      r.planEvidence.doorCount = clusteredLayers.doors.filter(
        c => (c.cx - r.cadX) ** 2 + (c.cy - r.cadY) ** 2 <= r2
      ).length;

      const fixtureMarkRe = /^(?:У|П|Р|Ун|УН|Пис|ПИС|Ум|УМ|Дш|ДШ|WC|UR|SH)$/i;
      const notes = tokens
        .filter(t => {
          if (roomPattern.test(t.text) || areaPattern.test(t.text) || /^(В[1-4]|Д|А|Б|Г|-)$/.test(t.text)) {
            return false;
          }
          if (!fixtureMarkRe.test(t.text) && (t.text.length < 2 || /^\d+$/.test(t.text))) return false;
          const dx = t.x - r.cadX;
          const dy = t.y - r.cadY;
          return dx * dx + dy * dy <= r2;
        })
        .map(t => t.text);

      // Для повторяющихся коротких марок приборов (напр. 3 отметки "У") сохраняем их кратность
      const repeatedFixtureMarks = notes.filter(n => fixtureMarkRe.test(n));
      const uniqueGeneralNotes = [...new Set(notes.filter(n => !fixtureMarkRe.test(n)))].slice(0, 10);
      r.planEvidence.nearbyNotes = [...uniqueGeneralNotes, ...repeatedFixtureMarks.slice(0, 16)];

      // Точная классификация сантехнических приборов помещения по подслоям / маркам / геометрии
      const breakdown = classifySanitaryFixtures({
        genericClusters: roomGenericSanitaryClusters[r.roomId],
        subLayerCounts: roomSubLayerSanitary[r.roomId],
        nearbyNotes: r.planEvidence.nearbyNotes,
        roomName: r.rawName
      });
      if (breakdown) {
        r.planEvidence.fixtureBreakdown = breakdown;
      }
    }

    // Расчет нормализованных координат для 2D-карты (если есть план-координаты)
    const minX = Math.min(...coordRooms.map(r => r.cadX));
    const maxX = Math.max(...coordRooms.map(r => r.cadX));
    const minY = Math.min(...coordRooms.map(r => r.cadY));
    const maxY = Math.max(...coordRooms.map(r => r.cadY));
    const spanX = Math.max(100, maxX - minX);
    const spanY = Math.max(100, maxY - minY);

    for (const r of coordRooms) {
      r.boxX = +Math.min(91, Math.max(3, ((r.cadX - minX) / spanX) * 86 + 3)).toFixed(1);
      r.boxY = +Math.min(90, Math.max(4, (1 - (r.cadY - minY) / spanY) * 82 + 4)).toFixed(1);
    }
  }

  rooms.sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
  rooms.floorInfo = floorInfo;
  return rooms;
}
