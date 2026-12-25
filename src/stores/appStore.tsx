import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AnixApi } from '../api/client';
import {
  pickInitialDubType,
  pickInitialSource,
  resolveResumeTarget,
} from '../utils/resumeEpisode';
import type {
  AppSettings,
  DownloadEntry,
  MiniPlayerPayload,
  MiniPlayerPreset,
  Profile,
  Release,
  SavedAccount,
  UpdateState,
  WatchProgressEntry,
} from '../api/types';

export type PageRoute =
  | { page: 'home' }
  | { page: 'discover' }
  | { page: 'schedule' }
  | { page: 'catalog'; genre?: string }
  | { page: 'search'; query?: string }
  | { page: 'release'; releaseId: number }
  | { page: 'player'; release: Release; typeId?: number; sourceId?: number; episodeIndex?: number; episodePosition?: number; startTime?: number; playbackRate?: number; sessionId?: number; localDownloadId?: string; localTitle?: string }
  | { page: 'bookmarks'; status?: number }
  | { page: 'history' }
  | { page: 'collections' }
  | { page: 'collection'; collectionId: number }
  | { page: 'feed' }
  | { page: 'channels' }
  | { page: 'article'; articleId: number }
  | { page: 'profile'; profileId?: number }
  | { page: 'notifications' }
  | { page: 'downloads' }
  | { page: 'settings'; section?: string };

export interface ToastItem {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}

const FALLBACK_SETTINGS: AppSettings = {
  theme: 'dark',
  accentColor: '#f43f5e',
  startTab: 'home',
  compactCards: false,
  defaultQuality: '1080',
  autoNextEpisode: true,
  autoSyncWatched: true,
  skipOpSeconds: 85,
  skipOpButtonLabel: 'Пропустить опенинг',
  rememberDub: true,
  anime4kPreset: 'off',
  ambientGlow: true,
  videoBrightness: 1,
  videoContrast: 1,
  videoSaturation: 1,
  saveVolume: true,
  lastVolume: 0.8,
  playbackRate: 1,
  externalPlayer: 'auto',
  externalPlayerPath: '',
  discordRpcEnabled: false,
  minimizeToTray: false,
  desktopNotifications: true,
  hardwareAcceleration: true,
  autoUpdate: true,
  updateRepo: 'teriyask15/AnixartPC',
  apiMirrorUrl: 'https://api-s.anixsekai.com',
  globalHotkeys: {
    enabled: true,
    playPause: 'CommandOrControl+Alt+Space',
    nextEpisode: 'CommandOrControl+Alt+Right',
    prevEpisode: 'CommandOrControl+Alt+Left',
    skipOpening: 'CommandOrControl+Alt+S',
    seekBack: '',
    seekForward: '',
    toggleGhost: 'CommandOrControl+Shift+G',
  },
  miniPlayer: {
    defaultPreset: 'm',
    customWidth: 560,
    customHeight: 315,
    opacity: 1,
    fullOpacityOnHover: true,
    alwaysOnTop: true,
    lockAspectRatio: true,
    snapCorner: 'bottom-right',
    lastX: null,
    lastY: null,
    lastWidth: null,
    lastHeight: null,
    skipTaskbar: false,
    autoOpenOnMinimize: false,
    ghostHotkey: 'CommandOrControl+Shift+G',
  },
};

interface AppContextValue {
  ready: boolean;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  accounts: SavedAccount[];
  activeAccount: SavedAccount | null;
  profile: Profile | null;
  authOpen: boolean;
  setAuthOpen: (open: boolean) => void;
  loginWithAccount: (account: SavedAccount, profile?: Profile) => Promise<void>;
  switchAccount: (id: number | null) => Promise<void>;
  removeAccount: (id: number) => Promise<void>;
  refreshProfile: (overrideId?: number) => Promise<void>;

  route: PageRoute;
  canGoBack: boolean;
  canGoForward: boolean;
  navigate: (next: PageRoute) => void;
  goBack: () => void;
  goForward: () => void;

  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;

  progressList: WatchProgressEntry[];
  refreshProgress: () => Promise<void>;
  saveProgress: (entry: WatchProgressEntry) => Promise<void>;
  deleteProgress: (releaseId: number) => Promise<void>;

  downloads: DownloadEntry[];
  enqueueDownload: (input: Parameters<Window['anix']['downloads']['enqueue']>[0]) => Promise<void>;

  unreadCount: number;
  refreshUnread: () => Promise<void>;

  miniStatus: { open: boolean; ghost: boolean };
  updateState: UpdateState | null;
  openInMiniPlayer: (payload: MiniPlayerPayload, preset?: MiniPlayerPreset) => Promise<void>;
  openReleaseInMiniPlayer: (releaseId: number, preset?: MiniPlayerPreset) => Promise<void>;

  toasts: ToastItem[];
  toast: (message: string, kind?: ToastItem['kind']) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(FALLBACK_SETTINGS);
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<number | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [history, setHistory] = useState<PageRoute[]>([{ page: 'home' }]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [progressList, setProgressList] = useState<WatchProgressEntry[]>([]);
  const [downloads, setDownloads] = useState<DownloadEntry[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [miniStatus, setMiniStatus] = useState({ open: false, ghost: false });
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(1);

  const toast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = toastId.current++;
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const route = history[historyIdx] ?? { page: 'home' };

  const navigate = useCallback((next: PageRoute) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      return [...sliced, next];
    });
    setHistoryIdx((idx) => idx + 1);
  }, [historyIdx]);

  const goBack = useCallback(() => {
    setHistoryIdx((idx) => Math.max(0, idx - 1));
  }, []);

  const goForward = useCallback(() => {
    setHistoryIdx((idx) => Math.min(history.length - 1, idx + 1));
  }, [history.length]);

  const refreshProfile = useCallback(async (overrideId?: number) => {
    const targetId = overrideId ?? activeAccountId;
    if (!targetId) {
      setProfile(null);
      return;
    }
    try {
      const res = await AnixApi.social.profile(targetId);
      if (res?.profile) setProfile({ ...res.profile, is_me: Boolean(res.is_my_profile) });
      else setProfile(null);
    } catch {
      setProfile(null);
    }
  }, [activeAccountId]);

  const refreshUnread = useCallback(async () => {
    try {
      const res = await AnixApi.social.notificationCount();
      if (typeof res?.count === 'number') setUnreadCount(res.count);
    } catch {}
  }, []);

  const refreshProgress = useCallback(async () => {
    const list = await window.anix.storage.getProgress();
    setProgressList(list);
  }, []);

  const saveProgress = useCallback(async (entry: WatchProgressEntry) => {
    await window.anix.storage.saveProgress(entry);
    setProgressList((prev) => [entry, ...prev.filter((p) => p.releaseId !== entry.releaseId)].slice(0, 60));
  }, []);

  const deleteProgress = useCallback(async (releaseId: number) => {
    await window.anix.storage.deleteProgress(releaseId);
    setProgressList((prev) => prev.filter((p) => p.releaseId !== releaseId));
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await window.anix.storage.updateSettings(patch);
    setSettings(next);
  }, []);

  const loginWithAccount = useCallback(async (account: SavedAccount, prof?: Profile) => {
    const res = await window.anix.storage.upsertAccount(account);
    setAccounts(res.accounts);
    setActiveAccountId(res.activeAccountId);
    if (prof) setProfile(prof);
    else await refreshProfile(account.id);
    await refreshUnread();
    setAuthOpen(false);
    toast(`Вход выполнен: ${account.login}`, 'success');
  }, [refreshProfile, refreshUnread, toast]);

  const switchAccount = useCallback(async (id: number | null) => {
    const res = await window.anix.storage.switchAccount(id);
    setAccounts(res.accounts);
    setActiveAccountId(res.activeAccountId);
    if (id === null) {
      setProfile(null);
      setUnreadCount(0);
      toast('Переключено в гостевой режим', 'info');
    } else {
      await refreshProfile(res.activeAccountId ?? undefined);
      await refreshUnread();
      const acc = res.accounts.find((a) => a.id === id);
      if (acc) toast(`Аккаунт: ${acc.login}`, 'success');
    }
  }, [refreshProfile, refreshUnread, toast]);

  const removeAccount = useCallback(async (id: number) => {
    const res = await window.anix.storage.removeAccount(id);
    setAccounts(res.accounts);
    setActiveAccountId(res.activeAccountId);
    if (res.activeAccountId) await refreshProfile(res.activeAccountId);
    else setProfile(null);
  }, [refreshProfile]);

  const enqueueDownload = useCallback(async (input: Parameters<Window['anix']['downloads']['enqueue']>[0]) => {
    await window.anix.downloads.enqueue(input);
    toast(`Добавлено в загрузки: ${input.releaseTitle} — ${input.episodeName}`, 'success');
  }, [toast]);

  const openInMiniPlayer = useCallback(async (payload: MiniPlayerPayload, preset?: MiniPlayerPreset) => {
    await window.anix.miniplayer.open({ ...payload, preset });
    toast('Открыто в плавающем мини-плеере', 'info');
  }, [toast]);

  const openReleaseInMiniPlayer = useCallback(async (releaseId: number, preset?: MiniPlayerPreset) => {
    try {
      const relRes = await AnixApi.release.get(releaseId);
      const release = relRes?.release;
      if (!release) {
        toast('Не удалось загрузить релиз', 'error');
        return;
      }
      const prog = progressList.find((p) => p.releaseId === releaseId) ?? null;
      const [typesRes, dubPref] = await Promise.all([
        AnixApi.episode.types(releaseId),
        window.anix.storage.getDubPref(releaseId),
      ]);
      const types = typesRes?.types ?? [];
      if (!types.length) {
        toast('Для этого релиза нет доступных серий', 'error');
        return;
      }
      const selectionOpts = { localProgress: prog, dubPref, release };
      const chosenType = pickInitialDubType(types, selectionOpts);
      if (!chosenType) {
        toast('Для этого релиза нет доступных серий', 'error');
        return;
      }
      const srcRes = await AnixApi.episode.sources(releaseId, chosenType.id);
      const sources = srcRes?.sources ?? [];
      if (!sources.length) {
        toast('Источники видео не найдены', 'error');
        return;
      }
      const chosenSrc = pickInitialSource(sources, chosenType.id, selectionOpts);
      if (!chosenSrc) {
        toast('Источники видео не найдены', 'error');
        return;
      }
      const epRes = await AnixApi.episode.list(releaseId, chosenType.id, chosenSrc.id);
      const episodes = epRes?.episodes ?? [];
      if (!episodes.length) {
        toast('Список серий пуст', 'error');
        return;
      }
      const resume = resolveResumeTarget(episodes, prog, release);
      await window.anix.miniplayer.open({
        releaseId: release.id,
        releaseTitle: release.title_ru || release.title_original || 'Аниме',
        releaseImage: release.image,
        typeId: chosenType.id,
        typeName: chosenType.name,
        sourceId: chosenSrc.id,
        sourceName: chosenSrc.name,
        episodes: episodes.map((e) => ({ position: e.position, name: e.name, url: e.url })),
        episodeIndex: resume.episodeIndex,
        currentTime: resume.startTime,
        isPlaying: true,
        volume: settings.saveVolume ? settings.lastVolume : 0.8,
        playbackRate: settings.playbackRate || 1,
        preferredQuality: settings.defaultQuality,
        preset,
      });
    } catch {
      toast('Ошибка запуска мини-плеера', 'error');
    }
  }, [progressList, settings.defaultQuality, settings.lastVolume, settings.playbackRate, settings.saveVolume, toast]);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [s, acc, prog, dl] = await Promise.all([
          window.anix.storage.getSettings(),
          window.anix.storage.getAccounts(),
          window.anix.storage.getProgress(),
          window.anix.downloads.list(),
        ]);
        if (!mounted) return;
        setSettings(s);
        setAccounts(acc.accounts);
        setActiveAccountId(acc.activeAccountId);
        setProgressList(prog);
        setDownloads(dl);
        if (s.startTab && s.startTab !== 'home') {
          setHistory([{ page: s.startTab as any }]);
        }
        if (acc.activeAccountId) {
          void refreshProfile(acc.activeAccountId);
          void refreshUnread();
        }
      } finally {
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshProfile, refreshUnread]);

  // Apply theme & accent color to root
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.style.setProperty('--accent', settings.accentColor || '#f43f5e');
    root.style.colorScheme = settings.theme === 'light' ? 'light' : 'dark';
  }, [settings.theme, settings.accentColor]);

  // IPC listeners
  useEffect(() => {
    const unsubDl = window.anix.downloads.onUpdate((list) => setDownloads(list));
    const unsubProgress = window.anix.storage.onProgressUpdate((list) => setProgressList(list));
    const unsubSettings = window.anix.storage.onSettingsUpdate((next) => setSettings(next));
    const unsubMiniStatus = window.anix.miniplayer.onStatus((st) => setMiniStatus(st));
    void window.anix.updater.getState().then(setUpdateState).catch(() => {});
    const unsubUpdater = window.anix.updater.onStatus((st) => {
      setUpdateState(st);
      if (st.status === 'downloaded' && st.latestVersion) {
        toast(`Обновление v${st.latestVersion} готово к установке!`, 'success');
      }
    });
    const unsubReturn = window.anix.miniplayer.onReturnToMain(async (payload) => {
      try {
        const relRes = await AnixApi.release.get(payload.releaseId);
        if (relRes?.release) {
          const nextRoute: PageRoute = {
            page: 'player',
            release: relRes.release,
            typeId: payload.typeId,
            sourceId: payload.sourceId,
            episodeIndex: payload.episodeIndex,
            episodePosition: payload.episodes[payload.episodeIndex]?.position,
            startTime: payload.currentTime,
            playbackRate: payload.playbackRate,
            sessionId: Date.now(),
            localDownloadId: payload.localDownloadId,
          };
          setHistory((prev) => {
            const top = prev[prev.length - 1];
            if (top?.page === 'player') {
              setHistoryIdx(prev.length - 1);
              return [...prev.slice(0, -1), nextRoute];
            }
            setHistoryIdx(prev.length);
            return [...prev, nextRoute];
          });
        }
      } catch {}
    });
    return () => {
      unsubDl();
      unsubProgress();
      unsubSettings();
      unsubMiniStatus();
      unsubUpdater();
      unsubReturn();
    };
  }, [navigate]);

  // Global keyboard shortcuts (Ctrl+K, mouse back/forward buttons 3/4)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        goBack();
      } else if (e.button === 4) {
        e.preventDefault();
        goForward();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [goBack, goForward]);

  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? null;

  return (
    <AppContext.Provider
      value={{
        ready,
        settings,
        updateSettings,
        accounts,
        activeAccount,
        profile,
        authOpen,
        setAuthOpen,
        loginWithAccount,
        switchAccount,
        removeAccount,
        refreshProfile,
        route,
        canGoBack: historyIdx > 0,
        canGoForward: historyIdx < history.length - 1,
        navigate,
        goBack,
        goForward,
        commandOpen,
        setCommandOpen,
        progressList,
        refreshProgress,
        saveProgress,
        deleteProgress,
        downloads,
        enqueueDownload,
        unreadCount,
        refreshUnread,
        miniStatus,
        updateState,
        openInMiniPlayer,
        openReleaseInMiniPlayer,
        toasts,
        toast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
};
