import React, { useState, useMemo, useEffect, useCallback } from 'react';
import axios from 'axios';

// Компоненты разметки, KPI и PWA
import { Sidebar } from './components/layout/Sidebar.jsx';
import { Header } from './components/layout/Header.jsx';
import { KpiCards } from './components/kpi/KpiCards.jsx';
import { AlertBanner } from './components/common/AlertBanner.jsx';
import { OfflineIndicator } from './components/common/OfflineIndicator.jsx';

// Страницы модулей
import { MapPage } from './pages/MapPage.jsx';
import { FloorsPage } from './pages/FloorsPage.jsx';
import { ExplicationPage } from './pages/ExplicationPage.jsx';
import { EstimatePage } from './pages/EstimatePage.jsx';
import { HistoryAndNormsPage } from './pages/HistoryAndNormsPage.jsx';

// Утилиты, нормативный движок и журнал истории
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
import {
  loadHistory,
  appendHistoryEntry,
  deleteHistoryEntry,
  clearHistory,
  loadCustomNormatives,
  saveCustomNormative,
  deleteCustomNormative
} from './utils/historyStore.js';

const API_BASE = import.meta.env.VITE_API_BASE || '/api/hvac';

export function App() {
  const [cadFile, setCadFile] = useState(null);
  const [activeTab, setActiveTab] = useState('map');
  const [historySubSection, setHistorySubSection] = useState('history');
  const [highlightedNormCode, setHighlightedNormCode] = useState('');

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

  // Журнал истории запросов и пользовательские нормативы
  const [historyEntries, setHistoryEntries] = useState(() => loadHistory());
  const [customNormatives, setCustomNormatives] = useState(() => loadCustomNormatives());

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

  const logHistory = useCallback((entry) => {
    setHistoryEntries(appendHistoryEntry(entry));
  }, []);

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

  const verifiedCount = useMemo(
    () => rooms.filter(r => r.verificationStatus === 'verified').length,
    [rooms]
  );
  const flaggedCount = useMemo(
    () => rooms.filter(r => r.verificationStatus === 'flagged').length,
    [rooms]
  );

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
      setError('Нельзя удалить единственный оставшийся этаж здания.');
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
    const demo = generateDemoRoomsForFloor(activeFloor).map(r => ({
      ...r,
      verificationStatus: 'pending'
    }));
    const evaluated = demo.map(r => evaluateRoomNorms(r, currentNetHeight));
    const audit = auditFloorVentilation(evaluated);

    setRawRooms(demo);
    setSelectedId(demo[0].roomId);
    setError('');
    setSuccessMsg(`Загружен демонстрационный план «${activeFloor.name}» (${demo.length} помещений). Выберите помещение на плане для проверки расчета ИИ.`);

    logHistory({
      type: 'demo_load',
      title: `Демонстрационный расчет ИИ: ${activeFloor.name}`,
      status: 'success',
      source: 'Движок СП 60.13330',
      floorName: activeFloor.name,
      roomsCount: demo.length,
      totalSupply: audit.generalSupply,
      totalExhaust: audit.generalExhaust,
      summary: `Сформированы расчеты для ${demo.length} типовых помещений (Δh = ${currentNetHeight} м) для верификации пользователем.`
    });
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
      const evaluated = res.rooms.map(r => evaluateRoomNorms(r, r.customHeight || currentNetHeight));
      const audit = auditFloorVentilation(evaluated);
      setLlmStatus(prev => ({ ...prev, analyzing: false, connected: true, progress: '', error: '' }));
      setSuccessMsg(
        `Локальный ИИ-агент (${res.model}) проанализировал ${res.analyzedCount} помещений. Проверьте выводы в инспекторе.`
      );
      logHistory({
        type: 'llm_analysis',
        title: `Анализ помещений локальной LLM (${res.model})`,
        status: 'success',
        source: 'Ollama LLM',
        model: res.model,
        floorName: floorObj?.name || activeFloor?.name || '',
        fileName: cadFile?.name || '',
        roomsCount: res.analyzedCount,
        totalSupply: audit.generalSupply,
        totalExhaust: audit.generalExhaust,
        summary: `ИИ-агент определил категории, приборы, окна и кратности для ${res.analyzedCount} помещений.`,
        details: evaluated.slice(0, 12).map(r => ({
          number: r.number,
          name: r.rawName,
          norm: r.normCode,
          supply: r.requiredSupplyAir,
          exhaust: r.requiredExhaustAir,
          reasoning: r.llmReasoning || r.conditionsSummary
        }))
      });
    } catch (err) {
      const fallbackRooms = applyPlanEvidenceFallback(targetRooms);
      const evaluated = fallbackRooms.map(r => evaluateRoomNorms(r, r.customHeight || currentNetHeight));
      const audit = auditFloorVentilation(evaluated);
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
        `Локальная Ollama недоступна (${err.message}). ${hasLayers ? 'Применен резервный разбор векторных OCG-слоев PDF — проверьте выводы в инспекторе.' : 'Запустите ollama serve локально или проверьте базовый расчет СП.'}`
      );
      logHistory({
        type: 'llm_analysis',
        title: 'Запрос к локальной LLM (резервный режим OCG)',
        status: 'warning',
        source: hasLayers ? 'OCG-слои PDF' : 'Базовый СП 60.13330',
        model: llmConfig.model,
        floorName: floorObj?.name || activeFloor?.name || '',
        fileName: cadFile?.name || '',
        roomsCount: fallbackRooms.length,
        totalSupply: audit.generalSupply,
        totalExhaust: audit.generalExhaust,
        summary: `Ollama недоступна (${err.message}). Выполнен детерминированный разбор по СП и OCG-слоям чертежа.`
      });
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
        const enriched = applyPlanEvidenceFallback(extracted).map(r => ({
          ...r,
          verificationStatus: 'pending'
        }));
        const h = floorInfo?.height || currentNetHeight;
        const evaluated = enriched.map(r => evaluateRoomNorms(r, r.customHeight || h));
        const audit = auditFloorVentilation(evaluated);

        setRawRooms(enriched);
        setSelectedId(enriched[0].roomId);

        const stats = floorInfo?.layerStats;
        const layerSummary = stats
          ? ` Слои PDF: санприборы ${stats.sanitary}, мебель ${stats.furniture}, парковка ${stats.parking}, окна ${stats.windows}.`
          : '';
        setSuccessMsg(
          `Загружен чертеж «${file.name}» (${floorInfo?.name || 'План этажа'}). Извлечено ${enriched.length} помещений, Δh = ${h} м.${layerSummary}`
        );

        logHistory({
          type: 'pdf_upload',
          title: `Разбор чертежа PDF: ${file.name}`,
          status: 'success',
          source: 'PDF + OCG-экстрактор',
          floorName: floorInfo?.name || activeFloor?.name || '',
          fileName: file.name,
          roomsCount: enriched.length,
          totalSupply: audit.generalSupply,
          totalExhaust: audit.generalExhaust,
          summary: `Извлечено ${enriched.length} помещений (Δh = ${h} м).${layerSummary}`,
          details: stats || null
        });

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
            setSuccessMsg(`Распознано через CAD-экстрактор: ${backendRooms.length} помещений.`);
            return;
          }
        } catch {}

        const demo = generateDemoRoomsForFloor(activeFloor);
        setRawRooms(demo);
        setSelectedId(demo[0].roomId);
        setSuccessMsg(`В файле «${file.name}» не найдена таблица экспликации — загружен типовой план (${demo.length} помещений).`);
      }
    } catch (err) {
      console.error('PDF Parse Error:', err);
      setError(`Ошибка парсинга PDF: ${err.message}`);
      logHistory({
        type: 'pdf_upload',
        title: `Ошибка чтения PDF: ${file.name}`,
        status: 'error',
        source: 'PDF-парсер',
        fileName: file.name,
        summary: err.message
      });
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

  const handleVerifyRoom = (roomId, status, noteOverride) => {
    const target = rooms.find(r => r.roomId === roomId);
    setRawRooms(prev =>
      prev.map(r => {
        if (r.roomId !== roomId) return r;
        return {
          ...r,
          verificationStatus: status,
          reviewerNote: noteOverride !== undefined ? noteOverride : r.reviewerNote
        };
      })
    );

    if (target && (status === 'verified' || status === 'flagged')) {
      const label = status === 'verified' ? 'Подтвержден расчет ИИ' : 'Отмечено расхождение в расчете ИИ';
      setError('');
      setSuccessMsg(`${label} для помещения № ${target.number} («${target.rawName}»).`);
      logHistory({
        type: 'verification',
        title: `${label}: № ${target.number}`,
        status: status === 'verified' ? 'success' : 'warning',
        source: 'Проверка инженером',
        floorName: activeFloor?.name || '',
        roomsCount: 1,
        totalSupply: target.requiredSupplyAir,
        totalExhaust: target.requiredExhaustAir,
        summary: `${target.rawName} — ${target.normCode} (П=${target.requiredSupplyAir} / В=${target.requiredExhaustAir} м³/ч)${noteOverride ? `. Комментарий: ${noteOverride}` : ''}`
      });
    }
  };

  const handleVerifyAllRooms = () => {
    if (rooms.length === 0) return;
    setRawRooms(prev => prev.map(r => ({ ...r, verificationStatus: 'verified' })));
    setError('');
    setSuccessMsg(`Подтверждены расчеты ИИ для всех ${rooms.length} помещений этажа «${activeFloor?.name}».`);
    logHistory({
      type: 'verification',
      title: `Массовое подтверждение расчетов ИИ (${rooms.length} пом.)`,
      status: 'success',
      source: 'Проверка инженером',
      floorName: activeFloor?.name || '',
      roomsCount: rooms.length,
      totalSupply: floorAudit.generalSupply,
      totalExhaust: floorAudit.generalExhaust,
      summary: `Все ${rooms.length} помещений этажа отмечены как проверенные и соответствующие СП.`
    });
  };

  const handleOpenNormative = (normCode) => {
    setHighlightedNormCode(normCode || '');
    setHistorySubSection('norms');
    setActiveTab('history');
  };

  const handleAiValidateRoom = (roomId) => {
    const target = rooms.find(r => r.roomId === roomId);
    if (!target) return;
    setError('');
    setSuccessMsg(
      `Сводка СП для № ${target.number} («${target.rawName}»): ${target.normCode}. Кратность Kпр=${target.supplyExchangeRate} / Kвыт=${target.exhaustExchangeRate} ч⁻¹ (${target.calculationMethod}). Приток ${target.requiredSupplyAir} м³/ч, вытяжка ${target.requiredExhaustAir} м³/ч.`
    );
  };

  const handleBalanceAir = () => {
    setError('');
    setSuccessMsg(
      `Общеобменный баланс этажа (без аварийного ПД): Приток ${floorAudit.generalSupply} м³/ч, Вытяжка ${floorAudit.generalExhaust} м³/ч (ΔL = ${floorAudit.generalBalance} м³/ч, ${floorAudit.imbalancePct}%). Аварийный ПД: ${floorAudit.smokeSupply} м³/ч.`
    );
  };

  const handleAutoCompensateMop = () => {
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
    setSuccessMsg(`Дефицит ${deficit} м³/ч скомпенсирован подачей притока в зоны МОП (${mopRooms.length} пом.).`);
    logHistory({
      type: 'balance',
      title: `Компенсация дефицита притока через МОП (+${deficit} м³/ч)`,
      status: 'success',
      source: 'Балансировщик СП 60.13330',
      floorName: activeFloor?.name || '',
      roomsCount: mopRooms.length,
      totalSupply: sup + deficit,
      totalExhaust: exh,
      summary: `Распределен компенсационный приток +${deficit} м³/ч по ${mopRooms.length} коридорам/холлам пропорционально площади.`
    });
  };

  const handleExportExcel = () => {
    if (rooms.length === 0) {
      setError('Сначала загрузите PDF-план или сформируйте перечень помещений.');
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
    setSuccessMsg('Полная ведомость ХОВС (ГОСТ 21.602, кратности СП 60.13330 и смета ОВиК) выгружена в Excel.');
    logHistory({
      type: 'export',
      title: `Экспорт ведомости ХОВС в Excel (${activeFloor?.name || 'Этаж'})`,
      status: 'success',
      source: 'ГОСТ 21.602 Экспорт',
      floorName: activeFloor?.name || '',
      fileName: cadFile?.name || '',
      roomsCount: rooms.length,
      totalSupply: floorAudit.generalSupply,
      totalExhaust: floorAudit.generalExhaust,
      summary: `Выгружено ${rooms.length} помещений (подтверждено: ${verifiedCount}, расхождений: ${flaggedCount}). Смета: ${estimate.grandTotal.toLocaleString('ru-RU')} ₽.`
    });
  };

  const totalArea = rooms.reduce((s, r) => s + r.area, 0).toFixed(2);
  const totalVol = rooms.reduce((s, r) => s + r.volume, 0).toFixed(1);
  const totalSupply = floorAudit.generalSupply;
  const totalExhaust = floorAudit.generalExhaust;

  return (
    <div className="min-h-screen flex w-full bg-white text-slate-900">
      {/* 1. Навигационный сайдбар */}
      <Sidebar
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'history') {
            setHighlightedNormCode('');
          }
        }}
        roomsCount={rooms.length}
        verifiedCount={verifiedCount}
        flaggedCount={flaggedCount}
        floorsCount={floors.length}
        systemsCount={estimate.systems.length}
        historyCount={historyEntries.length}
        activeFloor={activeFloor}
        currentNetHeight={currentNetHeight}
      />

      {/* 2. Основная белая рабочая область */}
      <main className="flex-1 flex flex-col min-w-0 bg-white overflow-y-auto">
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
        />

        <AlertBanner error={error} successMsg={successMsg} />

        <KpiCards
          roomsCount={rooms.length}
          verifiedCount={verifiedCount}
          flaggedCount={flaggedCount}
          currentNetHeight={currentNetHeight}
          totalArea={totalArea}
          totalVol={totalVol}
          totalSupply={totalSupply}
          totalExhaust={totalExhaust}
          grandTotal={estimate.grandTotal}
        />

        {/* ВКЛАДКА 1: 2D-ПЛАН И ПРОВЕРКА РАСЧЕТОВ ИИ */}
        {activeTab === 'map' && (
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
          />
        )}

        {/* ВКЛАДКА 2: ЭТАЖИ И ВЫСОТНЫЕ ОТМЕТКИ */}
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

        {/* ВКЛАДКА 3: ЭКСПЛИКАЦИЯ И ПРОВЕРКА СП */}
        {activeTab === 'table' && (
          <ExplicationPage
            rooms={rooms}
            currentNetHeight={currentNetHeight}
            totalArea={totalArea}
            totalVol={totalVol}
            totalSupply={totalSupply}
            totalExhaust={totalExhaust}
            onSelectRoom={(id) => { setSelectedId(id); setActiveTab('map'); }}
            onVerifyRoom={handleVerifyRoom}
            onOpenNormative={handleOpenNormative}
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

        {/* ВКЛАДКА 5: ИСТОРИЯ ЗАПРОСОВ И ДОКУМЕНТЫ ГОСТ/СП */}
        {activeTab === 'history' && (
          <HistoryAndNormsPage
            initialSection={historySubSection}
            highlightedNormCode={highlightedNormCode}
            historyEntries={historyEntries}
            customNormatives={customNormatives}
            onDeleteHistoryEntry={(id) => setHistoryEntries(deleteHistoryEntry(id))}
            onClearHistory={() => setHistoryEntries(clearHistory())}
            onSaveCustomNormative={(doc) => {
              setCustomNormatives(saveCustomNormative(doc));
              setSuccessMsg(`Нормативный документ «${doc.code}» добавлен в локальную библиотеку.`);
            }}
            onDeleteCustomNormative={(id) => {
              setCustomNormatives(deleteCustomNormative(id));
              setSuccessMsg('Пользовательский нормативный документ удален.');
            }}
          />
        )}
      </main>
    </div>
  );
}

export default App;
