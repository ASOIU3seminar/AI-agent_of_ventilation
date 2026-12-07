import React, { useState, useMemo, useEffect, useCallback } from 'react';
import axios from 'axios';

import { Sidebar } from './components/layout/Sidebar.jsx';
import { Header } from './components/layout/Header.jsx';
import { KpiCards } from './components/kpi/KpiCards.jsx';
import { AlertBanner } from './components/common/AlertBanner.jsx';
import { OfflineIndicator } from './components/common/OfflineIndicator.jsx';
import { MapPage } from './pages/MapPage.jsx';
import { FloorsPage } from './pages/FloorsPage.jsx';
import { ExplicationPage } from './pages/ExplicationPage.jsx';
import { EstimatePage } from './pages/EstimatePage.jsx';
import { HistoryAndNormsPage } from './pages/HistoryAndNormsPage.jsx';

import { calcNetHeight } from './utils/elevations.js';
import { evaluateRoomNorms, auditFloorVentilation } from './utils/normsEngine.js';
import { buildHvacEstimate } from './utils/estimateCalc.js';
import { extractExplicationFromPdfBuffer } from './utils/pdfParser.js';
import { extractRoomMarkersFromPdfBuffer } from './utils/pdfPlan.js';
import { exportHovsToExcel } from './utils/exportExcel.js';
import { generateDemoRoomsForFloor } from './constants/mockData.js';
import {
  loadLlmConfig,
  saveLlmConfig,
  checkLocalLlmConnection,
  analyzeRoomsWithLocalLlm,
  applyPlanEvidenceFallback,
  pickPreferredModel
} from './utils/localLlmClient.js';
import {
  loadCustomNormatives,
  saveCustomNormative,
  deleteCustomNormative
} from './utils/historyStore.js';
import {
  arrayBufferToBase64,
  base64ToUint8Array,
  listProjects,
  getLastProject,
  getProject,
  saveProject,
  deleteProject
} from './utils/projectStore.js';
import {
  createEmptyFloor,
  createProject,
  addPdfFloor,
  updateFloorRooms,
  selectProjectRoom,
  hasProjectContent
} from './utils/projectModel.js';

const API_BASE = import.meta.env.VITE_API_BASE || '/api/hvac';

export function App() {
  const [project, setProject] = useState(() => createProject());
  const [projects, setProjects] = useState([]);
  const [storageReady, setStorageReady] = useState(false);
  const [projectSaveState, setProjectSaveState] = useState('idle');
  const [activeTab, setActiveTab] = useState('map');
  const [historySubSection, setHistorySubSection] = useState('history');
  const [highlightedNormCode, setHighlightedNormCode] = useState('');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [customNormatives, setCustomNormatives] = useState(() => loadCustomNormatives());
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [llmConfig, setLlmConfig] = useState(() => loadLlmConfig());
  const [llmStatus, setLlmStatus] = useState({
    connected: false,
    models: [],
    activeEndpoint: '',
    checking: false,
    analyzing: false,
    progress: '',
    error: ''
  });

  const floors = project.floors;
  const activeFloorId = project.activeFloorId;
  const activeFloor = floors.find(f => f.id === activeFloorId) || floors[0];
  const rawRooms = activeFloor?.rooms || [];
  const selectedId = activeFloor?.selectedRoomId || null;
  const cadFile = activeFloor?.plan ? { name: activeFloor.plan.fileName } : null;
  const currentNetHeight = calcNetHeight(activeFloor);

  const setActiveFloorId = useCallback((floorId) => {
    setProject(prev => ({ ...prev, activeFloorId: floorId }));
  }, []);

  const setSelectedId = useCallback((roomId) => {
    setProject(prev => selectProjectRoom(prev, prev.activeFloorId, roomId));
  }, []);

  const updateActiveRooms = useCallback((roomsOrUpdater, selectedRoomId) => {
    setProject(prev => updateFloorRooms(prev, prev.activeFloorId, roomsOrUpdater, selectedRoomId));
  }, []);

  const refreshProjects = useCallback(async () => {
    setProjects(await listProjects());
  }, []);

  useEffect(() => {
    let active = true;
    getLastProject().then(saved => {
      if (active && saved) setProject(saved);
    }).catch(() => {}).finally(async () => {
      if (!active) return;
      await refreshProjects();
      if (active) setStorageReady(true);
    });
    return () => { active = false; };
  }, [refreshProjects]);

  useEffect(() => {
    const floor = activeFloor;
    if (!storageReady || !floor?.plan?.pdfBase64 || floor.plan.markersVersion === 3 || !floor.rooms?.length) return undefined;
    let cancelled = false;
    extractRoomMarkersFromPdfBuffer(base64ToUint8Array(floor.plan.pdfBase64).buffer, floor.rooms, floor.plan.pageNumber || 1)
      .then(markedRooms => {
        if (cancelled) return;
        setProject(prev => ({
          ...prev,
          floors: prev.floors.map(item => item.id === floor.id
            ? { ...item, rooms: markedRooms, plan: { ...item.plan, markersVersion: 3 } }
            : item)
        }));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [storageReady, activeFloor?.id, activeFloor?.plan?.fileName]);

  useEffect(() => {
    if (!storageReady || !hasProjectContent(project)) return undefined;
    setProjectSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        await saveProject(project);
        await refreshProjects();
        setProjectSaveState('saved');
      } catch {
        setProjectSaveState('error');
        setError('Не удалось сохранить проект в локальной базе. Проверьте свободное место и разрешения браузера.');
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [project, storageReady, refreshProjects]);

  const handleCheckLlm = useCallback(async (endpointOverride) => {
    const targetEndpoint = typeof endpointOverride === 'string' ? endpointOverride : llmConfig.endpoint;
    setLlmStatus(prev => ({ ...prev, checking: true }));
    const res = await checkLocalLlmConnection(targetEndpoint);
    setLlmStatus(prev => ({
      ...prev,
      checking: false,
      connected: res.connected,
      models: res.models,
      activeEndpoint: res.activeEndpoint,
      error: res.error
    }));
    if (res.connected && res.models.length > 0 && !res.models.includes(llmConfig.model)) {
      const preferred = pickPreferredModel(res.models, llmConfig.model);
      setLlmConfig(prev => {
        const updated = { ...prev, model: preferred };
        saveLlmConfig(updated);
        return updated;
      });
    }
    return res;
  }, [llmConfig.endpoint, llmConfig.model]);

  useEffect(() => { handleCheckLlm(); }, []);

  const handleUpdateLlmConfig = (patch) => {
    setLlmConfig(prev => {
      const updated = { ...prev, ...patch };
      saveLlmConfig(updated);
      return updated;
    });
  };

  const rooms = useMemo(
    () => rawRooms.map(room => evaluateRoomNorms(room, room.customHeight || currentNetHeight)),
    [rawRooms, currentNetHeight]
  );
  const floorAudit = useMemo(() => auditFloorVentilation(rooms), [rooms]);
  const estimate = useMemo(() => buildHvacEstimate(rooms), [rooms]);
  const verifiedCount = useMemo(() => rooms.filter(r => r.verificationStatus === 'verified').length, [rooms]);
  const flaggedCount = useMemo(() => rooms.filter(r => r.verificationStatus === 'flagged').length, [rooms]);

  const handleUpdateFloor = (floorId, field, value) => {
    setProject(prev => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      floors: prev.floors.map(floor => floor.id === floorId ? { ...floor, [field]: value } : floor)
    }));
  };

  const handleAddFloorAbove = () => {
    const topFloor = [...floors].sort((a, b) => b.elevationTop - a.elevationTop)[0];
    const bottom = topFloor ? topFloor.elevationTop : 0;
    const top = +(bottom + 3.3).toFixed(3);
    const nextNum = floors.length + 1;
    const newFloor = createEmptyFloor({
      code: String(nextNum),
      name: `${nextNum}-й этаж`,
      elevationBottom: bottom,
      elevationTop: top,
      height: 3.3
    });
    setProject(prev => ({ ...prev, floors: [...prev.floors, newFloor], activeFloorId: newFloor.id, updatedAt: new Date().toISOString() }));
    setSuccessMsg(`Добавлен уровень «${newFloor.name}». Для него можно загрузить отдельный PDF.`);
  };

  const handleAddFloorBelow = () => {
    const bottomFloor = [...floors].sort((a, b) => a.elevationBottom - b.elevationBottom)[0];
    const top = bottomFloor ? bottomFloor.elevationBottom : 0;
    const bottom = +(top - 3.6).toFixed(3);
    const countUnderground = floors.filter(f => f.elevationBottom < 0).length + 1;
    const newFloor = createEmptyFloor({
      code: `-${countUnderground}`,
      name: `Подземный -${countUnderground} этаж (Паркинг)`,
      elevationBottom: bottom,
      elevationTop: top,
      height: 3.6
    });
    setProject(prev => ({ ...prev, floors: [newFloor, ...prev.floors], activeFloorId: newFloor.id, updatedAt: new Date().toISOString() }));
    setSuccessMsg(`Добавлен уровень «${newFloor.name}». Для него можно загрузить отдельный PDF.`);
  };

  const handleDeleteFloor = (floorId) => {
    if (floors.length <= 1) {
      setError('Нельзя удалить единственный оставшийся этаж здания.');
      return;
    }
    const filtered = floors.filter(f => f.id !== floorId);
    setProject(prev => ({
      ...prev,
      floors: filtered,
      activeFloorId: prev.activeFloorId === floorId ? filtered[0].id : prev.activeFloorId,
      updatedAt: new Date().toISOString()
    }));
    setSuccessMsg('Этаж, его план и расчёты удалены из проекта.');
  };

  const handleLoadDemoRooms = () => {
    const demo = generateDemoRoomsForFloor(activeFloor).map(room => ({ ...room, verificationStatus: 'pending' }));
    updateActiveRooms(demo, demo[0]?.roomId || null);
    setError('');
    setSuccessMsg(`Загружен демонстрационный план «${activeFloor.name}» (${demo.length} помещений).`);
  };

  const runLlmAnalysis = async (targetRooms, floorObj) => {
    if (!targetRooms?.length || !floorObj?.id) return false;
    setLlmStatus(prev => ({ ...prev, analyzing: true, progress: `0/${targetRooms.length}`, error: '' }));
    try {
      const res = await analyzeRoomsWithLocalLlm({
        rooms: targetRooms,
        floorInfo: floorObj,
        config: llmConfig,
        onProgress: ({ processed, total, model }) => {
          setLlmStatus(prev => ({ ...prev, progress: `${processed}/${total}`, connected: true, error: '' }));
          if (model && model !== llmConfig.model) handleUpdateLlmConfig({ model });
        }
      });
      setProject(prev => updateFloorRooms(prev, floorObj.id, res.rooms));
      setLlmStatus(prev => ({ ...prev, analyzing: false, connected: true, progress: '', error: '' }));
      setSuccessMsg(`Расчёт по СП готов. Локальный ИИ (${res.model}) дополнительно проверил ${res.analyzedCount} помещений этажа «${floorObj.name}».`);
      return true;
    } catch (err) {
      const fallbackRooms = applyPlanEvidenceFallback(targetRooms);
      setProject(prev => updateFloorRooms(prev, floorObj.id, fallbackRooms));
      setLlmStatus(prev => ({ ...prev, analyzing: false, connected: false, progress: '', error: err.message }));
      return false;
    }
  };

  const handlePdfSelect = async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setError('');
    setSuccessMsg(`Начат анализ ${files.length} PDF. Расчёт по СП выполняется сразу для каждого этажа.`);

    let workingProject = project;
    let connectionPromise = null;
    const errors = [];
    let processed = 0;
    let roomsTotal = 0;

    for (const file of files) {
      try {
        const buffer = await file.arrayBuffer();
        const pdfBase64 = arrayBufferToBase64(buffer);
        const extracted = await extractExplicationFromPdfBuffer(buffer.slice(0));
        const floorInfo = extracted.floorInfo;
        let sourceRooms = extracted;

        if (sourceRooms.length === 0) {
          const formData = new FormData();
          formData.append('cadFile', file);
          try {
            const response = await axios.post(`${API_BASE}/analyze`, formData, { timeout: 3000 });
            if (Array.isArray(response.data?.rooms) && response.data.rooms.length > 0) {
              sourceRooms = response.data.rooms;
            }
          } catch {}
        }

        let markedRooms = sourceRooms;
        if (sourceRooms.length > 0) {
          try {
            markedRooms = await extractRoomMarkersFromPdfBuffer(buffer.slice(0), sourceRooms, 1);
          } catch {
            markedRooms = sourceRooms;
          }
        }

        const enriched = applyPlanEvidenceFallback(markedRooms).map(room => ({
          ...room,
          areaSource: room.areaSource || 'explication',
          verificationStatus: 'pending'
        }));
        const added = addPdfFloor(workingProject, {
          floorInfo,
          fileName: file.name,
          pdfBase64,
          rooms: enriched
        });
        workingProject = added.project;
        setProject(workingProject);
        processed += 1;
        roomsTotal += enriched.length;

        const stats = floorInfo?.layerStats;
        const layerSummary = stats
          ? ` Слои PDF: санприборы ${stats.sanitary}, мебель ${stats.furniture}, парковка ${stats.parking}, окна ${stats.windows}.`
          : '';
        setSuccessMsg(enriched.length > 0
          ? `«${file.name}»: найдено ${enriched.length} помещений, расчёт притока и вытяжки уже готов.${layerSummary}`
          : `«${file.name}»: план сохранён, но читаемая экспликация не найдена. Демонстрационные помещения не подставлялись.`
        );

        if (enriched.length > 0) {
          connectionPromise ||= handleCheckLlm();
          const connection = await connectionPromise;
          if (connection.connected) await runLlmAnalysis(enriched, added.floor);
        }
      } catch (err) {
        console.error('PDF Parse Error:', err);
        errors.push(`${file.name}: ${err.message}`);
      }
    }

    setProject(prev => ({ ...prev, activeFloorId: workingProject.activeFloorId }));
    if (errors.length) setError(`Некоторые файлы не обработаны. ${errors.join(' | ')}`);
    if (processed > 0) {
      setSuccessMsg(`Готово: ${processed} план(ов), ${roomsTotal} помещений. Все этапы расчёта и исходные PDF сохранены в проекте «${workingProject.name}».`);
    }
  };

  const handleUpdateRoom = (roomId, field, value) => {
    updateActiveRooms(prev => prev.map(room => {
      if (room.roomId !== roomId) return room;
      if (field === 'height') return { ...room, height: value, customHeight: value, isOverridden: true };
      if (field === 'rawName') return { ...room, rawName: value, normalizedType: value };
      if (field === 'area') return { ...room, area: parseFloat(value) || 0, areaSource: 'manual', isOverridden: true };
      if (field === 'peopleCount') return { ...room, peopleCount: parseInt(value, 10) || 0, permanentPeople: undefined, temporaryPeople: undefined };
      if (field === 'permanentPeople' || field === 'temporaryPeople') {
        const hasBreakdown = room.permanentPeople !== undefined || room.temporaryPeople !== undefined;
        const legacyPeople = Math.max(0, Number(room.peopleCount) || 0);
        const currentPermanent = hasBreakdown
          ? Math.max(0, Number(room.permanentPeople) || 0)
          : (room.occupancyMode === 'temporary' ? 0 : legacyPeople);
        const currentTemporary = hasBreakdown
          ? Math.max(0, Number(room.temporaryPeople) || 0)
          : (room.occupancyMode === 'temporary' ? legacyPeople : 0);
        const permanentPeople = field === 'permanentPeople'
          ? Math.max(0, parseInt(value, 10) || 0)
          : currentPermanent;
        const temporaryPeople = field === 'temporaryPeople'
          ? Math.max(0, parseInt(value, 10) || 0)
          : currentTemporary;
        return { ...room, permanentPeople, temporaryPeople, peopleCount: permanentPeople + temporaryPeople };
      }
      if (field === 'occupancyMode') return { ...room, occupancyMode: value, hasNaturalVentilation: value === 'natural' };
      if (field === 'hasNaturalVentilation') return { ...room, hasNaturalVentilation: Boolean(value), occupancyMode: value ? 'natural' : 'permanent' };
      if (field === 'ceilingHeightOverride') return { ...room, ceilingHeightOverride: parseFloat(value) || room.height };
      return { ...room, [field]: value };
    }));
  };

  const handleVerifyRoom = (roomId, status, noteOverride) => {
    const target = rooms.find(room => room.roomId === roomId);
    updateActiveRooms(prev => prev.map(room => room.roomId === roomId ? {
      ...room,
      verificationStatus: status,
      reviewerNote: noteOverride !== undefined ? noteOverride : room.reviewerNote
    } : room));
    if (target && (status === 'verified' || status === 'flagged')) {
      setError('');
      setSuccessMsg(`${status === 'verified' ? 'Подтверждён расчёт' : 'Отмечено расхождение'} для помещения № ${target.number} («${target.rawName}»). Правка сохранена в проекте.`);
    }
  };

  const handleVerifyAllRooms = () => {
    if (!rooms.length) return;
    updateActiveRooms(prev => prev.map(room => ({ ...room, verificationStatus: 'verified' })));
    setError('');
    setSuccessMsg(`Подтверждены расчёты для всех ${rooms.length} помещений этажа «${activeFloor.name}».`);
  };

  const handleOpenNormative = (normCode) => {
    setHighlightedNormCode(normCode || '');
    setHistorySubSection('norms');
    setActiveTab('history');
  };

  const handleAiValidateRoom = (roomId) => {
    const target = rooms.find(room => room.roomId === roomId);
    if (!target) return;
    setError('');
    setSuccessMsg(`Сводка СП для № ${target.number} («${target.rawName}»): ${target.normCode}. Kпр=${target.supplyExchangeRate} / Kвыт=${target.exhaustExchangeRate} ч⁻¹. Приток ${target.requiredSupplyAir} м³/ч, вытяжка ${target.requiredExhaustAir} м³/ч.`);
  };

  const handleBalanceAir = () => {
    setError('');
    setSuccessMsg(`Общеобменный баланс этажа: приток ${floorAudit.generalSupply} м³/ч, вытяжка ${floorAudit.generalExhaust} м³/ч (ΔL=${floorAudit.generalBalance} м³/ч, ${floorAudit.imbalancePct}%). Аварийный ПД: ${floorAudit.smokeSupply} м³/ч.`);
  };

  const handleAutoCompensateMop = () => {
    const baseRooms = rawRooms.map(room => evaluateRoomNorms({ ...room, compensatedSupplyAdd: 0 }, room.customHeight || currentNetHeight));
    const baseSteady = baseRooms.filter(room => !room.isSmokeProtection);
    const supply = baseSteady.reduce((sum, room) => sum + room.requiredSupplyAir, 0);
    const exhaust = baseSteady.reduce((sum, room) => sum + room.requiredExhaustAir, 0);
    const deficit = exhaust - supply;
    const mopRooms = baseSteady.filter(room => room.categoryId === 'common' && !room.normalizedType.includes('Лестниц') && !room.normalizedType.includes('Тамбур входа'));
    if (deficit <= 0) {
      setError('');
      setSuccessMsg('Дефицита притока на этаже нет — дополнительная компенсация через МОП не требуется.');
      return;
    }
    if (!mopRooms.length) {
      setError('На этаже не найдено коридоров/холлов МОП для подачи компенсационного притока.');
      return;
    }
    const totalMopArea = mopRooms.reduce((sum, room) => sum + Math.max(1, room.area), 0);
    const mopIds = new Set(mopRooms.map(room => room.roomId));
    updateActiveRooms(prev => prev.map(room => {
      if (!mopIds.has(room.roomId)) return { ...room, compensatedSupplyAdd: 0 };
      const share = Math.max(1, Number(room.area) || 1) / totalMopArea;
      return { ...room, compensatedSupplyAdd: Math.round(deficit * share) };
    }));
    setError('');
    setSuccessMsg(`Дефицит ${deficit} м³/ч скомпенсирован подачей притока в зоны МОП (${mopRooms.length} пом.).`);
  };

  const handleExportExcel = () => {
    if (!rooms.length) {
      setError('Сначала загрузите PDF-план или сформируйте перечень помещений.');
      return;
    }
    exportHovsToExcel({ activeFloor, currentNetHeight, rooms, estimate, fileName: cadFile?.name });
    setError('');
    setSuccessMsg('Ведомость ХОВС текущего этажа выгружена в Excel.');
  };

  const handleOpenProject = async (id) => {
    if (hasProjectContent(project)) await saveProject(project);
    const saved = await getProject(id);
    if (!saved) {
      setError('Сохранённый проект не найден. Возможно, локальная база браузера была очищена.');
      await refreshProjects();
      return;
    }
    setProject(saved);
    setActiveTab('map');
    setError('');
    setSuccessMsg(`Проект «${saved.name}» восстановлен: планы, помещения, правки и результаты расчётов загружены.`);
  };

  const handleDeleteProject = async (id) => {
    const target = projects.find(item => item.id === id);
    if (!window.confirm(`Удалить проект «${target?.name || 'Без названия'}» вместе с локальными PDF и расчётами?`)) return;
    await deleteProject(id);
    if (project.id === id) setProject(createProject());
    await refreshProjects();
    setSuccessMsg('Проект удалён из локального хранилища.');
  };

  const handleNewProject = async () => {
    if (hasProjectContent(project)) await saveProject(project);
    setProject(createProject());
    setActiveTab('map');
    setHistorySubSection('history');
    setError('');
    setSuccessMsg('Создан новый пустой проект. Предыдущий проект сохранён и доступен в разделе «Проекты и нормативы».');
    await refreshProjects();
  };

  const totalArea = rooms.reduce((sum, room) => sum + room.area, 0).toFixed(2);
  const totalVol = rooms.reduce((sum, room) => sum + room.volume, 0).toFixed(1);

  return (
    <div className={`${activeTab === 'plan' ? 'h-screen overflow-hidden' : 'min-h-screen'} flex w-full bg-white text-slate-900`}>
      {activeTab !== 'plan' && (
        <Sidebar
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          activeTab={activeTab}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            if (tab === 'history') setHighlightedNormCode('');
          }}
          roomsCount={rooms.length}
          verifiedCount={verifiedCount}
          flaggedCount={flaggedCount}
          floorsCount={floors.length}
          systemsCount={estimate.systems.length}
          projectsCount={projects.length}
          activeFloor={activeFloor}
          currentNetHeight={currentNetHeight}
        />
      )}

      <main className={`flex-1 flex flex-col min-w-0 bg-white ${activeTab === 'plan' ? 'h-screen overflow-hidden' : 'overflow-y-auto'}`}>
        <OfflineIndicator />
        <Header
          activeFloorId={activeFloorId}
          onSelectFloorId={setActiveFloorId}
          floors={floors}
          currentNetHeight={currentNetHeight}
          cadFile={cadFile}
          onPdfSelect={handlePdfSelect}
          onLoadDemoRooms={handleLoadDemoRooms}
          onExportExcel={handleExportExcel}
          hasRooms={rooms.length > 0}
          llmConfig={llmConfig}
          llmStatus={llmStatus}
          onUpdateLlmConfig={handleUpdateLlmConfig}
          onCheckLlm={() => handleCheckLlm()}
          onAnalyzeWithLlm={() => runLlmAnalysis(rawRooms, activeFloor)}
          projectName={project.name}
          projectSaveState={projectSaveState}
        />
        <AlertBanner error={error} successMsg={successMsg} />
        {activeTab !== 'plan' && (
          <KpiCards
            roomsCount={rooms.length}
            verifiedCount={verifiedCount}
            flaggedCount={flaggedCount}
            currentNetHeight={currentNetHeight}
            totalArea={totalArea}
            totalVol={totalVol}
            totalSupply={floorAudit.generalSupply}
            totalExhaust={floorAudit.generalExhaust}
            grandTotal={estimate.grandTotal}
          />
        )}

        {(activeTab === 'map' || activeTab === 'plan') && (
          <MapPage
            rooms={rooms}
            selectedId={selectedId}
            onSelectRoom={setSelectedId}
            activeFloor={activeFloor}
            currentNetHeight={currentNetHeight}
            onUpdateRoom={handleUpdateRoom}
            onVerifyRoom={handleVerifyRoom}
            onVerifyAllRooms={handleVerifyAllRooms}
            onOpenNormative={handleOpenNormative}
            onAiValidate={handleAiValidateRoom}
            onGoToEstimate={() => setActiveTab('estimate')}
            grandTotal={estimate.grandTotal}
            onLoadDemoRooms={handleLoadDemoRooms}
            dedicated={activeTab === 'plan'}
            onToggleDedicatedPlan={() => setActiveTab(activeTab === 'plan' ? 'map' : 'plan')}
          />
        )}
        {activeTab === 'floors' && (
          <FloorsPage
            floors={floors}
            activeFloorId={activeFloorId}
            onSelectFloor={setActiveFloorId}
            onUpdateFloor={handleUpdateFloor}
            onAddFloorAbove={handleAddFloorAbove}
            onAddFloorBelow={handleAddFloorBelow}
            onDeleteFloor={handleDeleteFloor}
          />
        )}
        {activeTab === 'table' && (
          <ExplicationPage
            rooms={rooms}
            currentNetHeight={currentNetHeight}
            totalArea={totalArea}
            totalVol={totalVol}
            totalSupply={floorAudit.generalSupply}
            totalExhaust={floorAudit.generalExhaust}
            onSelectRoom={(id) => { setSelectedId(id); setActiveTab('map'); }}
            onVerifyRoom={handleVerifyRoom}
            onOpenNormative={handleOpenNormative}
            onBalanceAir={handleBalanceAir}
            onAutoCompensateMop={handleAutoCompensateMop}
          />
        )}
        {activeTab === 'estimate' && <EstimatePage estimate={estimate} onExportExcel={handleExportExcel} />}
        {activeTab === 'history' && (
          <HistoryAndNormsPage
            initialSection={historySubSection}
            highlightedNormCode={highlightedNormCode}
            projects={projects}
            currentProjectId={project.id}
            onOpenProject={handleOpenProject}
            onDeleteProject={handleDeleteProject}
            onNewProject={handleNewProject}
            customNormatives={customNormatives}
            onSaveCustomNormative={(doc) => {
              setCustomNormatives(saveCustomNormative(doc));
              setSuccessMsg(`Нормативный документ «${doc.code}» добавлен в локальную библиотеку.`);
            }}
            onDeleteCustomNormative={(id) => {
              setCustomNormatives(deleteCustomNormative(id));
              setSuccessMsg('Пользовательский нормативный документ удалён.');
            }}
          />
        )}
      </main>
    </div>
  );
}

export default App;
