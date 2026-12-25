import { app } from 'electron';
import { AppStorage } from './storage';

export type UpdateStatusKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'not-available'
  | 'error';

export interface UpdateState {
  status: UpdateStatusKind;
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

interface ParsedRepo {
  owner: string;
  repo: string;
}

const DEFAULT_REPO: ParsedRepo = { owner: 'teriyask15', repo: 'AnixartPC' };

function parseRepoString(raw: string | undefined): ParsedRepo | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  if (parts[0] === 'YOUR_GITHUB_USERNAME') return null;
  return { owner: parts[0], repo: parts[1] };
}

function readPackagePublishRepo(): ParsedRepo | null {
  try {
    const pkg = require('../package.json') as {
      build?: { publish?: Array<{ provider?: string; owner?: string; repo?: string }> };
    };
    const pub = pkg?.build?.publish?.[0];
    if (pub?.provider === 'github' && pub.owner && pub.repo) {
      return parseRepoString(`${pub.owner}/${pub.repo}`);
    }
  } catch {}
  return null;
}

function normalizeReleaseNotes(notes: unknown): string | undefined {
  if (!notes) return undefined;
  if (typeof notes === 'string') return notes.replace(/<[^>]+>/g, '').trim().slice(0, 600);
  if (Array.isArray(notes)) {
    return notes
      .map((n) => (typeof n === 'object' && n && 'note' in n ? String((n as { note?: unknown }).note || '') : ''))
      .filter(Boolean)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim()
      .slice(0, 600);
  }
  return undefined;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export class AppUpdaterManager {
  private state: UpdateState;
  private onChange: ((state: UpdateState) => void) | null = null;
  private autoUpdater: import('electron-updater').AppUpdater | null = null;
  private listenersAttached = false;

  constructor(private storage: AppStorage) {
    const repo = this.resolveRepo();
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      configuredRepo: repo ? `${repo.owner}/${repo.repo}` : '',
      isPackaged: app.isPackaged,
    };
  }

  public setOnChange(cb: (state: UpdateState) => void): void {
    this.onChange = cb;
  }

  public getState(): UpdateState {
    const repo = this.resolveRepo();
    return {
      ...this.state,
      configuredRepo: repo ? `${repo.owner}/${repo.repo}` : '',
      isPackaged: app.isPackaged,
    };
  }

  private emit(patch: Partial<UpdateState>): void {
    const repo = this.resolveRepo();
    this.state = {
      ...this.state,
      ...patch,
      currentVersion: app.getVersion(),
      configuredRepo: repo ? `${repo.owner}/${repo.repo}` : '',
      isPackaged: app.isPackaged,
    };
    this.onChange?.(this.state);
  }

  public resolveRepo(): ParsedRepo {
    return parseRepoString(this.storage.settings.updateRepo) ?? readPackagePublishRepo() ?? DEFAULT_REPO;
  }

  private ensureAutoUpdater(): import('electron-updater').AppUpdater | null {
    if (!app.isPackaged) return null;
    if (!this.autoUpdater) {
      const mod = require('electron-updater') as typeof import('electron-updater');
      this.autoUpdater = mod.autoUpdater;
    }

    if (!this.listenersAttached && this.autoUpdater) {
      this.listenersAttached = true;
      this.autoUpdater.autoDownload = this.storage.settings.autoUpdate;
      this.autoUpdater.autoInstallOnAppQuit = true;
      this.autoUpdater.allowPrerelease = false;

      this.autoUpdater.on('checking-for-update', () => {
        this.emit({ status: 'checking', message: 'Проверка обновлений...' });
      });

      this.autoUpdater.on('update-available', (info) => {
        this.emit({
          status: 'available',
          latestVersion: info.version,
          releaseNotes: normalizeReleaseNotes(info.releaseNotes),
          message: `Доступна новая версия v${info.version}`,
        });
      });

      this.autoUpdater.on('update-not-available', () => {
        this.emit({
          status: 'not-available',
          latestVersion: app.getVersion(),
          percent: undefined,
          message: 'У вас установлена последняя версия',
        });
      });

      this.autoUpdater.on('download-progress', (p) => {
        this.emit({
          status: 'downloading',
          percent: Math.round(p.percent),
          bytesPerSecond: p.bytesPerSecond,
          transferred: p.transferred,
          total: p.total,
          message: `Скачивание обновления: ${Math.round(p.percent)}%`,
        });
      });

      this.autoUpdater.on('update-downloaded', (info) => {
        this.emit({
          status: 'downloaded',
          latestVersion: info.version,
          releaseNotes: normalizeReleaseNotes(info.releaseNotes),
          percent: 100,
          message: `Обновление v${info.version} готово к установке`,
        });
      });

      this.autoUpdater.on('error', (err) => {
        this.emit({
          status: 'error',
          message: err?.message || 'Ошибка при проверке обновлений',
        });
      });
    }

    return this.autoUpdater;
  }

  public syncSettings(): void {
    if (this.autoUpdater) {
      this.autoUpdater.autoDownload = this.storage.settings.autoUpdate;
    }
    this.emit({});
  }

  public scheduleStartupCheck(): void {
    if (!app.isPackaged || !this.storage.settings.autoUpdate) return;
    setTimeout(() => {
      void this.check(true);
    }, 3000);
    setInterval(() => {
      if (this.storage.settings.autoUpdate) {
        void this.check(true);
      }
    }, 2 * 60 * 60 * 1000);
  }

  public async check(silent = false): Promise<UpdateState> {
    const repo = this.resolveRepo();
    if (!repo) {
      if (!silent) {
        this.emit({
          status: 'error',
          message: 'Укажите репозиторий GitHub (owner/repo) в настройках обновлений.',
        });
      }
      return this.getState();
    }

    // In dev/unpackaged mode, do a safe read-only check against GitHub Releases API
    if (!app.isPackaged) {
      this.emit({ status: 'checking', message: 'Проверка релизов на GitHub...' });
      try {
        const resp = await fetch(`https://api.github.com/repos/${repo.owner}/${repo.repo}/releases/latest`, {
          headers: { 'User-Agent': 'AnixartPC-Updater' },
        });
        if (!resp.ok) {
          this.emit({
            status: 'error',
            message: resp.status === 404
              ? 'Релиз на GitHub ещё не опубликован (404)'
              : `GitHub API: HTTP ${resp.status}`,
          });
          return this.getState();
        }
        const data = (await resp.json()) as { tag_name?: string; body?: string };
        const latest = (data.tag_name || '').replace(/^v/i, '');
        if (latest && compareSemver(latest, app.getVersion()) > 0) {
          this.emit({
            status: 'available',
            latestVersion: latest,
            releaseNotes: normalizeReleaseNotes(data.body),
            message: `Найдена v${latest} (автоустановка работает в установленном .exe)`,
          });
        } else {
          this.emit({
            status: 'not-available',
            latestVersion: app.getVersion(),
            message: 'У вас последняя версия',
          });
        }
      } catch (err) {
        this.emit({
          status: 'error',
          message: err instanceof Error ? err.message : 'Ошибка проверки GitHub Releases',
        });
      }
      return this.getState();
    }

    const updater = this.ensureAutoUpdater();
    if (!updater) return this.getState();

    try {
      updater.autoDownload = this.storage.settings.autoUpdate;
      updater.setFeedURL({
        provider: 'github',
        owner: repo.owner,
        repo: repo.repo,
      });
      await updater.checkForUpdates();
    } catch (err) {
      if (!silent) {
        this.emit({
          status: 'error',
          message: err instanceof Error ? err.message : 'Не удалось проверить обновления',
        });
      }
    }
    return this.getState();
  }

  public async download(): Promise<UpdateState> {
    if (!app.isPackaged) {
      this.emit({
        status: 'error',
        message: 'Автоматическое скачивание и установка работают в установленной .exe-версии.',
      });
      return this.getState();
    }
    const updater = this.ensureAutoUpdater();
    if (!updater) return this.getState();
    try {
      this.emit({ status: 'downloading', percent: 0, message: 'Подготовка к скачиванию...' });
      await updater.downloadUpdate();
    } catch (err) {
      this.emit({
        status: 'error',
        message: err instanceof Error ? err.message : 'Ошибка скачивания обновления',
      });
    }
    return this.getState();
  }

  public installNow(beforeQuit: () => void): void {
    if (!app.isPackaged || !this.autoUpdater) return;
    beforeQuit();
    // isSilent=true hides the NSIS wizard; isForceRunAfter=true relaunches straight to the main window
    this.autoUpdater.quitAndInstall(true, true);
  }
}
