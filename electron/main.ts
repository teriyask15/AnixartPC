import { app, BrowserWindow, ipcMain, shell, dialog, globalShortcut } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { AppStorage, AppSettings, WatchProgressEntry, DubPreference, SavedAccount } from './storage';
import { AnixartService, AnixRequestPayload } from './anixartService';
import { parseEpisodeVideo } from './mediaParsers';
import { MediaProxyServer } from './mediaProxy';
import { MiniPlayerManager, MiniPlayerPayload, MiniPlayerSyncState } from './miniplayer';
import { DownloadManager, EnqueueDownloadInput } from './downloader';
import { detectExternalPlayers, launchExternalPlayer } from './externalPlayer';
import { DiscordRpcManager, DiscordActivityInput } from './discordRpc';
import { TrayManager } from './tray';
import { AppUpdaterManager } from './updater';

const isDev = process.argv.includes('--dev') || !app.isPackaged && process.env.VITE_DEV === '1';

// Prevent Windows DirectComposition/MPO video overlay swapchain freezes and visual artifacts
app.commandLine.appendSwitch('disable-direct-composition-video-overlays');

// Optional user setting to disable GPU hardware acceleration completely
try {
  const settingsPath = path.join(app.getPath('userData'), 'anixart-pc-data', 'settings.json');
  if (fs.existsSync(settingsPath)) {
    const raw = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw) as { hardwareAcceleration?: boolean };
    if (parsed.hardwareAcceleration === false) {
      app.disableHardwareAcceleration();
    }
  }
} catch {}

process.on('uncaughtException', (err) => {
  console.error('[Main] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Main] Unhandled rejection:', reason);
});

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;

const resolveAsset = (filename: string): string => {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', filename);
  }
  return path.join(__dirname, '../assets', filename);
};

const iconPath = resolveAsset('icon.png');
const trayIconPath = resolveAsset('tray.png');
const preloadPath = path.join(__dirname, 'preload.js');

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
}

let storage: AppStorage;
let anixart: AnixartService;
let proxy: MediaProxyServer;
let miniplayer: MiniPlayerManager;
let downloader: DownloadManager;
let discordRpc: DiscordRpcManager;
let tray: TrayManager;
let updater: AppUpdaterManager;

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#0c0c12',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Main] Renderer process gone:', details.reason);
    if (details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
  });

  if (isDev) {
    void mainWindow.loadURL('http://localhost:5173/index.html');
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false));

  mainWindow.on('minimize', () => {
    if (storage.settings.miniPlayer.autoOpenOnMinimize && miniplayer.isOpen()) {
      miniplayer.window?.show();
    }
  });

  mainWindow.on('close', (e) => {
    if (!isQuitting && storage.settings.minimizeToTray) {
      e.preventDefault();
      mainWindow?.hide();
      return;
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showMainWindow(): void {
  if (!mainWindow) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

let hotkeysPaused = false;
let hotkeyStatus: Record<string, { accelerator: string; registered: boolean }> = {};

function dispatchRemoteAction(action: string): void {
  if (miniplayer?.isOpen() && miniplayer.window && !miniplayer.window.isDestroyed()) {
    miniplayer.window.webContents.send('player:remoteAction', action);
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('player:remoteAction', action);
  }
}

function registerGlobalShortcuts(): void {
  globalShortcut.unregisterAll();
  hotkeyStatus = {};
  const gh = storage?.settings?.globalHotkeys;
  if (hotkeysPaused || !gh?.enabled) return;

  const entries: Array<[keyof typeof gh, string]> = [
    ['playPause', gh.playPause],
    ['nextEpisode', gh.nextEpisode],
    ['prevEpisode', gh.prevEpisode],
    ['skipOpening', gh.skipOpening],
    ['seekBack', gh.seekBack],
    ['seekForward', gh.seekForward],
    ['toggleGhost', gh.toggleGhost],
  ];

  for (const [action, rawAccel] of entries) {
    const accelerator = (rawAccel || '').trim();
    if (!accelerator) continue;
    try {
      const ok = globalShortcut.register(accelerator, () => {
        if (action === 'toggleGhost') {
          if (miniplayer.isOpen()) miniplayer.toggleGhostMode();
        } else {
          dispatchRemoteAction(action);
        }
      });
      hotkeyStatus[action] = { accelerator, registered: ok };
      if (!ok) {
        console.warn(`[Shortcut] Already in use or unavailable (${action}): ${accelerator}`);
      }
    } catch (err) {
      hotkeyStatus[action] = { accelerator, registered: false };
      console.warn(`[Shortcut] Failed to register (${action}): ${accelerator}`, err);
    }
  }
}

function registerIpc(): void {
  // Window
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('window:close', () => {
    if (storage.settings.minimizeToTray) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });
  ipcMain.handle('window:setFullScreen', (_e, flag: boolean) => mainWindow?.setFullScreen(Boolean(flag)));

  // Anixart API
  ipcMain.handle('anixart:request', (_e, payload: AnixRequestPayload) => anixart.request(payload));
  ipcMain.handle('anixart:checkMirrors', () => anixart.checkMirrors());

  // Media parsing & proxy
  ipcMain.handle('media:parse', (_e, url: string, sourceName?: string) => parseEpisodeVideo(url, sourceName));
  ipcMain.handle('media:proxyInfo', () => proxy.getInfo());
  ipcMain.handle('media:buildStreamUrl', (_e, url: string, headers?: Record<string, string>) =>
    proxy.buildStreamUrl(url, headers),
  );
  ipcMain.handle('media:buildLocalUrl', (_e, id: string) => proxy.buildLocalUrl(id));

  // Storage
  ipcMain.handle('storage:getSettings', () => storage.settings);
  ipcMain.handle('storage:updateSettings', (_e, patch: Partial<AppSettings>) => {
    const prevRpc = storage.settings.discordRpcEnabled;
    const next = storage.updateSettings(patch);
    if (next.discordRpcEnabled !== prevRpc) {
      void discordRpc.setEnabled(next.discordRpcEnabled);
    }
    if (patch.globalHotkeys !== undefined || patch.miniPlayer?.ghostHotkey !== undefined) {
      registerGlobalShortcuts();
    }
    updater?.syncSettings();
    mainWindow?.webContents.send('storage:settingsUpdated', next);
    if (miniplayer?.isOpen() && miniplayer.window && !miniplayer.window.isDestroyed()) {
      miniplayer.window.webContents.send('storage:settingsUpdated', next);
    }
    return next;
  });
  ipcMain.handle('storage:getAccounts', () => ({
    accounts: storage.accounts,
    activeAccountId: storage.activeAccountId,
  }));
  ipcMain.handle('storage:upsertAccount', (_e, account: SavedAccount) => storage.upsertAccount(account));
  ipcMain.handle('storage:switchAccount', (_e, id: number | null) => storage.switchAccount(id));
  ipcMain.handle('storage:removeAccount', (_e, id: number) => storage.removeAccount(id));
  ipcMain.handle('storage:getProgress', () => storage.getProgressList());
  ipcMain.handle('storage:saveProgress', (_e, entry: WatchProgressEntry) => {
    storage.saveProgress(entry);
    mainWindow?.webContents.send('storage:progressUpdated', storage.getProgressList());
  });
  ipcMain.handle('storage:deleteProgress', (_e, releaseId: number) => {
    storage.deleteProgress(releaseId);
    mainWindow?.webContents.send('storage:progressUpdated', storage.getProgressList());
  });
  ipcMain.handle('storage:getDubPref', (_e, releaseId: number) => storage.getDubPref(releaseId));
  ipcMain.handle('storage:setDubPref', (_e, releaseId: number, pref: DubPreference) =>
    storage.setDubPref(releaseId, pref),
  );
  ipcMain.handle('storage:getSearchHistory', () => storage.searchHistory);
  ipcMain.handle('storage:addSearchHistory', (_e, query: string) => storage.addSearchHistory(query));
  ipcMain.handle('storage:clearSearchHistory', () => storage.clearSearchHistory());

  // Mini-player
  ipcMain.handle('miniplayer:open', (_e, payload: MiniPlayerPayload) => miniplayer.open(payload));
  ipcMain.handle('miniplayer:getPendingPayload', () => miniplayer.getPendingPayload());
  ipcMain.handle('miniplayer:applyPreset', (_e, preset) => miniplayer.applyPreset(preset));
  ipcMain.handle('miniplayer:setCustomSize', (_e, w: number, h: number) => miniplayer.setCustomSize(w, h));
  ipcMain.handle('miniplayer:snapToCorner', (_e, corner) => miniplayer.snapToCorner(corner));
  ipcMain.handle('miniplayer:setOpacity', (_e, opacity: number) => miniplayer.setOpacity(opacity));
  ipcMain.handle('miniplayer:setHovered', (_e, hovered: boolean) => miniplayer.setHovered(hovered));
  ipcMain.handle('miniplayer:setAlwaysOnTop', (_e, val: boolean) => miniplayer.setAlwaysOnTop(val));
  ipcMain.handle('miniplayer:setLockAspectRatio', (_e, locked: boolean) => miniplayer.setLockAspectRatio(locked));
  ipcMain.handle('miniplayer:setGhostMode', (_e, enabled: boolean) => miniplayer.setGhostMode(enabled));
  ipcMain.handle('miniplayer:toggleGhostMode', () => miniplayer.toggleGhostMode());
  ipcMain.handle('miniplayer:syncState', (_e, state: MiniPlayerSyncState) => miniplayer.updateSyncState(state));
  ipcMain.handle('miniplayer:returnToMain', (_e, payload: MiniPlayerPayload) => miniplayer.returnToMain(payload));
  ipcMain.handle('miniplayer:close', (_e, finalState?: MiniPlayerSyncState) => miniplayer.close(finalState));
  ipcMain.handle('miniplayer:isOpen', () => miniplayer.isOpen());

  // Downloads
  ipcMain.handle('downloads:list', () => downloader.list());
  ipcMain.handle('downloads:enqueue', (_e, input: EnqueueDownloadInput) => downloader.enqueue(input));
  ipcMain.handle('downloads:cancel', (_e, id: string) => downloader.cancel(id));
  ipcMain.handle('downloads:retry', (_e, id: string) => downloader.retry(id));
  ipcMain.handle('downloads:remove', (_e, id: string, delFile = true) => downloader.remove(id, delFile));
  ipcMain.handle('downloads:openFolder', () => shell.openPath(storage.getDownloadsDir()));

  // External player & shell
  ipcMain.handle('external:detect', () => detectExternalPlayers());
  ipcMain.handle('external:launch', (_e, options) => launchExternalPlayer(options));
  ipcMain.handle('shell:openUrl', (_e, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      return shell.openExternal(url);
    }
  });
  ipcMain.handle('dialog:pickExecutable', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Выберите видеоплеер',
      filters: [{ name: 'Executable', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  // Discord & System
  ipcMain.handle('discord:setActivity', (_e, input: DiscordActivityInput | null) =>
    discordRpc.setActivity(input),
  );
  ipcMain.handle('system:notify', (_e, title: string, body: string) => tray.notify(title, body));
  ipcMain.handle('system:version', () => app.getVersion());

  // Global hotkeys status & recorder pause
  ipcMain.handle('hotkeys:getStatus', () => hotkeyStatus);
  ipcMain.handle('hotkeys:setPaused', (_e, paused: boolean) => {
    hotkeysPaused = Boolean(paused);
    registerGlobalShortcuts();
  });

  // Auto-updater
  ipcMain.handle('updater:getState', () => updater.getState());
  ipcMain.handle('updater:check', () => updater.check(false));
  ipcMain.handle('updater:download', () => updater.download());
  ipcMain.handle('updater:install', () => {
    updater.installNow(() => {
      isQuitting = true;
      mainWindow?.removeAllListeners('close');
      miniplayer?.close();
      tray?.destroy();
      proxy?.stop();
    });
  });
}

app.on('child-process-gone', (_event, details) => {
  if (details.type === 'GPU') {
    console.warn('[Main] GPU process gone:', details.reason, 'exitCode=', details.exitCode);
    setTimeout(() => {
      try {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.invalidate();
        if (miniplayer?.window && !miniplayer.window.isDestroyed()) miniplayer.window.webContents.invalidate();
      } catch {}
    }, 250);
  }
});

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(async () => {
  storage = new AppStorage(app.getPath('userData'));
  anixart = new AnixartService(storage);
  proxy = new MediaProxyServer(storage);
  await proxy.start();

  downloader = new DownloadManager(storage);
  downloader.setOnUpdate((list) => {
    mainWindow?.webContents.send('downloads:update', list);
  });

  discordRpc = new DiscordRpcManager();
  if (storage.settings.discordRpcEnabled) {
    void discordRpc.setEnabled(true);
  }

  miniplayer = new MiniPlayerManager(storage, isDev, preloadPath, iconPath);
  miniplayer.setCallbacks(
    (payload) => {
      showMainWindow();
      mainWindow?.webContents.send('miniplayer:returned', payload);
    },
    (open, ghost) => {
      mainWindow?.webContents.send('miniplayer:status', { open, ghost });
    },
    (state) => {
      mainWindow?.webContents.send('miniplayer:closed', state);
    },
  );

  tray = new TrayManager(trayIconPath, {
    onShowMain: () => showMainWindow(),
    onToggleMini: () => {
      if (miniplayer.isOpen()) {
        miniplayer.window?.show();
        miniplayer.window?.focus();
      } else {
        const last = miniplayer.getPendingPayload();
        if (last) miniplayer.open(last);
        else showMainWindow();
      }
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });
  tray.init();

  updater = new AppUpdaterManager(storage);
  updater.setOnChange((state) => {
    mainWindow?.webContents.send('updater:status', state);
  });

  registerIpc();
  registerGlobalShortcuts();
  createMainWindow();
  updater.scheduleStartupCheck();
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  proxy?.stop();
  tray?.destroy();
  void discordRpc?.disconnect();
});

app.on('window-all-closed', () => {
  if (!storage?.settings?.minimizeToTray || isQuitting) {
    app.quit();
  }
});
