import React, { useState } from 'react';
import {
  Bookmark,
  Calendar,
  Compass,
  Download,
  Film,
  FolderHeart,
  History,
  Home,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  Settings,
  Shuffle,
  User,
} from 'lucide-react';
import { useApp, type PageRoute } from '../../stores/appStore';
import { AnixApi } from '../../api/client';

interface NavItem {
  id: string;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
  route: PageRoute;
  section: 'main' | 'library' | 'social' | 'system';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Главная', icon: Home, route: { page: 'home' }, section: 'main' },
  { id: 'discover', label: 'Обзор', icon: Compass, route: { page: 'discover' }, section: 'main' },
  { id: 'schedule', label: 'Расписание', icon: Calendar, route: { page: 'schedule' }, section: 'main' },
  { id: 'catalog', label: 'Каталог', icon: Film, route: { page: 'catalog' }, section: 'main' },
  { id: 'search', label: 'Поиск', icon: Search, route: { page: 'search' }, section: 'main' },

  { id: 'bookmarks', label: 'Списки', icon: Bookmark, route: { page: 'bookmarks' }, section: 'library' },
  { id: 'collections', label: 'Коллекции', icon: FolderHeart, route: { page: 'collections' }, section: 'library' },
  { id: 'history', label: 'История', icon: History, route: { page: 'history' }, section: 'library' },
  { id: 'downloads', label: 'Загрузки', icon: Download, route: { page: 'downloads' }, section: 'library' },

  { id: 'feed', label: 'Лента', icon: Newspaper, route: { page: 'feed' }, section: 'social' },
  { id: 'channels', label: 'Каналы', icon: Radio, route: { page: 'channels' }, section: 'social' },
  { id: 'profile', label: 'Профиль', icon: User, route: { page: 'profile' }, section: 'social' },

  { id: 'settings', label: 'Настройки', icon: Settings, route: { page: 'settings' }, section: 'system' },
];

export const Sidebar: React.FC = () => {
  const { route, navigate, toast } = useApp();
  const [collapsed, setCollapsed] = useState(false);

  const openRandom = async () => {
    try {
      const res = await AnixApi.release.random();
      if (res?.release?.id) navigate({ page: 'release', releaseId: res.release.id });
    } catch {
      toast('Не удалось выбрать случайное аниме', 'error');
    }
  };

  const renderGroup = (section: NavItem['section']) =>
    NAV_ITEMS.filter((i) => i.section === section).map((item) => {
      const active =
        route.page === item.id ||
        (item.id === 'collections' && route.page === 'collection') ||
        (item.id === 'feed' && route.page === 'article');
      const Icon = item.icon;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => navigate(item.route)}
          title={collapsed ? item.label : undefined}
          className={`relative w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-[13px] font-medium transition-all cursor-pointer ${
            active
              ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
              : 'text-[var(--text-secondary)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)]'
          } ${collapsed ? 'justify-center' : ''}`}
        >
          {active && (
            <span
              className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[var(--accent)]"
              aria-hidden="true"
            />
          )}
          <Icon size={18} className="shrink-0" />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </button>
      );
    });

  return (
    <aside
      className={`shrink-0 flex flex-col bg-[var(--bg-elevated)] border-r border-[var(--border)] transition-[width] duration-200 ${
        collapsed ? 'w-[64px]' : 'w-[214px]'
      }`}
    >
      <div className="flex-1 anix-scroll p-2 space-y-3">
        <div className="space-y-0.5">{renderGroup('main')}</div>
        <div className="border-t border-[var(--border)] pt-2 space-y-0.5">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Библиотека
            </div>
          )}
          {renderGroup('library')}
        </div>
        <div className="border-t border-[var(--border)] pt-2 space-y-0.5">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Сообщество
            </div>
          )}
          {renderGroup('social')}
        </div>
      </div>

      <div className="p-2 border-t border-[var(--border)] space-y-1">
        <button
          type="button"
          onClick={() => void openRandom()}
          title="Случайное аниме"
          className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <Shuffle size={17} className="shrink-0" />
          {!collapsed && <span className="truncate">Случайное аниме</span>}
        </button>
        {renderGroup('system')}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
          className={`w-full flex items-center gap-3 px-2.5 py-1.5 rounded-xl text-xs text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--bg-card-hover)] cursor-pointer ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          {!collapsed && <span>Свернуть</span>}
        </button>
      </div>
    </aside>
  );
};
