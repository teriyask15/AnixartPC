import React, { useEffect, useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { Release } from '../api/types';
import { useApp } from '../stores/appStore';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

export const HistoryPage: React.FC = () => {
  const { activeAccount, setAuthOpen, toast } = useApp();
  const [items, setItems] = useState<Release[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!activeAccount) return;
    setLoading(true);
    try {
      const res = await AnixApi.bookmarks.history(0);
      setItems(res?.content ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeAccount]);

  if (!activeAccount) {
    return (
      <div className="p-12 text-center space-y-4">
        <History size={40} className="mx-auto text-[var(--text-muted)]" />
        <div className="text-base font-semibold">История просмотров доступна после входа</div>
        <button type="button" onClick={() => setAuthOpen(true)} className="btn-primary px-6 py-2.5 text-sm">
          Войти
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-5">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <History size={20} className="text-[var(--accent)]" /> История просмотров
      </h1>
      {loading ? (
        <ReleaseGridSkeleton count={10} />
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">История пуста.</div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-4">
          {items.map((r) => (
            <div key={r.id} className="relative group">
              <ReleaseCard release={r} />
              <button
                type="button"
                title="Удалить из истории"
                onClick={async () => {
                  await AnixApi.bookmarks.deleteHistory(r.id);
                  setItems((prev) => prev.filter((x) => x.id !== r.id));
                  toast('Удалено из истории', 'info');
                }}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white/80 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
