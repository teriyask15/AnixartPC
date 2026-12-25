import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  Ghost,
  Lock,
  Maximize2,
  Pause,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  RotateCw,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { VideoEngine, type VideoEngineHandle } from '../player/VideoEngine';
import { AnixApi } from '../api/client';
import type { MiniPlayerPayload, MiniPlayerPreset, SnapCorner } from '../api/types';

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
  const [payload, setPayload] = useState<MiniPlayerPayload | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [streamType, setStreamType] = useState<'hls' | 'mp4' | 'iframe' | 'unknown'>('unknown');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);

  const [hovered, setHovered] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [lockAspect, setLockAspect] = useState(true);
  const [opacity, setOpacity] = useState(0.96);
  const [activePreset, setActivePreset] = useState<MiniPlayerPreset>('m');
  const [ghostMode, setGhostMode] = useState(false);
  const [skipOpSec, setSkipOpSec] = useState(85);
  const [accent, setAccent] = useState('#f43f5e');
  const [autoSyncWatched, setAutoSyncWatched] = useState(true);
  const [hasAccount, setHasAccount] = useState(false);
  const [epSynced, setEpSynced] = useState(false);
  const syncedHistoryRef = useRef<Set<string>>(new Set());
  const syncedWatchedRef = useRef<Set<string>>(new Set());

  const loadEpisode = useCallback(async (p: MiniPlayerPayload, startAt?: number) => {
    setLoading(true);
    setError('');
    setPayload(p);
    setVolume(p.volume ?? 0.8);
    setRate(Math.max(0.25, Math.min(5, p.playbackRate ?? 1)));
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
      const parsed = await window.anix.parseVideo(ep.url, p.sourceName);
      if (parsed.qualities.length > 0) {
        const q =
          parsed.qualities.find((x) => x.quality === p.preferredQuality) ||
          parsed.qualities.find((x) => x.quality === '720') ||
          parsed.qualities[0];
        const proxied = await window.anix.buildStreamUrl(q.src, parsed.headers);
        setStreamUrl(proxied);
        setStreamType(q.type === 'hls' ? 'hls' : 'mp4');
      } else if (parsed.iframeFallback) {
        setStreamUrl(parsed.iframeFallback);
        setStreamType('iframe');
      } else {
        setError('Не удалось получить видеопоток');
      }
      if (typeof startAt === 'number') {
        setCurrentTime(startAt);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки потока');
    } finally {
      setLoading(false);
    }
  }, []);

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
    return () => {
      unsubLoad();
      unsubGhost();
    };
  }, [loadEpisode]);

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

  // Save local progress every 5 seconds & auto-sync history (3s) + watched (85%) (do NOT depend on currentTime/duration!)
  useEffect(() => {
    if (!payload || !playing) return;
    const t = window.setInterval(flushProgress, 5000);
    return () => {
      clearInterval(t);
      flushProgress();
    };
  }, [payload, playing, flushProgress]);

  const handleReturnToMain = () => {
    if (!payload) return;
    void window.anix.miniplayer.returnToMain({
      ...payload,
      currentTime: engineRef.current?.getCurrentTime() ?? currentTime,
      duration: engineRef.current?.getDuration() ?? duration,
      isPlaying: !engineRef.current?.isPaused(),
      volume: muted ? 0 : volume,
      playbackRate: rate,
    });
  };

  const switchEpisode = (delta: number) => {
    if (!payload) return;
    const nextIdx = payload.episodeIndex + delta;
    if (nextIdx < 0 || nextIdx >= payload.episodes.length) return;
    void loadEpisode({ ...payload, episodeIndex: nextIdx, currentTime: 0 }, 0);
  };

  const currentEp = payload?.episodes[payload.episodeIndex];
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufPct = duration > 0 ? Math.min(100, (buffered / duration) * 100) : 0;

  return (
    <div
      style={{ '--accent': accent } as React.CSSProperties}
      className="relative w-screen h-screen bg-black overflow-hidden text-white"
      onMouseEnter={() => {
        setHovered(true);
        void window.anix.miniplayer.setHovered(true);
      }}
      onMouseLeave={() => {
        setHovered(false);
        void window.anix.miniplayer.setHovered(false);
      }}
      onWheel={(e) => {
        const next = Math.max(0, Math.min(1, volume + (e.deltaY < 0 ? 0.05 : -0.05)));
        setVolume(next);
        setMuted(next === 0);
      }}
    >
      {/* Video Surface */}
      {streamUrl && !error ? (
        <VideoEngine
          engineRef={engineRef}
          src={streamUrl}
          type={streamType}
          startTime={payload?.currentTime ?? 0}
          autoPlay={payload?.isPlaying ?? true}
          volume={muted ? 0 : volume}
          playbackRate={rate}
          onTimeUpdate={(t, d, b) => {
            setCurrentTime(t);
            setDuration(d);
            setBuffered(b);
          }}
          onPlayState={setPlaying}
          onEnded={() => {
            if (payload) void syncWatchedNow(payload);
            switchEpisode(1);
          }}
          onError={(msg) => setError(msg)}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-xs text-white/70 px-4 text-center">
          {loading ? 'Загрузка видео...' : error || 'Нет активного видео'}
        </div>
      )}

      {/* Ghost mode indicator badge */}
      {ghostMode && (
        <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 border border-white/20 text-[10px] font-semibold pointer-events-none">
          Ghost (Ctrl+Shift+G)
        </div>
      )}

      {/* Auto-hiding Control Overlay */}
      <div
        className={`absolute inset-0 z-10 flex flex-col justify-between transition-opacity duration-200 ${
          hovered && !ghostMode ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.82) 0%, transparent 28%, transparent 62%, rgba(0,0,0,0.88) 100%)',
        }}
      >
        {/* Top bar: Drag handle + Title + Size Presets + Window actions */}
        <div className="flex flex-col gap-1 p-2">
          <div className="flex items-center justify-between gap-2">
            <div className="app-drag flex-1 min-w-0 cursor-move">
              <div className="text-[11px] font-semibold truncate drop-shadow">
                {payload?.releaseTitle || 'Anixart Мини-плеер'}
              </div>
              <div className="text-[10px] text-white/70 truncate flex items-center gap-1.5">
                <span className="truncate">{currentEp ? `${currentEp.name} • ${payload?.typeName}` : ''}</span>
                {epSynced && <span className="text-emerald-400 font-semibold shrink-0">✓ Синхр.</span>}
              </div>
            </div>

            <div className="app-no-drag flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title={alwaysOnTop ? 'Поверх окон: ВКЛ' : 'Поверх окон: ВЫКЛ'}
                onClick={async () => {
                  const next = await window.anix.miniplayer.setAlwaysOnTop(!alwaysOnTop);
                  setAlwaysOnTop(next);
                }}
                className={`p-1 rounded hover:bg-white/20 cursor-pointer ${alwaysOnTop ? 'text-[var(--accent)]' : 'text-white/70'}`}
              >
                {alwaysOnTop ? <Pin size={13} /> : <PinOff size={13} />}
              </button>
              <button
                type="button"
                title={lockAspect ? 'Пропорции 16:9: ВКЛ' : 'Свободный размер'}
                onClick={async () => {
                  const next = await window.anix.miniplayer.setLockAspectRatio(!lockAspect);
                  setLockAspect(next);
                }}
                className={`p-1 rounded hover:bg-white/20 cursor-pointer ${lockAspect ? 'text-[var(--accent)]' : 'text-white/70'}`}
              >
                {lockAspect ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
              <button
                type="button"
                title="Сквозной режим Ghost (Ctrl+Shift+G)"
                onClick={() => void window.anix.miniplayer.setGhostMode(true)}
                className="p-1 rounded hover:bg-white/20 text-white/80 cursor-pointer"
              >
                <Ghost size={13} />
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
                onClick={() => void window.anix.miniplayer.close()}
                className="p-1 rounded hover:bg-rose-600 text-white/85 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          {/* Size Presets + Corner Snap + Opacity */}
          <div className="app-no-drag flex flex-wrap items-center gap-1.5 text-[10px]">
            <div className="flex items-center gap-0.5 bg-black/55 rounded-md p-0.5 border border-white/10">
              {PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  title={pr.hint}
                  onClick={async () => {
                    setActivePreset(pr.id);
                    await window.anix.miniplayer.applyPreset(pr.id);
                  }}
                  className={`px-1.5 py-0.5 rounded font-semibold cursor-pointer transition-colors ${
                    activePreset === pr.id ? 'bg-[var(--accent)] text-white' : 'text-white/75 hover:bg-white/15'
                  }`}
                >
                  {pr.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 bg-black/55 rounded-md p-0.5 border border-white/10">
              {CORNERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.title}
                  onClick={() => void window.anix.miniplayer.snapToCorner(c.id)}
                  className="px-1 py-0.5 rounded text-white/80 hover:bg-white/20 cursor-pointer"
                >
                  {c.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1 bg-black/55 rounded-md px-1.5 py-0.5 border border-white/10 ml-auto">
              <span className="text-white/60">Прозр.</span>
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
                className="w-12 h-1 accent-[var(--accent)] cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Center Play/Pause click area */}
        <div
          className="flex-1 flex items-center justify-center cursor-pointer"
          onClick={() => engineRef.current?.togglePlay()}
        />

        {/* Bottom controls */}
        <div className="app-no-drag p-2 space-y-1.5">
          {/* Seekbar */}
          <div
            className="relative h-1.5 bg-white/25 rounded-full cursor-pointer group/seek"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
              if (duration > 0) engineRef.current?.seek(ratio * duration);
            }}
          >
            <div className="absolute inset-y-0 left-0 bg-white/35 rounded-full" style={{ width: `${bufPct}%` }} />
            <div className="absolute inset-y-0 left-0 bg-[var(--accent)] rounded-full" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Предыдущая серия"
                onClick={() => switchEpisode(-1)}
                disabled={!payload || payload.episodeIndex <= 0}
                className="p-1 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                title="Воспроизвести / Пауза"
                onClick={() => engineRef.current?.togglePlay()}
                className="p-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                {playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
              </button>
              <button
                type="button"
                title="Следующая серия"
                onClick={() => switchEpisode(1)}
                disabled={!payload || payload.episodeIndex >= payload.episodes.length - 1}
                className="p-1 rounded hover:bg-white/20 disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                title="-10 сек"
                onClick={() => engineRef.current?.seek(currentTime - 10)}
                className="p-1 rounded hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw size={12} />
              </button>
              <button
                type="button"
                title="+10 сек"
                onClick={() => engineRef.current?.seek(currentTime + 10)}
                className="p-1 rounded hover:bg-white/20 cursor-pointer"
              >
                <RotateCw size={12} />
              </button>
              <button
                type="button"
                title={`Пропуск опенинга (+${skipOpSec}с)`}
                onClick={() => engineRef.current?.seek(currentTime + skipOpSec)}
                className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-[var(--accent)] text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer"
              >
                <FastForward size={10} /> OP
              </button>
              <span className="text-[10px] text-white/75 tabular-nums ml-1">
                {fmtTime(currentTime)} / {fmtTime(duration)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <select
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                title="Скорость воспроизведения"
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
                className="w-12 h-1 accent-[var(--accent)] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
