import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Download,
  ExternalLink,
  EyeOff,
  Heart,
  MessageSquare,
  PictureInPicture2,
  Pin,
  Play,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { AnixApi } from '../api/client';
import {
  AGE_RATING_LABELS,
  LIST_STATUS_LABELS,
  SEASON_LABELS,
  type CommentItem,
  type DubPreference,
  type DubType,
  type Episode,
  type EpisodeSource,
  type Release,
} from '../api/types';
import { useApp } from '../stores/appStore';
import {
  pickInitialDubType,
  pickInitialSource,
  resolveResumeTarget,
} from '../utils/resumeEpisode';
import { ReleaseCard } from '../components/Common/ReleaseCard';

function fmtShortTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`;
}

export const ReleasePage: React.FC<{ releaseId: number }> = ({ releaseId }) => {
  const { navigate, activeAccount, setAuthOpen, toast, enqueueDownload, openInMiniPlayer, settings, progressList } = useApp();

  const [release, setRelease] = useState<Release | null>(null);
  const [loading, setLoading] = useState(true);
  const [types, setTypes] = useState<DubType[]>([]);
  const [selectedType, setSelectedType] = useState<DubType | null>(null);
  const [sources, setSources] = useState<EpisodeSource[]>([]);
  const [selectedSource, setSelectedSource] = useState<EpisodeSource | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [epLoading, setEpLoading] = useState(false);
  const [dubPref, setDubPref] = useState<DubPreference | null>(null);

  const localProgress = progressList.find((p) => p.releaseId === releaseId) ?? null;

  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<number>>(new Set());
  const [commentSort, setCommentSort] = useState(1);

  const [lightbox, setLightbox] = useState<string | null>(null);
  const [ratePopoverOpen, setRatePopoverOpen] = useState(false);
  const [favPopKey, setFavPopKey] = useState(0);
  const [episodeFilter, setEpisodeFilter] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRelease(null);
    setTypes([]);
    setSources([]);
    setEpisodes([]);
    setComments([]);

    (async () => {
      try {
        const [relRes, typesRes, cmtRes, pref] = await Promise.all([
          AnixApi.release.get(releaseId),
          AnixApi.episode.types(releaseId),
          AnixApi.comments.releaseList(releaseId, 0, commentSort),
          window.anix.storage.getDubPref(releaseId),
        ]);
        if (!active) return;
        const rel = relRes?.release ?? null;
        setRelease(rel);
        setDubPref(pref);
        const tList = typesRes?.types ?? [];
        setTypes(tList);
        setComments(cmtRes?.content ?? []);
        if (tList.length > 0) {
          const preferred = pickInitialDubType(tList, {
            localProgress,
            dubPref: pref,
            release: rel,
          });
          setSelectedType(preferred);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [releaseId]);

  useEffect(() => {
    if (!selectedType) return;
    let active = true;
    setEpLoading(true);
    (async () => {
      try {
        const res = await AnixApi.episode.sources(releaseId, selectedType.id);
        if (!active) return;
        const sList = res?.sources ?? [];
        setSources(sList);
        const preferredSrc = pickInitialSource(sList, selectedType.id, {
          localProgress,
          dubPref,
          release,
        });
        setSelectedSource(preferredSrc);
      } finally {
        if (active) setEpLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [releaseId, selectedType]);

  useEffect(() => {
    if (!selectedType || !selectedSource) return;
    let active = true;
    setEpLoading(true);
    (async () => {
      try {
        const res = await AnixApi.episode.list(releaseId, selectedType.id, selectedSource.id);
        if (!active) return;
        setEpisodes(res?.episodes ?? []);
      } finally {
        if (active) setEpLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [releaseId, selectedType, selectedSource]);

  const reloadComments = async (sort = commentSort) => {
    try {
      const res = await AnixApi.comments.releaseList(releaseId, 0, sort);
      setComments(res?.content ?? []);
    } catch {}
  };

  const requireAuth = () => {
    if (!activeAccount) {
      setAuthOpen(true);
      toast('Войдите в аккаунт Anixart', 'info');
      return false;
    }
    return true;
  };

  const setListStatus = async (status: number) => {
    if (!requireAuth() || !release) return;
    const prev = release.profile_list_status ?? 0;
    try {
      if (prev > 0) await AnixApi.bookmarks.removeFromList(prev, release.id);
      if (status > 0) await AnixApi.bookmarks.addToList(status, release.id);
      setRelease({ ...release, profile_list_status: status });
      toast(status > 0 ? `Список: ${LIST_STATUS_LABELS[status].label}` : 'Убрано из списка', 'success');
    } catch {
      toast('Ошибка обновления списка', 'error');
    }
  };

  const toggleFavorite = async () => {
    if (!requireAuth() || !release) return;
    const next = !release.is_favorite;
    try {
      if (next) await AnixApi.bookmarks.addFavorite(release.id);
      else await AnixApi.bookmarks.removeFavorite(release.id);
      setRelease({ ...release, is_favorite: next });
      setFavPopKey((k) => k + 1);
      toast(next ? 'Добавлено в избранное' : 'Убрано из избранного', 'success');
    } catch {
      toast('Ошибка', 'error');
    }
  };

  const setVote = async (vote: number) => {
    if (!requireAuth() || !release) return;
    try {
      if (release.your_vote === vote) {
        await AnixApi.release.deleteVote(release.id);
        setRelease({ ...release, your_vote: 0 });
      } else {
        await AnixApi.release.vote(release.id, vote);
        setRelease({ ...release, your_vote: vote });
        toast(`Ваша оценка: ${vote}`, 'success');
      }
    } catch {
      toast('Не удалось сохранить оценку', 'error');
    }
  };

  const pinDub = async (t: DubType) => {
    if (!release || !selectedSource) return;
    const nextPref: DubPreference = {
      typeId: t.id,
      typeName: t.name,
      sourceId: selectedSource.id,
      sourceName: selectedSource.name,
    };
    await window.anix.storage.setDubPref(release.id, nextPref);
    setDubPref(nextPref);
    if (activeAccount) {
      try {
        await AnixApi.episode.pinType(release.id, t.id);
      } catch {}
    }
    toast(`Озвучка «${t.name}» закреплена для этого тайтла`, 'success');
  };

  const toggleWatched = async (ep: Episode) => {
    if (!requireAuth() || !selectedSource) return;
    const next = !ep.is_watched;
    try {
      if (next) await AnixApi.episode.watch(releaseId, selectedSource.id, ep.position);
      else await AnixApi.episode.unwatch(releaseId, selectedSource.id, ep.position);
      setEpisodes((prev) => prev.map((e) => (e.position === ep.position ? { ...e, is_watched: next } : e)));
      toast(next ? 'Серия отмечена просмотренной' : 'Отметка снята', 'info');
    } catch {
      toast('Не удалось обновить статус серии', 'error');
    }
  };

  const openExternal = async (ep: Episode) => {
    if (!release || !selectedSource) return;
    toast('Подготовка ссылки для внешнего плеера...', 'info');
    try {
      const parsed = await window.anix.parseVideo(ep.url, selectedSource.name);
      if (!parsed.qualities.length) {
        toast('Прямая ссылка не найдена', 'error');
        return;
      }
      const q = parsed.qualities[0];
      const proxied = await window.anix.buildStreamUrl(q.src, parsed.headers);
      const res = await window.anix.external.launch({
        player: settings.externalPlayer,
        customPath: settings.externalPlayerPath,
        url: proxied,
        title: `${release.title_ru || release.title_original} — ${ep.name}`,
        referer: parsed.headers.Referer,
      });
      if (res.ok) toast(`Запущено в ${res.playerName}`, 'success');
      else toast(res.error || 'Не удалось запустить плеер', 'error');
    } catch {
      toast('Ошибка запуска внешнего плеера', 'error');
    }
  };

  const openEpisodeMini = (epIndex: number, startTime = 0) => {
    if (!release || !selectedType || !selectedSource) return;
    void openInMiniPlayer({
      releaseId: release.id,
      releaseTitle: release.title_ru || release.title_original || 'Аниме',
      releaseImage: release.image,
      typeId: selectedType.id,
      typeName: selectedType.name,
      sourceId: selectedSource.id,
      sourceName: selectedSource.name,
      episodes: episodes.map((e) => ({ position: e.position, name: e.name, url: e.url })),
      episodeIndex: epIndex,
      currentTime: startTime,
      isPlaying: true,
      volume: settings.saveVolume ? settings.lastVolume : 0.8,
      playbackRate: settings.playbackRate || 1,
      preferredQuality: settings.defaultQuality,
    });
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireAuth() || !commentText.trim()) return;
    try {
      await AnixApi.comments.releaseAdd(releaseId, commentText.trim(), commentSpoiler);
      setCommentText('');
      setCommentSpoiler(false);
      toast('Комментарий опубликован', 'success');
      await reloadComments();
    } catch {
      toast('Не удалось отправить комментарий', 'error');
    }
  };

  if (loading) {
    return (
      <div className="p-8 max-w-[1300px] mx-auto space-y-6">
        <div className="h-72 rounded-2xl skeleton" />
        <div className="h-40 rounded-2xl skeleton" />
      </div>
    );
  }

  if (!release) {
    return <div className="p-10 text-center text-sm text-[var(--text-muted)]">Релиз не найден.</div>;
  }

  const title = release.title_ru || release.title_original || 'Без названия';
  const totalVotes =
    (release.vote_1_count ?? 0) +
    (release.vote_2_count ?? 0) +
    (release.vote_3_count ?? 0) +
    (release.vote_4_count ?? 0) +
    (release.vote_5_count ?? 0);
  const voteCounts = [
    { star: 5, count: release.vote_5_count ?? 0 },
    { star: 4, count: release.vote_4_count ?? 0 },
    { star: 3, count: release.vote_3_count ?? 0 },
    { star: 2, count: release.vote_2_count ?? 0 },
    { star: 1, count: release.vote_1_count ?? 0 },
  ];
  const screenshots = release.screenshot_images ?? release.screenshots ?? [];
  const genres = (release.genres || '').split(',').map((g) => g.trim()).filter(Boolean);
  const resumeTarget = resolveResumeTarget(episodes, localProgress, release);
  const playLabel =
    resumeTarget.reason === 'local' && resumeTarget.startTime >= 5 && resumeTarget.episode
      ? `Продолжить: ${resumeTarget.episode.name} (${fmtShortTime(resumeTarget.startTime)})`
      : resumeTarget.reason !== 'start' && resumeTarget.episode
        ? `Продолжить: ${resumeTarget.episode.name}`
        : 'Смотреть';

  return (
    <div className="relative">
      {/* Blurred dynamic backdrop */}
      {release.image && (
        <div className="absolute top-0 inset-x-0 h-[460px] overflow-hidden pointer-events-none z-0">
          <img src={release.image} alt="" className="w-full h-full object-cover hero-ambient opacity-30" />
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(to bottom, transparent 0%, var(--bg) 96%)' }}
          />
        </div>
      )}

      <div className="relative z-10 p-6 max-w-[1360px] mx-auto space-y-6">
        {/* Hero */}
        <div className="flex flex-col md:flex-row gap-6">
          <div className="w-[220px] shrink-0 space-y-3 mx-auto md:mx-0">
            <img
              src={release.image || ''}
              alt={title}
              className="w-full aspect-[2/3] object-cover rounded-2xl border border-[var(--border-strong)] shadow-2xl bg-[var(--bg-card)]"
            />
            <button
              type="button"
              disabled={!episodes.length}
              onClick={() =>
                navigate({
                  page: 'player',
                  release,
                  typeId: selectedType?.id,
                  sourceId: selectedSource?.id,
                  episodeIndex: resumeTarget.episodeIndex,
                  episodePosition: resumeTarget.episode?.position,
                  startTime: resumeTarget.startTime,
                  sessionId: Date.now(),
                })
              }
              className="btn-primary w-full py-2.5 text-xs font-semibold flex items-center justify-center gap-2 px-3"
            >
              <Play size={15} fill="currentColor" className="shrink-0" />
              <span className="truncate">{playLabel}</span>
            </button>
            <button
              type="button"
              disabled={!episodes.length}
              onClick={() => openEpisodeMini(resumeTarget.episodeIndex, resumeTarget.startTime)}
              className="btn-ghost w-full py-2 text-xs flex items-center justify-center gap-1.5"
            >
              <PictureInPicture2 size={14} /> В мини-плеере
            </button>
            <button
              type="button"
              disabled={!episodes.length}
              onClick={() => {
                document.getElementById('episodes-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="btn-ghost w-full py-2 text-xs flex items-center justify-center gap-1.5"
            >
              Выбрать серию ({episodes.length})
            </button>
          </div>

          <div className="flex-1 min-w-0 space-y-4">
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight">{title}</h1>
              {release.title_original && (
                <div className="text-sm text-[var(--text-muted)] mt-1">{release.title_original}</div>
              )}
              {resumeTarget.lastWatchedName && (
                <div className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-medium">
                  Последняя серия: {resumeTarget.lastWatchedName}
                </div>
              )}
            </div>

            {/* Action bar */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={release.profile_list_status ?? 0}
                onChange={(e) => void setListStatus(Number(e.target.value))}
                className="input-field px-3 py-2 text-xs font-semibold cursor-pointer"
              >
                {Object.entries(LIST_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void toggleFavorite()}
                className={`btn-ghost flex items-center gap-1.5 px-3 py-2 text-xs font-semibold ${
                  release.is_favorite ? 'text-rose-400 border-rose-500/40 bg-rose-500/10' : ''
                }`}
              >
                <span key={`${release.id}-${favPopKey}-${release.is_favorite ? '1' : '0'}`} className="icon-morph inline-flex">
                  <Heart size={14} fill={release.is_favorite ? 'currentColor' : 'none'} />
                </span>
                {release.is_favorite ? 'В избранном' : 'Избранное'}
              </button>

              {/* Netflix 1149118253-style quick rating popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setRatePopoverOpen((v) => !v)}
                  className={`btn-ghost flex items-center gap-1.5 px-3 py-2 text-xs font-semibold ${
                    (release.your_vote ?? 0) > 0 ? 'text-amber-400 border-amber-500/40 bg-amber-500/10' : ''
                  }`}
                >
                  <Star size={14} fill={(release.your_vote ?? 0) > 0 ? 'currentColor' : 'none'} />
                  {(release.your_vote ?? 0) > 0 ? `Оценка: ${release.your_vote}` : 'Оценить'}
                </button>
                {ratePopoverOpen && (
                  <div
                    className="popover-pop absolute bottom-full left-0 mb-2 z-30 flex items-center gap-1 px-2.5 py-2 rounded-2xl surface-glass border border-[var(--border-strong)]"
                    style={{ boxShadow: 'var(--shadow-float)' }}
                  >
                    {[1, 2, 3, 4, 5].map((s, idx) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          void setVote(s);
                          setRatePopoverOpen(false);
                        }}
                        title={`Оценить на ${s}`}
                        style={{ animationDelay: `${idx * 25}ms` }}
                        className={`icon-morph flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl cursor-pointer transition-colors ${
                          (release.your_vote ?? 0) >= s
                            ? 'text-amber-400 bg-amber-500/15'
                            : 'text-[var(--text-secondary)] hover:text-amber-300 hover:bg-[var(--bg-card-hover)]'
                        }`}
                      >
                        <Star size={16} fill={(release.your_vote ?? 0) >= s ? 'currentColor' : 'none'} />
                        <span className="text-[10px] font-bold">{s}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={async () => {
                  if (!requireAuth()) return;
                  try {
                    await AnixApi.social.prefReleaseNotifToggle(release.id);
                    setRelease({
                      ...release,
                      is_release_type_notifications_enabled: !release.is_release_type_notifications_enabled,
                    });
                    toast('Настройка уведомлений обновлена', 'info');
                  } catch {}
                }}
                className="btn-ghost flex items-center gap-1.5 px-3 py-2 text-xs"
              >
                {release.is_release_type_notifications_enabled ? <Bell size={14} className="text-[var(--accent)]" /> : <BellOff size={14} />}
                Уведомления
              </button>
            </div>

            {/* Metadata chips */}
            <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
              {release.year && <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">{release.year}</span>}
              {release.season ? (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                  {SEASON_LABELS[release.season] || ''}
                </span>
              ) : null}
              {release.category?.name && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                  {release.category.name}
                </span>
              )}
              {release.status?.name && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                  {release.status.name}
                </span>
              )}
              {release.age_rating ? (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                  {AGE_RATING_LABELS[release.age_rating] || ''}
                </span>
              ) : null}
              {release.studio && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                  Студия: {release.studio}
                </span>
              )}
              {release.duration ? (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                  {release.duration} мин.
                </span>
              ) : null}
              <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border)]">
                Серий: {release.episodes_released ?? '?'} / {release.episodes_total || '?'}
              </span>
            </div>

            {/* Genres */}
            {genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {genres.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => navigate({ page: 'catalog', genre: g })}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent)] hover:brightness-110 cursor-pointer"
                  >
                    {g}
                  </button>
                ))}
              </div>
            )}

            {/* Description */}
            {release.description && (
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                {release.description}
              </p>
            )}

            {/* Rating breakdown + star vote */}
            <div className="surface-card p-4 flex flex-col sm:flex-row gap-6 items-center">
              <div className="text-center shrink-0">
                <div className="text-3xl font-extrabold text-amber-400">
                  {release.grade ? release.grade.toFixed(2) : '—'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{totalVotes} оценок</div>
                <div className="flex items-center gap-1 mt-2">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void setVote(s)}
                      title={`Оценить на ${s}`}
                      className={`p-0.5 cursor-pointer ${
                        (release.your_vote ?? 0) >= s ? 'text-amber-400' : 'text-[var(--text-muted)] hover:text-amber-300'
                      }`}
                    >
                      <Star size={16} fill={(release.your_vote ?? 0) >= s ? 'currentColor' : 'none'} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 w-full space-y-1.5">
                {voteCounts.map((vc) => {
                  const pct = totalVotes > 0 ? Math.round((vc.count / totalVotes) * 100) : 0;
                  return (
                    <div key={vc.star} className="flex items-center gap-2 text-xs">
                      <span className="w-4 text-right text-[var(--text-muted)]">{vc.star}</span>
                      <div className="flex-1 h-2 bg-[var(--bg-input)] rounded-full overflow-hidden">
                        <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-8 text-[var(--text-muted)] text-[11px]">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Episodes & Dubs Section */}
        <section id="episodes-section" className="surface-card p-5 space-y-4 scroll-mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Серии и озвучки</h2>
            <div className="flex items-center gap-2">
              {episodes.length > 20 && (
                <input
                  type="search"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Найти серию (напр. 42)..."
                  className="input-field px-3 py-1.5 text-xs w-44"
                />
              )}
              {selectedType && (
                <button
                  type="button"
                  onClick={() => void pinDub(selectedType)}
                  className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  <Pin size={13} /> Закрепить «{selectedType.name}»
                </button>
              )}
            </div>
          </div>

          {types.length === 0 ? (
            <div className="text-sm text-[var(--text-muted)]">Нет доступных озвучек или просмотр отключён.</div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {types.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedType(t)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border transition-colors ${
                      selectedType?.id === t.id
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-input)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                    }`}
                  >
                    {t.name} <span className="opacity-70">({t.episodes_count})</span>
                  </button>
                ))}
              </div>

              {sources.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[var(--text-muted)] mr-1">Источник:</span>
                  {sources.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSource(s)}
                      className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                        selectedSource?.id === s.id
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'bg-[var(--bg-input)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}

              {epLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="h-11 rounded-xl skeleton" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-[380px] anix-scroll pr-1">
                  {episodes
                    .map((ep, idx) => ({ ep, idx }))
                    .filter(({ ep }) => {
                      const q = episodeFilter.trim().toLowerCase();
                      if (!q) return true;
                      return ep.name.toLowerCase().includes(q) || String(ep.position).includes(q);
                    })
                    .map(({ ep, idx }) => {
                    const isResumeEp = resumeTarget.episode?.position === ep.position && resumeTarget.reason !== 'start';
                    return (
                    <div
                      key={`${ep.position}-${ep.sourceId}`}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                        isResumeEp
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                          : ep.is_watched
                            ? 'bg-emerald-500/5 border-emerald-500/25'
                            : 'bg-[var(--bg-input)] border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          navigate({
                            page: 'player',
                            release,
                            typeId: selectedType?.id,
                            sourceId: selectedSource?.id,
                            episodeIndex: idx,
                            episodePosition: ep.position,
                            startTime: 0,
                            sessionId: Date.now(),
                          })
                        }
                        className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                      >
                        <Play size={13} className="text-[var(--accent)] shrink-0" />
                        <span className="text-xs font-medium truncate">{ep.name}</span>
                        {isResumeEp && (
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-[var(--accent)] text-white text-[9px] font-bold">
                            Далее
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          title="В мини-плеере"
                          onClick={() => openEpisodeMini(idx)}
                          className="p-1 rounded hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <PictureInPicture2 size={13} />
                        </button>
                        <button
                          type="button"
                          title="Во внешнем плеере (MPV/VLC)"
                          onClick={() => void openExternal(ep)}
                          className="p-1 rounded hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                        >
                          <ExternalLink size={13} />
                        </button>
                        <button
                          type="button"
                          title="Скачать серию"
                          onClick={() =>
                            void enqueueDownload({
                              releaseId: release.id,
                              releaseTitle: title,
                              releaseImage: release.image || '',
                              typeName: selectedType?.name || '',
                              sourceName: selectedSource?.name || '',
                              position: ep.position,
                              episodeName: ep.name,
                              url: ep.url,
                              preferredQuality: settings.defaultQuality,
                            })
                          }
                          className="p-1 rounded hover:bg-[var(--bg-card-hover)] text-[var(--text-muted)] hover:text-emerald-400 cursor-pointer"
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          title={ep.is_watched ? 'Снять отметку' : 'Отметить просмотренной'}
                          onClick={() => void toggleWatched(ep)}
                          className={`p-1 rounded hover:bg-[var(--bg-card-hover)] cursor-pointer ${
                            ep.is_watched ? 'text-emerald-400' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <Check size={13} />
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* Screenshots */}
        {screenshots.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold">Кадры</h2>
            <div className="flex gap-3 overflow-x-auto pb-2 anix-scroll">
              {screenshots.map((img, i) => (
                <img
                  key={i}
                  src={img}
                  alt=""
                  onClick={() => setLightbox(img)}
                  className="h-32 aspect-video object-cover rounded-xl border border-[var(--border)] cursor-pointer hover:opacity-90 shrink-0"
                />
              ))}
            </div>
          </section>
        )}

        {/* Related & Recommended */}
        {(release.related_releases?.length ?? 0) > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold">Связанные релизы</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(155px,1fr))] gap-4">
              {release.related_releases!.map((r) => (
                <ReleaseCard key={r.id} release={r} compact />
              ))}
            </div>
          </section>
        )}

        {(release.recommended_releases?.length ?? 0) > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold">Похожие релизы</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(155px,1fr))] gap-4">
              {release.recommended_releases!.slice(0, 12).map((r) => (
                <ReleaseCard key={r.id} release={r} compact />
              ))}
            </div>
          </section>
        )}

        {/* Comments */}
        <section className="surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <MessageSquare size={18} className="text-[var(--accent)]" /> Комментарии ({comments.length})
            </h2>
            <select
              value={commentSort}
              onChange={(e) => {
                const s = Number(e.target.value);
                setCommentSort(s);
                void reloadComments(s);
              }}
              className="input-field px-2.5 py-1.5 text-xs"
            >
              <option value={1}>Сначала новые</option>
              <option value={2}>Сначала старые</option>
              <option value={3}>Популярные</option>
            </select>
          </div>

          <form onSubmit={submitComment} className="space-y-2">
            <textarea
              rows={2}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={activeAccount ? 'Написать комментарий...' : 'Войдите, чтобы оставить комментарий'}
              className="input-field w-full p-3 text-sm resize-none"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentSpoiler}
                  onChange={(e) => setCommentSpoiler(e.target.checked)}
                />
                Спойлер
              </label>
              <button type="submit" className="btn-primary flex items-center gap-1.5 px-4 py-1.5 text-xs">
                <Send size={13} /> Отправить
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {comments.map((c) => {
              const hiddenSpoiler = c.is_spoiler && !revealedSpoilers.has(c.id);
              return (
                <div key={c.id} className="p-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'profile', profileId: c.profile.id })}
                      className="flex items-center gap-2 cursor-pointer hover:text-[var(--accent)]"
                    >
                      <img src={c.profile.avatar || ''} alt="" className="w-7 h-7 rounded-full object-cover bg-[var(--bg-card)]" />
                      <span className="text-xs font-semibold">{c.profile.login}</span>
                    </button>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {new Date(c.timestamp * 1000).toLocaleDateString('ru-RU')}
                    </span>
                  </div>

                  {hiddenSpoiler ? (
                    <button
                      type="button"
                      onClick={() => setRevealedSpoilers((prev) => new Set(prev).add(c.id))}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--bg-card)] text-xs text-amber-400 cursor-pointer"
                    >
                      <EyeOff size={13} /> Спойлер — нажмите, чтобы показать
                    </button>
                  ) : (
                    <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{c.message}</p>
                  )}

                  <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!requireAuth()) return;
                        await AnixApi.comments.releaseVote(c.id, 2);
                        void reloadComments();
                      }}
                      className="flex items-center gap-1 hover:text-emerald-400 cursor-pointer"
                    >
                      <ThumbsUp size={13} /> {c.likes_count ?? 0}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!requireAuth()) return;
                        await AnixApi.comments.releaseVote(c.id, 1);
                        void reloadComments();
                      }}
                      className="hover:text-rose-400 cursor-pointer"
                    >
                      <ThumbsDown size={13} />
                    </button>
                    {activeAccount?.id === c.profile.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await AnixApi.comments.releaseDelete(c.id);
                          void reloadComments();
                        }}
                        className="ml-auto hover:text-rose-400 cursor-pointer"
                        title="Удалить"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-6 cursor-zoom-out"
        >
          <img src={lightbox} alt="" className="max-w-full max-h-full rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  );
};
