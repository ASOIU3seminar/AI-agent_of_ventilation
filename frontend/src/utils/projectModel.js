export function createEmptyFloor(overrides = {}) {
  const id = overrides.id || `floor-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    id,
    code: '1',
    name: '1-й этаж',
    elevationBottom: 0,
    elevationTop: 3.6,
    height: 3.6,
    rooms: [],
    selectedRoomId: null,
    plan: null,
    ...overrides,
    id
  };
}

export function createProject(overrides = {}) {
  const firstFloor = createEmptyFloor();
  const now = new Date().toISOString();
  return {
    id: overrides.id || `project-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: 'Новый проект',
    createdAt: now,
    updatedAt: now,
    floors: [firstFloor],
    activeFloorId: firstFloor.id,
    ...overrides
  };
}

export function normalizeProject(project) {
  const base = createProject({ id: project?.id, name: project?.name });
  const floors = (Array.isArray(project?.floors) && project.floors.length > 0
    ? project.floors
    : base.floors
  ).map((floor, index) => createEmptyFloor({
    ...floor,
    id: floor.id || `restored-floor-${index + 1}`,
    rooms: Array.isArray(floor.rooms) ? floor.rooms : [],
    selectedRoomId: floor.selectedRoomId || null,
    plan: floor.plan || null
  }));
  const activeFloorId = floors.some(f => f.id === project?.activeFloorId)
    ? project.activeFloorId
    : floors[0].id;
  return {
    ...base,
    ...project,
    floors,
    activeFloorId,
    updatedAt: project?.updatedAt || base.updatedAt
  };
}

export function hasProjectContent(project) {
  return Boolean(project?.floors?.some(f => f.plan || f.rooms?.length > 0));
}

export function updateFloorRooms(project, floorId, roomsOrUpdater, selectedRoomId) {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    floors: project.floors.map(floor => {
      if (floor.id !== floorId) return floor;
      const rooms = typeof roomsOrUpdater === 'function'
        ? roomsOrUpdater(floor.rooms || [])
        : roomsOrUpdater;
      return {
        ...floor,
        rooms: Array.isArray(rooms) ? rooms : [],
        selectedRoomId: selectedRoomId !== undefined ? selectedRoomId : floor.selectedRoomId
      };
    })
  };
}

export function selectProjectRoom(project, floorId, roomId) {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    floors: project.floors.map(floor => floor.id === floorId
      ? { ...floor, selectedRoomId: roomId }
      : floor)
  };
}

export function addPdfFloor(project, { floorInfo, fileName, pdfBase64, rooms }) {
  const now = new Date().toISOString();
  let floors = project.floors.map(f => ({ ...f, rooms: [...(f.rooms || [])] }));
  let target = null;

  if (floorInfo?.floorCode) {
    target = floors.find(f => String(f.code) === String(floorInfo.floorCode)) || null;
    if (!target && Number.isFinite(floorInfo.elevation)) {
      target = floors.find(f => Math.abs(Number(f.elevationBottom) - floorInfo.elevation) < 0.2) || null;
    }
  }

  if (!target && fileName) {
    const normalizedFileName = String(fileName).trim().toLowerCase();
    target = floors.find(f => String(f.plan?.fileName || '').trim().toLowerCase() === normalizedFileName) || null;
  }

  if (!target) {
    const emptyActive = floors.find(f => f.id === project.activeFloorId && !f.plan && (f.rooms || []).length === 0);
    target = emptyActive || null;
  }

  const fallbackHeight = Number(floorInfo?.height) || 3.6;
  const fallbackElevation = Number.isFinite(floorInfo?.elevation) ? floorInfo.elevation : 0;
  const plan = { fileName, pdfBase64, pageNumber: 1, markersVersion: 3 };

  if (target) {
    target = {
      ...target,
      code: floorInfo?.floorCode || target.code,
      name: floorInfo?.floorCode ? floorInfo.name : (target.plan ? target.name : fileName.replace(/\.pdf$/i, '')),
      elevationBottom: Number.isFinite(floorInfo?.elevation) ? floorInfo.elevation : target.elevationBottom,
      elevationTop: Number.isFinite(floorInfo?.elevation)
        ? +(floorInfo.elevation + fallbackHeight).toFixed(3)
        : target.elevationTop,
      height: fallbackHeight,
      rooms,
      selectedRoomId: rooms[0]?.roomId || null,
      plan
    };
    floors = floors.map(f => f.id === target.id ? target : f);
  } else {
    const id = `floor-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const code = floorInfo?.floorCode || String(floors.length + 1);
    target = createEmptyFloor({
      id,
      code,
      name: floorInfo?.floorCode ? floorInfo.name : fileName.replace(/\.pdf$/i, ''),
      elevationBottom: fallbackElevation,
      elevationTop: +(fallbackElevation + fallbackHeight).toFixed(3),
      height: fallbackHeight,
      rooms,
      selectedRoomId: rooms[0]?.roomId || null,
      plan
    });
    floors.push(target);
  }

  return {
    project: {
      ...project,
      name: hasProjectContent(project) ? project.name : fileName.replace(/\.pdf$/i, ''),
      floors,
      activeFloorId: target.id,
      updatedAt: now
    },
    floor: target
  };
}

export function getProjectSummary(project) {
  const floors = project.floors || [];
  return {
    id: project.id,
    name: project.name || 'Проект без названия',
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    activeFloorId: project.activeFloorId,
    floorsCount: floors.filter(f => f.plan || f.rooms?.length).length,
    filesCount: floors.filter(f => f.plan?.pdfBase64).length,
    roomsCount: floors.reduce((sum, f) => sum + (f.rooms?.length || 0), 0)
  };
}
