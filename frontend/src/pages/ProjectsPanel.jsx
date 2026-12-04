import React, { useMemo, useState } from 'react';
import { Building2, FileText, FolderOpen, Plus, Search, Trash2 } from 'lucide-react';

function formatDate(value) {
  if (!value) return 'Дата не указана';
  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

export function ProjectsPanel({ projects = [], currentProjectId, onOpenProject, onDeleteProject, onNewProject }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return projects;
    return projects.filter(project => project.name.toLowerCase().includes(normalized));
  }, [projects, query]);

  return (
    <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Найти проект по названию…"
            aria-label="Поиск сохранённых проектов"
            className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-600"
          />
        </div>
        <button
          type="button"
          onClick={onNewProject}
          className="px-3.5 py-2 rounded-lg bg-[#0F4C81] hover:bg-[#0B3A63] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4" /> Новый проект
        </button>
      </div>

      <div className="px-5 py-3 border-b border-slate-100 text-xs text-slate-500 leading-relaxed">
        Здесь хранятся только проекты: исходные PDF по этажам, найденные помещения, расчёты, выбранные зоны и ручные правки. Технические события и журналы запросов не сохраняются.
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 text-center">
          <FolderOpen className="w-9 h-9 mx-auto text-slate-300" />
          <p className="text-sm font-semibold text-slate-800 mt-3">
            {projects.length ? 'Проекты по запросу не найдены' : 'Сохранённых проектов пока нет'}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 max-w-lg mx-auto leading-relaxed">
            Загрузите архитектурные PDF на главной странице. Проект появится здесь автоматически, а при следующем запуске откроется последний рабочий проект.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 divide-slate-200">
          {filtered.map(project => {
            const isCurrent = project.id === currentProjectId;
            return (
              <article key={project.id} className="p-5 border-b xl:border-b-0 xl:border-r border-slate-100 last:border-b-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 break-words">{project.name}</h3>
                      {isCurrent && <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-800">Открыт сейчас</span>}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">Изменён: {formatDate(project.updatedAt)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(project.id)}
                    className="p-2 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                    title="Удалить проект"
                    aria-label={`Удалить проект ${project.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="px-2 py-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <Building2 className="w-4 h-4 mx-auto text-sky-700" />
                    <strong className="block text-sm font-mono text-slate-900 mt-1">{project.floorsCount}</strong>
                    <span className="text-[10px] text-slate-500">этажей</span>
                  </div>
                  <div className="px-2 py-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <FileText className="w-4 h-4 mx-auto text-orange-700" />
                    <strong className="block text-sm font-mono text-slate-900 mt-1">{project.filesCount}</strong>
                    <span className="text-[10px] text-slate-500">PDF</span>
                  </div>
                  <div className="px-2 py-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <FolderOpen className="w-4 h-4 mx-auto text-slate-600" />
                    <strong className="block text-sm font-mono text-slate-900 mt-1">{project.roomsCount}</strong>
                    <span className="text-[10px] text-slate-500">помещений</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="mt-4 w-full px-3 py-2 rounded-lg bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 hover:border-sky-400 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <FolderOpen className="w-4 h-4" /> {isCurrent ? 'Вернуться к проекту' : 'Открыть и восстановить'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
