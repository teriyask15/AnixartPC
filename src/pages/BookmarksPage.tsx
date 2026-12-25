import React, { useEffect, useState } from 'react';
import { Bookmark, Heart, Search, Shuffle } from 'lucide-react';
import { AnixApi } from '../api/client';
import { LIST_STATUS_LABELS, type Release } from '../api/types';
import { useApp } from '../stores/appStore';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

const TABS = [
  { id: 1, label: 'Смотрю' },
  { id: 2, label: 'В планах' },
  { id: 3, label: 'Просмотрено' },
  { id: 4, label: 'Отложено' },
  { id: 5, label: 'Брошено' },
  { id: 99, label: 'Избранное' },
];

export const BookmarksPage: React.FC<{ initialStatus?: number }> = ({ initialStatus = 1 }) => {
  const { activeAccount, setAuthOpen, navigate, toast } = useApp();
  const [status, setStatus] = useState(initialStatus);
  const [items, setItems] = useState<Release[]>([]);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (!activeAccount) return;
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const res =
          status === 99
            ? await AnixApi.bookmarks.favorites(0, 1)
            : await AnixApi.bookmarks.getList(status, 0, 1);
        if (active) setItems(res?.content ?? []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeAccount, status]);

  if (!activeAccount) {
    return (
      <div className="p-12 text-center space-y-4">
        <Bookmark size={40} className="mx-auto text-[var(--text-muted)]" />
        <div className="text-base font-semibold">Войдите в аккаунт Anixart</div>
        <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
          Чтобы видеть и синхронизировать ваши списки просмотра и избранное, войдите через пароль, QR-код или токен.
        </p>
        <button type="button" onClick={() => setAuthOpen(true)} className="btn-primary px-6 py-2.5 text-sm">
          Войти
        </button>
      </div>
    );
  }

  const visible = filterText.trim()
    ? items.filter((r) => (r.title_ru || r.title_original || '').toLowerCase().includes(filterText.trim().toLowerCase()))
    : items;

  const rollFromList = async () => {
    try {
      const res =
        status === 99
          ? await AnixApi.release.randomFavorite()
          : await AnixApi.release.randomFromList(activeAccount.id, status);
      if (res?.release?.id) navigate({ page: 'release', releaseId: res.release.id });
      else toast('Список пуст', 'info');
    } catch {
      toast('Ошибка выбора', 'error');
    }
  };

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Bookmark size={20} className="text-[var(--accent)]" /> Мои списки
        </h1>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Фильтр в списке..."
              className="input-field pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <button type="button" onClick={() => void rollFromList()} className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs">
            <Shuffle size={13} /> Случайное
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStatus(t.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              status === t.id
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--bg-card)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]'
            }`}
          >
            {t.id === 99 && <Heart size={12} />}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <ReleaseGridSkeleton count={12} />
      ) : visible.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
          В разделе «{status === 99 ? 'Избранное' : LIST_STATUS_LABELS[status]?.label}» пока пусто.
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-4">
          {visible.map((r) => (
            <ReleaseCard key={r.id} release={r} />
          ))}
        </div>
      )}
    </div>
  );
};
