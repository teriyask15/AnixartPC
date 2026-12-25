import React, { useEffect, useState } from 'react';
import { Flame, Shuffle, Sparkles, TrendingUp } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { DiscoverHubResponse, Release } from '../api/types';
import { useApp } from '../stores/appStore';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

export const DiscoverPage: React.FC = () => {
  const { navigate, activeAccount, toast } = useApp();
  const [hub, setHub] = useState<DiscoverHubResponse | null>(null);
  const [top, setTop] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [hubRes, topRes] = await Promise.all([
          AnixApi.discover.hub(),
          AnixApi.filter(0, { sort: 1 }),
        ]);
        if (!active) return;
        setHub(hubRes);
        setTop((topRes?.content ?? []).slice(0, 12));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const rollRandom = async (mode: 'all' | 'fav' | 'plan') => {
    try {
      let res;
      if (mode === 'fav' && activeAccount) res = await AnixApi.release.randomFavorite();
      else if (mode === 'plan' && activeAccount) res = await AnixApi.release.randomFromList(activeAccount.id, 2);
      else res = await AnixApi.release.random();
      if (res?.release?.id) navigate({ page: 'release', releaseId: res.release.id });
      else toast('Подходящий релиз не найден', 'info');
    } catch {
      toast('Ошибка рандомайзера', 'error');
    }
  };

  if (loading) {
    return (
      <div className="p-6 max-w-[1600px] mx-auto space-y-6">
        <ReleaseGridSkeleton count={12} />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-8">
      {/* Randomizer banner */}
      <div className="surface-card p-5 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[var(--bg-card)] to-[var(--accent-soft)]">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles size={20} className="text-[var(--accent)]" /> Обзор и рекомендации
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Не знаете что посмотреть? Попробуйте случайный выбор по всей базе или вашим спискам.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void rollRandom('all')} className="btn-primary flex items-center gap-1.5 px-4 py-2 text-xs">
            <Shuffle size={14} /> Случайное аниме
          </button>
          {activeAccount && (
            <>
              <button type="button" onClick={() => void rollRandom('fav')} className="btn-ghost px-3 py-2 text-xs">
                Из избранного
              </button>
              <button type="button" onClick={() => void rollRandom('plan')} className="btn-ghost px-3 py-2 text-xs">
                Из «В планах»
              </button>
            </>
          )}
        </div>
      </div>

      {/* Currently Watching */}
      {(hub?.watching?.length ?? 0) > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Flame size={17} className="text-orange-400" /> Сейчас смотрят
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
            {hub!.watching!.slice(0, 12).map((r) => (
              <ReleaseCard key={r.id} release={r} />
            ))}
          </div>
        </section>
      )}

      {/* Recommendations */}
      {(hub?.recommendations?.length ?? 0) > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Sparkles size={17} className="text-[var(--accent)]" /> Рекомендации
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
            {hub!.recommendations!.slice(0, 12).map((r) => (
              <ReleaseCard key={r.id} release={r} />
            ))}
          </div>
        </section>
      )}

      {/* Top by Rating */}
      {top.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <TrendingUp size={17} className="text-emerald-400" /> Топ по рейтингу
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
            {top.map((r) => (
              <ReleaseCard key={r.id} release={r} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
