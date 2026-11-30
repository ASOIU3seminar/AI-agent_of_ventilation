import React, { useState, useMemo } from 'react';
import {
  History,
  BookOpen,
  Search,
  Trash2,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  Plus,
  X,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ExternalLink
} from 'lucide-react';
import { NORMATIVE_DOCUMENTS, NORMATIVE_TYPES } from '../constants/normativesLibrary.js';
import { filterHistory } from '../utils/historyStore.js';

const HISTORY_TYPE_LABELS = {
  all: 'Все события',
  pdf_upload: 'Загрузка PDF',
  llm_analysis: 'Запрос к ИИ (LLM)',
  verification: 'Проверка человеком',
  demo_load: 'Демо-план',
  balance: 'Балансировка МОП',
  export: 'Экспорт ХОВС'
};

function formatDateTime(iso) {
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso || '';
  }
}

export function HistoryAndNormsPage({
  initialSection = 'history',
  highlightedNormCode = '',
  historyEntries = [],
  customNormatives = [],
  onDeleteHistoryEntry,
  onClearHistory,
  onSaveCustomNormative,
  onDeleteCustomNormative
}) {
  const [section, setSection] = useState(initialSection);

  // Состояние вкладки "История запросов"
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyType, setHistoryType] = useState('all');
  const [expandedHistoryId, setExpandedHistoryId] = useState(null);

  // Состояние вкладки "Документы ГОСТ и СП"
  const [normQuery, setNormQuery] = useState(highlightedNormCode || '');
  const [normTypeFilter, setNormTypeFilter] = useState('Все');
  const [selectedNormId, setSelectedNormId] = useState(null);
  const [showAddDocModal, setShowAddDocModal] = useState(false);
  const [newDocCode, setNewDocCode] = useState('');
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocContent, setNewDocContent] = useState('');
  const [newDocFileName, setNewDocFileName] = useState('');

  // Синхронизация при переходе по ссылке "Сверить с ГОСТ/СП" из инспектора
  React.useEffect(() => {
    if (highlightedNormCode) {
      setSection('norms');
      const shortCode = highlightedNormCode.split('/')[0].split('п.')[0].split('табл.')[0].split('прил.')[0].trim();
      setNormQuery(shortCode);
      setNormTypeFilter('Все');
    }
  }, [highlightedNormCode]);

  const filteredHistory = useMemo(
    () => filterHistory(historyEntries, { query: historyQuery, type: historyType }),
    [historyEntries, historyQuery, historyType]
  );

  const allNormatives = useMemo(
    () => [...customNormatives, ...NORMATIVE_DOCUMENTS],
    [customNormatives]
  );

  const filteredNormatives = useMemo(() => {
    const q = (normQuery || '').trim().toLowerCase();
    return allNormatives.filter(doc => {
      if (normTypeFilter !== 'Все' && doc.type !== normTypeFilter) return false;
      if (!q) return true;
      const haystack = [
        doc.code,
        doc.title,
        doc.scope,
        ...(doc.keyFormulas || []),
        ...(doc.clauses || []).map(c => `${c.clause} ${c.summary} ${c.details}`)
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allNormatives, normQuery, normTypeFilter]);

  const activeNormDoc =
    filteredNormatives.find(d => d.id === selectedNormId) || filteredNormatives[0] || null;

  const handleNormFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNewDocFileName(file.name);
    if (!newDocCode) {
      setNewDocCode(file.name.replace(/\.[^.]+$/, ''));
    }
    if (!newDocTitle) {
      setNewDocTitle(`Загруженный норматив: ${file.name}`);
    }
    if (file.type.startsWith('text/') || /\.(txt|md|csv|json)$/i.test(file.name)) {
      const text = await file.text();
      setNewDocContent(text.slice(0, 8000));
    } else {
      setNewDocContent(
        `Прикреплен локальный файл норматива «${file.name}» (${Math.round(file.size / 1024)} КБ). Добавьте сюда ключевые выдержки пунктов СП/ГОСТ для быстрой сверки с ИИ-агентом.`
      );
    }
  };

  const handleSubmitCustomNorm = (e) => {
    e.preventDefault();
    if (!newDocCode.trim() && !newDocTitle.trim()) return;
    onSaveCustomNormative({
      code: newDocCode.trim() || 'Внутренний СП',
      title: newDocTitle.trim() || newDocCode.trim(),
      content: newDocContent.trim() || 'Пользовательский нормативный документ для сверки расчетов ИИ.',
      fileName: newDocFileName
    });
    setNewDocCode('');
    setNewDocTitle('');
    setNewDocContent('');
    setNewDocFileName('');
    setShowAddDocModal(false);
    setNormTypeFilter('Все');
  };

  return (
    <div className="p-6 space-y-5">
      {/* Переключатель подразделов: История запросов ИИ / Документы ГОСТ и СП */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            История запросов ИИ и база нормативов ГОСТ и СП
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Журнал всех обращений к ИИ-агенту и официальные выдержки нормативных документов для независимой проверки расчетов
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-1">
          <button
            type="button"
            onClick={() => setSection('history')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              section === 'history'
                ? 'bg-white text-sky-700 shadow-sm border border-sky-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className={`w-3.5 h-3.5 ${section === 'history' ? 'text-sky-600' : ''}`} />
            История запросов ({historyEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('norms')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              section === 'norms'
                ? 'bg-white text-sky-700 shadow-sm border border-sky-200/80'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className={`w-3.5 h-3.5 ${section === 'norms' ? 'text-orange-600' : ''}`} />
            Документы ГОСТ и СП ({allNormatives.length})
          </button>
        </div>
      </div>

      {/* РАЗДЕЛ 1: ИСТОРИЯ ЗАПРОСОВ */}
      {section === 'history' && (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Поиск по файлу, модели, этажу или описанию..."
                  className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#0F4C81]"
                />
              </div>

              <select
                value={historyType}
                onChange={(e) => setHistoryType(e.target.value)}
                aria-label="Фильтр типа событий"
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-[#0F4C81]"
              >
                {Object.entries(HISTORY_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>

            {historyEntries.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 border border-slate-300 hover:border-red-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Очистить журнал
              </button>
            )}
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-slate-800">
                История запросов пока пуста
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Каждая загрузка PDF-плана, запрос к локальной LLM (Ollama), проверка помещения человеком и экспорт ведомости ХОВС фиксируются здесь автоматически.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredHistory.map((item) => {
                const isExpanded = expandedHistoryId === item.id;
                const StatusIcon =
                  item.status === 'error'
                    ? XCircle
                    : item.status === 'warning'
                    ? AlertTriangle
                    : CheckCircle2;
                const statusColor =
                  item.status === 'error'
                    ? 'text-red-700'
                    : item.status === 'warning'
                    ? 'text-amber-700'
                    : 'text-emerald-700';

                return (
                  <div key={item.id} className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <StatusIcon className={`w-4 h-4 mt-0.5 shrink-0 ${statusColor}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">{item.title}</span>
                            <span className="text-[11px] text-slate-400">·</span>
                            <span className="text-[11px] font-medium text-[#0F4C81]">
                              {HISTORY_TYPE_LABELS[item.type] || item.type}
                            </span>
                            {item.model && (
                              <>
                                <span className="text-[11px] text-slate-400">·</span>
                                <span className="text-[11px] font-mono text-slate-600">{item.model}</span>
                              </>
                            )}
                          </div>
                          {item.summary && (
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {item.summary}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500">
                            <span>{formatDateTime(item.timestamp)}</span>
                            {item.floorName && <span className="font-sans">Этаж: {item.floorName}</span>}
                            {item.fileName && <span className="font-sans">Файл: {item.fileName}</span>}
                            {item.roomsCount > 0 && <span>Помещений: {item.roomsCount}</span>}
                            {(item.totalSupply > 0 || item.totalExhaust > 0) && (
                              <span>
                                П/В:{' '}
                                <span className="text-sky-700 font-semibold">{item.totalSupply.toLocaleString('ru-RU')}</span>
                                {' / '}
                                <span className="text-orange-700 font-semibold">{item.totalExhaust.toLocaleString('ru-RU')}</span>
                                {' м³/ч'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.details && (
                          <button
                            type="button"
                            onClick={() => setExpandedHistoryId(isExpanded ? null : item.id)}
                            className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-slate-300 text-[11px] font-medium text-slate-700 flex items-center gap-1"
                          >
                            Детали
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteHistoryEntry(item.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                          title="Удалить запись"
                          aria-label="Удалить запись из истории"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isExpanded && item.details && (
                      <div className="mt-3 ml-7 p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 text-[11px] font-mono text-slate-700 whitespace-pre-wrap break-words">
                        {typeof item.details === 'string'
                          ? item.details
                          : JSON.stringify(item.details, null, 2)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* РАЗДЕЛ 2: ДОКУМЕНТЫ НОРМАТИВОВ ГОСТ И СП */}
      {section === 'norms' && (
        <div className="grid grid-cols-12 gap-5">
          {/* Левая колонка: список документов ГОСТ/СП и поиск */}
          <div className="col-span-12 lg:col-span-4 rounded-xl bg-white border border-slate-200 overflow-hidden flex flex-col max-h-[680px]">
            <div className="p-4 border-b border-slate-200 bg-[#F8FAFC] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  Реестр ГОСТ, СП и СанПиН
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddDocModal(true)}
                  className="px-2.5 py-1 rounded-md bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-[11px] font-semibold flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3 h-3" /> Добавить
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={normQuery}
                  onChange={(e) => setNormQuery(e.target.value)}
                  placeholder="Поиск: СП 60, санузел, паркинг, ПД..."
                  className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {NORMATIVE_TYPES.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNormTypeFilter(t)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      normTypeFilter === t
                        ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-200 flex-1">
              {filteredNormatives.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Документы по запросу не найдены.
                </div>
              ) : (
                filteredNormatives.map(doc => {
                  const isActive = activeNormDoc?.id === doc.id;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedNormId(doc.id)}
                      className={`w-full text-left px-4 py-3 transition-colors ${
                        isActive ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-bold font-mono ${isActive ? 'text-sky-700' : 'text-slate-900'}`}>
                          {doc.code}
                        </span>
                        <span className={`text-[10px] font-semibold ${isActive ? 'text-orange-600' : 'text-slate-500'}`}>
                          {doc.type}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 line-clamp-2 leading-snug">
                        {doc.title}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Правая колонка: карточка выбранного нормативного документа */}
          <div className="col-span-12 lg:col-span-8 rounded-xl bg-white border border-slate-200 p-6 overflow-y-auto max-h-[680px]">
            {activeNormDoc ? (
              <div className="space-y-5">
                <div className="border-b border-slate-200 pb-4 flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <FileText className="w-4 h-4 text-[#0F4C81]" />
                      <span className="font-mono font-bold text-[#0F4C81]">{activeNormDoc.code}</span>
                      <span>·</span>
                      <span>{activeNormDoc.status}</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mt-1.5 leading-snug">
                      {activeNormDoc.title}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                      {activeNormDoc.scope}
                    </p>
                  </div>

                  {activeNormDoc.type === 'Загруженные' && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomNormative(activeNormDoc.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Удалить
                    </button>
                  )}
                </div>

                {/* Официальные источники документа */}
                {activeNormDoc.sources?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Официальные источники и тексты документа
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeNormDoc.sources.map((src, idx) => (
                        <a
                          key={`${src.url}-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2.5 rounded-lg bg-sky-50/40 hover:bg-sky-50 border border-sky-200/80 flex items-center justify-between gap-2 transition-colors group"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-sky-900 group-hover:text-sky-700 truncate">
                              {src.label}
                            </div>
                            <div className="text-[11px] font-mono text-sky-600 mt-0.5 truncate">
                              {src.publisher}
                            </div>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Таблица кратностей воздухообмена (Kпр / Kвыт) и удельных норм */}
                {activeNormDoc.ratesTable?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Нормативные кратности воздухообмена (Kпр / Kвыт) и удельные расходы
                    </h4>
                    <div className="rounded-lg border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2 px-3">Помещение / назначение</th>
                            <th className="py-2 px-3 text-sky-700">Приток (Kпр / Lпр)</th>
                            <th className="py-2 px-3 text-orange-700">Вытяжка (Kвыт / Lвыт)</th>
                            <th className="py-2 px-3 text-right">Пункт</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {activeNormDoc.ratesTable.map((row, idx) => (
                            <tr key={idx} className="bg-white hover:bg-slate-50/70">
                              <td className="py-2 px-3 font-medium text-slate-900">
                                {row.roomType}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-sky-700 font-semibold">
                                {row.supplyRate}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-orange-700 font-semibold">
                                {row.exhaustRate}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                {row.clause}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Ключевые формулы и расчетные нормы */}
                {activeNormDoc.keyFormulas?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Расчетные формулы и нормативные ставки
                    </h4>
                    <div className="space-y-1.5">
                      {activeNormDoc.keyFormulas.map((formula, idx) => (
                        <div
                          key={idx}
                          className="px-3.5 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 font-mono text-xs text-slate-900 flex items-start gap-2.5"
                        >
                          <span className="text-orange-600 font-bold shrink-0">{idx + 1}.</span>
                          <span>{formula}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Выдержки по пунктам документа */}
                {activeNormDoc.clauses?.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Выдержки из документа (пункты и таблицы)
                    </h4>
                    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 overflow-hidden">
                      {activeNormDoc.clauses.map((c, idx) => (
                        <div key={idx} className="p-4 bg-white">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#0F4C81]">
                              {c.clause}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-xs font-semibold text-slate-900">
                              {c.summary}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-wrap">
                            {c.details}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Чек-лист проверки ИИ-агента */}
                {activeNormDoc.verificationChecklist?.length > 0 && (
                  <div className="p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <ShieldCheck className="w-4 h-4 text-[#15803D]" />
                      Что проверить в расчете ИИ-агента по этому документу
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc list-inside">
                      {activeNormDoc.verificationChecklist.map((point, idx) => (
                        <li key={idx} className="leading-relaxed">{point}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-12 text-center text-xs text-slate-500">
                Выберите документ ГОСТ или СП из списка слева.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Модальное окно добавления своего нормативного документа */}
      {showAddDocModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCustomNorm}
            className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Добавить нормативный документ (СП / ГОСТ / СТО)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddDocModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <label className="flex items-center justify-center gap-2 p-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-700 font-medium transition-colors">
                <Upload className="w-4 h-4 text-[#0F4C81]" />
                <span>{newDocFileName || 'Загрузить файл выдержки (.txt, .md, .pdf)'}</span>
                <input
                  type="file"
                  accept=".txt,.md,.pdf,.csv"
                  onChange={handleNormFileUpload}
                  className="hidden"
                />
              </label>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Шифр документа (например: СТО АВОК 2.1-2017)
                </label>
                <input
                  type="text"
                  required
                  value={newDocCode}
                  onChange={(e) => setNewDocCode(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Полное наименование
                </label>
                <input
                  type="text"
                  required
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Выдержки пунктов / расчетные таблицы для сверки ИИ
                </label>
                <textarea
                  rows={5}
                  value={newDocContent}
                  onChange={(e) => setNewDocContent(e.target.value)}
                  placeholder="Вставьте ключевые требования, кратности или формулы..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#0F4C81]"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddDocModal(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-xs font-semibold"
              >
                Сохранить в библиотеку
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
