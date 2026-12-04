import { getProjectSummary, normalizeProject } from './projectModel.js';

const DB_NAME = 'ai_ventilation_local_projects';
const DB_VERSION = 1;
const PROJECTS_STORE = 'projects';
const META_STORE = 'meta';
const LAST_PROJECT_KEY = 'lastProjectId';

let databasePromise = null;
const memoryProjects = new Map();
let memoryLastProjectId = null;

export function arrayBufferToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToUint8Array(value) {
  const binary = atob(value || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Ошибка локальной базы проектов'));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Ошибка записи локального проекта'));
    transaction.onabort = () => reject(transaction.error || new Error('Запись локального проекта отменена'));
  });
}

function openDatabase() {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступна'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Не удалось открыть локальную базу'));
    request.onblocked = () => reject(new Error('Локальная база заблокирована другой вкладкой'));
  });
  return databasePromise;
}

async function withStore(storeName, mode, operation) {
  const db = await openDatabase();
  const transaction = db.transaction(storeName, mode);
  const result = await operation(transaction.objectStore(storeName));
  await transactionDone(transaction);
  return result;
}

export async function listProjects() {
  try {
    const records = await withStore(PROJECTS_STORE, 'readonly', store => requestResult(store.getAll()));
    return records.map(normalizeProject).map(getProjectSummary)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  } catch {
    return [...memoryProjects.values()].map(normalizeProject).map(getProjectSummary)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }
}

export async function getProject(id) {
  if (!id) return null;
  try {
    const record = await withStore(PROJECTS_STORE, 'readonly', store => requestResult(store.get(id)));
    return record ? normalizeProject(record) : null;
  } catch {
    return memoryProjects.has(id) ? normalizeProject(memoryProjects.get(id)) : null;
  }
}

export async function getLastProject() {
  try {
    const id = await withStore(META_STORE, 'readonly', store => requestResult(store.get(LAST_PROJECT_KEY)));
    return id ? getProject(id) : null;
  } catch {
    return memoryLastProjectId ? getProject(memoryLastProjectId) : null;
  }
}

export async function saveProject(project) {
  const normalized = normalizeProject({
    ...project,
    updatedAt: project.updatedAt || new Date().toISOString()
  });
  try {
    await withStore(PROJECTS_STORE, 'readwrite', store => requestResult(store.put(normalized)));
    await withStore(META_STORE, 'readwrite', store => requestResult(store.put(normalized.id, LAST_PROJECT_KEY)));
  } catch {
    memoryProjects.set(normalized.id, normalized);
    memoryLastProjectId = normalized.id;
  }
  return normalized;
}

export async function deleteProject(id) {
  try {
    await withStore(PROJECTS_STORE, 'readwrite', store => requestResult(store.delete(id)));
    const lastId = await withStore(META_STORE, 'readonly', store => requestResult(store.get(LAST_PROJECT_KEY)));
    if (lastId === id) {
      const remaining = await listProjects();
      await withStore(META_STORE, 'readwrite', store => requestResult(store.put(remaining[0]?.id || '', LAST_PROJECT_KEY)));
    }
  } catch {
    memoryProjects.delete(id);
    if (memoryLastProjectId === id) memoryLastProjectId = [...memoryProjects.keys()][0] || null;
  }
}
