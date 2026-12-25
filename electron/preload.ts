import { contextBridge, ipcRenderer } from 'electron';

type Unsubscribe = () => void;

const onChannel = (channel: string, handler: (...args: unknown[]) => void): Unsubscribe => {
  const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => handler(...args);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
};

contextBridge.exposeInMainWorld('anix', {
  // Window controls
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    setFullScreen: (flag: boolean) => ipcRenderer.invoke('window:setFullScreen', flag),
    startDrag: () => undefined,
  },

  // API proxy to Anixart servers (no CORS)
  api: (payload: unknown) => ipcRenderer.invoke('anixart:request', payload),
  checkMirrors: () => ipcRenderer.invoke('anixart:checkMirrors'),

  // Media parsing & local loopback proxy
  parseVideo: (url: string, sourceName?: string) => ipcRenderer.invoke('media:parse', url, sourceName),
  getProxyInfo: () => ipcRenderer.invoke('media:proxyInfo'),
  buildStreamUrl: (url: string, headers?: Record<string, string>) =>
    ipcRenderer.invoke('media:buildStreamUrl', url, headers),
  buildLocalUrl: (downloadId: string) => ipcRenderer.invoke('media:buildLocalUrl', downloadId),

  // Storage & settings
  storage: {
    getSettings: () => ipcRenderer.invoke('storage:getSettings'),
    updateSettings: (patch: unknown) => ipcRenderer.invoke('storage:updateSettings', patch),
    getAccounts: () => ipcRenderer.invoke('storage:getAccounts'),
    upsertAccount: (account: unknown) => ipcRenderer.invoke('storage:upsertAccount', account),
    switchAccount: (id: number | null) => ipcRenderer.invoke('storage:switchAccount', id),
    removeAccount: (id: number) => ipcRenderer.invoke('storage:removeAccount', id),
    getProgress: () => ipcRenderer.invoke('storage:getProgress'),
    saveProgress: (entry: unknown) => ipcRenderer.invoke('storage:saveProgress', entry),
    deleteProgress: (releaseId: number) => ipcRenderer.invoke('storage:deleteProgress', releaseId),
    getDubPref: (releaseId: number) => ipcRenderer.invoke('storage:getDubPref', releaseId),
    setDubPref: (releaseId: number, pref: unknown) => ipcRenderer.invoke('storage:setDubPref', releaseId, pref),
    getSearchHistory: () => ipcRenderer.invoke('storage:getSearchHistory'),
    addSearchHistory: (query: string) => ipcRenderer.invoke('storage:addSearchHistory', query),
    clearSearchHistory: () => ipcRenderer.invoke('storage:clearSearchHistory'),
    onProgressUpdate: (cb: (list: unknown[]) => void) => onChannel('storage:progressUpdated', cb as (...args: unknown[]) => void),
    onSettingsUpdate: (cb: (settings: unknown) => void) => onChannel('storage:settingsUpdated', cb as (...args: unknown[]) => void),
  },

  // Dedicated Floating Mini-Player
  miniplayer: {
    open: (payload: unknown) => ipcRenderer.invoke('miniplayer:open', payload),
    getPendingPayload: () => ipcRenderer.invoke('miniplayer:getPendingPayload'),
    applyPreset: (preset: string) => ipcRenderer.invoke('miniplayer:applyPreset', preset),
    setCustomSize: (width: number, height: number) => ipcRenderer.invoke('miniplayer:setCustomSize', width, height),
    snapToCorner: (corner: string) => ipcRenderer.invoke('miniplayer:snapToCorner', corner),
    setOpacity: (opacity: number) => ipcRenderer.invoke('miniplayer:setOpacity', opacity),
    setHovered: (hovered: boolean) => ipcRenderer.invoke('miniplayer:setHovered', hovered),
    setAlwaysOnTop: (value: boolean) => ipcRenderer.invoke('miniplayer:setAlwaysOnTop', value),
    setLockAspectRatio: (locked: boolean) => ipcRenderer.invoke('miniplayer:setLockAspectRatio', locked),
    setGhostMode: (enabled: boolean) => ipcRenderer.invoke('miniplayer:setGhostMode', enabled),
    toggleGhostMode: () => ipcRenderer.invoke('miniplayer:toggleGhostMode'),
    syncState: (state: unknown) => ipcRenderer.invoke('miniplayer:syncState', state),
    returnToMain: (payload: unknown) => ipcRenderer.invoke('miniplayer:returnToMain', payload),
    close: (finalState?: unknown) => ipcRenderer.invoke('miniplayer:close', finalState),
    isOpen: () => ipcRenderer.invoke('miniplayer:isOpen'),
    onLoad: (cb: (payload: unknown) => void) => onChannel('miniplayer:load', cb),
    onReturnToMain: (cb: (payload: unknown) => void) => onChannel('miniplayer:returned', cb),
    onClosed: (cb: (state: unknown) => void) => onChannel('miniplayer:closed', cb),
    onStatus: (cb: (status: { open: boolean; ghost: boolean }) => void) => onChannel('miniplayer:status', cb as (...args: unknown[]) => void),
    onGhost: (cb: (enabled: boolean) => void) => onChannel('miniplayer:ghost', cb as (...args: unknown[]) => void),
  },

  // Downloads
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    enqueue: (input: unknown) => ipcRenderer.invoke('downloads:enqueue', input),
    cancel: (id: string) => ipcRenderer.invoke('downloads:cancel', id),
    retry: (id: string) => ipcRenderer.invoke('downloads:retry', id),
    remove: (id: string, deleteFile?: boolean) => ipcRenderer.invoke('downloads:remove', id, deleteFile),
    openFolder: () => ipcRenderer.invoke('downloads:openFolder'),
    onUpdate: (cb: (list: unknown[]) => void) => onChannel('downloads:update', cb as (...args: unknown[]) => void),
  },

  // External players
  external: {
    detect: () => ipcRenderer.invoke('external:detect'),
    launch: (options: unknown) => ipcRenderer.invoke('external:launch', options),
    openUrl: (url: string) => ipcRenderer.invoke('shell:openUrl', url),
    pickExecutable: () => ipcRenderer.invoke('dialog:pickExecutable'),
  },

  // Discord RPC & Notifications
  discord: {
    setActivity: (input: unknown) => ipcRenderer.invoke('discord:setActivity', input),
  },
  // Auto-updater
  updater: {
    getState: () => ipcRenderer.invoke('updater:getState'),
    check: () => ipcRenderer.invoke('updater:check'),
    download: () => ipcRenderer.invoke('updater:download'),
    install: () => ipcRenderer.invoke('updater:install'),
    onStatus: (cb: (state: unknown) => void) => onChannel('updater:status', cb as (...args: unknown[]) => void),
  },
  // Global system hotkeys & remote player actions
  hotkeys: {
    getStatus: () => ipcRenderer.invoke('hotkeys:getStatus'),
    setPaused: (paused: boolean) => ipcRenderer.invoke('hotkeys:setPaused', paused),
  },
  player: {
    onRemoteAction: (cb: (action: string) => void) => onChannel('player:remoteAction', cb as (...args: unknown[]) => void),
  },
  notify: (title: string, body: string) => ipcRenderer.invoke('system:notify', title, body),
  getAppVersion: () => ipcRenderer.invoke('system:version'),
  onMaximizedChange: (cb: (isMax: boolean) => void) => onChannel('window:maximized', cb as (...args: unknown[]) => void),
});
