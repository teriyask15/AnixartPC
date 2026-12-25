import React, { useEffect, useState } from 'react';
import { History, Search, Trash2 } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { Channel, Collection, Profile, Release } from '../api/types';
import { useApp } from '../stores/appStore';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

type SearchTab = 'releases' | 'collections' | 'profiles' | 'channels';

export const SearchPage: React.FC<{ initialQuery?: string }> = ({ initialQuery = '' }) => {
  const { navigate } = useApp();
  const [query, setQuery] = useState(initialQuery);
  const [submitted, setSubmitted] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>('releases');
  const [history, setHistory] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const [releases, setReleases] = useState<Release[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);

  useEffect(() => {
    void window.anix.storage.getSearchHistory().then(setHistory);
  }, []);

  const execute = async (q: string, activeTab: SearchTab) => {
    const clean = q.trim();
    if (!clean) return;
    setSubmitted(clean);
    setLoading(true);
    const nextHist = await window.anix.storage.addSearchHistory(clean);
    setHistory(nextHist);
    try {
      if (activeTab === 'releases') {
        const res = await AnixApi.search.releases(clean, 0);
        setReleases(res?.content ?? []);
      } else if (activeTab === 'collections') {
        const res = await AnixApi.search.collections(clean, 0);
        setCollections(res?.content ?? []);
      } else if (activeTab === 'profiles') {
        const res = await AnixApi.search.profiles(clean, 0);
        setProfiles(res?.content ?? []);
      } else if (activeTab === 'channels') {
        const res = await AnixApi.search.channels(clean, 0);
        setChannels(res?.content ?? []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialQuery) void execute(initialQuery, tab);
  }, [initialQuery]);

  useEffect(() => {
    if (submitted) void execute(submitted, tab);
  }, [tab]);

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void execute(query, tab);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по Anixart..."
            className="input-field w-full pl-10 pr-4 py-3 text-sm"
          />
        </div>
        <button type="submit" className="btn-primary px-6 text-sm">
          Найти
        </button>
      </form>

      {history.length > 0 && !submitted && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <History size={13} /> История поиска
            </span>
            <button
              type="button"
              onClick={async () => setHistory(await window.anix.storage.clearSearchHistory())}
              className="flex items-center gap-1 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 size={12} /> Очистить
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {history.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => {
                  setQuery(h);
                  void execute(h, tab);
                }}
                className="btn-ghost px-3 py-1 text-xs"
              >
                {h}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2">
        {(
          [
            ['releases', 'Релизы'],
            ['collections', 'Коллекции'],
            ['profiles', 'Профили'],
            ['channels', 'Каналы'],
          ] as Array<[SearchTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === id
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--bg-card)] border border-[var(--border)] text-[var(--text-secondary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <ReleaseGridSkeleton count={10} />
      ) : tab === 'releases' ? (
        releases.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-4">
            {releases.map((r) => (
              <ReleaseCard key={r.id} release={r} />
            ))}
          </div>
        ) : (
          <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
            {submitted ? 'Релизы не найдены.' : 'Введите запрос для поиска.'}
          </div>
        )
      ) : tab === 'collections' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {collections.map((c) => (
            <div
              key={c.id}
              onClick={() => navigate({ page: 'collection', collectionId: c.id })}
              className="surface-card p-4 cursor-pointer hover:border-[var(--border-strong)] space-y-2"
            >
              <div className="font-semibold text-sm">{c.title}</div>
              <div className="text-xs text-[var(--text-muted)] line-clamp-2">{c.description}</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Релизов: {c.release_count ?? 0} • В избранном: {c.favorites_count ?? 0}
              </div>
            </div>
          ))}
        </div>
      ) : tab === 'profiles' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {profiles.map((p) => (
            <div
              key={p.id}
              onClick={() => navigate({ page: 'profile', profileId: p.id })}
              className="surface-card p-3 flex items-center gap-3 cursor-pointer hover:border-[var(--border-strong)]"
            >
              <img src={p.avatar || ''} alt="" className="w-11 h-11 rounded-full object-cover bg-[var(--bg-input)]" />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{p.login}</div>
                <div className="text-xs text-[var(--text-muted)] truncate">{p.status || ''}</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {channels.map((ch) => (
            <div key={ch.id} className="surface-card p-3 flex items-center gap-3">
              <img src={ch.avatar || ''} alt="" className="w-11 h-11 rounded-xl object-cover bg-[var(--bg-input)]" />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{ch.title}</div>
                <div className="text-xs text-[var(--text-muted)]">
                  Подписчиков: {ch.subscriber_count ?? 0}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
