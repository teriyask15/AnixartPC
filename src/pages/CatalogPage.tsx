import React, { useEffect, useState } from 'react';
import { Filter, RotateCcw } from 'lucide-react';
import { AnixApi } from '../api/client';
import { ANIXART_GENRES, type FilterRequest, type Release } from '../api/types';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

export const CatalogPage: React.FC<{ initialGenre?: string }> = ({ initialGenre }) => {
  const [genres, setGenres] = useState<string[]>(initialGenre ? [initialGenre] : []);
  const [excludeMode, setExcludeMode] = useState(false);
  const [categoryId, setCategoryId] = useState<string>('');
  const [statusId, setStatusId] = useState<string>('');
  const [sort, setSort] = useState<number>(0);
  const [startYear, setStartYear] = useState<string>('');
  const [endYear, setEndYear] = useState<string>('');
  const [season, setSeason] = useState<string>('');

  const [items, setItems] = useState<Release[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const buildFilter = (): FilterRequest => ({
    genres: genres.length ? genres : undefined,
    is_genres_exclude_mode_enabled: excludeMode,
    category_id: categoryId ? Number(categoryId) : null,
    status_id: statusId ? Number(statusId) : null,
    season: season ? Number(season) : null,
    start_year: startYear ? Number(startYear) : null,
    end_year: endYear ? Number(endYear) : null,
    sort,
  });

  const runSearch = async (nextPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await AnixApi.filter(nextPage, buildFilter());
      const batch = res?.content ?? [];
      setItems((prev) => (append ? [...prev, ...batch] : batch));
      setPage(nextPage);
      setHasMore(batch.length >= 20);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const nextGenres = initialGenre ? [initialGenre] : [];
    setGenres(nextGenres);
    void runSearch(0, false);
  }, [initialGenre]);

  const toggleGenre = (g: string) => {
    setGenres((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  };

  const resetAll = () => {
    setGenres([]);
    setExcludeMode(false);
    setCategoryId('');
    setStatusId('');
    setSeason('');
    setStartYear('');
    setEndYear('');
    setSort(0);
  };

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-5">
      <div className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold flex items-center gap-2">
            <Filter size={18} className="text-[var(--accent)]" /> Каталог и расширенный фильтр
          </h1>
          <div className="flex gap-2">
            <button type="button" onClick={resetAll} className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs">
              <RotateCcw size={13} /> Сбросить
            </button>
            <button type="button" onClick={() => void runSearch(0, false)} className="btn-primary px-4 py-1.5 text-xs">
              Применить
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <select value={sort} onChange={(e) => setSort(Number(e.target.value))} className="input-field px-2.5 py-2 text-xs">
            <option value={0}>По дате обновления</option>
            <option value={1}>По рейтингу</option>
            <option value={2}>По популярности</option>
            <option value={3}>По году (новые)</option>
            <option value={4}>По году (старые)</option>
          </select>

          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input-field px-2.5 py-2 text-xs">
            <option value="">Любой тип</option>
            <option value="1">Сериал</option>
            <option value="2">Полнометражный фильм</option>
            <option value="3">OVA</option>
          </select>

          <select value={statusId} onChange={(e) => setStatusId(e.target.value)} className="input-field px-2.5 py-2 text-xs">
            <option value="">Любой статус</option>
            <option value="1">Вышел</option>
            <option value="2">Онгоинг</option>
            <option value="3">Анонс</option>
          </select>

          <select value={season} onChange={(e) => setSeason(e.target.value)} className="input-field px-2.5 py-2 text-xs">
            <option value="">Любой сезон</option>
            <option value="1">Зима</option>
            <option value="2">Весна</option>
            <option value="3">Лето</option>
            <option value="4">Осень</option>
          </select>

          <input
            type="number"
            placeholder="Год от (напр. 2015)"
            value={startYear}
            onChange={(e) => setStartYear(e.target.value)}
            className="input-field px-2.5 py-2 text-xs"
          />
          <input
            type="number"
            placeholder="Год до (напр. 2026)"
            value={endYear}
            onChange={(e) => setEndYear(e.target.value)}
            className="input-field px-2.5 py-2 text-xs"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Жанры ({genres.length})
            </span>
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={excludeMode}
                onChange={(e) => setExcludeMode(e.target.checked)}
              />
              Режим исключения жанров
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ANIXART_GENRES.map((g) => {
              const active = genres.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggleGenre(g)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors border ${
                    active
                      ? excludeMode
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                        : 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--bg-input)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                  }`}
                >
                  {g}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {loading ? (
        <ReleaseGridSkeleton count={14} />
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
          По выбранным фильтрам ничего не найдено.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-4">
            {items.map((r) => (
              <ReleaseCard key={r.id} release={r} />
            ))}
          </div>
          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void runSearch(page + 1, true)}
                className="btn-ghost px-6 py-2 text-sm"
              >
                {loadingMore ? 'Загрузка...' : 'Загрузить ещё'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
