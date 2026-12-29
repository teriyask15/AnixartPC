import React from 'react';
import { AppProvider, useApp } from './stores/appStore';
import { TitleBar } from './components/Layout/TitleBar';
import { Sidebar } from './components/Layout/Sidebar';
import { CommandPalette } from './components/Layout/CommandPalette';
import { AuthModal } from './components/Layout/AuthModal';
import { ToastContainer } from './components/Common/ToastContainer';
import { ErrorBoundary } from './components/Common/ErrorBoundary';

import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { SchedulePage } from './pages/SchedulePage';
import { CatalogPage } from './pages/CatalogPage';
import { SearchPage } from './pages/SearchPage';
import { ReleasePage } from './pages/ReleasePage';
import { PlayerPage } from './pages/PlayerPage';
import { BookmarksPage } from './pages/BookmarksPage';
import { HistoryPage } from './pages/HistoryPage';
import { CollectionsPage, CollectionDetailPage } from './pages/CollectionsPage';
import { FeedPage, ChannelsPage, ArticlePage, ProfilePage, NotificationsPage } from './pages/SocialPages';
import { DownloadsPage } from './pages/DownloadsPage';
import { SettingsPage } from './pages/SettingsPage';

const AppShell: React.FC = () => {
  const { ready, route } = useApp();

  if (!ready) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--bg)] text-[var(--text-muted)] text-sm">
        Загрузка Anixart PC...
      </div>
    );
  }

  const renderPage = () => {
    switch (route.page) {
      case 'home':
        return <HomePage />;
      case 'discover':
        return <DiscoverPage />;
      case 'schedule':
        return <SchedulePage />;
      case 'catalog':
        return <CatalogPage initialGenre={route.genre} />;
      case 'search':
        return <SearchPage initialQuery={route.query} />;
      case 'release':
        return <ReleasePage releaseId={route.releaseId} />;
      case 'player':
        return (
          <PlayerPage
            key={`player-${route.release.id}-${route.sessionId ?? 0}`}
            release={route.release}
            initialTypeId={route.typeId}
            initialSourceId={route.sourceId}
            initialEpisodeIndex={route.episodeIndex}
            initialEpisodePosition={route.episodePosition}
            initialStartTime={route.startTime}
            initialPlaybackRate={route.playbackRate}
            localDownloadId={route.localDownloadId}
            localTitle={route.localTitle}
          />
        );
      case 'bookmarks':
        return <BookmarksPage initialStatus={route.status} />;
      case 'history':
        return <HistoryPage />;
      case 'collections':
        return <CollectionsPage />;
      case 'collection':
        return <CollectionDetailPage collectionId={route.collectionId} />;
      case 'feed':
        return <FeedPage />;
      case 'channels':
        return <ChannelsPage />;
      case 'article':
        return <ArticlePage articleId={route.articleId} />;
      case 'profile':
        return <ProfilePage profileId={route.profileId} />;
      case 'notifications':
        return <NotificationsPage />;
      case 'downloads':
        return <DownloadsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <HomePage />;
    }
  };

  const isPlayer = route.page === 'player';

  return (
    <div className="h-screen w-screen flex flex-col bg-[var(--bg)] text-[var(--text)] overflow-hidden">
      <TitleBar />
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {!isPlayer && <Sidebar />}
        <main className={`flex-1 min-w-0 ${isPlayer ? 'overflow-hidden' : 'anix-scroll'}`}>
          {isPlayer ? renderPage() : <div key={route.page} className="page-enter">{renderPage()}</div>}
        </main>
      </div>
      <CommandPalette />
      <AuthModal />
      <ToastContainer />
    </div>
  );
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <AppProvider>
      <AppShell />
    </AppProvider>
  </ErrorBoundary>
);
