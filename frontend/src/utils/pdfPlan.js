import * as pdfjsLib from 'pdfjs-dist';
import { base64ToUint8Array } from './projectStore.js';
import { getExplicationTableRegions, isInsideExplicationTable } from './markerGeometry.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function openPdf(data) {
  return pdfjsLib.getDocument({ data }).promise;
}

function normalizeRoomNumber(value) {
  return String(value || '').replace(/\s+/g, '').toUpperCase();
}

export async function extractRoomMarkersFromPdfBuffer(arrayBuffer, rooms, pageNumber = 1) {
  if (!rooms?.length) return rooms || [];
  const document = await openPdf(new Uint8Array(arrayBuffer.slice(0)));
  try {
    const page = await document.getPage(Math.min(pageNumber, document.numPages));
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items
      .filter(item => typeof item.str === 'string' && item.str.trim())
      .map(item => {
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        return {
          text: item.str.trim(),
          normalized: normalizeRoomNumber(item.str),
          x,
          y,
          width: Math.max(4, Math.abs(item.width || 0)),
          height: Math.max(4, Math.abs(item.height || 0))
        };
      });

    const explicationRegions = getExplicationTableRegions(items, viewport);
    const candidatesByRoom = rooms.map(room => ({
      room,
      candidates: items.filter(item => (
        item.normalized === normalizeRoomNumber(room.number)
        && !isInsideExplicationTable(item, explicationRegions)
      ))
    }));

    // В экспликации номера обычно образуют ровную колонку. Если для номера есть
    // альтернативная текстовая марка, не используем такую колонку как марку плана.
    const columnFrequency = new Map();
    for (const { candidates } of candidatesByRoom) {
      const uniqueBuckets = new Set(candidates.map(c => Math.round(c.x / 8)));
      for (const bucket of uniqueBuckets) {
        columnFrequency.set(bucket, (columnFrequency.get(bucket) || 0) + 1);
      }
    }
    const columnThreshold = Math.max(3, Math.ceil(rooms.length * 0.22));

    const markers = new Map();
    for (const { room, candidates } of candidatesByRoom) {
      if (!candidates.length) continue;
      const nonColumn = candidates.filter(c => columnFrequency.get(Math.round(c.x / 8)) < columnThreshold);
      const pool = nonColumn.length ? nonColumn : candidates;
      const marker = pool.reduce((best, current) => {
        if (!best) return current;
        // При равных признаках выбираем более крупную марку, затем левую на листе.
        if (current.height > best.height * 1.2) return current;
        if (best.height > current.height * 1.2) return best;
        return current.x < best.x ? current : best;
      }, null);
      markers.set(room.roomId, {
        planX: +Math.min(99, Math.max(1, marker.x / viewport.width * 100)).toFixed(3),
        planY: +Math.min(99, Math.max(1, marker.y / viewport.height * 100)).toFixed(3),
        markerWidth: +(marker.width / viewport.width * 100).toFixed(3),
        markerHeight: +(marker.height / viewport.height * 100).toFixed(3)
      });
    }

    return rooms.map(room => {
      const marker = markers.get(room.roomId);
      if (marker) return { ...room, ...marker };
      const { planX, planY, markerWidth, markerHeight, ...withoutMarker } = room;
      return withoutMarker;
    });
  } finally {
    await document.destroy();
  }
}

export async function renderPdfPage({ canvas, pdfBase64, pageNumber = 1, maxWidth = 1800, signal }) {
  const abortError = () => new DOMException('Отображение PDF отменено', 'AbortError');
  if (signal?.aborted) throw abortError();

  const pdfDocument = await openPdf(base64ToUint8Array(pdfBase64));
  let renderTask = null;
  const cancelRender = () => renderTask?.cancel();
  signal?.addEventListener('abort', cancelRender, { once: true });

  try {
    if (signal?.aborted) throw abortError();
    const page = await pdfDocument.getPage(Math.min(pageNumber, pdfDocument.numPages));
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(2, Math.max(1, maxWidth / baseViewport.width));
    const viewport = page.getViewport({ scale });

    // У каждого вызова собственный canvas: StrictMode и быстрое переключение этажей
    // не смогут одновременно использовать видимую поверхность для двух render().
    const renderCanvas = globalThis.document.createElement('canvas');
    renderCanvas.width = Math.floor(viewport.width);
    renderCanvas.height = Math.floor(viewport.height);
    const renderContext = renderCanvas.getContext('2d', { alpha: false });
    renderTask = page.render({ canvasContext: renderContext, viewport });
    await renderTask.promise;

    if (signal?.aborted) throw abortError();
    canvas.width = renderCanvas.width;
    canvas.height = renderCanvas.height;
    canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
    const targetContext = canvas.getContext('2d', { alpha: false });
    targetContext.drawImage(renderCanvas, 0, 0);

    return {
      width: viewport.width,
      height: viewport.height,
      aspectRatio: viewport.height / viewport.width,
      pagesCount: pdfDocument.numPages,
      pageNumber: page.pageNumber
    };
  } finally {
    signal?.removeEventListener('abort', cancelRender);
    await pdfDocument.destroy();
  }
}
