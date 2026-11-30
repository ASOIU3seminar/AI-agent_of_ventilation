// Хранилище истории запросов ИИ-агента и пользовательских нормативных документов (localStorage)

const HISTORY_STORAGE_KEY = 'hvac_ai_request_history_v1';
const CUSTOM_NORMS_STORAGE_KEY = 'hvac_custom_normatives_v1';
const MAX_HISTORY_ITEMS = 120;

function getStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {}
  return null;
}

export function createHistoryEntry({
  type = 'analysis', // 'pdf_upload' | 'llm_analysis' | 'demo_load' | 'verification' | 'export' | 'balance'
  title = 'Операция ИИ-агента',
  status = 'success', // 'success' | 'warning' | 'error'
  source = 'Движок СП 60.13330',
  floorName = '',
  fileName = '',
  model = '',
  roomsCount = 0,
  totalSupply = 0,
  totalExhaust = 0,
  verifiedCount = 0,
  flaggedCount = 0,
  summary = '',
  details = null
} = {}) {
  const now = new Date();
  return {
    id: `hist-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.toISOString(),
    type,
    title,
    status,
    source,
    floorName,
    fileName,
    model,
    roomsCount: Number(roomsCount) || 0,
    totalSupply: Math.round(Number(totalSupply) || 0),
    totalExhaust: Math.round(Number(totalExhaust) || 0),
    verifiedCount: Number(verifiedCount) || 0,
    flaggedCount: Number(flaggedCount) || 0,
    summary,
    details
  };
}

export function loadHistory(storageOverride = null) {
  const store = storageOverride || getStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendHistoryEntry(entryInput, storageOverride = null) {
  const entry = entryInput?.id && entryInput?.timestamp
    ? entryInput
    : createHistoryEntry(entryInput);
  const current = loadHistory(storageOverride);
  const next = [entry, ...current].slice(0, MAX_HISTORY_ITEMS);
  const store = storageOverride || getStorage();
  if (store) {
    try {
      store.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function deleteHistoryEntry(entryId, storageOverride = null) {
  const current = loadHistory(storageOverride);
  const next = current.filter(item => item.id !== entryId);
  const store = storageOverride || getStorage();
  if (store) {
    try {
      store.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function clearHistory(storageOverride = null) {
  const store = storageOverride || getStorage();
  if (store) {
    try {
      store.removeItem(HISTORY_STORAGE_KEY);
    } catch {}
  }
  return [];
}

export function filterHistory(entries, { query = '', type = 'all', status = 'all' } = {}) {
  const q = (query || '').trim().toLowerCase();
  return (entries || []).filter(item => {
    if (type !== 'all' && item.type !== type) return false;
    if (status !== 'all' && item.status !== status) return false;
    if (!q) return true;
    const haystack = [
      item.title,
      item.source,
      item.floorName,
      item.fileName,
      item.model,
      item.summary
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

// Пользовательские загруженные нормативы (выдержки / регламенты)
export function loadCustomNormatives(storageOverride = null) {
  const store = storageOverride || getStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(CUSTOM_NORMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomNormative(doc, storageOverride = null) {
  const current = loadCustomNormatives(storageOverride);
  const entry = {
    id: doc.id || `custom-norm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: (doc.code || 'Документ').trim(),
    type: 'Загруженные',
    title: (doc.title || doc.fileName || 'Пользовательский норматив').trim(),
    status: 'Локальный документ',
    scope: (doc.scope || 'Пользовательская выдержка / внутренний стандарт для сверки ИИ-агента').trim(),
    categories: Array.isArray(doc.categories) ? doc.categories : [],
    keyFormulas: Array.isArray(doc.keyFormulas) ? doc.keyFormulas : [],
    clauses: Array.isArray(doc.clauses) && doc.clauses.length > 0
      ? doc.clauses
      : [{ clause: 'Текст документа', summary: doc.fileName || 'Выдержка', details: (doc.content || '').slice(0, 6000) }],
    verificationChecklist: Array.isArray(doc.verificationChecklist) ? doc.verificationChecklist : [],
    addedAt: new Date().toISOString(),
    fileName: doc.fileName || ''
  };
  const next = [entry, ...current];
  const store = storageOverride || getStorage();
  if (store) {
    try {
      store.setItem(CUSTOM_NORMS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function deleteCustomNormative(id, storageOverride = null) {
  const current = loadCustomNormatives(storageOverride);
  const next = current.filter(d => d.id !== id);
  const store = storageOverride || getStorage();
  if (store) {
    try {
      store.setItem(CUSTOM_NORMS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}
