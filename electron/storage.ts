import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type MiniPlayerPreset = 'xs' | 's' | 'm' | 'l' | 'xl' | 'custom';
export type SnapCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type ThemeMode = 'dark' | 'amoled' | 'midnight' | 'light';
export type Anime4KPreset = 'off' | 'modeA' | 'modeB' | 'modeC' | 'modeAA' | 'cnnM' | 'denoise';

export interface MiniPlayerSettings {
  defaultPreset: MiniPlayerPreset;
  customWidth: number;
  customHeight: number;
  opacity: number;
  fullOpacityOnHover: boolean;
  alwaysOnTop: boolean;
  lockAspectRatio: boolean;
  snapCorner: SnapCorner;
  lastX: number | null;
  lastY: number | null;
  lastWidth: number | null;
  lastHeight: number | null;
  skipTaskbar: boolean;
  autoOpenOnMinimize: boolean;
  ghostHotkey: string;
}

export interface GlobalHotkeysSettings {
  enabled: boolean;
  playPause: string;
  nextEpisode: string;
  prevEpisode: string;
  skipOpening: string;
  seekBack: string;
  seekForward: string;
  toggleGhost: string;
}

export interface AppSettings {
  theme: ThemeMode;
  accentColor: string;
  startTab: string;
  compactCards: boolean;
  defaultQuality: string;
  autoNextEpisode: boolean;
  autoSyncWatched: boolean;
  skipOpSeconds: number;
  skipOpButtonLabel: string;
  rememberDub: boolean;
  anime4kPreset: Anime4KPreset;
  ambientGlow: boolean;
  videoBrightness: number;
  videoContrast: number;
  videoSaturation: number;
  saveVolume: boolean;
  lastVolume: number;
  playbackRate: number;
  externalPlayer: 'auto' | 'mpv' | 'vlc' | 'potplayer' | 'custom';
  externalPlayerPath: string;
  discordRpcEnabled: boolean;
  minimizeToTray: boolean;
  desktopNotifications: boolean;
  hardwareAcceleration: boolean;
  autoUpdate: boolean;
  updateRepo: string;
  apiMirrorUrl: string;
  globalHotkeys: GlobalHotkeysSettings;
  miniPlayer: MiniPlayerSettings;
}

export interface SavedAccount {
  id: number;
  login: string;
  avatar: string;
  token: string;
  isSponsor?: boolean;
}

export interface WatchProgressEntry {
  releaseId: number;
  releaseTitle: string;
  releaseImage: string;
  typeId: number;
  typeName: string;
  sourceId: number;
  sourceName: string;
  position: number;
  episodeName: string;
  episodeUrl: string;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface DubPreference {
  typeId: number;
  typeName: string;
  sourceId: number;
  sourceName: string;
}

export interface DownloadEntry {
  id: string;
  releaseId: number;
  releaseTitle: string;
  releaseImage: string;
  typeName: string;
  sourceName: string;
  position: number;
  episodeName: string;
  url: string;
  referer?: string;
  quality: string;
  filePath: string;
  status: 'queued' | 'downloading' | 'paused' | 'completed' | 'error' | 'cancelled';
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBps: number;
  error?: string;
  createdAt: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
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

export class AppStorage {
  private dir: string;
  public settings: AppSettings;
  public accounts: SavedAccount[];
  public activeAccountId: number | null;
  public progress: Record<string, WatchProgressEntry>;
  public dubPrefs: Record<string, DubPreference>;
  public searchHistory: string[];
  public downloads: DownloadEntry[];

  constructor(userDataDir: string) {
    this.dir = path.join(userDataDir, 'anixart-pc-data');
    fs.mkdirSync(this.dir, { recursive: true });

    this.settings = this.mergeSettings(this.readJson<Partial<AppSettings>>('settings.json', {}));
    const accData = this.readJson<{ activeAccountId: number | null; accounts: SavedAccount[] }>(
      'accounts.json',
      { activeAccountId: null, accounts: [] },
    );
    this.accounts = Array.isArray(accData.accounts) ? accData.accounts : [];
    this.activeAccountId = accData.activeAccountId ?? this.accounts[0]?.id ?? null;
    this.progress = this.readJson<Record<string, WatchProgressEntry>>('progress.json', {});
    this.dubPrefs = this.readJson<Record<string, DubPreference>>('dubPrefs.json', {});
    this.searchHistory = this.readJson<string[]>('searchHistory.json', []);
    this.downloads = this.readJson<DownloadEntry[]>('downloads.json', []);
  }

  private mergeSettings(partial: Partial<AppSettings>): AppSettings {
    const mergedMini = {
      ...DEFAULT_SETTINGS.miniPlayer,
      ...(partial?.miniPlayer ?? {}),
    };
    // Migrate old buggy default (0.96 forced Windows WS_EX_LAYERED stutter) to 1.0
    if (mergedMini.opacity === 0.96) {
      mergedMini.opacity = 1;
    }
    const rawRepo = typeof partial?.updateRepo === 'string' ? partial.updateRepo.trim() : '';
    const updateRepo = !rawRepo || rawRepo.includes('YOUR_GITHUB_USERNAME')
      ? DEFAULT_SETTINGS.updateRepo
      : rawRepo;
    const rawRate = Number(partial?.playbackRate);
    const playbackRate = Number.isFinite(rawRate) ? Math.max(0.25, Math.min(5, rawRate)) : 1;
    const mergedHotkeys: GlobalHotkeysSettings = {
      ...DEFAULT_SETTINGS.globalHotkeys,
      ...(partial?.globalHotkeys ?? {}),
    };
    if (partial?.miniPlayer?.ghostHotkey && !partial?.globalHotkeys?.toggleGhost) {
      mergedHotkeys.toggleGhost = partial.miniPlayer.ghostHotkey;
    }
    mergedMini.ghostHotkey = mergedHotkeys.toggleGhost;
    return {
      ...DEFAULT_SETTINGS,
      ...partial,
      updateRepo,
      playbackRate,
      globalHotkeys: mergedHotkeys,
      miniPlayer: mergedMini,
    };
  }

  private filePath(name: string): string {
    return path.join(this.dir, name);
  }

  private readJson<T>(name: string, fallback: T): T {
    try {
      const p = this.filePath(name);
      if (!fs.existsSync(p)) return fallback;
      const raw = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private writeJson(name: string, data: unknown): void {
    try {
      const p = this.filePath(name);
      const tmp = `${p}.${crypto.randomUUID()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      try {
        fs.renameSync(tmp, p);
      } catch (renameErr: any) {
        if (renameErr?.code === 'EPERM' || renameErr?.code === 'EBUSY') {
          fs.copyFileSync(tmp, p);
          fs.unlinkSync(tmp);
        } else {
          throw renameErr;
        }
      }
    } catch (err) {
      console.error(`[Storage] Failed to write ${name}:`, err);
    }
  }

  public getDownloadsDir(): string {
    const dir = path.join(this.dir, 'downloads');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public updateSettings(patch: Partial<AppSettings>): AppSettings {
    const nextHotkeys: GlobalHotkeysSettings = {
      ...this.settings.globalHotkeys,
      ...(patch.globalHotkeys ?? {}),
    };
    if (patch.miniPlayer?.ghostHotkey !== undefined && patch.globalHotkeys?.toggleGhost === undefined) {
      nextHotkeys.toggleGhost = patch.miniPlayer.ghostHotkey;
    }
    const nextMini: MiniPlayerSettings = {
      ...this.settings.miniPlayer,
      ...(patch.miniPlayer ?? {}),
      ghostHotkey: nextHotkeys.toggleGhost,
    };
    const nextRateRaw = patch.playbackRate !== undefined ? Number(patch.playbackRate) : this.settings.playbackRate;
    const playbackRate = Number.isFinite(nextRateRaw) ? Math.max(0.25, Math.min(5, nextRateRaw)) : 1;
    this.settings = {
      ...this.settings,
      ...patch,
      playbackRate,
      globalHotkeys: nextHotkeys,
      miniPlayer: nextMini,
    };
    this.writeJson('settings.json', this.settings);
    return this.settings;
  }

  public getActiveAccount(): SavedAccount | null {
    if (this.activeAccountId == null) return null;
    return this.accounts.find((a) => a.id === this.activeAccountId) ?? null;
  }

  public getActiveToken(): string | undefined {
    return this.getActiveAccount()?.token;
  }

  public upsertAccount(account: SavedAccount): { accounts: SavedAccount[]; activeAccountId: number } {
    const idx = this.accounts.findIndex((a) => a.id === account.id);
    if (idx >= 0) this.accounts[idx] = account;
    else this.accounts.push(account);
    this.activeAccountId = account.id;
    this.writeJson('accounts.json', { activeAccountId: this.activeAccountId, accounts: this.accounts });
    return { accounts: this.accounts, activeAccountId: this.activeAccountId };
  }

  public switchAccount(id: number | null): { accounts: SavedAccount[]; activeAccountId: number | null } {
    this.activeAccountId = id === null ? null : this.accounts.some((a) => a.id === id) ? id : null;
    this.writeJson('accounts.json', { activeAccountId: this.activeAccountId, accounts: this.accounts });
    return { accounts: this.accounts, activeAccountId: this.activeAccountId };
  }

  public removeAccount(id: number): { accounts: SavedAccount[]; activeAccountId: number | null } {
    this.accounts = this.accounts.filter((a) => a.id !== id);
    if (this.activeAccountId === id) {
      this.activeAccountId = this.accounts[0]?.id ?? null;
    }
    this.writeJson('accounts.json', { activeAccountId: this.activeAccountId, accounts: this.accounts });
    return { accounts: this.accounts, activeAccountId: this.activeAccountId };
  }

  public saveProgress(entry: WatchProgressEntry): void {
    this.progress[String(entry.releaseId)] = entry;
    this.writeJson('progress.json', this.progress);
  }

  public getProgressList(): WatchProgressEntry[] {
    return Object.values(this.progress).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public deleteProgress(releaseId: number): void {
    delete this.progress[String(releaseId)];
    this.writeJson('progress.json', this.progress);
  }

  public setDubPref(releaseId: number, pref: DubPreference): void {
    this.dubPrefs[String(releaseId)] = pref;
    this.writeJson('dubPrefs.json', this.dubPrefs);
  }

  public getDubPref(releaseId: number): DubPreference | null {
    return this.dubPrefs[String(releaseId)] ?? null;
  }

  public addSearchHistory(query: string): string[] {
    const q = query.trim();
    if (!q) return this.searchHistory;
    this.searchHistory = [q, ...this.searchHistory.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 20);
    this.writeJson('searchHistory.json', this.searchHistory);
    return this.searchHistory;
  }

  public clearSearchHistory(): string[] {
    this.searchHistory = [];
    this.writeJson('searchHistory.json', this.searchHistory);
    return this.searchHistory;
  }

  public saveDownloads(list: DownloadEntry[]): void {
    this.downloads = list;
    this.writeJson('downloads.json', this.downloads);
  }
}
