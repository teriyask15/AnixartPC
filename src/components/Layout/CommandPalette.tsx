import React, { useEffect, useState } from 'react';
import { Calendar, Download, Palette, Search, Shuffle, Star } from 'lucide-react';
import { Modal } from '../Common/Modal';
import { useApp } from '../../stores/appStore';
import { AnixApi } from '../../api/client';
import type { Release, ThemeMode } from '../../api/types';

export const CommandPalette: React.FC = () => {
  const { commandOpen, setCommandOpen, navigate, settings, updateSettings, toast } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Release[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    if (!commandOpen) {
      setQuery('');
      setResults([]);
      setActiveIndex(-1);
      return;
    }
  }, [commandOpen]);

  useEffect(() => {
    if (!commandOpen) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setActiveIndex(-1);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await AnixApi.search.releases(q, 0);
        if (active) {
          const list = (res?.content ?? []).slice(0, 6);
          setResults(list);
          setActiveIndex(list.length > 0 ? 0 : -1);
        }
      } catch {
        if (active) {
          setResults([]);
          setActiveIndex(-1);
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 240);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, commandOpen]);

  const cycleTheme = async () => {
    const order: ThemeMode[] = ['dark', 'amoled', 'midnight', 'light'];
    const next = order[(order.indexOf(settings.theme) + 1) % order.length];
    await updateSettings({ theme: next });
    toast(`Тема: ${next.toUpperCase()}`, 'info');
    setCommandOpen(false);
  };

  const openRandom = async () => {
    setCommandOpen(false);
    const res = await AnixApi.release.random();
    if (res?.release?.id) navigate({ page: 'release', releaseId: res.release.id });
  };

  return (
    <Modal open={commandOpen} onClose={() => setCommandOpen(false)} title="Быстрый поиск и команды" maxWidth="580px">
      <div className="space-y-4">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && results.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % results.length);
                return;
              }
              if (e.key === 'ArrowUp' && results.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
                return;
              }
              if (e.key === 'Enter') {
                if (activeIndex >= 0 && results[activeIndex]) {
                  setCommandOpen(false);
                  navigate({ page: 'release', releaseId: results[activeIndex].id });
                } else if (query.trim()) {
                  setCommandOpen(false);
                  navigate({ page: 'search', query: query.trim() });
                }
              }
            }}
            placeholder="Введите название аниме или нажмите Enter для полного поиска..."
            className="input-field w-full pl-9 pr-3 py-2.5 text-sm"
          />
        </div>

        {loading && <div className="text-xs text-[var(--text-muted)] px-1">Поиск...</div>}

        {results.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase text-[var(--text-muted)] px-1">
              Релизы <span className="opacity-60 font-normal normal-case">• ↑/↓ и Enter</span>
            </div>
            {results.map((r, idx) => (
              <button
                key={r.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  setCommandOpen(false);
                  navigate({ page: 'release', releaseId: r.id });
                }}
                className={`w-full flex items-center gap-3 p-2 rounded-xl cursor-pointer text-left transition-colors ${
                  activeIndex === idx
                    ? 'bg-[var(--accent-soft)] ring-1 ring-inset ring-[var(--accent)]/40'
                    : 'hover:bg-[var(--bg-card-hover)]'
                }`}
              >
                <img
                  src={r.image || ''}
                  alt=""
                  className="w-9 h-12 rounded-md object-cover bg-[var(--bg-input)] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{r.title_ru || r.title_original}</div>
                  <div className="text-xs text-[var(--text-muted)] flex items-center gap-2">
                    <span>{r.year}</span>
                    {r.category?.name && <span>• {r.category.name}</span>}
                    {r.grade ? (
                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                        <Star size={10} fill="currentColor" /> {r.grade.toFixed(1)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-1 pt-2 border-t border-[var(--border)]">
          <div className="text-[11px] font-semibold uppercase text-[var(--text-muted)] px-1">Быстрые действия</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void openRandom()}
              className="btn-ghost flex items-center gap-2 px-3 py-2 text-xs"
            >
              <Shuffle size={14} /> Случайное аниме
            </button>
            <button
              type="button"
              onClick={() => {
                setCommandOpen(false);
                navigate({ page: 'schedule' });
              }}
              className="btn-ghost flex items-center gap-2 px-3 py-2 text-xs"
            >
              <Calendar size={14} /> Расписание выхода
            </button>
            <button
              type="button"
              onClick={() => {
                setCommandOpen(false);
                navigate({ page: 'downloads' });
              }}
              className="btn-ghost flex items-center gap-2 px-3 py-2 text-xs"
            >
              <Download size={14} /> Загрузки
            </button>
            <button
              type="button"
              onClick={() => void cycleTheme()}
              className="btn-ghost flex items-center gap-2 px-3 py-2 text-xs"
            >
              <Palette size={14} /> Сменить тему ({settings.theme})
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
