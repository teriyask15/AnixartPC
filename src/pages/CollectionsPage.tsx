import React, { useEffect, useState } from 'react';
import { FolderHeart, Heart, Plus, Shuffle } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { Collection, Release } from '../api/types';
import { useApp } from '../stores/appStore';
import { Modal } from '../components/Common/Modal';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

export const CollectionsPage: React.FC = () => {
  const { navigate, activeAccount, setAuthOpen, toast } = useApp();
  const [tab, setTab] = useState<'popular' | 'new' | 'my' | 'fav'>('popular');
  const [items, setItems] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      let res;
      if (tab === 'my' && activeAccount) res = await AnixApi.collections.byProfile(activeAccount.id, 0);
      else if (tab === 'fav' && activeAccount) res = await AnixApi.collections.favorites(0);
      else if (tab === 'new') res = await AnixApi.collections.all(0, 4);
      else res = await AnixApi.collections.all(0, 1);
      setItems(res?.content ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [tab, activeAccount]);

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await AnixApi.collections.create(title.trim(), desc.trim(), isPrivate, []);
      setTitle('');
      setDesc('');
      setCreateOpen(false);
      toast('Коллекция создана', 'success');
      if (tab === 'my') void load();
      else setTab('my');
    } catch {
      toast('Не удалось создать коллекцию', 'error');
    }
  };

  return (
    <div className="p-6 max-w-[1500px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <FolderHeart size={20} className="text-[var(--accent)]" /> Коллекции
        </h1>
        <button
          type="button"
          onClick={() => (activeAccount ? setCreateOpen(true) : setAuthOpen(true))}
          className="btn-primary flex items-center gap-1.5 px-4 py-2 text-xs"
        >
          <Plus size={14} /> Создать коллекцию
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['popular', 'Популярные'],
            ['new', 'Новые'],
            ...(activeAccount ? [['my', 'Мои'], ['fav', 'Избранные']] : []),
          ] as Array<[typeof tab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-40 rounded-2xl skeleton" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((c) => (
            <div
              key={c.id}
              onClick={() => navigate({ page: 'collection', collectionId: c.id })}
              className="surface-card overflow-hidden cursor-pointer hover:border-[var(--border-strong)] transition-colors flex flex-col"
            >
              <div className="h-28 bg-[var(--bg-input)] relative overflow-hidden">
                {c.image && <img src={c.image} alt="" className="w-full h-full object-cover" />}
                <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/75 text-[11px] text-white font-medium">
                  {c.release_count ?? 0} релизов
                </div>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <div className="font-bold text-sm line-clamp-1">{c.title}</div>
                  {c.description && (
                    <div className="text-xs text-[var(--text-muted)] line-clamp-2 mt-1">{c.description}</div>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>{c.creator?.login || ''}</span>
                  <span className="flex items-center gap-1">
                    <Heart size={11} /> {c.favorites_count ?? 0}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Новая коллекция">
        <form onSubmit={submitCreate} className="space-y-3">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Название</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="input-field w-full px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1">Описание</label>
            <textarea rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} className="input-field w-full px-3 py-2 text-sm resize-none" />
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
            Приватная коллекция
          </label>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm">
            Создать
          </button>
        </form>
      </Modal>
    </div>
  );
};

export const CollectionDetailPage: React.FC<{ collectionId: number }> = ({ collectionId }) => {
  const { navigate, activeAccount, setAuthOpen, toast } = useApp();
  const [collection, setCollection] = useState<Collection | null>(null);
  const [releases, setReleases] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [colRes, relRes] = await Promise.all([
          AnixApi.collections.get(collectionId),
          AnixApi.collections.releases(collectionId, 0),
        ]);
        setCollection(colRes?.collection ?? null);
        setReleases(relRes?.content ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, [collectionId]);

  if (loading) {
    return (
      <div className="p-6 max-w-[1500px] mx-auto">
        <ReleaseGridSkeleton count={10} />
      </div>
    );
  }
  if (!collection) return <div className="p-10 text-center text-sm text-[var(--text-muted)]">Коллекция не найдена.</div>;

  return (
    <div className="p-6 max-w-[1500px] mx-auto space-y-6">
      <div className="surface-card p-5 flex flex-col md:flex-row justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold">{collection.title}</h1>
          {collection.description && <p className="text-sm text-[var(--text-secondary)]">{collection.description}</p>}
          <div className="text-xs text-[var(--text-muted)]">
            Автор: {collection.creator?.login || '—'} • Релизов: {collection.release_count ?? releases.length}
          </div>
        </div>
        <div className="flex items-start gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const res = await AnixApi.release.randomFromCollection(collectionId);
              if (res?.release?.id) navigate({ page: 'release', releaseId: res.release.id });
            }}
            className="btn-ghost flex items-center gap-1.5 px-3 py-2 text-xs"
          >
            <Shuffle size={14} /> Случайное
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!activeAccount) { setAuthOpen(true); return; }
              const next = !collection.is_favorite;
              if (next) await AnixApi.collections.addFavorite(collectionId);
              else await AnixApi.collections.removeFavorite(collectionId);
              setCollection({ ...collection, is_favorite: next });
              toast(next ? 'Добавлено в избранное' : 'Убрано из избранного', 'success');
            }}
            className={`btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs`}
          >
            <Heart size={14} fill={collection.is_favorite ? 'currentColor' : 'none'} />
            {collection.is_favorite ? 'В избранном' : 'В избранное'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-4">
        {releases.map((r) => (
          <ReleaseCard key={r.id} release={r} />
        ))}
      </div>
    </div>
  );
};
