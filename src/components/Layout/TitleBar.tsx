import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Download,
  Minus,
  PictureInPicture2,
  Search,
  Square,
  Copy,
  X,
  User,
} from 'lucide-react';
import { useApp } from '../../stores/appStore';

export const TitleBar: React.FC = () => {
  const {
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    navigate,
    setCommandOpen,
    unreadCount,
    downloads,
    profile,
    activeAccount,
    setAuthOpen,
    miniStatus,
    updateState,
  } = useApp();

  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    void window.anix.window.isMaximized().then(setMaximized);
    return window.anix.onMaximizedChange(setMaximized);
  }, []);

  const activeDownloads = downloads.filter((d) => d.status === 'downloading' || d.status === 'queued').length;

  return (
    <header className="app-drag h-11 shrink-0 flex items-center justify-between px-2.5 surface-glass border-b border-[var(--glass-border)] select-none z-20">
      {/* Left: Brand + History */}
      <div className="flex items-center gap-1.5 app-no-drag">
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-[var(--bg-card-hover)] cursor-pointer transition-colors"
        >
          <span
            className="w-5 h-5 rounded-lg bg-[var(--accent)] flex items-center justify-center text-white text-[11px] font-black"
            style={{ boxShadow: '0 0 14px color-mix(in srgb, var(--accent) 55%, transparent)' }}
          >
            A
          </span>
          <span className="text-sm font-bold tracking-tight">Anixart PC</span>
        </button>

        <div className="flex items-center gap-0.5 ml-1">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={goBack}
            title="Назад"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)] disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
          >
            <ArrowLeft size={15} />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={goForward}
            title="Вперёд"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)] disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
          >
            <ArrowRight size={15} />
          </button>
        </div>
      </div>

      {/* Center: Command search trigger */}
      <button
        type="button"
        onClick={() => setCommandOpen(true)}
        className="app-no-drag flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--bg-input)]/80 border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)] text-xs text-[var(--text-muted)] w-full max-w-sm mx-4 cursor-pointer transition-all"
      >
        <Search size={13} className="shrink-0" />
        <span className="flex-1 text-left truncate">Поиск аниме, коллекций, команд...</span>
        <kbd className="px-1.5 py-0.5 rounded-md bg-[var(--bg-card)] border border-[var(--border)] text-[10px] font-medium">
          Ctrl+K
        </kbd>
      </button>

      {/* Right: Status pills + Account + Window Controls */}
      <div className="flex items-center gap-1 app-no-drag">
        {updateState?.status === 'downloaded' && (
          <button
            type="button"
            onClick={() => void window.anix.updater.install()}
            title="Тихое обновление и перезапуск"
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30 cursor-pointer animate-pulse"
          >
            <Download size={13} />
            <span>Обновить v{updateState.latestVersion}</span>
          </button>
        )}
        {updateState?.status === 'downloading' && (
          <button
            type="button"
            onClick={() => navigate({ page: 'settings' })}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent)] cursor-pointer"
          >
            <Download size={13} />
            <span>{updateState.percent ?? 0}%</span>
          </button>
        )}
        {updateState?.status === 'available' && (
          <button
            type="button"
            onClick={() => navigate({ page: 'settings' })}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 cursor-pointer"
          >
            <Download size={13} />
            <span>v{updateState.latestVersion}</span>
          </button>
        )}

        {miniStatus.open && (
          <button
            type="button"
            onClick={() => void window.anix.miniplayer.toggleGhostMode()}
            title={miniStatus.ghost ? 'Мини-плеер в режиме сквозного клика (Ctrl+Shift+G)' : 'Мини-плеер активен'}
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium bg-[var(--accent-soft)] text-[var(--accent)] hover:brightness-110 cursor-pointer"
          >
            <PictureInPicture2 size={14} />
            <span>{miniStatus.ghost ? 'Ghost' : 'Mini'}</span>
          </button>
        )}

        {activeDownloads > 0 && (
          <button
            type="button"
            onClick={() => navigate({ page: 'downloads' })}
            title="Активные загрузки"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-emerald-500/15 text-emerald-400 cursor-pointer"
          >
            <Download size={13} />
            <span>{activeDownloads}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate({ page: 'notifications' })}
          title="Уведомления"
          className="relative p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
        >
          <Bell size={16} />
          {unreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--accent)] text-white text-[9px] font-bold flex items-center justify-center">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => (activeAccount ? navigate({ page: 'profile' }) : setAuthOpen(true))}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--bg-card-hover)] cursor-pointer transition-colors mr-1"
          title={activeAccount ? `Профиль: ${activeAccount.login}` : 'Войти в Anixart'}
        >
          {profile?.avatar || activeAccount?.avatar ? (
            <img
              src={profile?.avatar || activeAccount?.avatar}
              alt=""
              className="w-6 h-6 rounded-full object-cover border border-[var(--border-strong)]"
            />
          ) : (
            <span className="w-6 h-6 rounded-full bg-[var(--bg-card)] border border-[var(--border)] flex items-center justify-center">
              <User size={13} className="text-[var(--text-muted)]" />
            </span>
          )}
          <span className="text-xs font-medium max-w-[90px] truncate hidden md:inline">
            {activeAccount ? activeAccount.login : 'Войти'}
          </span>
        </button>

        <div className="h-4 w-px bg-[var(--border)] mx-1" />

        <button
          type="button"
          onClick={() => void window.anix.window.minimize()}
          aria-label="Свернуть"
          className="p-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          onClick={() => void window.anix.window.toggleMaximize()}
          aria-label={maximized ? 'Восстановить' : 'Развернуть'}
          className="p-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
        >
          {maximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          type="button"
          onClick={() => void window.anix.window.close()}
          aria-label="Закрыть"
          className="p-2 rounded-md text-[var(--text-secondary)] hover:text-white hover:bg-rose-600 cursor-pointer transition-colors"
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
};
