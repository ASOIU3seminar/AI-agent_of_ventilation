// Классификатор и светлая архитектурная палитра категорий помещений
// СП 60.13330 / СП 118.13330 / СП 113.13330 / СП 7.13130
export const ROOM_CATEGORIES = {
  parking: {
    id: 'parking',
    label: 'Автостоянка / Паркинг',
    color: '#B45309',
    fill: '#FEF3C7',
    border: '#D97706',
    badge: 'bg-amber-50 text-amber-800 border-amber-300',
    tag: 'П-Паркинг / В-Паркинг'
  },
  bathroom: {
    id: 'bathroom',
    label: 'Санузлы и Душевые',
    color: '#0E7490',
    fill: '#ECFEFF',
    border: '#0891B2',
    badge: 'bg-cyan-50 text-cyan-800 border-cyan-300',
    tag: 'В-СУ'
  },
  cleaning: {
    id: 'cleaning',
    label: 'ПУИ / Уборочные',
    color: '#4338CA',
    fill: '#EEF2FF',
    border: '#4F46E5',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-300',
    tag: 'В-СУ'
  },
  waste: {
    id: 'waste',
    label: 'Мусорокамера (Изолир.)',
    color: '#BE185D',
    fill: '#FDF2F8',
    border: '#DB2777',
    badge: 'bg-pink-50 text-pink-800 border-pink-300',
    tag: 'В-Мусор'
  },
  server: {
    id: 'server',
    label: 'Серверная / ЦОД / ИБП',
    color: '#6D28D9',
    fill: '#F5F3FF',
    border: '#7C3AED',
    badge: 'bg-violet-50 text-violet-800 border-violet-300',
    tag: 'П-Тех / В-Тех'
  },
  electrical: {
    id: 'electrical',
    label: 'Электрощитовая / ГРЩ / СС',
    color: '#7E22CE',
    fill: '#FAF5FF',
    border: '#9333EA',
    badge: 'bg-purple-50 text-purple-800 border-purple-300',
    tag: 'В1-Тех'
  },
  technical: {
    id: 'technical',
    label: 'ИТП / Насосная / КНС / ДЭС',
    color: '#BE123C',
    fill: '#FFF1F2',
    border: '#E11D48',
    badge: 'bg-rose-50 text-rose-800 border-rose-300',
    tag: 'П1 / В1'
  },
  ventilation: {
    id: 'ventilation',
    label: 'Венткамера / ХЦ / АУПТ',
    color: '#047857',
    fill: '#ECFDF5',
    border: '#059669',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    tag: 'П1 / В1'
  },
  smokeLock: {
    id: 'smokeLock',
    label: 'Тамбур-шлюз ПД (Пожар)',
    color: '#C2410C',
    fill: '#FFF7ED',
    border: '#EA580C',
    badge: 'bg-orange-50 text-orange-800 border-orange-300',
    tag: 'ПД-Подпор'
  },
  kitchen: {
    id: 'kitchen',
    label: 'Кухня / Столовая / Буфет',
    color: '#A16207',
    fill: '#FEFCE8',
    border: '#CA8A04',
    badge: 'bg-yellow-50 text-yellow-800 border-yellow-300',
    tag: 'П1 / В-Кухня'
  },
  common: {
    id: 'common',
    label: 'МОП / Коридоры / Тамбуры',
    color: '#0369A1',
    fill: '#F0F9FF',
    border: '#0284C7',
    badge: 'bg-sky-50 text-sky-800 border-sky-300',
    tag: 'П1 / В1'
  },
  office: {
    id: 'office',
    label: 'Офис / Рабочее помещение',
    color: '#0F4C81',
    fill: '#EFF6FF',
    border: '#2563EB',
    badge: 'bg-blue-50 text-blue-800 border-blue-300',
    tag: 'П1 / В1'
  },
  storage: {
    id: 'storage',
    label: 'Склад / Кладовая / Архив',
    color: '#475569',
    fill: '#F8FAFC',
    border: '#64748B',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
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
  if (
    lower.includes('санузел') ||
    lower.includes('уборн') ||
    lower.includes('туалет') ||
    lower.includes('с/у') ||
    lower.includes('душев') ||
    lower.includes('умывальн') ||
    lower.includes('писсуар') ||
    lower.includes('раковин') ||
    ((Number(room.toilets) > 0 || Number(room.urinals) > 0 || Number(room.showers) > 0 || Number(room.sinks) > 0) &&
      !lower.includes('кухн') &&
      !lower.includes('пуи') &&
      !lower.includes('убороч'))
  ) {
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
  if (lower.includes('кухн') || lower.includes('столов') || lower.includes('буфет') || lower.includes('приема пищи') || lower.includes('кофе') || lower.includes('горяч')) {
    return 'kitchen';
  }
  // Узкое правило до общего «хранения»: это паркинг, а не склад.
  if (/хранени[а-яё]*\s+автомобил/i.test(lower)) {
    return 'parking';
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
    lower.includes('коворкинг') ||
    lower.includes('приемн') ||
    lower.includes('комната отдыха') ||
    lower.includes('водительск')
  ) {
    return 'office';
  }
  return 'storage';
}

export function getRoomCategory(room) {
  const id = detectRoomCategoryId(room);
  return ROOM_CATEGORIES[id] || ROOM_CATEGORIES.storage;
}
