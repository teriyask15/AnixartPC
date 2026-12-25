import { Tray, Menu, nativeImage, Notification } from 'electron';

export class TrayManager {
  private tray: Tray | null = null;

  constructor(
    private iconPath: string,
    private actions: {
      onShowMain: () => void;
      onToggleMini: () => void;
      onQuit: () => void;
    },
  ) {}

  public init(): void {
    if (this.tray) return;
    try {
      const icon = nativeImage.createFromPath(this.iconPath);
      this.tray = new Tray(icon);
      this.tray.setToolTip('Anixart PC');
      this.tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Открыть Anixart PC', click: () => this.actions.onShowMain() },
          { label: 'Мини-плеер', click: () => this.actions.onToggleMini() },
          { type: 'separator' },
          { label: 'Выход', click: () => this.actions.onQuit() },
        ]),
      );
      this.tray.on('double-click', () => this.actions.onShowMain());
    } catch (err) {
      console.warn('[Tray] Failed to create tray icon:', err);
    }
  }

  public notify(title: string, body: string): void {
    try {
      if (Notification.isSupported()) {
        const n = new Notification({ title, body, icon: this.iconPath });
        n.on('click', () => this.actions.onShowMain());
        n.show();
      }
    } catch {
      // Ignore notification errors
    }
  }

  public destroy(): void {
    this.tray?.destroy();
    this.tray = null;
  }
}
