// Классификатор и цветовая палитра категорий помещений СП 60.13330 / СП 118.13330 / СП 113.13330 / СП 7.13130
export const ROOM_CATEGORIES = {
  parking: {
    id: 'parking',
    label: 'Автостоянка / Паркинг',
    color: '#f59e0b', // Amber
    fill: 'rgba(245, 158, 11, 0.22)',
    border: '#f59e0b',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    tag: 'П-Паркинг / В-Паркинг'
  },
  bathroom: {
    id: 'bathroom',
    label: 'Санузлы и Душевые',
    color: '#06b6d4', // Cyan
    fill: 'rgba(6, 182, 212, 0.22)',
    border: '#06b6d4',
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    tag: 'В-СУ'
  },
  cleaning: {
    id: 'cleaning',
    label: 'ПУИ / Уборочные',
    color: '#6366f1', // Indigo
    fill: 'rgba(99, 102, 241, 0.22)',
    border: '#6366f1',
    badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    tag: 'В-СУ'
  },
  waste: {
    id: 'waste',
    label: 'Мусорокамера (Изолир.)',
    color: '#ec4899', // Pink
    fill: 'rgba(236, 72, 153, 0.22)',
    border: '#ec4899',
    badge: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
    tag: 'В-Мусор'
  },
  server: {
    id: 'server',
    label: 'Серверная / ЦОД / ИБП',
    color: '#8b5cf6', // Violet
    fill: 'rgba(139, 92, 246, 0.22)',
    border: '#8b5cf6',
    badge: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
    tag: 'П-Тех / В-Тех'
  },
  electrical: {
    id: 'electrical',
    label: 'Электрощитовая / ГРЩ / СС',
    color: '#a855f7', // Purple
    fill: 'rgba(168, 85, 247, 0.22)',
    border: '#a855f7',
    badge: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    tag: 'В1-Тех'
  },
  technical: {
    id: 'technical',
    label: 'ИТП / Насосная / КНС / ДЭС',
    color: '#f43f5e', // Rose
    fill: 'rgba(244, 63, 94, 0.22)',
    border: '#f43f5e',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    tag: 'П1 / В1'
  },
  ventilation: {
    id: 'ventilation',
    label: 'Венткамера / ХЦ / АУПТ',
    color: '#10b981', // Emerald
    fill: 'rgba(16, 185, 129, 0.22)',
    border: '#10b981',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    tag: 'П1 / В1'
  },
  smokeLock: {
    id: 'smokeLock',
    label: 'Тамбур-шлюз ПД (Пожар)',
    color: '#f97316', // Orange
    fill: 'rgba(249, 115, 22, 0.22)',
    border: '#f97316',
    badge: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    tag: 'ПД-Подпор'
  },
  kitchen: {
    id: 'kitchen',
    label: 'Кухня / Столовая / Буфет',
    color: '#eab308', // Yellow
    fill: 'rgba(234, 179, 8, 0.22)',
    border: '#eab308',
    badge: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
    tag: 'П1 / В-Кухня'
  },
  common: {
    id: 'common',
    label: 'МОП / Коридоры / Тамбуры',
    color: '#0284c7', // Sky
    fill: 'rgba(2, 132, 199, 0.22)',
    border: '#0284c7',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    tag: 'П1 / В1'
  },
  office: {
    id: 'office',
    label: 'Офис / Рабочее помещение',
    color: '#3b82f6', // Blue
    fill: 'rgba(59, 130, 246, 0.22)',
    border: '#3b82f6',
    badge: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    tag: 'П1 / В1'
  },
  storage: {
    id: 'storage',
    label: 'Склад / Кладовая / Архив',
    color: '#64748b', // Slate
    fill: 'rgba(100, 116, 139, 0.22)',
    border: '#64748b',
    badge: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
    tag: 'П1 / В1'
  }
};

function hasWord(text, word) {
  return new RegExp(`(^|[^а-яёa-z0-9])${word}([^а-яёa-z0-9]|$)`, 'i').test(text);
}

export function detectRoomCategoryId(room) {
  const lower = ((room.rawName || '') + ' ' + (room.normalizedType || '')).toLowerCase();

  if (lower.includes('мусорокамер') || lower.includes('мусоросбор') || lower.includes('мусорн')) {
    return 'waste';
  }
  if (lower.includes('санузел') || lower.includes('уборн') || lower.includes('туалет') || lower.includes('с/у') || lower.includes('душев')) {
    return 'bathroom';
  }
  if (hasWord(lower, 'пуи') || lower.includes('уборочн') || lower.includes('уборка')) {
    return 'cleaning';
  }
  if (lower.includes('серверн') || hasWord(lower, 'цод') || lower.includes('кроссов') || hasWord(lower, 'атс')) {
    return 'server';
  }
  if (
    lower.includes('электрощит') ||
    hasWord(lower, 'грщ') ||
    hasWord(lower, 'ибп') ||
    hasWord(lower, 'асо') ||
    hasWord(lower, 'сс') ||
    lower.includes('слаботоч') ||
    lower.includes('аккумулятор')
  ) {
    return 'electrical';
  }
  if (
    hasWord(lower, 'итп') ||
    lower.includes('тепловой пункт') ||
    lower.includes('насосн') ||
    hasWord(lower, 'кнс') ||
    lower.includes('водомер') ||
    lower.includes('дизель') ||
    hasWord(lower, 'дэс') ||
    lower.includes('топлив')
  ) {
    return 'technical';
  }
  if (lower.includes('венткамер') || lower.includes('холодильн') || lower.includes('кондиционир')) {
    return 'ventilation';
  }
  if (
    room.isFireLock === true ||
    lower.includes('тамбур-шлюз') ||
    lower.includes('подпор') ||
    (/лифтов(ой|ый)\s+холл/i.test(lower) && room.isFireLock !== false)
  ) {
    return 'smokeLock';
  }
  if (lower.includes('кухн') || lower.includes('столов') || lower.includes('буфет') || lower.includes('приема пищи') || lower.includes('горяч')) {
    return 'kitchen';
  }
  if (lower.includes('кладов') || lower.includes('склад') || lower.includes('хранен') || lower.includes('архив') || lower.includes('инвентар')) {
    return 'storage';
  }
  if (lower.includes('тамбур') || lower.includes('коридор') || hasWord(lower, 'моп') || lower.includes('вестибюл') || lower.includes('лестнич') || lower.includes('холл')) {
    return 'common';
  }
  if (lower.includes('автостоянк') || lower.includes('паркинг') || lower.includes('автомобил') || lower.includes('машино') || lower.includes('рампа')) {
    return 'parking';
  }
  if (
    lower.includes('офис') ||
    lower.includes('кабинет') ||
    lower.includes('переговор') ||
    lower.includes('диспетчер') ||
    lower.includes('охрана') ||
    hasWord(lower, 'пост') ||
    lower.includes('администр') ||
    lower.includes('коворкинг')
  ) {
    return 'office';
  }
  return 'storage';
}

export function getRoomCategory(room) {
  const id = detectRoomCategoryId(room);
  return ROOM_CATEGORIES[id] || ROOM_CATEGORIES.storage;
}
