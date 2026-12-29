import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnixApi } from '../api/client';
import type {
  Anime4KPreset,
  DubPreference,
  DubType,
  Episode,
  EpisodeSource,
  MiniPlayerPreset,
  ParsedVideoResult,
  Release,
} from '../api/types';
import { useApp } from '../stores/appStore';
import {
  pickInitialDubType,
  pickInitialSource,
  resolveResumeTarget,
} from '../utils/resumeEpisode';
import { VideoEngine, type VideoEngineHandle } from '../player/VideoEngine';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`;
}

interface PlayerPageProps {
  release: Release;
  initialTypeId?: number;
  initialSourceId?: number;
  initialEpisodeIndex?: number;
  initialEpisodePosition?: number;
  initialStartTime?: number;
  initialPlaybackRate?: number;
  localDownloadId?: string;
  localTitle?: string;
}

const MINI_SIZES: Array<{ id: MiniPlayerPreset; label: string }> = [
  { id: 'xs', label: 'XS 320×180' },
  { id: 's', label: 'S 426×240' },
  { id: 'm', label: 'M 560×315' },
  { id: 'l', label: 'L 720×405' },
  { id: 'xl', label: 'XL 960×540' },
];

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5, 5];

export const PlayerPage: React.FC<PlayerPageProps> = ({
  release,
  initialTypeId,
  initialSourceId,
  initialEpisodeIndex,
  initialEpisodePosition,
  initialStartTime = 0,
  initialPlaybackRate,
  localDownloadId,
  localTitle,
}) => {
  const { goBack, settings, updateSettings, saveProgress, activeAccount, openInMiniPlayer, toast, progressList } = useApp();
  const engineRef = useRef<VideoEngineHandle | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const localProgress = progressList.find((p) => p.releaseId === release.id) ?? null;
  const dubPrefRef = useRef<DubPreference | null>(null);
  const pendingPositionRef = useRef<number | null>(initialEpisodePosition ?? null);
  const initialResolvedRef = useRef(false);
  const currentPositionRef = useRef<number | null>(initialEpisodePosition ?? null);

  const [types, setTypes] = useState<DubType[]>([]);
  const [selectedType, setSelectedType] = useState<DubType | null>(null);
  const [sources, setSources] = useState<EpisodeSource[]>([]);
  const [selectedSource, setSelectedSource] = useState<EpisodeSource | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [epIndex, setEpIndex] = useState<number | null>(null);

  const [parsed, setParsed] = useState<ParsedVideoResult | null>(null);
  const [quality, setQuality] = useState(settings.defaultQuality);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [streamType, setStreamType] = useState<'hls' | 'mp4' | 'iframe' | 'unknown'>('unknown');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [playing, setPlaying] = useState(false);
  const [autoPlay, setAutoPlay] = useState(true);
  const [seekTarget, setSeekTarget] = useState(initialStartTime);
  const [currentTime, setCurrentTime] = useState(initialStartTime);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(settings.saveVolume ? settings.lastVolume : 0.8);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(Math.max(0.25, Math.min(5, initialPlaybackRate ?? settings.playbackRate ?? 1)));
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [miniMenuOpen, setMiniMenuOpen] = useState(false);
  const [autoNextTimer, setAutoNextTimer] = useState<number | null>(null);
  const [fitMode, setFitMode] = useState<'contain' | 'cover' | 'fill'>('contain');
  const [osdText, setOsdText] = useState<string | null>(null);
  const [osdKey, setOsdKey] = useState(0);
  const [hoverSeek, setHoverSeek] = useState<{ pct: number; time: number } | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const isSeekingRef = useRef(false);
  const syncedHistoryRef = useRef<Set<string>>(new Set());
  const syncedWatchedRef = useRef<Set<string>>(new Set());
  const hideTimerRef = useRef<number | null>(null);
  const remoteHandlerRef = useRef<(action: string) => void>(() => {});

  const showOsd = useCallback((label: string) => {
    setOsdText(label);
    setOsdKey((k) => k + 1);
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => {
      setOsdText(null);
    }, 900);
  }, []);

  useEffect(() => {
    return () => {
      if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    };
  }, []);

  const safeEpIndex = epIndex ?? 0;
  const title = localTitle || release.title_ru || release.title_original || 'Аниме';
  const currentEp = epIndex !== null ? episodes[epIndex] : undefined;

  const applyRate = useCallback(
    (next: number) => {
      const clamped = Math.max(0.25, Math.min(5, next));
      setRate(clamped);
      void updateSettings({ playbackRate: clamped });
    },
    [updateSettings],
  );

  const goToEpisodeIndex = useCallback(
    (next: number) => {
      setAutoPlay(true);
      setSeekTarget(0);
      setEpIndex((prev) => {
        const clamped = Math.min(Math.max(0, next), Math.max(0, episodes.length - 1));
        if (episodes.length > 0) {
          currentPositionRef.current = episodes[clamped]?.position ?? null;
          return clamped;
        }
        return prev;
      });
    },
    [episodes],
  );

  // Offline local download mode
  useEffect(() => {
    if (!localDownloadId) return;
    (async () => {
      setLoading(true);
      const url = await window.anix.buildLocalUrl(localDownloadId);
      setStreamUrl(url);
      setStreamType('mp4');
      setLoading(false);
    })();
  }, [localDownloadId]);

  // Load dubs
  useEffect(() => {
    if (localDownloadId) return;
    let active = true;
    (async () => {
      const [res, pref] = await Promise.all([
        AnixApi.episode.types(release.id),
        window.anix.storage.getDubPref(release.id),
      ]);
      if (!active) return;
      dubPrefRef.current = pref;
      const list = res?.types ?? [];
      setTypes(list);
      if (list.length > 0) {
        const picked = pickInitialDubType(list, {
          explicitTypeId: initialTypeId,
          localProgress,
          dubPref: pref,
          release,
        });
        setSelectedType(picked);
      } else {
        setError('Нет доступных озвучек');
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [release.id, initialTypeId, localDownloadId]);

  // Load sources
  useEffect(() => {
    if (localDownloadId || !selectedType) return;
    let active = true;
    (async () => {
      const res = await AnixApi.episode.sources(release.id, selectedType.id);
      if (!active) return;
      const list = res?.sources ?? [];
      setSources(list);
      const picked = pickInitialSource(list, selectedType.id, {
        explicitSourceId: initialSourceId,
        localProgress,
        dubPref: dubPrefRef.current,
        release,
      });
      setSelectedSource(picked);
    })();
    return () => {
      active = false;
    };
  }, [release.id, selectedType, initialSourceId, localDownloadId]);

  // Load episodes
  useEffect(() => {
    if (localDownloadId || !selectedType || !selectedSource) return;
    let active = true;
    (async () => {
      const res = await AnixApi.episode.list(release.id, selectedType.id, selectedSource.id);
      if (!active) return;
      const list = res?.episodes ?? [];
      setEpisodes(list);
      if (!list.length) {
        setEpIndex(null);
        setError('Список серий пуст');
        setLoading(false);
        return;
      }

      let nextIdx = -1;
      if (pendingPositionRef.current !== null) {
        const pos = pendingPositionRef.current;
        pendingPositionRef.current = null;
        const found = list.findIndex((e) => e.position === pos);
        if (found >= 0) nextIdx = found;
      }

      if (nextIdx < 0) {
        if (!initialResolvedRef.current) {
          if (
            typeof initialEpisodeIndex === 'number' &&
            initialEpisodeIndex >= 0 &&
            initialEpisodeIndex < list.length
          ) {
            nextIdx = initialEpisodeIndex;
          } else {
            const target = resolveResumeTarget(list, localProgress, release);
            nextIdx = target.episodeIndex;
            if (initialStartTime === 0 && target.startTime > 0) {
              setSeekTarget(target.startTime);
            }
          }
        } else {
          const curPos = currentPositionRef.current;
          const preserved = curPos !== null ? list.findIndex((e) => e.position === curPos) : -1;
          nextIdx = preserved >= 0 ? preserved : Math.min(Math.max(0, epIndex ?? 0), list.length - 1);
        }
      }

      initialResolvedRef.current = true;
      currentPositionRef.current = list[nextIdx]?.position ?? null;
      setEpIndex(nextIdx);
    })();
    return () => {
      active = false;
    };
  }, [release.id, selectedType, selectedSource, localDownloadId]);

  // Resolve active episode stream
  useEffect(() => {
    if (localDownloadId || !currentEp || !selectedSource) return;
    let active = true;
    setLoading(true);
    setError('');
    setAutoNextTimer(null);

    (async () => {
      try {
        const res = await window.anix.parseVideo(currentEp.url, selectedSource.name);
        if (!active) return;
        setParsed(res);
        if (res.qualities.length > 0) {
          const picked =
            res.qualities.find((q) => q.quality === quality) ||
            res.qualities.find((q) => q.quality === settings.defaultQuality) ||
            res.qualities.find((q) => q.quality === '720') ||
            res.qualities[0];
          setQuality(picked.quality);
          const proxied = await window.anix.buildStreamUrl(picked.src, res.headers);
          if (!active) return;
          setStreamUrl(proxied);
          setStreamType(picked.type === 'hls' ? 'hls' : 'mp4');
        } else if (res.iframeFallback) {
          setStreamUrl(res.iframeFallback);
          setStreamType('iframe');
        } else {
          setError('Не удалось извлечь ссылку на видео');
        }

        // Update Discord RPC
        if (settings.discordRpcEnabled) {
          void window.anix.discord.setActivity({
            details: title,
            state: `${currentEp.name} • ${selectedType?.name || ''}`,
            largeImageKey: release.image || 'anixart',
            largeImageText: title,
            startTimestamp: Date.now(),
          });
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Ошибка загрузки серии');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [currentEp?.url, selectedSource?.id, localDownloadId]);

  // Switch quality without losing timestamp
  const changeQuality = async (qStr: string) => {
    if (!parsed) return;
    const item = parsed.qualities.find((q) => q.quality === qStr);
    if (!item) return;
    const savedTime = engineRef.current?.getCurrentTime() ?? currentTime;
    setQuality(qStr);
    setSeekTarget(savedTime);
    const proxied = await window.anix.buildStreamUrl(item.src, parsed.headers);
    setStreamUrl(proxied);
    setStreamType(item.type === 'hls' ? 'hls' : 'mp4');
    setCurrentTime(savedTime);
  };

  const syncHistoryNow = useCallback(
    async (ep: Episode | undefined) => {
      if (localDownloadId || !ep || !selectedSource || !settings.autoSyncWatched || !activeAccount) return;
      const key = `${release.id}:${selectedSource.id}:${ep.position}`;
      if (syncedHistoryRef.current.has(key)) return;
      syncedHistoryRef.current.add(key);
      try {
        await AnixApi.bookmarks.addHistory(release.id, selectedSource.id, ep.position);
      } catch {
        syncedHistoryRef.current.delete(key);
      }
    },
    [localDownloadId, selectedSource, settings.autoSyncWatched, activeAccount, release.id],
  );

  const syncWatchedNow = useCallback(
    async (ep: Episode | undefined) => {
      if (localDownloadId || !ep || !selectedSource || !settings.autoSyncWatched || !activeAccount) return;
      const key = `${release.id}:${selectedSource.id}:${ep.position}`;
      if (syncedWatchedRef.current.has(key)) return;
      syncedWatchedRef.current.add(key);
      try {
        await Promise.all([
          AnixApi.episode.watch(release.id, selectedSource.id, ep.position),
          AnixApi.bookmarks.addHistory(release.id, selectedSource.id, ep.position),
        ]);
        syncedHistoryRef.current.add(key);
        setEpisodes((prev) =>
          prev.map((item) => (item.position === ep.position ? { ...item, is_watched: true } : item)),
        );
        toast('Серия отмечена просмотренной в Anixart', 'success');
      } catch {
        syncedWatchedRef.current.delete(key);
      }
    },
    [localDownloadId, selectedSource, settings.autoSyncWatched, activeAccount, release.id, toast],
  );

  const flushProgress = useCallback(() => {
    if (localDownloadId || !currentEp || !selectedType || !selectedSource) return;
    const t = engineRef.current?.getCurrentTime() ?? 0;
    const d = engineRef.current?.getDuration() ?? 0;
    if (d <= 0) return;
    void saveProgress({
      releaseId: release.id,
      releaseTitle: title,
      releaseImage: release.image || '',
      typeId: selectedType.id,
      typeName: selectedType.name,
      sourceId: selectedSource.id,
      sourceName: selectedSource.name,
      position: currentEp.position,
      episodeName: currentEp.name,
      episodeUrl: currentEp.url,
      currentTime: t,
      duration: d,
      updatedAt: Date.now(),
    });
    if (t >= 3) void syncHistoryNow(currentEp);
    if (t / d >= 0.85) void syncWatchedNow(currentEp);
  }, [localDownloadId, currentEp, selectedType, selectedSource, release.id, release.image, title, saveProgress, syncHistoryNow, syncWatchedNow]);

  // Auto-save progress & sync history (3s) + watched (85%) to Anixart (do NOT depend on currentTime/duration!)
  useEffect(() => {
    if (localDownloadId || !currentEp || !selectedType || !selectedSource || !playing) return;
    const timer = window.setInterval(flushProgress, 5000);
    return () => {
      clearInterval(timer);
      flushProgress();
    };
  }, [localDownloadId, currentEp, selectedType, selectedSource, playing, flushProgress]);

  // Sync playback position, episode, and speed back when mini-player is closed with X
  useEffect(() => {
    const unsub = window.anix.miniplayer.onClosed((state) => {
      if (!state || state.releaseId !== release.id) return;
      if (Number.isFinite(state.playbackRate)) {
        setRate(Math.max(0.25, Math.min(5, state.playbackRate || settings.playbackRate || 1)));
      }
      const sameEp = currentEp && currentEp.position === state.episodePosition;
      if (sameEp) {
        setSeekTarget(state.currentTime);
        setCurrentTime(state.currentTime);
        engineRef.current?.seek(state.currentTime);
      } else if (episodes.length > 0) {
        const targetIdx = episodes.findIndex((e) => e.position === state.episodePosition);
        const resolvedIdx = targetIdx >= 0 ? targetIdx : Math.min(Math.max(0, state.episodeIndex), episodes.length - 1);
        setAutoPlay(false);
        setSeekTarget(state.currentTime);
        setCurrentTime(state.currentTime);
        currentPositionRef.current = episodes[resolvedIdx]?.position ?? null;
        setEpIndex(resolvedIdx);
      }
    });
    return unsub;
  }, [release.id, currentEp, episodes, settings.playbackRate]);

  // Clear Discord RPC on exit
  useEffect(() => {
    return () => {
      void window.anix.discord.setActivity(null);
      void window.anix.window.setFullScreen(false);
    };
  }, []);

  // Auto-next countdown
  useEffect(() => {
    if (autoNextTimer === null) return;
    if (autoNextTimer <= 0) {
      setAutoNextTimer(null);
      if (safeEpIndex < episodes.length - 1) goToEpisodeIndex(safeEpIndex + 1);
      return;
    }
    const t = window.setTimeout(() => setAutoNextTimer((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
  }, [autoNextTimer, safeEpIndex, episodes.length, goToEpisodeIndex]);

  const detachToMini = useCallback(
    async (preset?: MiniPlayerPreset) => {
      if (!selectedType || !selectedSource || !episodes.length) return;
      const t = engineRef.current?.getCurrentTime() ?? currentTime;
      engineRef.current?.pause();
      await openInMiniPlayer(
        {
          releaseId: release.id,
          releaseTitle: title,
          releaseImage: release.image,
          typeId: selectedType.id,
          typeName: selectedType.name,
          sourceId: selectedSource.id,
          sourceName: selectedSource.name,
          episodes: episodes.map((e) => ({ position: e.position, name: e.name, url: e.url })),
          episodeIndex: safeEpIndex,
          currentTime: t,
          duration,
          isPlaying: true,
          volume: muted ? 0 : volume,
          playbackRate: rate,
          preferredQuality: quality,
          localDownloadId,
          preset,
        },
        preset,
      );
      setMiniMenuOpen(false);
    },
    [selectedType, selectedSource, episodes, currentTime, release, title, safeEpIndex, duration, muted, volume, rate, quality, localDownloadId, openInMiniPlayer],
  );

  const toggleFullscreen = useCallback(async () => {
    const next = !fullscreen;
    setFullscreen(next);
    await window.anix.window.setFullScreen(next);
  }, [fullscreen]);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (playing && !miniMenuOpen) setControlsVisible(false);
    }, 2800);
  }, [playing, miniMenuOpen]);

  // Keyboard shortcuts (layout-independent via e.code so hotkeys work on RU and EN layouts)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'TEXTAREA' ||
        target?.isContentEditable ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && !['range', 'button', 'checkbox'].includes((target as HTMLInputElement).type))
      ) {
        return;
      }
      if (e.code === 'Escape') {
        if (fullscreen) void toggleFullscreen();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          showOsd(engineRef.current?.isPaused() ? '▶ Воспроизведение' : '⏸ Пауза');
          engineRef.current?.togglePlay();
          wakeControls();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? 0) - 5);
          showOsd('−5с');
          wakeControls();
          break;
        case 'ArrowRight':
          e.preventDefault();
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? 0) + 5);
          showOsd('+5с');
          wakeControls();
          break;
        case 'KeyS': {
          e.preventDefault();
          const cur = engineRef.current?.getCurrentTime() ?? 0;
          if (parsed?.opening && cur >= parsed.opening.start && cur < parsed.opening.stop) {
            engineRef.current?.seek(parsed.opening.stop);
            showOsd('Опенинг пропущен');
          } else {
            engineRef.current?.seek(cur + settings.skipOpSeconds);
            showOsd(`+${settings.skipOpSeconds}с`);
          }
          wakeControls();
          break;
        }
        case 'KeyF':
          e.preventDefault();
          void toggleFullscreen();
          break;
        case 'KeyP':
          e.preventDefault();
          void detachToMini();
          break;
        case 'KeyM':
          e.preventDefault();
          setMuted((m) => {
            showOsd(!m ? 'Без звука' : `Громкость ${Math.round(volume * 100)}%`);
            return !m;
          });
          wakeControls();
          break;
        case 'Comma': {
          const idx = SPEED_OPTIONS.indexOf(rate);
          const next = idx > 0 ? SPEED_OPTIONS[idx - 1] : SPEED_OPTIONS[0];
          applyRate(next);
          showOsd(`${next}x`);
          wakeControls();
          break;
        }
        case 'Period': {
          const idx = SPEED_OPTIONS.indexOf(rate);
          const next = idx >= 0 && idx < SPEED_OPTIONS.length - 1 ? SPEED_OPTIONS[idx + 1] : SPEED_OPTIONS[SPEED_OPTIONS.length - 1];
          applyRate(next);
          showOsd(`${next}x`);
          wakeControls();
          break;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [applyRate, detachToMini, fullscreen, parsed, rate, settings.skipOpSeconds, showOsd, toast, toggleFullscreen, volume, wakeControls]);

  // Keep rate in sync when updated in Settings or Mini-Player
  useEffect(() => {
    const saved = Math.max(0.25, Math.min(5, settings.playbackRate || 1));
    setRate(saved);
  }, [settings.playbackRate]);

  // Listen for system-wide global hotkeys dispatched from main process
  useEffect(() => {
    return window.anix.player.onRemoteAction((action) => {
      remoteHandlerRef.current(action);
    });
  }, []);

  useEffect(() => {
    remoteHandlerRef.current = (action: string) => {
      switch (action) {
        case 'playPause':
          showOsd(engineRef.current?.isPaused() ? '▶ Воспроизведение' : '⏸ Пауза');
          engineRef.current?.togglePlay();
          wakeControls();
          break;
        case 'nextEpisode':
          setAutoNextTimer(null);
          if (safeEpIndex < episodes.length - 1) {
            goToEpisodeIndex(safeEpIndex + 1);
            showOsd(episodes[safeEpIndex + 1]?.name || `Серия ${safeEpIndex + 2}`);
          }
          wakeControls();
          break;
        case 'prevEpisode':
          setAutoNextTimer(null);
          if (safeEpIndex > 0) {
            goToEpisodeIndex(safeEpIndex - 1);
            showOsd(episodes[safeEpIndex - 1]?.name || `Серия ${safeEpIndex}`);
          }
          wakeControls();
          break;
        case 'skipOpening': {
          const cur = engineRef.current?.getCurrentTime() ?? currentTime;
          if (parsed?.opening && cur >= parsed.opening.start && cur < parsed.opening.stop) {
            engineRef.current?.seek(parsed.opening.stop);
            showOsd('Опенинг пропущен');
          } else {
            engineRef.current?.seek(cur + settings.skipOpSeconds);
            showOsd(`+${settings.skipOpSeconds}с`);
          }
          wakeControls();
          break;
        }
        case 'seekBack':
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? currentTime) - 5);
          showOsd('−5с');
          wakeControls();
          break;
        case 'seekForward':
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? currentTime) + 5);
          showOsd('+5с');
          wakeControls();
          break;
      }
    };
  }, [currentTime, episodes, goToEpisodeIndex, parsed, safeEpIndex, settings.skipOpSeconds, showOsd, wakeControls]);

  const seekAtClientX = (clientX: number) => {
    const bar = seekBarRef.current;
    if (!bar || duration <= 0) return;
    const r = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const target = ratio * duration;
    setCurrentTime(target);
    engineRef.current?.seek(target);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={wakeControls}
      onWheel={(e) => {
        const next = Math.max(0, Math.min(1, volume + (e.deltaY < 0 ? 0.05 : -0.05)));
        setVolume(next);
        setMuted(next === 0);
        showOsd(next === 0 ? 'Без звука' : `Громкость ${Math.round(next * 100)}%`);
        if (settings.saveVolume) void updateSettings({ lastVolume: next });
      }}
      className={`${fullscreen ? 'fixed inset-0 z-50' : 'relative h-full'} w-full bg-black text-white overflow-hidden select-none`}
    >
      {/* Video Engine */}
      {streamUrl && !error ? (
        <VideoEngine
          engineRef={engineRef}
          src={streamUrl}
          type={streamType}
          startTime={seekTarget}
          autoPlay={autoPlay}
          volume={muted ? 0 : volume}
          playbackRate={rate}
          anime4kPreset={settings.anime4kPreset}
          ambientGlow={settings.ambientGlow}
          fitMode={fitMode}
          brightness={settings.videoBrightness}
          contrast={settings.videoContrast}
          saturation={settings.videoSaturation}
          onTimeUpdate={(t, d, b) => {
            if (!isSeekingRef.current) setCurrentTime(t);
            setDuration(d);
            setBuffered(b);
          }}
          onPlayState={setPlaying}
          onEnded={() => {
            void syncWatchedNow(currentEp);
            if (settings.autoNextEpisode && safeEpIndex < episodes.length - 1) {
              setAutoNextTimer(5);
            }
          }}
          onError={(msg) => setError(msg)}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-sm text-white/75">
          {loading ? 'Получение видеопотока...' : error || 'Поток недоступен'}
        </div>
      )}

      {/* Center OSD feedback pill */}
      {osdText && (
        <div
          key={osdKey}
          className="popover-pop pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-40 px-4 py-2 rounded-2xl bg-black/70 backdrop-blur-md border border-white/15 text-sm font-semibold text-white shadow-2xl"
        >
          {osdText}
        </div>
      )}

      {/* Smart AniLibria opening skip pill */}
      {parsed?.opening && currentTime >= parsed.opening.start && currentTime < parsed.opening.stop && (
        <button
          type="button"
          onClick={() => engineRef.current?.seek(parsed.opening!.stop)}
          className="absolute bottom-24 right-6 z-30 btn-primary px-4 py-2 text-xs shadow-2xl flex items-center gap-1.5"
        >
          <FastForward size={13} /> {settings.skipOpButtonLabel?.trim() || 'Пропустить опенинг'}
        </button>
      )}

      {/* Auto-next overlay */}
      {autoNextTimer !== null && (
        <div className="absolute bottom-24 right-6 z-30 bg-black/85 border border-white/15 rounded-2xl p-4 flex items-center gap-4 shadow-2xl">
          <div>
            <div className="text-xs text-white/70">Следующая серия через {autoNextTimer}с</div>
            <div className="text-sm font-semibold">{episodes[safeEpIndex + 1]?.name}</div>
          </div>
          <button
            type="button"
            onClick={() => setAutoNextTimer(null)}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoNextTimer(null);
              goToEpisodeIndex(safeEpIndex + 1);
            }}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            Включить
          </button>
        </div>
      )}

      {/* Controls Overlay */}
      <div
        className={`absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-200 ${
          controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.82) 0%, transparent 22%, transparent 68%, rgba(0,0,0,0.9) 100%)',
        }}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={goBack}
              className="p-2 rounded-xl bg-black/50 hover:bg-white/20 cursor-pointer"
              title="Назад"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{title}</div>
              <div className="text-xs text-white/70 truncate">
                {currentEp?.name || ''} {selectedType ? `• ${selectedType.name}` : ''}{' '}
                {selectedSource ? `(${selectedSource.name})` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Anime4K quick selector */}
            <div className="hidden md:flex items-center gap-1 px-2 py-1 rounded-xl bg-black/55 border border-white/10 text-xs">
              <Sparkles size={13} className={settings.anime4kPreset !== 'off' ? 'text-[var(--accent)]' : 'text-white/60'} />
              <select
                value={settings.anime4kPreset}
                onChange={(e) => {
                  void updateSettings({ anime4kPreset: e.target.value as Anime4KPreset });
                  e.currentTarget.blur();
                }}
                className="bg-transparent outline-none text-xs cursor-pointer"
                title="Anime4K WebGPU апскейлинг"
              >
                <option value="off" className="bg-zinc-900">Anime4K: Выкл</option>
                <option value="modeA" className="bg-zinc-900">Anime4K: Fast (Mode A)</option>
                <option value="modeB" className="bg-zinc-900">Anime4K: Balanced (Mode B)</option>
                <option value="modeAA" className="bg-zinc-900">Anime4K: High (Mode AA)</option>
                <option value="cnnM" className="bg-zinc-900">Anime4K: Restore CNN M</option>
              </select>
            </div>

            {/* Mini-player detach with size preset menu */}
            <div className="relative">
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => void detachToMini()}
                  title="Открепить в плавающий мини-плеер (P)"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-l-xl bg-[var(--accent)] hover:brightness-110 text-xs font-semibold cursor-pointer"
                >
                  <PictureInPicture2 size={14} /> Мини-плеер
                </button>
                <button
                  type="button"
                  onClick={() => setMiniMenuOpen((v) => !v)}
                  title="Выбрать размер мини-плеера"
                  className="px-1.5 py-1.5 rounded-r-xl bg-[var(--accent)] brightness-90 hover:brightness-110 text-xs cursor-pointer border-l border-white/25"
                >
                  ▾
                </button>
              </div>
              {miniMenuOpen && (
                <div className="popover-pop absolute right-0 mt-1.5 w-40 rounded-2xl bg-zinc-900/90 backdrop-blur-xl border border-white/15 p-1 shadow-2xl z-30">
                  {MINI_SIZES.map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => void detachToMini(sz.id)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-white/15 cursor-pointer"
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center play/pause click area */}
        <div className="flex-1 cursor-pointer" onClick={() => engineRef.current?.togglePlay()} />

        {/* Bottom bar */}
        <div className="p-4 space-y-2.5">
          {/* Interactive Draggable Seekbar with hover time tooltip */}
          <div
            ref={seekBarRef}
            className="relative h-4 flex items-center cursor-pointer group/seek select-none"
            onPointerDown={(e) => {
              isSeekingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              seekAtClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
              if (duration > 0) {
                setHoverSeek({ pct: ratio * 100, time: ratio * duration });
              }
              if (isSeekingRef.current) seekAtClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              isSeekingRef.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {}
            }}
            onPointerLeave={() => {
              if (!isSeekingRef.current) setHoverSeek(null);
            }}
          >
            {hoverSeek && (
              <div
                className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-black/85 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white tabular-nums shadow-lg"
                style={{ left: `clamp(24px, ${hoverSeek.pct}%, calc(100% - 24px))` }}
              >
                {fmtTime(hoverSeek.time)}
              </div>
            )}
            <div className="relative w-full h-1.5 group-hover/seek:h-2 bg-white/25 rounded-full transition-[height]">
              <div className="absolute inset-y-0 left-0 bg-white/35 rounded-full" style={{ width: `${bufPct}%` }} />
              <div className="absolute inset-y-0 left-0 bg-[var(--accent)] rounded-full" style={{ width: `${progressPct}%` }} />
              <div
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md scale-0 group-hover/seek:scale-100 transition-transform"
                style={{ left: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeEpIndex <= 0}
                onClick={() => goToEpisodeIndex(safeEpIndex - 1)}
                className="p-2 rounded-lg hover:bg-white/15 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePlay()}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
              <button
                type="button"
                disabled={safeEpIndex >= episodes.length - 1}
                onClick={() => goToEpisodeIndex(safeEpIndex + 1)}
                className="p-2 rounded-lg hover:bg-white/15 disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight size={18} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  const cur = engineRef.current?.getCurrentTime() ?? currentTime;
                  if (parsed?.opening && cur >= parsed.opening.start && cur < parsed.opening.stop) {
                    engineRef.current?.seek(parsed.opening.stop);
                    toast('Опенинг пропущен', 'info');
                  } else {
                    engineRef.current?.seek(cur + settings.skipOpSeconds);
                    toast(`Пропущено +${settings.skipOpSeconds}с`, 'info');
                  }
                  e.currentTarget.blur();
                }}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-[var(--accent)] text-xs font-semibold flex items-center gap-1 cursor-pointer max-w-[190px]"
                title={`Пропуск опенинга (+${settings.skipOpSeconds}с, клавиша S)`}
              >
                <FastForward size={12} className="shrink-0" />
                <span className="truncate">{settings.skipOpButtonLabel?.trim() || 'Пропустить опенинг'}</span>
              </button>

              <span className="text-xs text-white/80 tabular-nums ml-2">
                {fmtTime(currentTime)} / {fmtTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Dub switcher */}
              {types.length > 1 && (
                <select
                  value={selectedType?.id ?? ''}
                  onChange={(e) => {
                    const t = types.find((x) => x.id === Number(e.target.value));
                    e.currentTarget.blur();
                    if (!t) return;
                    const saved = engineRef.current?.getCurrentTime() ?? 0;
                    setSeekTarget(saved);
                    setSelectedType(t);
                  }}
                  title="Озвучка"
                  className="bg-black/60 border border-white/15 rounded-lg px-2 py-1 text-xs outline-none cursor-pointer max-w-[130px]"
                >
                  {types.map((t) => (
                    <option key={t.id} value={t.id} className="bg-zinc-900">
                      {t.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Source switcher */}
              {sources.length > 1 && (
                <select
                  value={selectedSource?.id ?? ''}
                  onChange={(e) => {
                    const s = sources.find((x) => x.id === Number(e.target.value));
                    e.currentTarget.blur();
                    if (!s) return;
                    const saved = engineRef.current?.getCurrentTime() ?? 0;
                    setSeekTarget(saved);
                    setSelectedSource(s);
                  }}
                  title="Источник"
                  className="bg-black/60 border border-white/15 rounded-lg px-2 py-1 text-xs outline-none cursor-pointer"
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id} className="bg-zinc-900">
                      {s.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Episode switcher */}
              {episodes.length > 0 && (
                <select
                  value={safeEpIndex}
                  onChange={(e) => {
                    goToEpisodeIndex(Number(e.target.value));
                    e.currentTarget.blur();
                  }}
                  className="bg-black/60 border border-white/15 rounded-lg px-2 py-1 text-xs outline-none cursor-pointer"
                >
                  {episodes.map((e, i) => (
                    <option key={e.position} value={i} className="bg-zinc-900">
                      {e.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Quality */}
              {parsed && parsed.qualities.length > 1 && (
                <select
                  value={quality}
                  onChange={(e) => {
                    void changeQuality(e.target.value);
                    e.currentTarget.blur();
                  }}
                  className="bg-black/60 border border-white/15 rounded-lg px-2 py-1 text-xs outline-none cursor-pointer"
                >
                  {parsed.qualities.map((q) => (
                    <option key={q.quality} value={q.quality} className="bg-zinc-900">
                      {q.quality}p
                    </option>
                  ))}
                </select>
              )}

              {/* Speed */}
              <select
                value={rate}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  applyRate(next);
                  showOsd(`${next}x`);
                  e.currentTarget.blur();
                }}
                title="Скорость воспроизведения (< / >)"
                className="bg-black/55 backdrop-blur-md border border-white/10 rounded-lg px-2 py-1 text-xs outline-none cursor-pointer"
              >
                {SPEED_OPTIONS.map((r) => (
                  <option key={r} value={r} className="bg-zinc-900">
                    {r}x
                  </option>
                ))}
              </select>

              {/* Aspect Fit / Zoom / Fill cycle */}
              <button
                type="button"
                onClick={(e) => {
                  const order: Array<'contain' | 'cover' | 'fill'> = ['contain', 'cover', 'fill'];
                  const next = order[(order.indexOf(fitMode) + 1) % order.length];
                  setFitMode(next);
                  const labels = { contain: 'Вписать', cover: 'Заполнить', fill: 'Растянуть' };
                  showOsd(`Кадр: ${labels[next]}`);
                  e.currentTarget.blur();
                }}
                title="Режим кадра: Вписать / Заполнить / Растянуть"
                className="px-2 py-1 rounded-lg bg-black/55 backdrop-blur-md border border-white/10 hover:bg-white/20 text-[11px] font-medium cursor-pointer"
              >
                {fitMode === 'contain' ? 'Fit' : fitMode === 'cover' ? 'Zoom' : 'Fill'}
              </button>

              {/* Volume */}
              <button type="button" onClick={() => setMuted((m) => !m)} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
                {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setMuted(v === 0);
                  if (settings.saveVolume) void updateSettings({ lastVolume: v });
                }}
                onPointerUp={(e) => e.currentTarget.blur()}
                onMouseUp={(e) => e.currentTarget.blur()}
                className="w-20 accent-[var(--accent)] cursor-pointer"
              />

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                title="Полный экран (F)"
              >
                {fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
