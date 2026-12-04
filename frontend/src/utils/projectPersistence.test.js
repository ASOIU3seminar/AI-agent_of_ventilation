import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPdfFloor,
  createEmptyFloor,
  createProject,
  selectProjectRoom,
  updateFloorRooms
} from './projectModel.js';
import {
  arrayBufferToBase64,
  base64ToUint8Array,
  deleteProject,
  getLastProject,
  getProject,
  listProjects,
  saveProject
} from './projectStore.js';

test('Этажи хранят независимые помещения, выбранную зону и PDF-план', () => {
  const first = createEmptyFloor({
    id: 'floor-1',
    code: '1',
    rooms: [{ roomId: 'office', rawName: 'Офис', area: 40 }],
    selectedRoomId: 'office',
    plan: { fileName: 'first.pdf', pdfBase64: 'Zmlyc3Q=' }
  });
  const second = createEmptyFloor({
    id: 'floor-2',
    code: '2',
    rooms: [{ roomId: 'wc', rawName: 'Санузел', area: 5 }],
    selectedRoomId: 'wc',
    plan: { fileName: 'second.pdf', pdfBase64: 'c2Vjb25k' }
  });
  const original = createProject({ id: 'independent', floors: [first, second], activeFloorId: first.id });

  const edited = updateFloorRooms(original, first.id, rooms => rooms.map(room => ({ ...room, area: 55 })));
  const selected = selectProjectRoom(edited, second.id, null);

  assert.equal(original.floors[0].rooms[0].area, 40, 'Исходное состояние не мутируется');
  assert.equal(selected.floors[0].rooms[0].area, 55);
  assert.equal(selected.floors[0].selectedRoomId, 'office');
  assert.equal(selected.floors[0].plan.fileName, 'first.pdf');
  assert.equal(selected.floors[1].rooms[0].area, 5);
  assert.equal(selected.floors[1].selectedRoomId, null);
  assert.equal(selected.floors[1].plan.fileName, 'second.pdf');
});

test('PDF без распознанного этажа не получает вымышленную отметку -5 или -18.600', () => {
  const empty = createEmptyFloor({ id: 'empty', rooms: [], plan: null });
  const project = createProject({ id: 'unknown-floor', floors: [empty], activeFloorId: empty.id });
  const result = addPdfFloor(project, {
    floorInfo: { floorCode: null, elevation: null, height: 3.6 },
    fileName: 'Архитектура без марки.pdf',
    pdfBase64: 'cGRm',
    rooms: [{ roomId: 'room-1', rawName: 'Щитовая', area: 12 }]
  });

  assert.equal(result.project.floors.length, 1);
  assert.equal(result.floor.code, '1');
  assert.equal(result.floor.elevationBottom, 0);
  assert.equal(result.floor.name, 'Архитектура без марки');
  assert.equal(result.floor.selectedRoomId, 'room-1');
  assert.equal(result.floor.plan.fileName, 'Архитектура без марки.pdf');
});

test('Повторная загрузка известного этажа обновляет именно его, не создавая дубль', () => {
  const floor = createEmptyFloor({ id: 'basement', code: '-2', rooms: [], plan: null });
  const project = createProject({ id: 'known-floor', floors: [floor], activeFloorId: floor.id });
  const result = addPdfFloor(project, {
    floorInfo: { floorCode: '-2', elevation: -7.2, height: 3.3, name: '2-й подземный этаж' },
    fileName: 'minus-two.pdf',
    pdfBase64: 'cGRm',
    rooms: [{ roomId: 'parking', rawName: 'Автостоянка', parkingSpaces: 40 }]
  });

  assert.equal(result.project.floors.length, 1);
  assert.equal(result.floor.id, 'basement');
  assert.equal(result.floor.elevationBottom, -7.2);
  assert.equal(result.floor.elevationTop, -3.9);
  assert.equal(result.floor.rooms[0].parkingSpaces, 40);
});

test('PDF без марки этажа обновляется по имени файла без дублирования', () => {
  const floor = createEmptyFloor({
    id: 'known-file',
    code: '1',
    name: 'Архитектурный план',
    rooms: [{ roomId: 'old', rawName: 'Офис', area: 20 }],
    plan: { fileName: 'Архитектурный план.pdf', pdfBase64: 'b2xk' }
  });
  const project = createProject({ id: 'known-file-project', floors: [floor], activeFloorId: floor.id });
  const result = addPdfFloor(project, {
    floorInfo: { floorCode: null, elevation: null, height: 3.6 },
    fileName: 'Архитектурный план.pdf',
    pdfBase64: 'bmV3',
    rooms: [{ roomId: 'new', rawName: 'Санузел', area: 6 }]
  });

  assert.equal(result.project.floors.length, 1);
  assert.equal(result.floor.id, 'known-file');
  assert.equal(result.floor.rooms[0].roomId, 'new');
  assert.equal(result.floor.plan.pdfBase64, 'bmV3');
});

test('PDF-байты сохраняются через base64 без потери двоичных данных', () => {
  const source = Uint8Array.from([0, 1, 2, 127, 128, 254, 255, 37, 80, 68, 70]);
  const encoded = arrayBufferToBase64(source);
  assert.deepEqual(base64ToUint8Array(encoded), source);
  assert.deepEqual(base64ToUint8Array(arrayBufferToBase64(source.buffer)), source);
});

test('Локальное хранилище сохраняет, перечисляет, восстанавливает и удаляет проекты', async () => {
  const first = createProject({
    id: 'store-first',
    name: 'Первый проект',
    updatedAt: '2026-12-04T10:00:00.000Z'
  });
  first.floors[0].rooms = [{ roomId: 'saved-room', rawName: 'Офис', area: 42, areaSource: 'manual' }];
  first.floors[0].selectedRoomId = 'saved-room';
  first.floors[0].plan = { fileName: 'saved.pdf', pdfBase64: 'c2F2ZWQ=' };

  const second = createProject({
    id: 'store-second',
    name: 'Второй проект',
    updatedAt: '2026-12-04T11:00:00.000Z'
  });

  await saveProject(first);
  await saveProject(second);

  const summaries = await listProjects();
  assert.equal(summaries.find(item => item.id === first.id).roomsCount, 1);
  assert.equal(summaries.find(item => item.id === first.id).filesCount, 1);
  assert.equal((await getLastProject()).id, second.id);

  const restored = await getProject(first.id);
  assert.equal(restored.floors[0].rooms[0].area, 42);
  assert.equal(restored.floors[0].rooms[0].areaSource, 'manual');
  assert.equal(restored.floors[0].selectedRoomId, 'saved-room');
  assert.equal(restored.floors[0].plan.pdfBase64, 'c2F2ZWQ=');

  await deleteProject(second.id);
  assert.equal(await getProject(second.id), null);
  assert.equal((await getLastProject()).id, first.id);
  await deleteProject(first.id);
  assert.equal(await getProject(first.id), null);
});
