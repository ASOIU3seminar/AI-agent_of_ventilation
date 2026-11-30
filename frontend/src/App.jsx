import React, { useState, useMemo, useEffect, useCallback } from 'react';
import axios from 'axios';

// Компоненты разметки и KPI
import { Sidebar } from './components/layout/Sidebar.jsx';
import { Header } from './components/layout/Header.jsx';
import { KpiCards } from './components/kpi/KpiCards.jsx';
import { AlertBanner } from './components/common/AlertBanner.jsx';

// Страницы инженерных модулей
import { MapPage } from './pages/MapPage.jsx';
import { FloorsPage } from './pages/FloorsPage.jsx';
import { ExplicationPage } from './pages/ExplicationPage.jsx';
import { EstimatePage } from './pages/EstimatePage.jsx';

// Утилиты и нормативный движок
import { calcNetHeight } from './utils/elevations.js';
import { evaluateRoomNorms, auditFloorVentilation } from './utils/normsEngine.js';
import { buildHvacEstimate } from './utils/estimateCalc.js';
import { extractExplicationFromPdfBuffer } from './utils/pdfParser.js';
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

const API_BASE = import.meta.env.VITE_API_BASE || '/api/hvac';

export function App() {
  const [cadFile, setCadFile] = useState(null);
  const [activeTab, setActiveTab] = useState('map');

  // Поэтапное управление этажами
  const [floors, setFloors] = useState([
    { id: 'f-1', code: '1', name: '1-й этаж (Вестибюль / Офисы)', elevationBottom: 0.000, elevationTop: 3.600, height: 3.600 }
  ]);
  const [activeFloorId, setActiveFloorId] = useState('f-1');

  // Сворачивание сайдбара
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Комнаты и выбор
  const [rawRooms, setRawRooms] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  // Статусные сообщения
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Локальная LLM (Ollama)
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

  useEffect(() => {
    handleCheckLlm();
  }, []);

  const handleUpdateLlmConfig = (patch) => {
    setLlmConfig(prev => {
      const updated = { ...prev, ...patch };
      saveLlmConfig(updated);
      return updated;
    });
  };

  const activeFloor = floors.find(f => f.id === activeFloorId) || floors[0];
  const currentNetHeight = calcNetHeight(activeFloor);

  // Реактивный пересчет комнат, кратностей и условий при изменении высот или параметров
  const rooms = useMemo(() => {
    return rawRooms.map(r => evaluateRoomNorms(r, r.customHeight || currentNetHeight));
  }, [rawRooms, currentNetHeight]);

  const floorAudit = useMemo(() => auditFloorVentilation(rooms), [rooms]);
  const estimate = useMemo(() => buildHvacEstimate(rooms), [rooms]);

  // Управление этажами
  const handleUpdateFloor = (floorId, field, value) => {
    setFloors(prev => prev.map(f => (f.id === floorId ? { ...f, [field]: value } : f)));
  };

  const handleAddFloorAbove = () => {
    const sorted = [...floors].sort((a, b) => b.elevationTop - a.elevationTop);
    const topFloor = sorted[0];
    const bot = topFloor ? topFloor.elevationTop : 0;
    const top = +(bot + 3.3).toFixed(3);
    const nextNum = floors.length + 1;

    const newFloor = {
      id: `f-${Date.now()}`,
      code: String(nextNum),
      name: `${nextNum}-й этаж`,
      elevationBottom: bot,
      elevationTop: top,
      height: 3.300
    };
    setFloors(prev => [...prev, newFloor]);
    setActiveFloorId(newFloor.id);
    setSuccessMsg(`Добавлен уровень «${newFloor.name}» (отм. ${bot} .. +${top} м, чистая высота Δh = ${newFloor.height} м).`);
  };

  const handleAddFloorBelow = () => {
    const sorted = [...floors].sort((a, b) => a.elevationBottom - b.elevationBottom);
    const botFloor = sorted[0];
    const top = botFloor ? botFloor.elevationBottom : 0;
    const bot = +(top - 3.6).toFixed(3);
    const countUnderground = floors.filter(f => f.elevationBottom < 0).length + 1;

    const newFloor = {
      id: `f-b-${Date.now()}`,
      code: `-${countUnderground}`,
      name: `Подземный -${countUnderground} этаж (Паркинг)`,
      elevationBottom: bot,
      elevationTop: top,
      height: 3.600
    };
    setFloors(prev => [newFloor, ...prev]);
    setActiveFloorId(newFloor.id);
    setSuccessMsg(`Добавлен подземный уровень «${newFloor.name}» (отм. ${bot} .. ${top} м, чистая высота Δh = ${newFloor.height} м).`);
  };

  const handleDeleteFloor = (floorId) => {
    if (floors.length <= 1) {
      setError('Нельзя удалить единственный оставшийся этаж здания!');
      return;
    }
    const filtered = floors.filter(f => f.id !== floorId);
    setFloors(filtered);
    if (activeFloorId === floorId) {
      setActiveFloorId(filtered[0].id);
    }
    setSuccessMsg('Уровень здания удален.');
  };

  // Загрузка демо-плана
  const handleLoadDemoRooms = () => {
    const demo = generateDemoRoomsForFloor(activeFloor);
    setRawRooms(demo);
    setSelectedId(demo[0].roomId);
    setError('');
    setSuccessMsg(`Загружен демонстрационный план этажа «${activeFloor.name}» (${demo.length} помещений). Рассчитаны кратности по СП 60.13330.`);
  };

  // Запуск анализа помещений через локальную LLM (Ollama) с фолбэком на CAD-слои плана
  const runLlmAnalysis = async (targetRooms, floorObj) => {
    if (!targetRooms || targetRooms.length === 0) return;
    setError('');
    setLlmStatus(prev => ({ ...prev, analyzing: true, progress: `0/${targetRooms.length}` }));

    try {
      const res = await analyzeRoomsWithLocalLlm({
        rooms: targetRooms,
        floorInfo: floorObj,
        config: llmConfig,
        onProgress: ({ processed, total, model }) => {
          setLlmStatus(prev => ({ ...prev, progress: `${processed}/${total}`, connected: true, error: '' }));
          if (model && model !== llmConfig.model) {
            handleUpdateLlmConfig({ model });
          }
        }
      });
      setRawRooms(res.rooms);
      setLlmStatus(prev => ({ ...prev, analyzing: false, connected: true, progress: '', error: '' }));
      setSuccessMsg(
        `Локальная LLM (${res.model}) проанализировала ${res.analyzedCount} помещений по данным OCG-слоев чертежа (санприборы, мебель, окна, кратность СП 60.13330).`
      );
    } catch (err) {
      const fallbackRooms = applyPlanEvidenceFallback(targetRooms);
      setRawRooms(fallbackRooms);
      setLlmStatus(prev => ({
        ...prev,
        analyzing: false,
        connected: false,
        progress: '',
        error: err.message
      }));
      const hasLayers = fallbackRooms.some(r => r.planEvidence?.hasVectorLayers);
      setError(
        `Локальная Ollama недоступна (${err.message}). ${hasLayers ? 'Применен резервный разбор векторных OCG-слоев плана PDF — проверьте параметры в инспекторе или запустите ollama serve.' : 'Запустите ollama serve локально и укажите адрес сервера в настройках Ollama.'}`
      );
    }
  };

  // Загрузка PDF чертежа
  const handlePdfSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCadFile(file);
    setError('');
    setSuccessMsg('');

    try {
      const buffer = await file.arrayBuffer();
      const extracted = await extractExplicationFromPdfBuffer(buffer);
      const floorInfo = extracted.floorInfo;

      if (floorInfo) {
        setFloors(prev => {
          const existing = prev.find(f => f.code === floorInfo.floorCode || Math.abs(f.elevationBottom - floorInfo.elevation) < 0.2);
          if (existing) {
            return prev.map(f => f.id === existing.id ? { ...f, height: floorInfo.height, name: floorInfo.name, elevationBottom: floorInfo.elevation } : f);
          }
          const newF = {
            id: `floor-${floorInfo.floorCode}`,
            code: floorInfo.floorCode,
            name: floorInfo.name,
            elevationBottom: floorInfo.elevation,
            elevationTop: +(floorInfo.elevation + floorInfo.height).toFixed(3),
            height: floorInfo.height
          };
          return [newF, ...prev];
        });
        setActiveFloorId(`floor-${floorInfo.floorCode}`);
      }

      if (extracted && extracted.length > 0) {
        const enriched = applyPlanEvidenceFallback(extracted);
        setRawRooms(enriched);
        setSelectedId(enriched[0].roomId);

        const stats = floorInfo?.layerStats;
        const layerSummary = stats
          ? ` Слои плана: санприборы ${stats.sanitary}, мебель ${stats.furniture}, парковка ${stats.parking}, окна ${stats.windows}.`
          : '';
        setSuccessMsg(
          `Загружен чертеж «${file.name}» (${floorInfo?.name || 'План этажа'}). Извлечено ${enriched.length} помещений, Δh = ${floorInfo?.height || 3.6} м.${layerSummary}`
        );

        if (llmConfig.autoAnalyzeOnUpload) {
          const conn = await handleCheckLlm();
          if (conn.connected) {
            await runLlmAnalysis(enriched, floorInfo || activeFloor);
          }
        }
      } else {
        const fd = new FormData();
        fd.append('cadFile', file);
        try {
          const res = await axios.post(`${API_BASE}/analyze`, fd, { timeout: 3000 });
          const backendRooms = res.data?.rooms || [];
          if (backendRooms.length > 0) {
            setRawRooms(backendRooms);
            setSelectedId(backendRooms[0].roomId);
            setSuccessMsg(`Распознано через CAD-экстрактор: ${backendRooms.length} комнат.`);
            return;
          }
        } catch {}

        const demo = generateDemoRoomsForFloor(activeFloor);
        setRawRooms(demo);
        setSelectedId(demo[0].roomId);
        setSuccessMsg(`В загруженном файле не найдена таблица экспликации — загружен типовой план (${demo.length} комнат).`);
      }
    } catch (err) {
      console.error('PDF Parse Error:', err);
      setError(`Ошибка парсинга PDF: ${err.message}`);
    }
  };

  const handleUpdateRoom = (roomId, field, value) => {
    setRawRooms(prev =>
      prev.map(r => {
        if (r.roomId !== roomId) return r;
        if (field === 'height') return { ...r, height: value, customHeight: value, isOverridden: true };
        if (field === 'rawName') return { ...r, rawName: value, normalizedType: value };
        if (field === 'area') return { ...r, area: parseFloat(value) || r.area };
        if (field === 'peopleCount') return { ...r, peopleCount: parseInt(value, 10) || 0 };
        if (field === 'occupancyMode') return { ...r, occupancyMode: value, hasNaturalVentilation: value === 'natural' };
        if (field === 'hasNaturalVentilation') return { ...r, hasNaturalVentilation: Boolean(value), occupancyMode: value ? 'natural' : 'permanent' };
        if (field === 'ceilingHeightOverride') return { ...r, ceilingHeightOverride: parseFloat(value) || r.height };
        return { ...r, [field]: value };
      })
    );
  };

  const handleAiValidateRoom = (roomId) => {
    const target = rooms.find(r => r.roomId === roomId);
    if (!target) return;
    setError('');
    setSuccessMsg(
      `Аудит № ${target.number} («${target.rawName}»): ${target.normCode}. Кратность: Kпр=${target.supplyExchangeRate} / Kвыт=${target.exhaustExchangeRate} ч⁻¹ (${target.calculationMethod}). Приток ${target.requiredSupplyAir} м³/ч, вытяжка ${target.requiredExhaustAir} м³/ч.`
    );
  };

  const handleBalanceAir = () => {
    setError('');
    setSuccessMsg(
      `Общеобменный баланс этажа (без аварийного ПД): Приток ${floorAudit.generalSupply} м³/ч, Вытяжка ${floorAudit.generalExhaust} м³/ч (ΔL = ${floorAudit.generalBalance} м³/ч, ${floorAudit.imbalancePct}%). Аварийный ПД: ${floorAudit.smokeSupply} м³/ч.`
    );
  };

  // Автоматическая компенсация дефицита притока (вытяжка с/у и ПУИ) через коридоры МОП
  const handleAutoCompensateMop = () => {
    const steadyRooms = rooms.filter(r => !r.isSmokeProtection);
    // Считаем без текущей компенсации
    const baseRooms = rawRooms.map(r => evaluateRoomNorms({ ...r, compensatedSupplyAdd: 0 }, r.customHeight || currentNetHeight));
    const baseSteady = baseRooms.filter(r => !r.isSmokeProtection);
    const sup = baseSteady.reduce((s, r) => s + r.requiredSupplyAir, 0);
    const exh = baseSteady.reduce((s, r) => s + r.requiredExhaustAir, 0);
    const deficit = exh - sup;

    const mopRooms = baseSteady.filter(r => r.categoryId === 'common' && !r.normalizedType.includes('Лестниц') && !r.normalizedType.includes('Тамбур входа'));
    if (deficit <= 0) {
      setError('');
      setSuccessMsg('Дефицита притока на этаже нет — дополнительная компенсация через МОП не требуется.');
      return;
    }
    if (mopRooms.length === 0) {
      setError('На этаже не найдено коридоров/холлов МОП для подачи компенсационного притока.');
      return;
    }

    const totalMopArea = mopRooms.reduce((s, r) => s + Math.max(1, r.area), 0);
    const mopIds = new Set(mopRooms.map(r => r.roomId));

    setRawRooms(prev =>
      prev.map(r => {
        if (!mopIds.has(r.roomId)) return { ...r, compensatedSupplyAdd: 0 };
        const share = Math.max(1, Number(r.area) || 1) / totalMopArea;
        return { ...r, compensatedSupplyAdd: Math.round(deficit * share) };
      })
    );
    setError('');
    setSuccessMsg(`Дефицит ${deficit} м³/ч скомпенсирован подачей притока в зоны МОП/коридоры (${mopRooms.length} пом.) пропорционально площади.`);
  };

  const handleExportExcel = () => {
    if (rooms.length === 0) {
      setError('Сначала загрузите PDF-план или сформируйте перечень помещений!');
      return;
    }
    exportHovsToExcel({
      activeFloor,
      currentNetHeight,
      rooms,
      estimate,
      fileName: cadFile?.name
    });
    setError('');
    setSuccessMsg('Полная ведомость ХОВС (с кратностями Kпр/Kвыт, условиями СП 60.13330 и аудитом) выгружена в Excel!');
  };

  const totalArea = rooms.reduce((s, r) => s + r.area, 0).toFixed(2);
  const totalVol = rooms.reduce((s, r) => s + r.volume, 0).toFixed(1);
  const totalSupply = floorAudit.generalSupply;
  const totalExhaust = floorAudit.generalExhaust;

  return (
    <div className="min-h-screen flex w-full bg-[#040d1a] text-slate-100 font-sans">
      {/* 1. Компактный модульный сайдбар */}
      <Sidebar
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        roomsCount={rooms.length}
        floorsCount={floors.length}
        systemsCount={estimate.systems.length}
        activeFloor={activeFloor}
        currentNetHeight={currentNetHeight}
      />

      {/* 2. Основная рабочая область */}
      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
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
        />

        <AlertBanner error={error} successMsg={successMsg} />

        <KpiCards
          roomsCount={rooms.length}
          currentNetHeight={currentNetHeight}
          totalArea={totalArea}
          totalVol={totalVol}
          totalSupply={totalSupply}
          totalExhaust={totalExhaust}
          grandTotal={estimate.grandTotal}
        />

        {/* ВКЛАДКА 1: 2D-ПЛАН И КАРТА ПОМЕЩЕНИЙ */}
        {activeTab === 'map' && (
          <MapPage
            rooms={rooms}
            selectedId={selectedId}
            onSelectRoom={setSelectedId}
            activeFloor={activeFloor}
            currentNetHeight={currentNetHeight}
            onUpdateRoom={handleUpdateRoom}
            onAiValidate={handleAiValidateRoom}
            onGoToEstimate={() => setActiveTab('estimate')}
            grandTotal={estimate.grandTotal}
          />
        )}

        {/* ВКЛАДКА 2: ПОЭТАПНЫЙ КОНСТРУКТОР ЭТАЖЕЙ */}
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

        {/* ВКЛАДКА 3: ЭКСПЛИКАЦИЯ И НОРМАТИВНЫЙ БАЛАНС */}
        {activeTab === 'table' && (
          <ExplicationPage
            rooms={rooms}
            currentNetHeight={currentNetHeight}
            totalArea={totalArea}
            totalVol={totalVol}
            totalSupply={totalSupply}
            totalExhaust={totalExhaust}
            onSelectRoom={(id) => { setSelectedId(id); setActiveTab('map'); }}
            onAiValidate={handleAiValidateRoom}
            onBalanceAir={handleBalanceAir}
            onAutoCompensateMop={handleAutoCompensateMop}
          />
        )}

        {/* ВКЛАДКА 4: СМЕТА ОВиК */}
        {activeTab === 'estimate' && (
          <EstimatePage
            estimate={estimate}
            onExportExcel={handleExportExcel}
          />
        )}
      </main>
    </div>
  );
}

export default App;
