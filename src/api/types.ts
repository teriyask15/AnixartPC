export type ThemeMode = 'dark' | 'amoled' | 'midnight' | 'light';
export type MiniPlayerPreset = 'xs' | 's' | 'm' | 'l' | 'xl' | 'custom';
export type SnapCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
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

export type RemotePlayerAction =
  | 'playPause'
  | 'nextEpisode'
  | 'prevEpisode'
  | 'skipOpening'
  | 'seekBack'
  | 'seekForward';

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

export type GlobalHotkeyStatusMap = Record<string, { accelerator: string; registered: boolean }>;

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

export interface Release {
  id: number;
  poster?: string;
  image?: string;
  source?: string;
  year?: string;
  genres?: string;
  country?: string;
  director?: string;
  author?: string | null;
  translators?: string;
  studio?: string;
  description?: string;
  note?: string | null;
  related?: { id: number; name?: string; name_ru?: string; release_count?: number } | null;
  category?: { id: number; name: string } | null;
  status?: { id: number; name: string } | null;
  rating?: number;
  grade?: number;
  duration?: number;
  season?: number;
  broadcast?: number;
  title_original?: string;
  title_ru?: string;
  title_alt?: string;
  episodes_released?: number;
  episodes_total?: number;
  release_date?: string;
  vote_1_count?: number;
  vote_2_count?: number;
  vote_3_count?: number;
  vote_4_count?: number;
  vote_5_count?: number;
  vote_count?: number;
  favorites_count?: number;
  watching_count?: number;
  plan_count?: number;
  completed_count?: number;
  hold_on_count?: number;
  dropped_count?: number;
  is_adult?: boolean;
  is_play_disabled?: boolean;
  is_view_blocked?: boolean;
  age_rating?: number;
  your_vote?: number;
  related_count?: number;
  comment_count?: number;
  comments_count?: number;
  collection_count?: number;
  badge_count?: number;
  profile_list_status?: number;
  is_favorite?: boolean;
  is_viewed?: boolean;
  last_view_episode?: Episode | null;
  last_view_timestamp?: number;
  screenshot_images?: string[];
  screenshots?: string[];
  related_releases?: Release[];
  recommended_releases?: Release[];
  badges_preview?: Badge[];
  is_release_type_notifications_enabled?: boolean;
  video_banners?: unknown[];
}

export interface DubType {
  id: number;
  name: string;
  icon?: string;
  workers?: string;
  is_sub?: boolean;
  episodes_count?: number;
  view_count?: number;
  pinned?: boolean;
  quality?: number;
}

export interface EpisodeSource {
  id: number;
  name: string;
  type?: DubType;
  episodes_count?: number;
  quality?: number;
}

export interface Episode {
  releaseId?: number;
  sourceId?: number;
  position: number;
  name: string;
  url: string;
  iframe?: boolean;
  addedDate?: number;
  quality?: number;
  is_filler?: boolean;
  is_watched?: boolean;
  release?: Release;
  source?: EpisodeSource;
  segments?: {
    op?: { start?: number; end?: number };
    ed?: { start?: number; end?: number };
  };
}

export interface Badge {
  id: number;
  name?: string;
  description?: string;
  image_url?: string;
  image?: string;
}

export interface Profile {
  id: number;
  login: string;
  avatar?: string;
  status?: string;
  history?: Release[];
  votes?: Release[];
  friends_preview?: Profile[];
  collections_preview?: Collection[];
  preferred_genres?: Array<{ name: string; percentage: number }>;
  watch_dynamics?: Array<{ id: number; timestamp: number; day: number; count: number }>;
  last_activity_time?: number;
  register_date?: number;
  is_online?: boolean;
  is_verified?: boolean;
  is_sponsor?: boolean;
  is_banned?: boolean;
  is_me?: boolean;
  is_my_friend?: boolean;
  is_friend_request_sent?: boolean;
  is_friend_request_received?: boolean;
  is_blocked?: boolean;
  is_me_blocked?: boolean;
  watching_count?: number;
  plan_count?: number;
  completed_count?: number;
  hold_on_count?: number;
  dropped_count?: number;
  favorite_count?: number;
  comment_count?: number;
  collection_count?: number;
  friend_count?: number;
  watched_episode_count?: number;
  watched_time?: number;
  rating_score?: number;
  roles?: Array<{ id: number; name: string; color?: string }>;
  badge?: Badge | null;
  vk_page?: string;
  tg_page?: string;
  inst_page?: string;
  tt_page?: string;
  discord_page?: string;
}

export interface CommentItem {
  id: number;
  profile: Profile;
  message: string;
  timestamp: number;
  vote?: number;
  likes_count?: number;
  reply_count?: number;
  is_spoiler?: boolean;
  is_edited?: boolean;
  is_deleted?: boolean;
  parent_comment_id?: number | null;
  release?: Release;
}

export interface Collection {
  id: number;
  creator?: Profile;
  title: string;
  description?: string;
  image?: string;
  is_private?: boolean;
  is_deleted?: boolean;
  is_favorite?: boolean;
  favorites_count?: number;
  comment_count?: number;
  release_count?: number;
  creation_date?: number;
  last_update_date?: number;
  releases?: Release[];
  releases_preview?: Release[];
}

export interface Channel {
  id: number;
  title: string;
  description?: string;
  avatar?: string;
  cover?: string;
  subscriber_count?: number;
  article_count?: number;
  is_subscribed?: boolean;
  is_verified?: boolean;
  is_blog?: boolean;
  permission?: number;
  creation_date?: number;
}

export interface ArticleBlock {
  id?: string;
  type: string;
  data?: Record<string, unknown>;
}

export interface Article {
  id: number;
  channel?: Channel;
  author?: Profile;
  payload?: {
    blocks?: ArticleBlock[];
  };
  vote?: number;
  vote_count?: number;
  comment_count?: number;
  repost_count?: number;
  creation_date?: number;
  last_update_date?: number;
  is_pinned?: boolean;
  is_deleted?: boolean;
  contains_adult?: boolean;
  contains_spoiler?: boolean;
}

export interface NotificationItem {
  id: number;
  type?: string;
  timestamp?: number;
  is_new?: boolean;
  release?: Release;
  episode?: Episode;
  profile?: Profile;
  comment?: CommentItem;
  article?: Article;
  collection?: Collection;
  message?: string;
}

export interface ScheduleResponse {
  code: number;
  monday?: Release[];
  tuesday?: Release[];
  wednesday?: Release[];
  thursday?: Release[];
  friday?: Release[];
  saturday?: Release[];
  sunday?: Release[];
}

export interface DiscoverHubResponse {
  code: number;
  interesting?: Array<{ id: number; title?: string; description?: string; image?: string; type?: number; action?: string }>;
  recommendations?: Release[];
  watching?: Release[];
  discussing?: Release[];
  collections?: Collection[];
  comments?: CommentItem[];
}

export interface FilterRequest {
  category_id?: number | null;
  country?: string | null;
  end_year?: number | null;
  episode_duration_from?: number | null;
  episode_duration_to?: number | null;
  episodes_from?: number | null;
  episodes_to?: number | null;
  genres?: string[];
  is_genres_exclude_mode_enabled?: boolean;
  profile_list_exclusions?: number[];
  season?: number | null;
  sort?: number;
  start_year?: number | null;
  status_id?: number | null;
  studio?: string | null;
  age_ratings?: number[];
  types?: number[];
}

export interface PageResponse<T> {
  code: number;
  content: T[];
  total_count?: number;
  total_page_count?: number;
  current_page?: number;
}

export interface MiniPlayerPayload {
  releaseId: number;
  releaseTitle: string;
  releaseImage?: string;
  typeId: number;
  typeName: string;
  sourceId: number;
  sourceName: string;
  episodes: Array<{
    position: number;
    name: string;
    url: string;
  }>;
  episodeIndex: number;
  currentTime: number;
  duration?: number;
  isPlaying: boolean;
  volume: number;
  playbackRate: number;
  preferredQuality: string;
  localDownloadId?: string;
  preset?: MiniPlayerPreset;
}

export interface MiniPlayerSyncState {
  releaseId: number;
  typeId: number;
  sourceId: number;
  episodeIndex: number;
  episodePosition: number;
  currentTime: number;
  duration: number;
  playbackRate: number;
}

export interface ParsedVideoResult {
  sourceName: string;
  qualities: Array<{ quality: string; src: string; type: 'hls' | 'mp4' | 'unknown' }>;
  headers: Record<string, string>;
  iframeFallback?: string;
  opening?: { start: number; stop: number } | null;
  ending?: { start: number; stop: number } | null;
}

export interface DetectedPlayer {
  id: 'mpv' | 'vlc' | 'potplayer';
  name: string;
  path: string;
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'not-available' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  percent?: number;
  bytesPerSecond?: number;
  transferred?: number;
  total?: number;
  message?: string;
  configuredRepo?: string;
  isPackaged: boolean;
}

export interface MirrorStatus {
  url: string;
  ok: boolean;
  latencyMs: number;
  status?: number;
  error?: string;
}

export interface AnixBridge {
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    close: () => Promise<void>;
    isMaximized: () => Promise<boolean>;
    setFullScreen: (flag: boolean) => Promise<void>;
  };
  api: <T = any>(payload: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    query?: Record<string, string | number | boolean | undefined | null>;
    body?: unknown;
    bodyType?: 'json' | 'form';
    apiVersion?: string;
    tokenOverride?: string | null;
    noAuth?: boolean;
  }) => Promise<T>;
  checkMirrors: () => Promise<MirrorStatus[]>;
  parseVideo: (url: string, sourceName?: string) => Promise<ParsedVideoResult>;
  getProxyInfo: () => Promise<{ port: number; token: string; origin: string }>;
  buildStreamUrl: (url: string, headers?: Record<string, string>) => Promise<string>;
  buildLocalUrl: (downloadId: string) => Promise<string>;
  storage: {
    getSettings: () => Promise<AppSettings>;
    updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
    getAccounts: () => Promise<{ accounts: SavedAccount[]; activeAccountId: number | null }>;
    upsertAccount: (account: SavedAccount) => Promise<{ accounts: SavedAccount[]; activeAccountId: number }>;
    switchAccount: (id: number | null) => Promise<{ accounts: SavedAccount[]; activeAccountId: number | null }>;
    removeAccount: (id: number) => Promise<{ accounts: SavedAccount[]; activeAccountId: number | null }>;
    getProgress: () => Promise<WatchProgressEntry[]>;
    saveProgress: (entry: WatchProgressEntry) => Promise<void>;
    deleteProgress: (releaseId: number) => Promise<void>;
    getDubPref: (releaseId: number) => Promise<DubPreference | null>;
    setDubPref: (releaseId: number, pref: DubPreference) => Promise<void>;
    getSearchHistory: () => Promise<string[]>;
    addSearchHistory: (query: string) => Promise<string[]>;
    clearSearchHistory: () => Promise<string[]>;
    onProgressUpdate: (cb: (list: WatchProgressEntry[]) => void) => () => void;
    onSettingsUpdate: (cb: (settings: AppSettings) => void) => () => void;
  };
  miniplayer: {
    open: (payload: MiniPlayerPayload) => Promise<void>;
    getPendingPayload: () => Promise<MiniPlayerPayload | null>;
    applyPreset: (preset: MiniPlayerPreset) => Promise<{ width: number; height: number } | null>;
    setCustomSize: (width: number, height: number) => Promise<{ width: number; height: number } | null>;
    snapToCorner: (corner: SnapCorner) => Promise<void>;
    setOpacity: (opacity: number) => Promise<number>;
    setHovered: (hovered: boolean) => Promise<void>;
    setAlwaysOnTop: (value: boolean) => Promise<boolean>;
    setLockAspectRatio: (locked: boolean) => Promise<boolean>;
    setGhostMode: (enabled: boolean) => Promise<boolean>;
    toggleGhostMode: () => Promise<boolean>;
    syncState: (state: MiniPlayerSyncState) => Promise<void>;
    returnToMain: (payload: MiniPlayerPayload) => Promise<void>;
    close: (finalState?: MiniPlayerSyncState) => Promise<void>;
    isOpen: () => Promise<boolean>;
    onLoad: (cb: (payload: MiniPlayerPayload) => void) => () => void;
    onReturnToMain: (cb: (payload: MiniPlayerPayload) => void) => () => void;
    onClosed: (cb: (state: MiniPlayerSyncState | null) => void) => () => void;
    onStatus: (cb: (status: { open: boolean; ghost: boolean }) => void) => () => void;
    onGhost: (cb: (enabled: boolean) => void) => () => void;
  };
  downloads: {
    list: () => Promise<DownloadEntry[]>;
    enqueue: (input: {
      releaseId: number;
      releaseTitle: string;
      releaseImage: string;
      typeName: string;
      sourceName: string;
      position: number;
      episodeName: string;
      url: string;
      preferredQuality?: string;
    }) => Promise<DownloadEntry>;
    cancel: (id: string) => Promise<void>;
    retry: (id: string) => Promise<void>;
    remove: (id: string, deleteFile?: boolean) => Promise<void>;
    openFolder: () => Promise<string>;
    onUpdate: (cb: (list: DownloadEntry[]) => void) => () => void;
  };
  external: {
    detect: () => Promise<DetectedPlayer[]>;
    launch: (options: {
      player: 'auto' | 'mpv' | 'vlc' | 'potplayer' | 'custom';
      customPath?: string;
      url: string;
      title?: string;
      referer?: string;
    }) => Promise<{ ok: boolean; playerName?: string; error?: string }>;
    openUrl: (url: string) => Promise<void>;
    pickExecutable: () => Promise<string | null>;
  };
  discord: {
    setActivity: (input: {
      details: string;
      state: string;
      largeImageKey?: string;
      largeImageText?: string;
      startTimestamp?: number;
    } | null) => Promise<boolean>;
  };
  updater: {
    getState: () => Promise<UpdateState>;
    check: () => Promise<UpdateState>;
    download: () => Promise<UpdateState>;
    install: () => Promise<void>;
    onStatus: (cb: (state: UpdateState) => void) => () => void;
  };
  hotkeys: {
    getStatus: () => Promise<GlobalHotkeyStatusMap>;
    setPaused: (paused: boolean) => Promise<void>;
  };
  player: {
    onRemoteAction: (cb: (action: RemotePlayerAction) => void) => () => void;
  };
  notify: (title: string, body: string) => Promise<void>;
  getAppVersion: () => Promise<string>;
  onMaximizedChange: (cb: (isMax: boolean) => void) => () => void;
}

declare global {
  interface Window {
    anix: AnixBridge;
  }
}

export const LIST_STATUS_LABELS: Record<number, { label: string; color: string }> = {
  0: { label: 'Не в списке', color: 'var(--text-muted)' },
  1: { label: 'Смотрю', color: '#3b82f6' },
  2: { label: 'В планах', color: '#a855f7' },
  3: { label: 'Просмотрено', color: '#10b981' },
  4: { label: 'Отложено', color: '#f59e0b' },
  5: { label: 'Брошено', color: '#ef4444' },
};

export const AGE_RATING_LABELS: Record<number, string> = {
  1: '0+',
  2: '6+',
  3: '12+',
  4: '16+',
  5: '18+',
};

export const SEASON_LABELS: Record<number, string> = {
  1: 'Зима',
  2: 'Весна',
  3: 'Лето',
  4: 'Осень',
};

export const ANIXART_GENRES = [
  'боевик', 'боевые искусства', 'вампиры', 'гарем', 'демоны', 'детектив', 'дзёсэй',
  'драма', 'игры', 'исторический', 'комедия', 'космос', 'магия', 'меха', 'мистика',
  'музыкальный', 'пародия', 'повседневность', 'полиция', 'приключения', 'психологическое',
  'романтика', 'самураи', 'сверхъестественное', 'сёдзё', 'сёдзё-ай', 'сёнэн', 'сёнэн-ай',
  'спорт', 'супер сила', 'сэйнэн', 'триллер', 'ужасы', 'фантастика', 'фэнтези', 'школа', 'экшен', 'этти',
];
