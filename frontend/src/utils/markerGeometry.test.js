import test from 'node:test';
import assert from 'node:assert/strict';
import { getExplicationTableRegions, isInsideExplicationTable } from './markerGeometry.js';

test('Маркеры из экспликации исключаются, а такие же номера на чертеже сохраняются', () => {
  const viewport = { width: 1000, height: 1000 };
  const items = [
    { text: 'Экспликация помещений -4 этажа', x: 35, y: 780, height: 20 },
    { text: 'Экспликация помещений -4 этажа', x: 145, y: 780, height: 20 },
    { text: 'Экспликация помещений -4 этажа', x: 255, y: 780, height: 20 }
  ];
  const regions = getExplicationTableRegions(items, viewport);

  assert.equal(regions.length, 3);
  assert.equal(isInsideExplicationTable({ x: 140, y: 819, width: 24 }, regions), true);
  assert.equal(isInsideExplicationTable({ x: 250, y: 875, width: 34 }, regions), true);
  assert.equal(isInsideExplicationTable({ x: 360, y: 948, width: 16 }, regions), true);
  assert.equal(isInsideExplicationTable({ x: 260, y: 471, width: 20 }, regions), false);
  assert.equal(isInsideExplicationTable({ x: 712, y: 489, width: 24 }, regions), false);
});

test('Без заголовка экспликации координаты не отбрасываются', () => {
  const regions = getExplicationTableRegions([{ text: 'План этажа', x: 20, y: 20 }], { width: 1000, height: 800 });
  assert.deepEqual(regions, []);
  assert.equal(isInsideExplicationTable({ x: 20, y: 700, width: 20 }, regions), false);
});
