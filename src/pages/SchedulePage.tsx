import React, { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { Release, ScheduleResponse } from '../api/types';
import { ReleaseCard, ReleaseGridSkeleton } from '../components/Common/ReleaseCard';

const DAYS: Array<{ key: keyof ScheduleResponse; label: string; jsDay: number }> = [
  { key: 'monday', label: 'Пн', jsDay: 1 },
  { key: 'tuesday', label: 'Вт', jsDay: 2 },
  { key: 'wednesday', label: 'Ср', jsDay: 3 },
  { key: 'thursday', label: 'Чт', jsDay: 4 },
  { key: 'friday', label: 'Пт', jsDay: 5 },
  { key: 'saturday', label: 'Сб', jsDay: 6 },
  { key: 'sunday', label: 'Вс', jsDay: 0 },
];

export const SchedulePage: React.FC = () => {
  const todayJs = new Date().getDay();
  const initialDay = DAYS.find((d) => d.jsDay === todayJs)?.key ?? 'monday';
  const [selectedDay, setSelectedDay] = useState<keyof ScheduleResponse>(initialDay);
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [onlyMyLists, setOnlyMyLists] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await AnixApi.schedule();
        setData(res);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const rawList = (data?.[selectedDay] as Release[] | undefined) ?? [];
  const filtered = onlyMyLists ? rawList.filter((r) => (r.profile_list_status ?? 0) > 0) : rawList;

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
          <Calendar size={20} className="text-[var(--accent)]" /> Расписание выхода серий
        </h1>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={onlyMyLists}
            onChange={(e) => setOnlyMyLists(e.target.checked)}
            className="rounded"
          />
          Только из моих списков
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        {DAYS.map((d) => {
          const isToday = d.jsDay === todayJs;
          const count = ((data?.[d.key] as Release[] | undefined) ?? []).length;
          return (
            <button
              key={d.key}
              type="button"
              onClick={() => setSelectedDay(d.key)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                selectedDay === d.key
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--bg-card)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]'
              }`}
            >
              <span>{d.label}</span>
              {isToday && <span className="w-1.5 h-1.5 rounded-full bg-current" title="Сегодня" />}
              <span className="opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <ReleaseGridSkeleton count={10} />
      ) : filtered.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">
          На этот день релизов не найдено.
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-4">
          {filtered.map((r) => (
            <ReleaseCard key={r.id} release={r} />
          ))}
        </div>
      )}
    </div>
  );
};
