import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { AppStorage, MiniPlayerPreset, SnapCorner } from './storage';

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

export const MINIPLAYER_PRESETS: Record<Exclude<MiniPlayerPreset, 'custom'>, { width: number; height: number; label: string }> = {
  xs: { width: 320, height: 180, label: 'XS' },
  s: { width: 426, height: 240, label: 'S' },
  m: { width: 560, height: 315, label: 'M' },
  l: { width: 720, height: 405, label: 'L' },
  xl: { width: 960, height: 540, label: 'XL' },
};

export interface WorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function clampAspect16x9(width: number, height: number, minW = 240, maxW = 1280): { width: number; height: number } {
  const w = Math.max(minW, Math.min(maxW, Math.round(width)));
  return { width: w, height: Math.max(135, Math.round((w * 9) / 16)) };
}

export function computeSnapPosition(
  workArea: WorkArea,
  width: number,
  height: number,
  corner: SnapCorner,
  margin = 16,
): { x: number; y: number } {
  const left = workArea.x + margin;
  const right = workArea.x + workArea.width - width - margin;
  const top = workArea.y + margin;
  const bottom = workArea.y + workArea.height - height - margin;

  switch (corner) {
    case 'top-left':
      return { x: Math.round(left), y: Math.round(top) };
    case 'top-right':
      return { x: Math.round(Math.max(left, right)), y: Math.round(top) };
    case 'bottom-left':
      return { x: Math.round(left), y: Math.round(Math.max(top, bottom)) };
    case 'bottom-right':
    default:
      return { x: Math.round(Math.max(left, right)), y: Math.round(Math.max(top, bottom)) };
  }
}

export function resolvePresetSize(
  preset: MiniPlayerPreset,
  customWidth: number,
  customHeight: number,
  lockAspect: boolean,
): { width: number; height: number } {
  if (preset === 'custom') {
    if (lockAspect) return clampAspect16x9(customWidth, customHeight);
    return {
      width: Math.max(240, Math.min(1280, Math.round(customWidth))),
      height: Math.max(135, Math.min(720, Math.round(customHeight))),
    };
  }
  return { width: MINIPLAYER_PRESETS[preset].width, height: MINIPLAYER_PRESETS[preset].height };
}

export class MiniPlayerManager {
  public window: BrowserWindow | null = null;
  private currentPayload: MiniPlayerPayload | null = null;
  private isGhostMode = false;
  private isHovered = false;
  private appliedOpacity = 1;
  private lastSyncState: MiniPlayerSyncState | null = null;
  private returnedToMain = false;
  private onReturnCallback: ((payload: MiniPlayerPayload) => void) | null = null;
  private onStatusChange: ((open: boolean, ghost: boolean) => void) | null = null;
  private onCloseCallback: ((state: MiniPlayerSyncState | null) => void) | null = null;

  constructor(
    private storage: AppStorage,
    private isDev: boolean,
    private preloadPath: string,
    private iconPath: string,
  ) {}

  public setCallbacks(
    onReturn: (payload: MiniPlayerPayload) => void,
    onStatus: (open: boolean, ghost: boolean) => void,
    onClose?: (state: MiniPlayerSyncState | null) => void,
  ): void {
    this.onReturnCallback = onReturn;
    this.onStatusChange = onStatus;
    this.onCloseCallback = onClose ?? null;
  }

  public updateSyncState(state: MiniPlayerSyncState): void {
    this.lastSyncState = state;
    if (this.currentPayload && this.currentPayload.releaseId === state.releaseId) {
      this.currentPayload = {
        ...this.currentPayload,
        episodeIndex: state.episodeIndex,
        currentTime: state.currentTime,
        duration: state.duration,
        playbackRate: state.playbackRate,
      };
    }
  }

  public isOpen(): boolean {
    return this.window !== null && !this.window.isDestroyed();
  }

  public getGhostMode(): boolean {
    return this.isGhostMode;
  }

  public open(payload: MiniPlayerPayload): void {
    this.currentPayload = payload;
    this.returnedToMain = false;
    this.lastSyncState = {
      releaseId: payload.releaseId,
      typeId: payload.typeId,
      sourceId: payload.sourceId,
      episodeIndex: payload.episodeIndex,
      episodePosition: payload.episodes[payload.episodeIndex]?.position ?? 0,
      currentTime: payload.currentTime,
      duration: payload.duration ?? 0,
      playbackRate: payload.playbackRate,
    };
    const mp = this.storage.settings.miniPlayer;

    const size = payload.preset
      ? resolvePresetSize(payload.preset, mp.customWidth, mp.customHeight, mp.lockAspectRatio)
      : mp.lastWidth && mp.lastHeight
        ? { width: mp.lastWidth, height: mp.lastHeight }
        : resolvePresetSize(mp.defaultPreset, mp.customWidth, mp.customHeight, mp.lockAspectRatio);

    if (this.isOpen() && this.window) {
      if (payload.preset) {
        this.applyPreset(payload.preset);
      }
      this.window.show();
      if (!this.window.webContents.isLoading()) {
        this.window.webContents.send('miniplayer:load', payload);
      }
      this.window.focus();
      this.onStatusChange?.(true, this.isGhostMode);
      return;
    }

    const primaryDisplay = screen.getPrimaryDisplay();
    const defaultPos = computeSnapPosition(primaryDisplay.workArea, size.width, size.height, mp.snapCorner);
    let x = typeof mp.lastX === 'number' && !payload.preset ? mp.lastX : defaultPos.x;
    let y = typeof mp.lastY === 'number' && !payload.preset ? mp.lastY : defaultPos.y;
    // Clamp saved position inside its matching display workArea so window can never spawn off-screen
    const targetWa = screen.getDisplayMatching({ x, y, width: size.width, height: size.height }).workArea;
    x = Math.round(Math.max(targetWa.x + 8, Math.min(targetWa.x + targetWa.width - size.width - 8, x)));
    y = Math.round(Math.max(targetWa.y + 8, Math.min(targetWa.y + targetWa.height - size.height - 8, y)));

    this.window = new BrowserWindow({
      width: size.width,
      height: size.height,
      minWidth: 240,
      minHeight: 135,
      x,
      y,
      frame: false,
      resizable: true,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: mp.skipTaskbar,
      alwaysOnTop: mp.alwaysOnTop,
      backgroundColor: '#09090d',
      icon: this.iconPath,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        sandbox: false,
      },
    });

    if (mp.alwaysOnTop) {
      this.window.setAlwaysOnTop(true, 'screen-saver');
    }
    if (mp.lockAspectRatio) {
      this.window.setAspectRatio(16 / 9);
    }
    this.isGhostMode = false;
    this.appliedOpacity = 1;
    this.applyEffectiveOpacity();

    if (this.isDev) {
      void this.window.loadURL('http://localhost:5173/miniplayer.html');
    } else {
      void this.window.loadFile(path.join(__dirname, '../dist/miniplayer.html'));
    }

    this.window.once('ready-to-show', () => {
      this.window?.show();
      this.onStatusChange?.(true, this.isGhostMode);
    });

    let saveTimer: NodeJS.Timeout | null = null;
    const scheduleSaveBounds = () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (!this.isOpen() || !this.window) return;
        const b = this.window.getBounds();
        this.storage.updateSettings({
          miniPlayer: {
            ...this.storage.settings.miniPlayer,
            lastX: b.x,
            lastY: b.y,
            lastWidth: b.width,
            lastHeight: b.height,
          },
        });
      }, 300);
    };

    this.window.on('resize', scheduleSaveBounds);
    this.window.on('move', scheduleSaveBounds);

    this.window.on('closed', () => {
      const closedState = this.lastSyncState;
      const wasReturn = this.returnedToMain;
      this.window = null;
      this.isGhostMode = false;
      this.isHovered = false;
      this.returnedToMain = false;
      this.onStatusChange?.(false, false);
      if (!wasReturn) {
        this.onCloseCallback?.(closedState);
      }
    });
  }

  public getPendingPayload(): MiniPlayerPayload | null {
    return this.currentPayload;
  }

  public applyPreset(preset: MiniPlayerPreset): { width: number; height: number } | null {
    if (!this.isOpen() || !this.window) return null;
    const mp = this.storage.settings.miniPlayer;
    const { width, height } = resolvePresetSize(preset, mp.customWidth, mp.customHeight, mp.lockAspectRatio);
    const bounds = this.window.getBounds();
    const wa = screen.getDisplayMatching(bounds).workArea;

    // Smart edge anchoring based on which half of screen the window is currently in
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    const anchorRight = centerX > wa.x + wa.width / 2;
    const anchorBottom = centerY > wa.y + wa.height / 2;

    let nx = anchorRight ? bounds.x + bounds.width - width : bounds.x;
    let ny = anchorBottom ? bounds.y + bounds.height - height : bounds.y;
    nx = Math.round(Math.max(wa.x + 8, Math.min(wa.x + wa.width - width - 8, nx)));
    ny = Math.round(Math.max(wa.y + 8, Math.min(wa.y + wa.height - height - 8, ny)));

    // Temporarily release aspect ratio lock while resizing so Windows doesn't fight setBounds
    this.window.setAspectRatio(0);
    this.window.setBounds({ x: nx, y: ny, width, height }, false);
    if (mp.lockAspectRatio) {
      this.window.setAspectRatio(16 / 9);
    }

    this.storage.updateSettings({
      miniPlayer: {
        ...mp,
        defaultPreset: preset,
        lastWidth: width,
        lastHeight: height,
        lastX: nx,
        lastY: ny,
      },
    });
    return { width, height };
  }

  public setCustomSize(width: number, height: number): { width: number; height: number } | null {
    const mp = this.storage.settings.miniPlayer;
    const size = resolvePresetSize('custom', width, height, mp.lockAspectRatio);
    this.storage.updateSettings({
      miniPlayer: {
        ...mp,
        defaultPreset: 'custom',
        customWidth: size.width,
        customHeight: size.height,
        lastWidth: size.width,
        lastHeight: size.height,
      },
    });
    if (this.isOpen() && this.window) {
      const b = this.window.getBounds();
      this.window.setAspectRatio(0);
      this.window.setBounds({ x: b.x, y: b.y, width: size.width, height: size.height }, false);
      if (mp.lockAspectRatio) {
        this.window.setAspectRatio(16 / 9);
      }
    }
    return size;
  }

  public snapToCorner(corner: SnapCorner): void {
    if (!this.isOpen() || !this.window) return;
    const b = this.window.getBounds();
    const display = screen.getDisplayMatching(b);
    const pos = computeSnapPosition(display.workArea, b.width, b.height, corner);
    this.window.setPosition(pos.x, pos.y, false);
    this.storage.updateSettings({
      miniPlayer: {
        ...this.storage.settings.miniPlayer,
        snapCorner: corner,
        lastX: pos.x,
        lastY: pos.y,
      },
    });
  }

  public setOpacity(opacity: number): number {
    const clamped = Math.max(0.35, Math.min(1, Number(opacity) || 1));
    this.storage.updateSettings({
      miniPlayer: {
        ...this.storage.settings.miniPlayer,
        opacity: clamped,
      },
    });
    this.applyEffectiveOpacity();
    return clamped;
  }

  public setHovered(hovered: boolean): void {
    this.isHovered = hovered;
    this.applyEffectiveOpacity();
  }

  private applyEffectiveOpacity(): void {
    if (!this.isOpen() || !this.window) return;
    const mp = this.storage.settings.miniPlayer;
    const effective = Math.max(
      0.35,
      Math.min(1, this.isHovered && mp.fullOpacityOnHover && !this.isGhostMode ? 1 : mp.opacity),
    );
    if (Math.abs(effective - this.appliedOpacity) < 0.005) return;
    this.appliedOpacity = effective;
    this.window.setOpacity(effective);
  }

  public setAlwaysOnTop(value: boolean): boolean {
    this.storage.updateSettings({
      miniPlayer: {
        ...this.storage.settings.miniPlayer,
        alwaysOnTop: value,
      },
    });
    if (this.isOpen() && this.window) {
      this.window.setAlwaysOnTop(value, value ? 'screen-saver' : 'normal');
    }
    return value;
  }

  public setLockAspectRatio(locked: boolean): boolean {
    this.storage.updateSettings({
      miniPlayer: {
        ...this.storage.settings.miniPlayer,
        lockAspectRatio: locked,
      },
    });
    if (this.isOpen() && this.window) {
      this.window.setAspectRatio(locked ? 16 / 9 : 0);
    }
    return locked;
  }

  public setGhostMode(enabled: boolean): boolean {
    this.isGhostMode = enabled;
    if (this.isOpen() && this.window) {
      this.window.setIgnoreMouseEvents(enabled, { forward: true });
      this.window.webContents.send('miniplayer:ghost', enabled);
      this.applyEffectiveOpacity();
    }
    this.onStatusChange?.(this.isOpen(), this.isGhostMode);
    return enabled;
  }

  public toggleGhostMode(): boolean {
    return this.setGhostMode(!this.isGhostMode);
  }

  public returnToMain(payload: MiniPlayerPayload): void {
    this.currentPayload = payload;
    this.returnedToMain = true;
    this.updateSyncState({
      releaseId: payload.releaseId,
      typeId: payload.typeId,
      sourceId: payload.sourceId,
      episodeIndex: payload.episodeIndex,
      episodePosition: payload.episodes[payload.episodeIndex]?.position ?? 0,
      currentTime: payload.currentTime,
      duration: payload.duration ?? 0,
      playbackRate: payload.playbackRate,
    });
    if (this.isOpen() && this.window) {
      this.window.close();
      this.window = null;
    }
    this.onReturnCallback?.(payload);
  }

  public close(finalState?: MiniPlayerSyncState): void {
    if (finalState) {
      this.updateSyncState(finalState);
    }
    if (this.isOpen() && this.window) {
      this.window.close();
      this.window = null;
    }
  }
}
