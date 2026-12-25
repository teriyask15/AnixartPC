import React, { useEffect, useState } from 'react';
import { Grid2X2, List, PictureInPicture2, Play, Trash2 } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { FilterRequest, Release } from '../api/types';
import { useApp } from '../stores/appStore';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

const FEED_TABS: Array<{ id: string; label: string; filter: FilterRequest }> = [
  { id: 'latest', label: 'Последние', filter: { sort: 0 } },
  { id: 'ongoing', label: 'Онгоинги', filter: { status_id: 2, sort: 0 } },
  { id: 'announce', label: 'Анонсы', filter: { status_id: 3, sort: 0 } },
  { id: 'completed', label: 'Завершённые', filter: { status_id: 1, sort: 0 } },
  { id: 'movies', label: 'Фильмы', filter: { category_id: 2, sort: 1 } },
];

export const HomePage: React.FC = () => {
  const { progressList, deleteProgress, navigate, openReleaseInMiniPlayer, settings } = useApp();
  const [tab, setTab] = useState('latest');
  const [listMode, setListMode] = useState(false);
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const loadFeed = async (nextTab: string, nextPage: number, append: boolean) => {
    const def = FEED_TABS.find((t) => t.id === nextTab) ?? FEED_TABS[0];
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await AnixApi.filter(nextPage, def.filter);
      const batch = res?.content ?? [];
      setItems((prev) => (append ? [...prev, ...batch] : batch));
      setHasMore(batch.length >= 20);
      setPage(nextPage);
    } catch {
      if (!append) setItems([]);
      setHasMore(false);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void loadFeed(tab, 0, false);
  }, [tab]);

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Continue watching bar */}
      {progressList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold tracking-tight">Продолжить просмотр</h2>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 anix-scroll">
            {progressList.slice(0, 10).map((p) => {
              const pct = p.duration > 0 ? Math.min(100, Math.round((p.currentTime / p.duration) * 100)) : 0;
              return (
                <div
                  key={p.releaseId}
                  onClick={() => navigate({ page: 'release', releaseId: p.releaseId })}
                  className="surface-card shrink-0 w-[290px] p-2.5 flex gap-3 cursor-pointer hover:border-[var(--border-strong)] transition-colors group"
                >
                  <img
                    src={p.releaseImage}
                    alt=""
                    className="w-14 h-20 rounded-lg object-cover bg-[var(--bg-input)] shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-xs font-semibold truncate group-hover:text-[var(--accent)]">
                        {p.releaseTitle}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {p.episodeName} • {p.typeName}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="h-1 bg-[var(--bg-input)] rounded-full overflow-hidden">
                        <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const r = await AnixApi.release.get(p.releaseId);
                            if (r?.release) {
                              navigate({
                                page: 'player',
                                release: r.release,
                                typeId: p.typeId,
                                sourceId: p.sourceId,
                                startTime: p.currentTime,
                              });
                            }
                          }}
                          className="btn-primary flex items-center gap-1 px-2 py-1 text-[10px]"
                        >
                          <Play size={10} fill="currentColor" /> Продолжить
                        </button>
                        <button
                          type="button"
                          title="В мини-плеере"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openReleaseInMiniPlayer(p.releaseId);
                          }}
                          className="btn-ghost p-1"
                        >
                          <PictureInPicture2 size={12} />
                        </button>
                        <button
                          type="button"
                          title="Убрать"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteProgress(p.releaseId);
                          }}
                          className="ml-auto p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Feed Tabs + Layout toggle */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {FEED_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  tab === t.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border)] hover:text-[var(--text)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setListMode(false)}
              title="Сетка"
              className={`p-1.5 rounded-lg cursor-pointer ${!listMode ? 'bg-[var(--bg-card-hover)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
            >
              <Grid2X2 size={15} />
            </button>
            <button
              type="button"
              onClick={() => setListMode(true)}
              title="Список"
              className={`p-1.5 rounded-lg cursor-pointer ${listMode ? 'bg-[var(--bg-card-hover)] text-[var(--text)]' : 'text-[var(--text-muted)]'}`}
            >
              <List size={15} />
            </button>
          </div>
        </div>

        {loading ? (
          <ReleaseGridSkeleton count={14} />
        ) : items.length === 0 ? (
          <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
            Не удалось загрузить ленту. Проверьте подключение или зеркало API в настройках.
          </div>
        ) : listMode ? (
          <div className="space-y-2.5">
            {items.map((r) => (
              <ReleaseCard key={r.id} release={r} listLayout />
            ))}
          </div>
        ) : (
          <div
            className={`grid gap-4 ${
              settings.compactCards
                ? 'grid-cols-[repeat(auto-fill,minmax(140px,1fr))]'
                : 'grid-cols-[repeat(auto-fill,minmax(168px,1fr))]'
            }`}
          >
            {items.map((r) => (
              <ReleaseCard key={r.id} release={r} compact={settings.compactCards} />
            ))}
          </div>
        )}

        {hasMore && !loading && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadFeed(tab, page + 1, true)}
              className="btn-ghost px-6 py-2 text-sm font-medium"
            >
              {loadingMore ? 'Загрузка...' : 'Загрузить ещё'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
