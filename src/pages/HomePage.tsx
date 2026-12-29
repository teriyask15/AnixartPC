import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Grid2X2,
  Info,
  List,
  PictureInPicture2,
  Play,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { AnixApi } from '../api/client';
import type { FilterRequest, Release, WatchProgressEntry } from '../api/types';
import { useApp } from '../stores/appStore';
import { normalizeTimestampMs } from '../utils/resumeEpisode';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

type ContinueItem =
  | {
      kind: 'local';
      releaseId: number;
      title: string;
      image: string;
      subtitle: string;
      percent: number;
      updatedAt: number;
      progress: WatchProgressEntry;
    }
  | {
      kind: 'cloud';
      releaseId: number;
      title: string;
      image: string;
      subtitle: string;
      percent: number;
      updatedAt: number;
      release: Release;
    };

const FEED_TABS: Array<{ id: string; label: string; filter: FilterRequest }> = [
  { id: 'latest', label: 'Последние', filter: { sort: 0 } },
  { id: 'ongoing', label: 'Онгоинги', filter: { status_id: 2, sort: 0 } },
  { id: 'announce', label: 'Анонсы', filter: { status_id: 3, sort: 0 } },
  { id: 'completed', label: 'Завершённые', filter: { status_id: 1, sort: 0 } },
  { id: 'movies', label: 'Фильмы', filter: { category_id: 2, sort: 1 } },
];

export const HomePage: React.FC = () => {
  const {
    progressList,
    deleteProgress,
    navigate,
    openReleaseInMiniPlayer,
    settings,
    activeAccount,
    setAuthOpen,
    toast,
  } = useApp();
  const [tab, setTab] = useState('latest');
  const [listMode, setListMode] = useState(false);
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<Release[]>([]);
  const [cloudHistory, setCloudHistory] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const [featuredItems, setFeaturedItems] = useState<Release[]>([]);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [heroFavPending, setHeroFavPending] = useState(false);
  const [favPopKey, setFavPopKey] = useState(0);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const loadFeed = async (nextTab: string, nextPage: number, append: boolean) => {
    const def = FEED_TABS.find((t) => t.id === nextTab) ?? FEED_TABS[0];
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await AnixApi.filter(nextPage, def.filter);
      const batch = res?.content ?? [];
      setItems((prev) => (append ? [...prev, ...batch] : batch));
      if (!append && nextPage === 0 && nextTab === 'latest') {
        setFeaturedItems((prev) => (prev.length > 0 ? prev : batch));
        setFeaturedLoading(false);
      }
      setHasMore(batch.length >= 20);
      setPage(nextPage);
    } catch {
      if (!append) setItems([]);
      if (!append && nextPage === 0 && nextTab === 'latest') {
        setFeaturedLoading(false);
      }
      setHasMore(false);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void loadFeed(tab, 0, false);
    const bar = tabBarRef.current;
    const btn = tabBtnRefs.current[tab];
    if (bar && btn && bar.scrollWidth > bar.clientWidth) {
      bar.scrollTo({
        left: btn.offsetLeft - bar.clientWidth / 2 + btn.clientWidth / 2,
        behavior: 'smooth',
      });
    }
  }, [tab]);

  useEffect(() => {
    if (!activeAccount) {
      setCloudHistory([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const res = await AnixApi.bookmarks.history(0);
        if (active) {
          setCloudHistory((res?.content ?? []).filter((r) => Boolean(r.last_view_episode)));
        }
      } catch {
        if (active) setCloudHistory([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeAccount]);

  const heroItems = featuredItems
    .filter((r) => Boolean(r.image) && Boolean(r.title_ru || r.title_original))
    .slice(0, 5);
  const safeHeroIndex = heroItems.length > 0 ? heroIndex % heroItems.length : 0;
  const heroRelease = heroItems[safeHeroIndex] ?? null;

  useEffect(() => {
    if (heroItems.length <= 1 || heroPaused) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroItems.length);
    }, 8000);
    return () => clearInterval(timer);
  }, [heroItems.length, heroPaused]);

  const toggleHeroFavorite = async (rel: Release) => {
    if (!activeAccount) {
      setAuthOpen(true);
      toast('Войдите в аккаунт Anixart', 'info');
      return;
    }
    if (heroFavPending) return;
    setHeroFavPending(true);
    const next = !rel.is_favorite;
    try {
      if (next) await AnixApi.bookmarks.addFavorite(rel.id);
      else await AnixApi.bookmarks.removeFavorite(rel.id);
      setFeaturedItems((prev) => prev.map((it) => (it.id === rel.id ? { ...it, is_favorite: next } : it)));
      setItems((prev) => prev.map((it) => (it.id === rel.id ? { ...it, is_favorite: next } : it)));
      setFavPopKey((k) => k + 1);
      toast(next ? 'Добавлено в избранное' : 'Убрано из избранного', 'success');
    } catch {
      toast('Не удалось обновить избранное', 'error');
    } finally {
      setHeroFavPending(false);
    }
  };

  const watchHeroRelease = async (rel: Release) => {
    const local = progressList.find((p) => p.releaseId === rel.id);
    if (local) {
      try {
        const res = await AnixApi.release.get(rel.id);
        navigate({
          page: 'player',
          release: res?.release ?? rel,
          typeId: local.typeId,
          sourceId: local.sourceId,
          episodePosition: local.position,
          startTime: local.currentTime,
          sessionId: Date.now(),
        });
        return;
      } catch {}
    }
    navigate({
      page: 'player',
      release: rel,
      startTime: 0,
      sessionId: Date.now(),
    });
  };

  const continueItems: ContinueItem[] = (() => {
    const byId = new Map<number, ContinueItem>();
    for (const p of progressList) {
      const pct = p.duration > 0 ? Math.min(100, Math.round((p.currentTime / p.duration) * 100)) : 0;
      byId.set(p.releaseId, {
        kind: 'local',
        releaseId: p.releaseId,
        title: p.releaseTitle,
        image: p.releaseImage,
        subtitle: `${p.episodeName} • ${p.typeName}`,
        percent: pct,
        updatedAt: p.updatedAt,
        progress: p,
      });
    }
    for (const r of cloudHistory) {
      const lastEp = r.last_view_episode;
      if (!lastEp) continue;
      const serverMs = normalizeTimestampMs(r.last_view_timestamp);
      const existing = byId.get(r.id);
      if (existing && existing.updatedAt >= serverMs) continue;
      const dubName = lastEp.source?.type?.name || '';
      const epLabel = lastEp.name || `${lastEp.position} серия`;
      byId.set(r.id, {
        kind: 'cloud',
        releaseId: r.id,
        title: r.title_ru || r.title_original || 'Аниме',
        image: r.image || '',
        subtitle: dubName ? `${epLabel} • ${dubName}` : epLabel,
        percent: 0,
        updatedAt: serverMs,
        release: r,
      });
    }
    return Array.from(byId.values())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 12);
  })();

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Featured Hero Showcase Carousel (Apple TV 1712892259 + 1060580978) */}
      {featuredLoading ? (
        <section className="rounded-3xl min-h-[268px] md:min-h-[300px] skeleton border border-white/10" />
      ) : heroRelease ? (
        <section
          onMouseEnter={() => setHeroPaused(true)}
          onMouseLeave={() => setHeroPaused(false)}
          className="relative rounded-3xl overflow-hidden border border-white/10 min-h-[268px] md:min-h-[300px] flex items-center bg-[#0c0c12]"
          style={{ boxShadow: 'var(--shadow-float)' }}
        >
          {/* Ambient blurred backdrop crossfade */}
          {heroItems.map((rel, i) => (
            <img
              key={rel.id}
              src={rel.image || ''}
              alt=""
              aria-hidden="true"
              className={`absolute inset-0 w-full h-full object-cover hero-ambient pointer-events-none ${
                i === safeHeroIndex ? 'opacity-50' : 'opacity-0'
              }`}
            />
          ))}
          {/* High-contrast dark scrim for crisp readability across all 4 themes */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(100deg, rgba(8,8,14,0.92) 0%, rgba(10,10,18,0.78) 46%, rgba(10,10,18,0.38) 100%)',
            }}
          />
          <div
            className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
            style={{
              background: 'linear-gradient(to top, rgba(8,8,14,0.82) 0%, transparent 100%)',
            }}
          />

          <div className="relative z-10 w-full p-6 md:p-8 flex items-center justify-between gap-6">
            {/* Left content */}
            <div className="flex-1 min-w-0 max-w-2xl space-y-3.5 text-white">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent)] text-white shadow-sm">
                  Рекомендуем
                </span>
                {heroRelease.category?.name && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/12 backdrop-blur-md border border-white/15 text-white/90">
                    {heroRelease.category.name}
                  </span>
                )}
                {heroRelease.year && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/12 backdrop-blur-md border border-white/15 text-white/90">
                    {heroRelease.year}
                  </span>
                )}
                {typeof heroRelease.grade === 'number' && heroRelease.grade > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300">
                    <Star size={11} fill="currentColor" /> {heroRelease.grade.toFixed(1)}
                  </span>
                )}
              </div>

              <div>
                <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight line-clamp-2 drop-shadow">
                  {heroRelease.title_ru || heroRelease.title_original}
                </h1>
                {heroRelease.title_original && heroRelease.title_ru && (
                  <div className="text-xs text-white/65 truncate mt-1">{heroRelease.title_original}</div>
                )}
              </div>

              {heroRelease.description && (
                <p className="text-sm text-white/80 line-clamp-2 leading-relaxed max-w-xl">
                  {heroRelease.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void watchHeroRelease(heroRelease)}
                  className="btn-primary px-5 py-2.5 text-xs font-semibold flex items-center gap-2"
                >
                  <Play size={14} fill="currentColor" />
                  <span>
                    {progressList.some((p) => p.releaseId === heroRelease.id) ? 'Продолжить' : 'Смотреть'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'release', releaseId: heroRelease.id })}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white cursor-pointer transition-colors"
                >
                  <Info size={14} /> Подробнее
                </button>
                <button
                  type="button"
                  disabled={heroFavPending}
                  onClick={() => void toggleHeroFavorite(heroRelease)}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md border cursor-pointer transition-colors min-w-[132px] justify-center ${
                    heroRelease.is_favorite
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                      : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                  }`}
                >
                  <span key={`${heroRelease.id}-${favPopKey}-${heroRelease.is_favorite ? '1' : '0'}`} className="icon-morph inline-flex">
                    {heroRelease.is_favorite ? <Check size={14} /> : <Plus size={14} />}
                  </span>
                  <span>{heroRelease.is_favorite ? 'В избранном' : 'Избранное'}</span>
                </button>
              </div>
            </div>

            {/* Right elevated poster preview */}
            <button
              type="button"
              onClick={() => navigate({ page: 'release', releaseId: heroRelease.id })}
              className="hidden sm:block shrink-0 w-[144px] md:w-[164px] aspect-[2/3] rounded-2xl overflow-hidden border border-white/20 shadow-2xl cursor-pointer transition-transform duration-300 hover:scale-[1.03]"
            >
              <img
                src={heroRelease.image || ''}
                alt={heroRelease.title_ru || heroRelease.title_original || ''}
                className="w-full h-full object-cover"
              />
            </button>
          </div>

          {/* Carousel controls */}
          {heroItems.length > 1 && (
            <>
              <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5">
                {heroItems.map((rel, i) => (
                  <button
                    key={rel.id}
                    type="button"
                    aria-label={`Слайд ${i + 1}`}
                    onClick={() => setHeroIndex(i)}
                    className={`h-1.5 rounded-full cursor-pointer transition-all duration-300 ${
                      i === safeHeroIndex ? 'w-6 bg-[var(--accent)]' : 'w-1.5 bg-white/40 hover:bg-white/75'
                    }`}
                  />
                ))}
              </div>
              <div className="absolute bottom-3 right-4 z-10 flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Предыдущий релиз"
                  onClick={() => setHeroIndex((prev) => (prev - 1 + heroItems.length) % heroItems.length)}
                  className="p-1.5 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 text-white cursor-pointer transition-colors"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Следующий релиз"
                  onClick={() => setHeroIndex((prev) => (prev + 1) % heroItems.length)}
                  className="p-1.5 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 text-white cursor-pointer transition-colors"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </>
          )}
        </section>
      ) : null}

      {/* Continue watching bar */}
      {continueItems.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold tracking-tight">Продолжить просмотр</h2>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 anix-scroll">
            {continueItems.map((item) => (
              <div
                key={item.releaseId}
                onClick={() => navigate({ page: 'release', releaseId: item.releaseId })}
                className="surface-card poster-card shrink-0 w-[296px] p-2.5 flex gap-3 cursor-pointer group"
              >
                <img
                  src={item.image}
                  alt=""
                  className="w-14 h-20 rounded-xl object-cover bg-[var(--bg-input)] shrink-0 ring-1 ring-inset ring-white/10"
                />
                <div className="min-w-0 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="text-xs font-semibold truncate group-hover:text-[var(--accent)] flex-1 min-w-0 transition-colors">
                        {item.title}
                      </div>
                      {item.kind === 'cloud' && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-[9px] font-semibold">
                          Синхр.
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                      {item.subtitle}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {item.kind === 'local' ? (
                      <div className="h-1.5 bg-[var(--bg-input)] rounded-full overflow-hidden">
                        <div className="h-full bg-[var(--accent)] rounded-full transition-all" style={{ width: `${item.percent}%` }} />
                      </div>
                    ) : (
                      <div className="h-1.5" />
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (item.kind === 'local') {
                            const p = item.progress;
                            const r = await AnixApi.release.get(p.releaseId);
                            if (r?.release) {
                              navigate({
                                page: 'player',
                                release: r.release,
                                typeId: p.typeId,
                                sourceId: p.sourceId,
                                episodePosition: p.position,
                                startTime: p.currentTime,
                                sessionId: Date.now(),
                              });
                            }
                          } else {
                            const r = await AnixApi.release.get(item.releaseId);
                            const rel = r?.release ?? item.release;
                            const lastEp = rel.last_view_episode ?? item.release.last_view_episode;
                            navigate({
                              page: 'player',
                              release: rel,
                              typeId: lastEp?.source?.type?.id,
                              sourceId: lastEp?.source?.id ?? lastEp?.sourceId,
                              startTime: 0,
                              sessionId: Date.now(),
                            });
                          }
                        }}
                        className="btn-primary flex items-center gap-1 px-2.5 py-1 text-[10px]"
                      >
                        <Play size={10} fill="currentColor" /> Продолжить
                      </button>
                      <button
                        type="button"
                        title="В мини-плеере"
                        onClick={(e) => {
                          e.stopPropagation();
                          void openReleaseInMiniPlayer(item.releaseId);
                        }}
                        className="btn-ghost p-1"
                      >
                        <PictureInPicture2 size={12} />
                      </button>
                      {item.kind === 'local' && (
                        <button
                          type="button"
                          title="Убрать"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteProgress(item.releaseId);
                          }}
                          className="ml-auto p-1 text-[var(--text-muted)] hover:text-rose-400 cursor-pointer transition-colors"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Feed Tabs (Netflix 1039538186 scrollable pill bar) + Layout toggle */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div ref={tabBarRef} className="flex items-center gap-1.5 overflow-x-auto pb-1 anix-scroll flex-1 min-w-0">
            {FEED_TABS.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabBtnRefs.current[t.id] = el;
                }}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 ${
                  tab === t.id
                    ? 'bg-[var(--accent)] border-transparent text-white shadow-sm'
                    : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text)] hover:border-[var(--border-strong)]'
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
