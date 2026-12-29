import React from 'react';
import { Star, Play, PictureInPicture2 } from 'lucide-react';
import { LIST_STATUS_LABELS, type Release } from '../../api/types';
import { useApp } from '../../stores/appStore';

interface ReleaseCardProps {
  release: Release;
  compact?: boolean;
  listLayout?: boolean;
}

export const ReleaseCard: React.FC<ReleaseCardProps> = ({ release, compact, listLayout }) => {
  const { navigate, openReleaseInMiniPlayer } = useApp();
  const title = release.title_ru || release.title_original || 'Без названия';
  const grade = typeof release.grade === 'number' && release.grade > 0 ? release.grade.toFixed(1) : null;
  const listStatus = release.profile_list_status ?? 0;
  const statusInfo = listStatus > 0 ? LIST_STATUS_LABELS[listStatus] : null;
  const epText =
    release.episodes_released && release.episodes_total
      ? `${release.episodes_released}/${release.episodes_total}`
      : release.episodes_released
        ? `${release.episodes_released} эп.`
        : release.status?.name || '';

  if (listLayout) {
    return (
      <div
        onClick={() => navigate({ page: 'release', releaseId: release.id })}
        className="surface-card poster-card flex items-center gap-4 p-3 cursor-pointer group"
      >
        <div className="relative w-16 h-24 rounded-lg overflow-hidden shrink-0 bg-[var(--bg-input)]">
          {release.image && (
            <img src={release.image} alt={title} loading="lazy" className="w-full h-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-sm text-[var(--text)] truncate group-hover:text-[var(--accent)] transition-colors">
            {title}
          </div>
          {release.title_original && (
            <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">{release.title_original}</div>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-[var(--text-secondary)]">
            {grade && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 font-medium">
                <Star size={11} fill="currentColor" /> {grade}
              </span>
            )}
            {release.year && <span>{release.year}</span>}
            {release.category?.name && <span>• {release.category.name}</span>}
            {epText && <span>• {epText}</span>}
            {statusInfo && (
              <span
                className="px-1.5 py-0.5 rounded text-[11px] font-medium"
                style={{ backgroundColor: `${statusInfo.color}22`, color: statusInfo.color }}
              >
                {statusInfo.label}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title="Открыть в мини-плеере"
            onClick={(e) => {
              e.stopPropagation();
              void openReleaseInMiniPlayer(release.id);
            }}
            className="btn-ghost p-2"
          >
            <PictureInPicture2 size={15} />
          </button>
          <button
            type="button"
            title="Открыть релиз"
            onClick={(e) => {
              e.stopPropagation();
              navigate({ page: 'release', releaseId: release.id });
            }}
            className="btn-primary p-2"
          >
            <Play size={15} fill="currentColor" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => navigate({ page: 'release', releaseId: release.id })}
      className="surface-card poster-card rounded-2xl overflow-hidden cursor-pointer flex flex-col group ring-1 ring-inset ring-white/5"
    >
      <div className="relative aspect-[2/3] w-full bg-[var(--bg-input)] overflow-hidden">
        {release.image ? (
          <img
            src={release.image}
            alt={title}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
            Нет постера
          </div>
        )}

        {/* Subtle bottom vignette scrim for badge contrast */}
        <div
          className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.62) 0%, transparent 100%)' }}
        />

        {/* Top badges */}
        <div className="absolute top-2 left-2 right-2 flex items-start justify-between gap-1 pointer-events-none">
          {grade ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-amber-400 text-[11px] font-semibold ring-1 ring-inset ring-white/10">
              <Star size={10} fill="currentColor" /> {grade}
            </span>
          ) : (
            <span />
          )}
          {epText && (
            <span className="px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-white/95 text-[10px] font-medium ring-1 ring-inset ring-white/10">
              {epText}
            </span>
          )}
        </div>

        {/* Bottom list status badge */}
        {statusInfo && (
          <div
            className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-semibold backdrop-blur-sm shadow-sm"
            style={{ backgroundColor: `${statusInfo.color}d9`, color: '#fff' }}
          >
            {statusInfo.label}
          </div>
        )}

        {/* Hover play overlay */}
        <div className="poster-play-overlay absolute inset-0 bg-black/45 backdrop-blur-[1px] flex items-center justify-center gap-2.5">
          <div className="poster-play-btn w-11 h-11 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shadow-lg">
            <Play size={18} fill="currentColor" className="ml-0.5" />
          </div>
          <button
            type="button"
            title="Открыть в мини-плеере"
            onClick={(e) => {
              e.stopPropagation();
              void openReleaseInMiniPlayer(release.id);
            }}
            className="poster-play-btn w-9 h-9 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center shadow-lg border border-white/20 cursor-pointer"
          >
            <PictureInPicture2 size={15} />
          </button>
        </div>
      </div>

      <div className={compact ? 'p-2' : 'p-2.5'}>
        <div className="text-[13px] font-semibold text-[var(--text)] line-clamp-2 leading-snug min-h-[2.35rem]">
          {title}
        </div>
        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mt-1">
          <span className="truncate">{release.category?.name || release.country || ''}</span>
          <span>{release.year || ''}</span>
        </div>
      </div>
    </div>
  );
};

export const ReleaseGridSkeleton: React.FC<{ count?: number }> = ({ count = 12 }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="surface-card overflow-hidden">
        <div className="aspect-[2/3] skeleton" />
        <div className="p-2.5 space-y-2">
          <div className="h-3.5 rounded skeleton w-4/5" />
          <div className="h-3 rounded skeleton w-1/2" />
        </div>
      </div>
    ))}
  </div>
);
