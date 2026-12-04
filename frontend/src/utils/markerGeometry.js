// На архитектурных листах экспликация часто повторяет номера помещений.
// Заголовки таблицы задают прямоугольные области, которые нельзя использовать
// как источник координат маркеров на самом чертеже.
export function getExplicationTableRegions(items, viewport) {
  const headers = items
    .filter(item => /^Экспликация\s+помещ/i.test(item.text || item.str || ''))
    .map(item => ({
      x: item.x,
      y: item.y,
      height: Math.max(0, Number(item.height) || 0)
    }))
    .sort((a, b) => a.x - b.x);

  return headers.map((header, index) => {
    const nextHeader = headers[index + 1];
    return {
      left: Math.max(0, header.x - viewport.width * 0.012),
      right: Math.min(
        viewport.width,
        nextHeader ? nextHeader.x - viewport.width * 0.004 : header.x + viewport.width * 0.12
      ),
      top: Math.max(0, header.y - header.height * 1.5),
      bottom: viewport.height
    };
  });
}

export function isInsideExplicationTable(item, regions) {
  const centerX = item.x + (Number(item.width) || 0) / 2;
  return regions.some(region => (
    centerX >= region.left
    && centerX <= region.right
    && item.y >= region.top
    && item.y <= region.bottom
  ));
}
