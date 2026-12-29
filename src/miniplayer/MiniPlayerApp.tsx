import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  Ghost,
  Loader2,
  Lock,
  Maximize2,
  Pause,
  Pin,
  PinOff,
  Play,
  SlidersHorizontal,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { VideoEngine, type VideoEngineHandle } from '../player/VideoEngine';
import { AnixApi } from '../api/client';
import type { MiniPlayerPayload, MiniPlayerPreset, MiniPlayerSyncState, ParsedVideoResult, SnapCorner } from '../api/types';

const PRESETS: Array<{ id: MiniPlayerPreset; label: string; hint: string }> = [
  { id: 'xs', label: 'XS', hint: '320×180' },
  { id: 's', label: 'S', hint: '426×240' },
  { id: 'm', label: 'M', hint: '560×315' },
  { id: 'l', label: 'L', hint: '720×405' },
  { id: 'xl', label: 'XL', hint: '960×540' },
];

const CORNERS: Array<{ id: SnapCorner; label: string; title: string }> = [
  { id: 'top-left', label: '↖', title: 'Верхний левый угол' },
  { id: 'top-right', label: '↗', title: 'Верхний правый угол' },
  { id: 'bottom-left', label: '↙', title: 'Нижний левый угол' },
  { id: 'bottom-right', label: '↘', title: 'Нижний правый угол' },
];

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5, 5];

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

export const MiniPlayerApp: React.FC = () => {
  const engineRef = useRef<VideoEngineHandle | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const isSeekingRef = useRef(false);
  const selectOpenRef = useRef(false);
  const savedRateRef = useRef(1);
  const settingsOpenRef = useRef(false);
  const remoteHandlerRef = useRef<(action: string) => void>(() => {});

  const [payload, setPayload] = useState<MiniPlayerPayload | null>(null);
  const [parsed, setParsed] = useState<ParsedVideoResult | null>(null);
  const [quality, setQuality] = useState('720');
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [streamType, setStreamType] = useState<'hls' | 'mp4' | 'iframe' | 'unknown'>('unknown');
  const [seekTarget, setSeekTarget] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [lockAspect, setLockAspect] = useState(true);
  const [opacity, setOpacity] = useState(1);
  const [activePreset, setActivePreset] = useState<MiniPlayerPreset>('m');
  const [ghostMode, setGhostMode] = useState(false);
  const [skipOpSec, setSkipOpSec] = useState(85);
  const [skipOpLabel, setSkipOpLabel] = useState('Пропустить опенинг');
  const [accent, setAccent] = useState('#f43f5e');
  const [autoSyncWatched, setAutoSyncWatched] = useState(true);
  const [hasAccount, setHasAccount] = useState(false);
  const [epSynced, setEpSynced] = useState(false);
  const syncedHistoryRef = useRef<Set<string>>(new Set());
  const syncedWatchedRef = useRef<Set<string>>(new Set());

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!settingsOpen && !isSeekingRef.current && !selectOpenRef.current) {
        setControlsVisible(false);
      }
    }, 2600);
  }, [settingsOpen]);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  const loadEpisode = useCallback(async (p: MiniPlayerPayload, startAt = 0) => {
    setLoading(true);
    setError('');
    setStreamUrl(null);
    setParsed(null);
    setPayload(p);
    setVolume(p.volume ?? 0.8);
    setRate(Math.max(0.25, Math.min(5, p.playbackRate || savedRateRef.current || 1)));
    setSeekTarget(startAt);
    setCurrentTime(startAt);
    setDuration(p.duration ?? 0);
    setBuffered(0);

    const epForKey = p.episodes[p.episodeIndex];
    const key = epForKey ? `${p.releaseId}:${p.sourceId}:${epForKey.position}` : '';
    setEpSynced(Boolean(key && syncedWatchedRef.current.has(key)));

    try {
      if (p.localDownloadId) {
        const localUrl = await window.anix.buildLocalUrl(p.localDownloadId);
        setStreamUrl(localUrl);
        setStreamType('mp4');
        setLoading(false);
        return;
      }
      const ep = p.episodes[p.episodeIndex];
      if (!ep) {
        setError('Серия не найдена');
        setLoading(false);
        return;
      }
      const res = await window.anix.parseVideo(ep.url, p.sourceName);
      setParsed(res);
      if (res.qualities.length > 0) {
        const q =
          res.qualities.find((x) => x.quality === p.preferredQuality) ||
          res.qualities.find((x) => x.quality === '720') ||
          res.qualities[0];
        setQuality(q.quality);
        const proxied = await window.anix.buildStreamUrl(q.src, res.headers);
        setStreamUrl(proxied);
        setStreamType(q.type === 'hls' ? 'hls' : 'mp4');
      } else if (res.iframeFallback) {
        setStreamUrl(res.iframeFallback);
        setStreamType('iframe');
      } else {
        setError('Не удалось получить видеопоток');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки потока');
    } finally {
      setLoading(false);
    }
  }, []);

  const changeQuality = async (qStr: string) => {
    if (!parsed) return;
    const item = parsed.qualities.find((x) => x.quality === qStr);
    if (!item) return;
    const saved = engineRef.current?.getCurrentTime() ?? currentTime;
    setQuality(qStr);
    setSeekTarget(saved);
    const proxied = await window.anix.buildStreamUrl(item.src, parsed.headers);
    setStreamUrl(proxied);
    setStreamType(item.type === 'hls' ? 'hls' : 'mp4');
  };

  // Init settings + account + payload
  useEffect(() => {
    (async () => {
      const [s, acc] = await Promise.all([
        window.anix.storage.getSettings(),
        window.anix.storage.getAccounts(),
      ]);
      setAlwaysOnTop(s.miniPlayer.alwaysOnTop);
      setLockAspect(s.miniPlayer.lockAspectRatio);
      setOpacity(s.miniPlayer.opacity);
      setActivePreset(s.miniPlayer.defaultPreset);
      setSkipOpSec(s.skipOpSeconds || 85);
      setSkipOpLabel(s.skipOpButtonLabel?.trim() || 'Пропустить опенинг');
      savedRateRef.current = Math.max(0.25, Math.min(5, s.playbackRate || 1));
      setAutoSyncWatched(Boolean(s.autoSyncWatched));
      setHasAccount(Boolean(acc.activeAccountId));
      setAccent(s.accentColor || '#f43f5e');
      document.documentElement.style.setProperty('--accent', s.accentColor || '#f43f5e');

      const pending = await window.anix.miniplayer.getPendingPayload();
      if (pending) await loadEpisode(pending, pending.currentTime);
    })();

    const unsubLoad = window.anix.miniplayer.onLoad((p) => {
      void loadEpisode(p, p.currentTime);
    });
    const unsubGhost = window.anix.miniplayer.onGhost((g) => setGhostMode(g));
    const unsubSettings = window.anix.storage.onSettingsUpdate((s) => {
      const nextRate = Math.max(0.25, Math.min(5, s.playbackRate || 1));
      savedRateRef.current = nextRate;
      setRate(nextRate);
      setSkipOpSec(s.skipOpSeconds || 85);
      setSkipOpLabel(s.skipOpButtonLabel?.trim() || 'Пропустить опенинг');
      setAutoSyncWatched(Boolean(s.autoSyncWatched));
      setAccent(s.accentColor || '#f43f5e');
      document.documentElement.style.setProperty('--accent', s.accentColor || '#f43f5e');
    });
    const unsubRemote = window.anix.player.onRemoteAction((action) => {
      remoteHandlerRef.current(action);
    });
    const onBlur = () => {
      if (!settingsOpenRef.current) {
        setControlsVisible(false);
      }
    };
    window.addEventListener('blur', onBlur);
    return () => {
      unsubLoad();
      unsubGhost();
      unsubSettings();
      unsubRemote();
      window.removeEventListener('blur', onBlur);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [loadEpisode]);

  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);

  // Keep controls visible whenever paused or settings popover open
  useEffect(() => {
    if (!playing || settingsOpen || loading || error) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    } else {
      scheduleHide();
    }
  }, [playing, settingsOpen, loading, error, scheduleHide]);

  const syncHistoryNow = useCallback(
    async (p: MiniPlayerPayload) => {
      if (!autoSyncWatched || !hasAccount || p.localDownloadId) return;
      const ep = p.episodes[p.episodeIndex];
      if (!ep) return;
      const key = `${p.releaseId}:${p.sourceId}:${ep.position}`;
      if (syncedHistoryRef.current.has(key)) return;
      syncedHistoryRef.current.add(key);
      try {
        await AnixApi.bookmarks.addHistory(p.releaseId, p.sourceId, ep.position);
      } catch {
        syncedHistoryRef.current.delete(key);
      }
    },
    [autoSyncWatched, hasAccount],
  );

  const syncWatchedNow = useCallback(
    async (p: MiniPlayerPayload) => {
      if (!autoSyncWatched || !hasAccount || p.localDownloadId) return;
      const ep = p.episodes[p.episodeIndex];
      if (!ep) return;
      const key = `${p.releaseId}:${p.sourceId}:${ep.position}`;
      if (syncedWatchedRef.current.has(key)) return;
      syncedWatchedRef.current.add(key);
      try {
        await Promise.all([
          AnixApi.episode.watch(p.releaseId, p.sourceId, ep.position),
          AnixApi.bookmarks.addHistory(p.releaseId, p.sourceId, ep.position),
        ]);
        syncedHistoryRef.current.add(key);
        setEpSynced(true);
      } catch {
        syncedWatchedRef.current.delete(key);
      }
    },
    [autoSyncWatched, hasAccount],
  );

  const flushProgress = useCallback(() => {
    if (!payload) return;
    const ep = payload.episodes[payload.episodeIndex];
    if (!ep) return;
    const cur = engineRef.current?.getCurrentTime() ?? 0;
    const dur = engineRef.current?.getDuration() ?? 0;
    if (dur <= 0) return;
    void window.anix.storage.saveProgress({
      releaseId: payload.releaseId,
      releaseTitle: payload.releaseTitle,
      releaseImage: payload.releaseImage || '',
      typeId: payload.typeId,
      typeName: payload.typeName,
      sourceId: payload.sourceId,
      sourceName: payload.sourceName,
      position: ep.position,
      episodeName: ep.name,
      episodeUrl: ep.url,
      currentTime: cur,
      duration: dur,
      updatedAt: Date.now(),
    });
    if (cur >= 3) void syncHistoryNow(payload);
    if (cur / dur >= 0.85) void syncWatchedNow(payload);
  }, [payload, syncHistoryNow, syncWatchedNow]);

  const buildSyncState = useCallback((): MiniPlayerSyncState | null => {
    if (!payload) return null;
    const ep = payload.episodes[payload.episodeIndex];
    return {
      releaseId: payload.releaseId,
      typeId: payload.typeId,
      sourceId: payload.sourceId,
      episodeIndex: payload.episodeIndex,
      episodePosition: ep?.position ?? 0,
      currentTime: engineRef.current?.getCurrentTime() ?? currentTime,
      duration: engineRef.current?.getDuration() ?? duration,
      playbackRate: rate,
    };
  }, [payload, currentTime, duration, rate]);

  const applyRate = useCallback((next: number) => {
    const clamped = Math.max(0.25, Math.min(5, next));
    savedRateRef.current = clamped;
    setRate(clamped);
    void window.anix.storage.updateSettings({ playbackRate: clamped });
  }, []);

  useEffect(() => {
    if (!payload || !playing) return;
    const t = window.setInterval(flushProgress, 5000);
    const syncTimer = window.setInterval(() => {
      const st = buildSyncState();
      if (st) void window.anix.miniplayer.syncState(st);
    }, 2000);
    return () => {
      clearInterval(t);
      clearInterval(syncTimer);
      flushProgress();
      const st = buildSyncState();
      if (st) void window.anix.miniplayer.syncState(st);
    };
  }, [payload, playing, flushProgress, buildSyncState]);

  useEffect(() => {
    const onUnload = () => {
      flushProgress();
      const st = buildSyncState();
      if (st) void window.anix.miniplayer.syncState(st);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [flushProgress, buildSyncState]);

  const handleClose = async () => {
    flushProgress();
    const st = buildSyncState();
    await window.anix.miniplayer.close(st ?? undefined);
  };

  const handleReturnToMain = () => {
    if (!payload) return;
    flushProgress();
    void window.anix.miniplayer.returnToMain({
      ...payload,
      currentTime: engineRef.current?.getCurrentTime() ?? currentTime,
      duration: engineRef.current?.getDuration() ?? duration,
      isPlaying: !engineRef.current?.isPaused(),
      volume: muted ? 0 : volume,
      playbackRate: rate,
    });
  };

  const switchEpisode = useCallback(
    (delta: number) => {
      if (!payload) return;
      const nextIdx = payload.episodeIndex + delta;
      if (nextIdx < 0 || nextIdx >= payload.episodes.length) return;
      const nextEp = payload.episodes[nextIdx];
      void window.anix.miniplayer.syncState({
        releaseId: payload.releaseId,
        typeId: payload.typeId,
        sourceId: payload.sourceId,
        episodeIndex: nextIdx,
        episodePosition: nextEp?.position ?? 0,
        currentTime: 0,
        duration: 0,
        playbackRate: rate,
      });
      void loadEpisode({ ...payload, episodeIndex: nextIdx, currentTime: 0, playbackRate: rate }, 0);
    },
    [payload, loadEpisode, rate],
  );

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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          engineRef.current?.togglePlay();
          wakeControls();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? 0) - 5);
          wakeControls();
          break;
        case 'ArrowRight':
          e.preventDefault();
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? 0) + 5);
          wakeControls();
          break;
        case 'KeyS': {
          e.preventDefault();
          const cur = engineRef.current?.getCurrentTime() ?? 0;
          if (parsed?.opening && cur >= parsed.opening.start && cur < parsed.opening.stop) {
            engineRef.current?.seek(parsed.opening.stop);
          } else {
            engineRef.current?.seek(cur + skipOpSec);
          }
          wakeControls();
          break;
        }
        case 'KeyM':
          e.preventDefault();
          setMuted((m) => !m);
          wakeControls();
          break;
        case 'KeyN':
          e.preventDefault();
          switchEpisode(1);
          break;
        case 'KeyB':
          e.preventDefault();
          switchEpisode(-1);
          break;
        case 'Comma': {
          const idx = SPEED_OPTIONS.indexOf(rate);
          applyRate(idx > 0 ? SPEED_OPTIONS[idx - 1] : SPEED_OPTIONS[0]);
          wakeControls();
          break;
        }
        case 'Period': {
          const idx = SPEED_OPTIONS.indexOf(rate);
          applyRate(idx >= 0 && idx < SPEED_OPTIONS.length - 1 ? SPEED_OPTIONS[idx + 1] : SPEED_OPTIONS[SPEED_OPTIONS.length - 1]);
          wakeControls();
          break;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [applyRate, parsed, rate, skipOpSec, switchEpisode, wakeControls]);

  useEffect(() => {
    remoteHandlerRef.current = (action: string) => {
      switch (action) {
        case 'playPause':
          engineRef.current?.togglePlay();
          wakeControls();
          break;
        case 'nextEpisode':
          switchEpisode(1);
          wakeControls();
          break;
        case 'prevEpisode':
          switchEpisode(-1);
          wakeControls();
          break;
        case 'skipOpening': {
          const cur = engineRef.current?.getCurrentTime() ?? currentTime;
          if (parsed?.opening && cur >= parsed.opening.start && cur < parsed.opening.stop) {
            engineRef.current?.seek(parsed.opening.stop);
          } else {
            engineRef.current?.seek(cur + skipOpSec);
          }
          wakeControls();
          break;
        }
        case 'seekBack':
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? currentTime) - 5);
          wakeControls();
          break;
        case 'seekForward':
          engineRef.current?.seek((engineRef.current?.getCurrentTime() ?? currentTime) + 5);
          wakeControls();
          break;
      }
    };
  }, [currentTime, parsed, skipOpSec, switchEpisode, wakeControls]);

  // Smooth pointer drag-scrubbing on seekbar
  const seekAtClientX = (clientX: number) => {
    const bar = seekBarRef.current;
    if (!bar || duration <= 0) return;
    const r = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const target = ratio * duration;
    setCurrentTime(target);
    engineRef.current?.seek(target);
  };

  const currentEp = payload?.episodes[payload.episodeIndex];
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;
  const showOverlay = (controlsVisible || !playing || settingsOpen || loading || Boolean(error)) && !ghostMode;

  return (
    <div
      style={{ '--accent': accent } as React.CSSProperties}
      className="relative w-screen h-screen bg-black overflow-hidden text-white"
      onMouseMove={wakeControls}
      onMouseEnter={() => {
        if (opacity < 1) void window.anix.miniplayer.setHovered(true);
        wakeControls();
      }}
      onMouseLeave={() => {
        if (opacity < 1) void window.anix.miniplayer.setHovered(false);
        if (playing && !settingsOpen && !isSeekingRef.current && !selectOpenRef.current) {
          scheduleHide();
        }
      }}
      onWheel={(e) => {
        const next = Math.max(0, Math.min(1, volume + (e.deltaY < 0 ? 0.05 : -0.05)));
        setVolume(next);
        setMuted(next === 0);
        wakeControls();
      }}
    >
      {/* Video Surface */}
      {streamUrl && !error ? (
        <VideoEngine
          engineRef={engineRef}
          src={streamUrl}
          type={streamType}
          startTime={seekTarget}
          autoPlay={payload?.isPlaying ?? true}
          volume={muted ? 0 : volume}
          playbackRate={rate}
          onTimeUpdate={(t, d, b) => {
            if (!isSeekingRef.current) setCurrentTime(t);
            setDuration(d);
            setBuffered(b);
          }}
          onPlayState={(isNowPlaying) => {
            setPlaying(isNowPlaying);
            if (!isNowPlaying) {
              flushProgress();
              const st = buildSyncState();
              if (st) void window.anix.miniplayer.syncState(st);
            }
          }}
          onEnded={() => {
            if (payload) void syncWatchedNow(payload);
            switchEpisode(1);
          }}
          onError={(msg) => setError(msg)}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs text-white/75 px-4 text-center">
          {loading ? (
            <>
              <Loader2 size={22} className="animate-spin text-[var(--accent)]" />
              <span>Загрузка видео...</span>
            </>
          ) : (
            <span>{error || 'Нет активного видео'}</span>
          )}
        </div>
      )}

      {/* Ghost mode indicator badge */}
      {ghostMode && (
        <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-white/20 text-[10px] font-semibold pointer-events-none z-20">
          Ghost • Ctrl+Shift+G
        </div>
      )}

      {/* Controls Overlay */}
      <div
        className={`absolute inset-0 z-10 flex flex-col justify-between transition-opacity duration-200 ${
          showOverlay ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.82) 0%, transparent 24%, transparent 66%, rgba(0,0,0,0.9) 100%)',
        }}
      >
        {/* Top Bar — single compact 34px row */}
        <div className="flex items-center justify-between gap-1.5 px-2 h-[34px] shrink-0">
          <div className="app-drag flex-1 min-w-0 h-full flex items-center gap-1.5 cursor-move">
            <span className="text-[11px] font-semibold truncate drop-shadow">
              {payload?.releaseTitle || 'Anixart Мини-плеер'}
            </span>
            {currentEp && (
              <span className="text-[10px] text-white/65 truncate hidden min-[380px]:inline shrink-0">
                • {currentEp.name}
              </span>
            )}
            {epSynced && (
              <span className="text-[9px] text-emerald-400 font-bold shrink-0">✓</span>
            )}
          </div>

          <div className="app-no-drag flex items-center gap-0.5 shrink-0">
            {/* Inline quick size presets when wide enough */}
            <div className="hidden min-[490px]:flex items-center gap-0.5 bg-black/50 rounded-md p-0.5 border border-white/10 mr-1">
              {PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  title={pr.hint}
                  onClick={async () => {
                    setActivePreset(pr.id);
                    await window.anix.miniplayer.applyPreset(pr.id);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                    activePreset === pr.id ? 'bg-[var(--accent)] text-white' : 'text-white/75 hover:bg-white/15'
                  }`}
                >
                  {pr.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              title="Размер, угол, прозрачность и режим окна"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`p-1 rounded hover:bg-white/20 cursor-pointer ${settingsOpen ? 'bg-white/20 text-[var(--accent)]' : 'text-white/85'}`}
            >
              <SlidersHorizontal size={13} />
            </button>
            <button
              type="button"
              title="Вернуть в основное окно"
              onClick={handleReturnToMain}
              className="p-1 rounded hover:bg-white/20 text-white/85 cursor-pointer"
            >
              <Maximize2 size={13} />
            </button>
            <button
              type="button"
              title="Закрыть мини-плеер"
              onClick={() => void handleClose()}
              className="p-1 rounded hover:bg-rose-600 text-white/85 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Center Play/Pause click area + Settings Popover */}
        <div
          className="flex-1 relative flex items-center justify-center cursor-pointer"
          onClick={() => {
            if (settingsOpen) {
              setSettingsOpen(false);
              return;
            }
            engineRef.current?.togglePlay();
          }}
        >
          {!playing && !loading && !error && !settingsOpen && (
            <div className="w-10 h-10 rounded-full bg-black/60 border border-white/20 flex items-center justify-center pointer-events-none">
              <Play size={18} fill="currentColor" className="ml-0.5" />
            </div>
          )}

          {settingsOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="app-no-drag popover-pop bg-zinc-950/85 backdrop-blur-xl border border-white/15 rounded-2xl p-2.5 shadow-2xl space-y-2 w-[260px] max-w-[92vw] text-[10px] cursor-default"
            >
              {/* Size presets */}
              <div className="flex items-center justify-between gap-1">
                <span className="text-white/60">Размер</span>
                <div className="flex items-center gap-0.5">
                  {PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      title={pr.hint}
                      onClick={async () => {
                        setActivePreset(pr.id);
                        await window.anix.miniplayer.applyPreset(pr.id);
                      }}
                      className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                        activePreset === pr.id ? 'bg-[var(--accent)] text-white' : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      {pr.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Corner snap */}
              <div className="flex items-center justify-between gap-1">
                <span className="text-white/60">Угол</span>
                <div className="flex items-center gap-0.5">
                  {CORNERS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      title={c.title}
                      onClick={() => void window.anix.miniplayer.snapToCorner(c.id)}
                      className="px-2 py-0.5 rounded bg-white/10 text-white/85 hover:bg-white/20 cursor-pointer"
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Opacity */}
              <label className="flex items-center justify-between gap-2">
                <span className="text-white/60">Прозрачн. {Math.round(opacity * 100)}%</span>
                <input
                  type="range"
                  min={0.35}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={async (e) => {
                    const v = Number(e.target.value);
                    setOpacity(v);
                    await window.anix.miniplayer.setOpacity(v);
                  }}
                  className="w-28 h-1 accent-[var(--accent)] cursor-pointer"
                />
              </label>

              {/* Toggles */}
              <div className="flex items-center gap-1 pt-0.5">
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.anix.miniplayer.setAlwaysOnTop(!alwaysOnTop);
                    setAlwaysOnTop(next);
                  }}
                  className={`flex-1 py-1 rounded flex items-center justify-center gap-1 cursor-pointer ${
                    alwaysOnTop ? 'bg-[var(--accent)]/25 text-[var(--accent)] border border-[var(--accent)]/50' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {alwaysOnTop ? <Pin size={11} /> : <PinOff size={11} />} Поверх
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.anix.miniplayer.setLockAspectRatio(!lockAspect);
                    setLockAspect(next);
                  }}
                  className={`flex-1 py-1 rounded flex items-center justify-center gap-1 cursor-pointer ${
                    lockAspect ? 'bg-[var(--accent)]/25 text-[var(--accent)] border border-[var(--accent)]/50' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {lockAspect ? <Lock size={11} /> : <Unlock size={11} />} 16:9
                </button>
                <button
                  type="button"
                  title="Сквозные клики (выход: Ctrl+Shift+G)"
                  onClick={() => {
                    setSettingsOpen(false);
                    void window.anix.miniplayer.setGhostMode(true);
                  }}
                  className="flex-1 py-1 rounded bg-white/10 hover:bg-white/20 text-white/85 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Ghost size={11} /> Ghost
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        <div className="app-no-drag px-2 pb-2 pt-1 space-y-1 shrink-0">
          {/* Draggable Seekbar */}
          <div
            ref={seekBarRef}
            className="relative h-2 flex items-center cursor-pointer group/seek"
            onPointerDown={(e) => {
              isSeekingRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              seekAtClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (isSeekingRef.current) seekAtClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              isSeekingRef.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {}
            }}
          >
            <div className="w-full h-1 bg-white/25 rounded-full relative overflow-hidden group-hover/seek:h-1.5 transition-[height]">
              <div className="absolute inset-y-0 left-0 bg-white/35 rounded-full" style={{ width: `${bufPct}%` }} />
              <div className="absolute inset-y-0 left-0 bg-[var(--accent)] rounded-full" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          <div className="flex items-center justify-between gap-1 text-[10px]">
            <div className="flex items-center gap-0.5 min-w-0">
              <button
                type="button"
                title="Предыдущая серия (B)"
                onClick={() => switchEpisode(-1)}
                disabled={!payload || payload.episodeIndex <= 0}
                className="p-1 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer shrink-0"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                title="Пауза / Воспроизведение (Space)"
                onClick={() => engineRef.current?.togglePlay()}
                className="p-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
              >
                {playing ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
              </button>
              <button
                type="button"
                title="Следующая серия (N)"
                onClick={() => switchEpisode(1)}
                disabled={!payload || payload.episodeIndex >= payload.episodes.length - 1}
                className="p-1 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer shrink-0"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                title={`Пропуск опенинга (+${skipOpSec}с, клавиша S)`}
                onClick={(e) => {
                  const cur = engineRef.current?.getCurrentTime() ?? currentTime;
                  if (parsed?.opening && cur >= parsed.opening.start && cur < parsed.opening.stop) {
                    engineRef.current?.seek(parsed.opening.stop);
                  } else {
                    engineRef.current?.seek(cur + skipOpSec);
                  }
                  e.currentTarget.blur();
                }}
                className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-[var(--accent)] text-[9px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0 max-w-[146px]"
              >
                <FastForward size={9} className="shrink-0" />
                <span className="min-[480px]:hidden">OP</span>
                <span className="hidden min-[480px]:inline truncate max-w-[130px]">{skipOpLabel}</span>
              </button>
              <span className="text-[10px] text-white/75 tabular-nums ml-1 truncate">
                {fmtTime(currentTime)} / {fmtTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {parsed && parsed.qualities.length > 1 && (
                <select
                  value={quality}
                  onFocus={() => { selectOpenRef.current = true; }}
                  onBlur={() => { selectOpenRef.current = false; }}
                  onChange={(e) => {
                    selectOpenRef.current = false;
                    void changeQuality(e.target.value);
                    e.currentTarget.blur();
                  }}
                  title="Качество"
                  className="hidden min-[430px]:inline bg-black/60 border border-white/15 rounded px-1 py-0.5 text-[10px] outline-none cursor-pointer"
                >
                  {parsed.qualities.map((q) => (
                    <option key={q.quality} value={q.quality} className="bg-zinc-900">
                      {q.quality}p
                    </option>
                  ))}
                </select>
              )}

              <select
                value={rate}
                onFocus={() => { selectOpenRef.current = true; }}
                onBlur={() => { selectOpenRef.current = false; }}
                onChange={(e) => {
                  selectOpenRef.current = false;
                  applyRate(Number(e.target.value));
                  e.currentTarget.blur();
                }}
                title="Скорость (< / >)"
                className="bg-black/60 border border-white/15 rounded px-1 py-0.5 text-[10px] outline-none cursor-pointer"
              >
                {SPEED_OPTIONS.map((r) => (
                  <option key={r} value={r} className="bg-zinc-900">
                    {r}x
                  </option>
                ))}
              </select>

              <button
                type="button"
                title="Звук (M)"
                onClick={() => setMuted((m) => !m)}
                className="p-1 rounded hover:bg-white/20 cursor-pointer"
              >
                {muted || volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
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
                }}
                onPointerUp={(e) => e.currentTarget.blur()}
                className="hidden min-[400px]:block w-12 h-1 accent-[var(--accent)] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
