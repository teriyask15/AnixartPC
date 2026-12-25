import React, { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  ExternalLink,
  Gamepad2,
  Keyboard,
  Palette,
  PictureInPicture2,
  Play,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { useApp } from '../stores/appStore';
import { formatAcceleratorForDisplay, keyboardEventToAccelerator } from '../utils/hotkeyFormat';
import type {
  Anime4KPreset,
  DetectedPlayer,
  GlobalHotkeysSettings,
  GlobalHotkeyStatusMap,
  MiniPlayerPreset,
  MirrorStatus,
  SnapCorner,
  ThemeMode,
} from '../api/types';

type HotkeyActionKey = Exclude<keyof GlobalHotkeysSettings, 'enabled'>;

const HOTKEY_ROWS: Array<{ key: HotkeyActionKey; label: string }> = [
  { key: 'playPause', label: 'Пауза / Воспроизведение' },
  { key: 'nextEpisode', label: 'Следующая серия' },
  { key: 'prevEpisode', label: 'Предыдущая серия' },
  { key: 'skipOpening', label: 'Пропустить опенинг' },
  { key: 'seekBack', label: 'Перемотка −5 сек' },
  { key: 'seekForward', label: 'Перемотка +5 сек' },
  { key: 'toggleGhost', label: 'Режим Ghost (мини-плеер)' },
];

const DEFAULT_GLOBAL_HOTKEYS: GlobalHotkeysSettings = {
  enabled: true,
  playPause: 'CommandOrControl+Alt+Space',
  nextEpisode: 'CommandOrControl+Alt+Right',
  prevEpisode: 'CommandOrControl+Alt+Left',
  skipOpening: 'CommandOrControl+Alt+S',
  seekBack: '',
  seekForward: '',
  toggleGhost: 'CommandOrControl+Shift+G',
};

const ACCENTS = ['#f43f5e', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ec4899'];

export const SettingsPage: React.FC = () => {
  const { settings, updateSettings, updateState, toast } = useApp();
  const [detected, setDetected] = useState<DetectedPlayer[]>([]);
  const [mirrors, setMirrors] = useState<MirrorStatus[]>([]);
  const [checkingMirrors, setCheckingMirrors] = useState(false);
  const [hotkeyStatus, setHotkeyStatus] = useState<GlobalHotkeyStatusMap>({});
  const [recordingAction, setRecordingAction] = useState<HotkeyActionKey | null>(null);

  useEffect(() => {
    void window.anix.external.detect().then(setDetected);
    void window.anix.hotkeys.getStatus().then(setHotkeyStatus).catch(() => {});
    return () => {
      void window.anix.hotkeys.setPaused(false);
    };
  }, []);

  useEffect(() => {
    if (!recordingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRecordingAction(null);
        void window.anix.hotkeys.setPaused(false);
        return;
      }
      const accel = keyboardEventToAccelerator(e);
      if (!accel) return;
      const gh = settings.globalHotkeys ?? DEFAULT_GLOBAL_HOTKEYS;
      void (async () => {
        await updateSettings({ globalHotkeys: { ...gh, [recordingAction]: accel } });
        await window.anix.hotkeys.setPaused(false);
        const st = await window.anix.hotkeys.getStatus();
        setHotkeyStatus(st);
        setRecordingAction(null);
        toast(`Назначено: ${formatAcceleratorForDisplay(accel)}`, 'success');
      })();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [recordingAction, settings.globalHotkeys, updateSettings, toast]);

  const startRecording = (action: HotkeyActionKey) => {
    if (recordingAction === action) {
      setRecordingAction(null);
      void window.anix.hotkeys.setPaused(false);
      return;
    }
    setRecordingAction(action);
    void window.anix.hotkeys.setPaused(true);
  };

  const clearHotkey = async (action: HotkeyActionKey) => {
    const gh = settings.globalHotkeys ?? DEFAULT_GLOBAL_HOTKEYS;
    await updateSettings({ globalHotkeys: { ...gh, [action]: '' } });
    const st = await window.anix.hotkeys.getStatus();
    setHotkeyStatus(st);
  };

  const resetHotkeys = async () => {
    setRecordingAction(null);
    await window.anix.hotkeys.setPaused(false);
    await updateSettings({ globalHotkeys: DEFAULT_GLOBAL_HOTKEYS });
    const st = await window.anix.hotkeys.getStatus();
    setHotkeyStatus(st);
    toast('Глобальные клавиши сброшены по умолчанию', 'info');
  };

  const checkMirrors = async () => {
    setCheckingMirrors(true);
    try {
      const res = await window.anix.checkMirrors();
      setMirrors(res);
    } finally {
      setCheckingMirrors(false);
    }
  };

  const mp = settings.miniPlayer;

  return (
    <div className="p-6 max-w-[980px] mx-auto space-y-6">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <Settings size={20} className="text-[var(--accent)]" /> Настройки Anixart PC
      </h1>

      {/* Appearance */}
      <section className="surface-card p-5 space-y-4">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Palette size={16} className="text-[var(--accent)]" /> Оформление
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              ['dark', 'Тёмная'],
              ['amoled', 'AMOLED'],
              ['midnight', 'Midnight'],
              ['light', 'Светлая'],
            ] as Array<[ThemeMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => void updateSettings({ theme: id })}
              className={`py-2 rounded-xl text-xs font-semibold cursor-pointer border ${
                settings.theme === id
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--bg-input)] border-[var(--border)] text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-[var(--text-secondary)]">Акцентный цвет:</span>
          {ACCENTS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => void updateSettings({ accentColor: c })}
              style={{ backgroundColor: c }}
              className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                settings.accentColor === c ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
              }`}
            />
          ))}
        </div>

        <label className="flex items-center justify-between text-xs">
          <span>Компактные карточки каталога</span>
          <input
            type="checkbox"
            checked={settings.compactCards}
            onChange={(e) => void updateSettings({ compactCards: e.target.checked })}
          />
        </label>
      </section>

      {/* Flagship Mini-Player Settings */}
      <section className="surface-card p-5 space-y-4 border-[var(--accent)]/30">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <PictureInPicture2 size={16} className="text-[var(--accent)]" /> Плавающий мини-плеер (поверх окон)
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Размер окна по умолчанию</span>
            <select
              value={mp.defaultPreset}
              onChange={(e) =>
                void updateSettings({
                  miniPlayer: { ...mp, defaultPreset: e.target.value as MiniPlayerPreset },
                })
              }
              className="input-field w-full px-3 py-2 text-xs"
            >
              <option value="xs">XS — 320×180 (Ультра-компактный)</option>
              <option value="s">S — 426×240 (Маленький)</option>
              <option value="m">M — 560×315 (Средний)</option>
              <option value="l">L — 720×405 (Большой)</option>
              <option value="xl">XL — 960×540 (Кино-мини)</option>
              <option value="custom">Свой размер ({mp.customWidth}×{mp.customHeight})</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Стартовый угол экрана</span>
            <select
              value={mp.snapCorner}
              onChange={(e) =>
                void updateSettings({
                  miniPlayer: { ...mp, snapCorner: e.target.value as SnapCorner },
                })
              }
              className="input-field w-full px-3 py-2 text-xs"
            >
              <option value="bottom-right">Нижний правый ↘</option>
              <option value="bottom-left">Нижний левый ↙</option>
              <option value="top-right">Верхний правый ↗</option>
              <option value="top-left">Верхний левый ↖</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">Прозрачность мини-плеера</span>
            <span className="font-semibold">{Math.round(mp.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.35}
            max={1}
            step={0.05}
            value={mp.opacity}
            onChange={(e) =>
              void updateSettings({ miniPlayer: { ...mp, opacity: Number(e.target.value) } })
            }
            className="w-full"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Поверх всех окон</span>
            <input
              type="checkbox"
              checked={mp.alwaysOnTop}
              onChange={(e) =>
                void updateSettings({ miniPlayer: { ...mp, alwaysOnTop: e.target.checked } })
              }
            />
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Фиксировать пропорции 16:9</span>
            <input
              type="checkbox"
              checked={mp.lockAspectRatio}
              onChange={(e) =>
                void updateSettings({ miniPlayer: { ...mp, lockAspectRatio: e.target.checked } })
              }
            />
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>100% яркость при наведении</span>
            <input
              type="checkbox"
              checked={mp.fullOpacityOnHover}
              onChange={(e) =>
                void updateSettings({ miniPlayer: { ...mp, fullOpacityOnHover: e.target.checked } })
              }
            />
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Хоткей Ghost (сквозные клики)</span>
            <span className="font-mono text-[11px] text-[var(--accent)]">
              {formatAcceleratorForDisplay(settings.globalHotkeys?.toggleGhost ?? mp.ghostHotkey)}
            </span>
          </label>
        </div>
      </section>

      {/* Player & Anime4K */}
      <section className="surface-card p-5 space-y-4">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Play size={16} className="text-[var(--accent)]" /> Видеоплеер и Anime4K
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Качество по умолчанию</span>
            <select
              value={settings.defaultQuality}
              onChange={(e) => void updateSettings({ defaultQuality: e.target.value })}
              className="input-field w-full px-3 py-2 text-xs"
            >
              <option value="1080">1080p</option>
              <option value="720">720p</option>
              <option value="480">480p</option>
              <option value="360">360p</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Скорость по умолчанию</span>
            <select
              value={settings.playbackRate ?? 1}
              onChange={(e) => void updateSettings({ playbackRate: Number(e.target.value) })}
              className="input-field w-full px-3 py-2 text-xs"
            >
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Пропуск опенинга (сек)</span>
            <input
              type="number"
              min={15}
              max={180}
              value={settings.skipOpSeconds}
              onChange={(e) => void updateSettings({ skipOpSeconds: Number(e.target.value) || 85 })}
              className="input-field w-full px-3 py-2 text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[var(--text-secondary)]">Anime4K WebGPU</span>
            <select
              value={settings.anime4kPreset}
              onChange={(e) => void updateSettings({ anime4kPreset: e.target.value as Anime4KPreset })}
              className="input-field w-full px-3 py-2 text-xs"
            >
              <option value="off">Выключен</option>
              <option value="modeA">Mode A (Быстрый)</option>
              <option value="modeB">Mode B (Сбалансированный)</option>
              <option value="modeAA">Mode AA (Высокий)</option>
              <option value="cnnM">CNN M (Восстановление)</option>
            </select>
          </label>
        </div>
        <div className="space-y-2 text-xs">
          <label className="block space-y-1">
            <span className="text-[var(--text-secondary)]">Надпись кнопки пропуска опенинга</span>
            <input
              type="text"
              maxLength={24}
              value={settings.skipOpButtonLabel ?? ''}
              onChange={(e) => void updateSettings({ skipOpButtonLabel: e.target.value })}
              placeholder="Пропустить опенинг"
              className="input-field w-full px-3 py-2 text-xs"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {['Пропустить опенинг', 'Пропустить', 'Скип OP', `+${settings.skipOpSeconds}с`].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void updateSettings({ skipOpButtonLabel: preset })}
                className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                  (settings.skipOpButtonLabel?.trim() || 'Пропустить опенинг') === preset
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                    : 'bg-[var(--bg-input)] border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text)]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Автопереход к следующей серии</span>
            <input
              type="checkbox"
              checked={settings.autoNextEpisode}
              onChange={(e) => void updateSettings({ autoNextEpisode: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Синхронизировать просмотр с Anixart</span>
            <input
              type="checkbox"
              checked={settings.autoSyncWatched}
              onChange={(e) => void updateSettings({ autoSyncWatched: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Ambient Glow подсветка</span>
            <input
              type="checkbox"
              checked={settings.ambientGlow}
              onChange={(e) => void updateSettings({ ambientGlow: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Аппаратное ускорение GPU (отключите при зависании/артефактах окна — нужен перезапуск)</span>
            <input
              type="checkbox"
              checked={settings.hardwareAcceleration ?? true}
              onChange={(e) => {
                void updateSettings({ hardwareAcceleration: e.target.checked });
                toast('Перезапустите приложение, чтобы применить настройку GPU', 'info');
              }}
            />
          </label>
        </div>
      </section>

      {/* Global Hotkeys */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Keyboard size={16} className="text-[var(--accent)]" /> Глобальные горячие клавиши (поверх игр и других окон)
          </h2>
          <button
            type="button"
            onClick={() => void resetHotkeys()}
            className="btn-ghost px-3 py-1 text-[11px]"
          >
            Сбросить по умолчанию
          </button>
        </div>

        <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)] text-xs">
          <span>Включить глобальные комбинации (работают без фокуса на окне плеера)</span>
          <input
            type="checkbox"
            checked={settings.globalHotkeys?.enabled ?? true}
            onChange={(e) => {
              const gh = settings.globalHotkeys ?? DEFAULT_GLOBAL_HOTKEYS;
              void (async () => {
                await updateSettings({ globalHotkeys: { ...gh, enabled: e.target.checked } });
                const st = await window.anix.hotkeys.getStatus();
                setHotkeyStatus(st);
              })();
            }}
          />
        </label>

        <div className="space-y-2 text-xs">
          {HOTKEY_ROWS.map((row) => {
            const gh = settings.globalHotkeys ?? DEFAULT_GLOBAL_HOTKEYS;
            const accel = gh[row.key] || '';
            const isRecording = recordingAction === row.key;
            const st = hotkeyStatus[row.key];
            const conflict = Boolean(gh.enabled && accel && st && !st.registered && !isRecording);
            return (
              <div
                key={row.key}
                className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-input)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate">{row.label}</span>
                  {conflict && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-semibold">
                      Занято
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startRecording(row.key)}
                    className={`px-3 py-1.5 rounded-lg border font-mono text-[11px] cursor-pointer transition-colors min-w-[168px] text-center ${
                      isRecording
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white animate-pulse'
                        : accel
                          ? 'bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text)] hover:border-[var(--accent)]'
                          : 'bg-[var(--bg-card)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {isRecording ? 'Нажмите клавиши… (Esc)' : formatAcceleratorForDisplay(accel)}
                  </button>
                  {accel && (
                    <button
                      type="button"
                      title="Очистить"
                      onClick={() => void clearHotkey(row.key)}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 hover:bg-[var(--bg-card)] cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-[var(--text-muted)]">
          Нажмите на поле комбинации и задайте свою связку (например, <span className="font-mono">Ctrl + Alt + →</span> или <span className="font-mono">F9</span>). Обычные буквы требуют <span className="font-mono">Ctrl</span> / <span className="font-mono">Alt</span> / <span className="font-mono">Shift</span>, чтобы не мешать вводу текста; клавиши <span className="font-mono">F1–F24</span>, <span className="font-mono">Num 0–9</span> и медиа-клавиши можно назначать отдельно.
        </p>
      </section>

      {/* External Players & Discord RPC */}
      <section className="surface-card p-5 space-y-4">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <ExternalLink size={16} className="text-[var(--accent)]" /> Внешние плееры и интеграции
        </h2>
        <div className="text-xs text-[var(--text-secondary)]">
          Обнаруженные плееры:{' '}
          {detected.length ? detected.map((d) => d.name).join(', ') : 'не найдены в стандартных папках'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <select
            value={settings.externalPlayer}
            onChange={(e) =>
              void updateSettings({ externalPlayer: e.target.value as typeof settings.externalPlayer })
            }
            className="input-field px-3 py-2 text-xs"
          >
            <option value="auto">Автовыбор</option>
            <option value="mpv">MPV Player</option>
            <option value="vlc">VLC Media Player</option>
            <option value="potplayer">PotPlayer</option>
            <option value="custom">Свой путь...</option>
          </select>
          <button
            type="button"
            onClick={async () => {
              const p = await window.anix.external.pickExecutable();
              if (p) {
                await updateSettings({ externalPlayer: 'custom', externalPlayerPath: p });
                toast(`Выбран: ${p}`, 'success');
              }
            }}
            className="btn-ghost px-3 py-2 text-xs"
          >
            Указать exe вручную...
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span className="flex items-center gap-1.5"><Gamepad2 size={14} /> Discord Rich Presence</span>
            <input
              type="checkbox"
              checked={settings.discordRpcEnabled}
              onChange={(e) => void updateSettings({ discordRpcEnabled: e.target.checked })}
            />
          </label>
          <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)]">
            <span>Сворачивать в системный трей</span>
            <input
              type="checkbox"
              checked={settings.minimizeToTray}
              onChange={(e) => void updateSettings({ minimizeToTray: e.target.checked })}
            />
          </label>
        </div>
      </section>

      {/* Auto-updates */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Download size={16} className="text-[var(--accent)]" /> Обновления приложения
          </h2>
          <span className="text-xs text-[var(--text-muted)] font-mono">
            v{updateState?.currentVersion || '1.0.0'}
          </span>
        </div>

        <label className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-input)] text-xs">
          <span>Автоматически проверять и скачивать обновления</span>
          <input
            type="checkbox"
            checked={settings.autoUpdate}
            onChange={(e) => void updateSettings({ autoUpdate: e.target.checked })}
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-[var(--text-secondary)]">
            Репозиторий GitHub для обновлений (`owner/repo`)
          </span>
          <input
            value={settings.updateRepo}
            onChange={(e) => void updateSettings({ updateRepo: e.target.value })}
            placeholder={updateState?.configuredRepo || 'teriyask15/AnixartPC'}
            className="input-field w-full px-3 py-2 text-xs font-mono"
          />
        </label>

        {updateState?.status === 'downloading' && (
          <div className="space-y-1">
            <div className="h-2 rounded-full bg-[var(--bg-input)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-200"
                style={{ width: `${updateState.percent ?? 0}%` }}
              />
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {updateState.message || `Загрузка: ${updateState.percent ?? 0}%`}
            </div>
          </div>
        )}

        {updateState?.message && updateState.status !== 'downloading' && (
          <div
            className={`text-xs ${
              updateState.status === 'error'
                ? 'text-rose-400'
                : updateState.status === 'downloaded'
                  ? 'text-emerald-400 font-semibold'
                  : 'text-[var(--text-secondary)]'
            }`}
          >
            {updateState.message}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={updateState?.status === 'checking' || updateState?.status === 'downloading'}
            onClick={() => void window.anix.updater.check()}
            className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <RefreshCw size={13} className={updateState?.status === 'checking' ? 'animate-spin' : ''} />
            Проверить обновления
          </button>

          {updateState?.status === 'available' && (
            <button
              type="button"
              onClick={() => void window.anix.updater.download()}
              className="btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
            >
              <Download size={13} /> Скачать v{updateState.latestVersion}
            </button>
          )}

          {updateState?.status === 'downloaded' && (
            <button
              type="button"
              onClick={() => void window.anix.updater.install()}
              className="btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs bg-emerald-600"
            >
              <RefreshCw size={13} /> Обновить и перезапустить v{updateState.latestVersion}
            </button>
          )}
        </div>
      </section>

      {/* API Mirrors */}
      <section className="surface-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Activity size={16} className="text-[var(--accent)]" /> Серверы и зеркала API
          </h2>
          <button
            type="button"
            disabled={checkingMirrors}
            onClick={() => void checkMirrors()}
            className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <RefreshCw size={13} className={checkingMirrors ? 'animate-spin' : ''} /> Проверить пинг
          </button>
        </div>
        <input
          value={settings.apiMirrorUrl}
          onChange={(e) => void updateSettings({ apiMirrorUrl: e.target.value })}
          className="input-field w-full px-3 py-2 text-xs font-mono"
        />
        {mirrors.length > 0 && (
          <div className="space-y-1.5 text-xs">
            {mirrors.map((m) => (
              <button
                key={m.url}
                type="button"
                onClick={() => {
                  void updateSettings({ apiMirrorUrl: m.url });
                  toast(`Активное зеркало: ${m.url}`, 'success');
                }}
                className="w-full flex items-center justify-between p-2 rounded-lg bg-[var(--bg-input)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
              >
                <span className="font-mono">{m.url}</span>
                <span className={m.ok ? 'text-emerald-400 font-semibold' : 'text-rose-400'}>
                  {m.ok ? `OK • ${m.latencyMs} мс` : `Ошибка (${m.error || m.status})`}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
