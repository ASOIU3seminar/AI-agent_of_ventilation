import { inflate } from 'pako';

// Нативный парсер PDF с извлечением CAD-координат, OCG-слоев (санприборы, мебель, парковка, окна, оборудование),
// таблицы экспликации и высотных отметок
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

  function classifyOcgLayer(layerName) {
    if (!layerName) return null;
    if (/сантех/i.test(layerName)) return 'sanitary';
    if (/мебел|шкаф/i.test(layerName)) return 'furniture';
    if (/парков/i.test(layerName)) return 'parking';
    if (/окн|витраж/i.test(layerName)) return 'windows';
    if (/двер/i.test(layerName)) return 'doors';
    if (/электр|оборуд/i.test(layerName)) return 'equipment';
    return null;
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

  // --- 0.2 Сканирование потоков: текст + векторные примитивы по OCG-слоям ---
  const tfRegex = /\/(F\d+)\s+[0-9\.]+\s+Tf/;
  const tmRegex = /([0-9\.\-]+)\s+([0-9\.\-]+)\s+([0-9\.\-]+)\s+([0-9\.\-]+)\s+([0-9\.\-]+)\s+([0-9\.\-]+)\s+Tm/;
  const hexTjRegex = /<([0-9a-fA-F]+)>\s*Tj/;
  const litTjRegex = /\(([^\(\)\\]+)\)\s*Tj/;

  const layerPoints = {
    sanitary: [],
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
              const [gx, gy] = applyMat(ctmStack[ctmStack.length - 1], numBuf[numBuf.length - 2], numBuf[numBuf.length - 1]);
              if (Number.isFinite(gx) && Number.isFinite(gy)) {
                layerPoints[cat].push([gx, gy]);
              }
            }
          } else if (op === 're' && numBuf.length >= 4) {
            const cat = ocStack[ocStack.length - 1];
            if (cat && layerPoints[cat]) {
              const [x, y, w, h] = numBuf.slice(-4);
              const [gx, gy] = applyMat(ctmStack[ctmStack.length - 1], x + w * 0.5, y + h * 0.5);
              if (Number.isFinite(gx) && Number.isFinite(gy)) {
                layerPoints[cat].push([gx, gy]);
              }
            }
          }
          numBuf.length = 0;
        }
      }
    }
  }

  // Кластеризация точек слоя в отдельные объекты (прибор, стол, машиноместо, окно, дверь, шкаф)
  function clusterLayerPoints(pts, radius) {
    if (!pts || pts.length === 0) return [];
    const r2 = radius * radius;
    const clusters = [];
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i][0];
      const py = pts[i][1];
      let matched = null;
      for (let j = clusters.length - 1; j >= 0; j--) {
        const c = clusters[j];
        const dx = c.cx - px;
        const dy = c.cy - py;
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
      } else {
        clusters.push({ cx: px, cy: py, count: 1 });
      }
    }
    return clusters;
  }

  const clusteredLayers = {
    sanitary: clusterLayerPoints(layerPoints.sanitary, 120),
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

  const floorInfo = {
    floorCode: detectedFloor || '-5',
    name: detectedFloor ? `Подземный ${detectedFloor} этаж (отм. ${detectedElevation ?? '-18.600'} м)` : 'Подземный этаж',
    elevation: detectedElevation ?? -18.600,
    height: detectedHeight,
    detectedLayers: Object.values(ocgNamesByObjId),
    layerStats: {
      sanitary: clusteredLayers.sanitary.length,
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
  const areaPattern = /^[0-9]{1,5}[,\.][0-9]{2}$/;

  const allRoomTokens = tokens.filter(t => roomPattern.test(t.text) && !datePattern.test(t.text) && !codePattern.test(t.text));

  const planCoords = {};
  const expCandidates = [];

  for (const rt of allRoomTokens) {
    const hasNearbyArea = tokens.some(t =>
      t !== rt && areaPattern.test(t.text) &&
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
    let areaTok = colItems.find(t => t !== numTok && areaPattern.test(t.text));
    let rowItems = colItems;

    if (!areaTok) {
      rowItems = tokens.filter(t => Math.abs(t.y - numTok.y) <= 85 && Math.abs(t.x - numTok.x) < 4200);
      areaTok = rowItems.find(t => t !== numTok && areaPattern.test(t.text));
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

  const roomById = {};
  for (const r of rooms) {
    roomById[r.roomId] = r;
    r.planEvidence = {
      hasVectorLayers: hasOcgMappings,
      hasPlanCoord: r.hasPlanCoord,
      searchRadius: r.hasPlanCoord ? Math.round(calcSearchRadius(r)) : 0,
      sanitaryClusters: 0,
      sanitaryPointCount: 0,
      furnitureClusters: 0,
      parkingClusters: 0,
      windowCount: 0,
      doorCount: 0,
      equipmentClusters: 0,
      nearbyNotes: []
    };
  }

  // Привязываем сантехнику, мебель, паркинг и оборудование к ближайшему помещению в радиусе,
  // чтобы соседние помещения (например, смежные с/у) не дублировали одни и те же приборы
  function assignUniqueClusters(clusters, fieldCount, fieldPts) {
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
        bestRoom.planEvidence[fieldCount] += 1;
        if (fieldPts) bestRoom.planEvidence[fieldPts] += c.count;
      }
    }
  }

  if (coordRooms.length > 0) {
    assignUniqueClusters(clusteredLayers.sanitary, 'sanitaryClusters', 'sanitaryPointCount');
    assignUniqueClusters(clusteredLayers.furniture, 'furnitureClusters', null);
    assignUniqueClusters(clusteredLayers.parking, 'parkingClusters', null);
    assignUniqueClusters(clusteredLayers.equipment, 'equipmentClusters', null);

    // Окна и двери считаем в пределах радиуса каждого помещения
    for (const r of coordRooms) {
      const maxR = calcSearchRadius(r);
      const r2 = maxR * maxR;
      r.planEvidence.windowCount = clusteredLayers.windows.filter(
        c => (c.cx - r.cadX) ** 2 + (c.cy - r.cadY) ** 2 <= r2
      ).length;
      r.planEvidence.doorCount = clusteredLayers.doors.filter(
        c => (c.cx - r.cadX) ** 2 + (c.cy - r.cadY) ** 2 <= r2
      ).length;

      // Текстовые примечания рядом с маркой помещения на плане
      const notes = tokens
        .filter(t => {
          if (roomPattern.test(t.text) || areaPattern.test(t.text) || /^(В[1-4]|Д|А|Б|Г|-)$/.test(t.text)) {
            return false;
          }
          if (t.text.length < 2 || /^\d+$/.test(t.text)) return false;
          const dx = t.x - r.cadX;
          const dy = t.y - r.cadY;
          return dx * dx + dy * dy <= r2;
        })
        .map(t => t.text);

      r.planEvidence.nearbyNotes = [...new Set(notes)].slice(0, 10);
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
