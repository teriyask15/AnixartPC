import type {
  Article,
  Badge,
  Channel,
  Collection,
  CommentItem,
  DiscoverHubResponse,
  DubType,
  Episode,
  EpisodeSource,
  FilterRequest,
  NotificationItem,
  PageResponse,
  Profile,
  Release,
  ScheduleResponse,
} from './types';

const call = <T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  opts?: {
    query?: Record<string, string | number | boolean | undefined | null>;
    body?: unknown;
    bodyType?: 'json' | 'form';
    apiVersion?: string;
    tokenOverride?: string | null;
    noAuth?: boolean;
  },
) => window.anix.api<T>({ method, path, ...opts });

export const AnixApi = {
  auth: {
    signIn: (login: string, password: string) =>
      call<{ code: number; profile?: Profile; profileToken?: { id: number; token: string } }>('POST', 'auth/signIn', {
        body: { login, password },
        bodyType: 'form',
        noAuth: true,
      }),
    qrCreate: () =>
      call<{
        code: number;
        key?: string;
        secret?: string;
        pin?: string;
        expires_in?: number;
        poll_interval?: number;
      }>('POST', 'auth/qr/create', {
        body: { device: 'Anixart PC' },
        bodyType: 'form',
        noAuth: true,
      }),
    qrStatus: (key: string, secret?: string) =>
      call<{
        code: number;
        status?: string;
        profile?: Profile;
        profileToken?: { id: number; token: string };
      }>(
        'POST',
        'auth/qr/status',
        { body: { key, ...(secret ? { secret } : {}) }, bodyType: 'form', noAuth: true },
      ),
    verifyToken: async (token: string, profileId?: number): Promise<{ code: number; profile?: Profile }> => {
      if (profileId && Number.isFinite(profileId)) {
        return call<{ code: number; profile?: Profile }>('GET', `profile/${profileId}`, { tokenOverride: token });
      }
      // Validate token first via profile/info
      const info = await call<{ code: number; is_sponsor?: boolean }>('GET', 'profile/info', { tokenOverride: token });
      if (info?.code !== 0) return { code: info?.code ?? 1 };
      // Try resolving current login via profile/preference/login/info -> search/profiles -> profile/{id}
      try {
        const loginInfo = await call<{ code: number; login?: string; current_login?: string }>(
          'POST',
          'profile/preference/login/info',
          { tokenOverride: token, body: {} },
        );
        const login = loginInfo?.current_login || loginInfo?.login;
        if (login) {
          const found = await call<PageResponse<Profile>>('POST', 'search/profiles/0', {
            tokenOverride: token,
            body: { query: login, searchBy: 0 },
          });
          const match = (found?.content ?? []).find((p) => p.login.toLowerCase() === login.toLowerCase()) ?? found?.content?.[0];
          if (match?.id) {
            return call<{ code: number; profile?: Profile }>('GET', `profile/${match.id}`, { tokenOverride: token });
          }
        }
      } catch {}
      return { code: 0 };
    },
  },

  filter: (page: number, body: FilterRequest = {}) =>
    call<PageResponse<Release>>('POST', `filter/${page}`, { body }),

  discover: {
    hub: () => call<DiscoverHubResponse>('GET', 'discover/hub'),
    watching: (page = 0) => call<PageResponse<Release>>('POST', `discover/watching/${page}`, { body: {} }),
    recommendations: (page = 0) => call<PageResponse<Release>>('POST', `discover/recommendations/${page}`, { body: {} }),
  },

  schedule: () => call<ScheduleResponse>('GET', 'schedule'),

  release: {
    get: (id: number) => call<{ code: number; release?: Release }>('GET', `release/${id}`),
    vote: (id: number, vote: number) => call<{ code: number }>('GET', `release/vote/add/${id}/${vote}`),
    deleteVote: (id: number) => call<{ code: number }>('GET', `release/vote/delete/${id}`),
    random: () => call<{ code: number; release?: Release }>('GET', 'release/random'),
    randomFavorite: () => call<{ code: number; release?: Release }>('GET', 'release/random/favorite'),
    randomFromList: (profileId: number, status: number) =>
      call<{ code: number; release?: Release }>('GET', `release/random/profile/list/${profileId}/${status}`),
    randomFromCollection: (collectionId: number) =>
      call<{ code: number; release?: Release }>('GET', `release/collection/${collectionId}/random`),
    related: (relatedId: number, page = 0) => call<PageResponse<Release>>('GET', `related/${relatedId}/${page}`),
    videos: (releaseId: number) => call<{ code: number; blocks?: any[]; last_videos?: any[] }>('GET', `video/release/${releaseId}`),
    badges: (releaseId: number, page = 0) => call<PageResponse<Badge>>('GET', `release/${releaseId}/badges/${page}`),
  },

  episode: {
    types: (releaseId: number) => call<{ code: number; types?: DubType[] }>('GET', `episode/${releaseId}`),
    sources: (releaseId: number, typeId: number) =>
      call<{ code: number; sources?: EpisodeSource[] }>('GET', `episode/${releaseId}/${typeId}`),
    list: (releaseId: number, typeId: number, sourceId: number) =>
      call<{ code: number; episodes?: Episode[] }>('GET', `episode/${releaseId}/${typeId}/${sourceId}`),
    watch: (releaseId: number, sourceId: number, position: number) =>
      call<{ code: number }>('POST', `episode/watch/${releaseId}/${sourceId}/${position}`),
    unwatch: (releaseId: number, sourceId: number, position: number) =>
      call<{ code: number }>('POST', `episode/unwatch/${releaseId}/${sourceId}/${position}`),
    updates: (releaseId: number, page = 0) => call<PageResponse<any>>('GET', `episode/updates/${releaseId}/${page}`),
    pinType: (releaseId: number, typeId: number) => call<{ code: number }>('GET', `type/pin/${releaseId}/${typeId}`),
    unpinType: (releaseId: number, typeId: number) => call<{ code: number }>('GET', `type/unpin/${releaseId}/${typeId}`),
  },

  bookmarks: {
    getList: (status: number, page = 0, sort = 1) =>
      call<PageResponse<Release>>('GET', `profile/list/all/${status}/${page}`, { query: { sort } }),
    getProfileList: (profileId: number, status: number, page = 0, sort = 1) =>
      call<PageResponse<Release>>('GET', `profile/list/all/${profileId}/${status}/${page}`, { query: { sort } }),
    addToList: (status: number, releaseId: number) => call<{ code: number }>('GET', `profile/list/add/${status}/${releaseId}`),
    removeFromList: (status: number, releaseId: number) =>
      call<{ code: number }>('GET', `profile/list/delete/${status}/${releaseId}`),
    favorites: (page = 0, sort = 1) =>
      call<PageResponse<Release>>('GET', `favorite/all/${page}`, { query: { sort } }),
    addFavorite: (releaseId: number) => call<{ code: number }>('GET', `favorite/add/${releaseId}`),
    removeFavorite: (releaseId: number) => call<{ code: number }>('GET', `favorite/delete/${releaseId}`),
    history: (page = 0) => call<PageResponse<Release>>('GET', `history/${page}`),
    addHistory: (releaseId: number, sourceId: number, position: number) =>
      call<{ code: number }>('GET', `history/add/${releaseId}/${sourceId}/${position}`),
    deleteHistory: (releaseId: number) => call<{ code: number }>('GET', `history/delete/${releaseId}`),
  },

  search: {
    releases: async (query: string, page = 0): Promise<PageResponse<Release> & { related?: unknown }> => {
      const res = await call<PageResponse<Release> & { releases?: Release[]; related?: unknown }>(
        'POST',
        `search/releases/${page}`,
        { body: { query, searchBy: 0 } },
      );
      return {
        ...res,
        content: Array.isArray(res?.releases) ? res.releases : Array.isArray(res?.content) ? res.content : [],
      };
    },
    collections: (query: string, page = 0) =>
      call<PageResponse<Collection>>('POST', `search/collections/${page}`, { body: { query, searchBy: 0 } }),
    profiles: (query: string, page = 0) =>
      call<PageResponse<Profile>>('POST', `search/profiles/${page}`, { body: { query, searchBy: 0 } }),
    channels: (query: string, page = 0) =>
      call<PageResponse<Channel>>('POST', `search/channels/${page}`, { body: { query, searchBy: 0 } }),
    articles: (query: string, page = 0) =>
      call<PageResponse<Article>>('POST', `search/articles/${page}`, { body: { query, searchBy: 0 } }),
    favorites: (query: string, page = 0) =>
      call<PageResponse<Release>>('POST', `search/favorites/${page}`, { body: { query, searchBy: 0 } }),
    profileList: (status: number, query: string, page = 0) =>
      call<PageResponse<Release>>('POST', `search/profile/list/${status}/${page}`, { body: { query, searchBy: 0 } }),
  },

  collections: {
    hub: () => call<{ code: number; [k: string]: any }>('GET', 'collection/hub'),
    all: (page = 0, sort = 1, where = 0) =>
      call<PageResponse<Collection>>('GET', `collection/all/${page}`, { query: { sort, where } }),
    byProfile: (profileId: number, page = 0) =>
      call<PageResponse<Collection>>('GET', `collection/all/profile/${profileId}/${page}`),
    byRelease: (releaseId: number, page = 0, sort = 1) =>
      call<PageResponse<Collection>>('GET', `collection/all/release/${releaseId}/${page}`, { query: { sort } }),
    favorites: (page = 0) => call<PageResponse<Collection>>('GET', `collectionFavorite/all/${page}`),
    get: (id: number) => call<{ code: number; collection?: Collection }>('GET', `collection/${id}`),
    releases: (id: number, page = 0) => call<PageResponse<Release>>('GET', `collection/${id}/releases/${page}`),
    addFavorite: (id: number) => call<{ code: number }>('GET', `collectionFavorite/add/${id}`),
    removeFavorite: (id: number) => call<{ code: number }>('GET', `collectionFavorite/delete/${id}`),
    create: (title: string, description: string, is_private: boolean, releases: number[]) =>
      call<{ code: number; collection?: Collection }>('POST', 'collectionMy/create', {
        body: { title, description, is_private, releases },
      }),
    edit: (id: number, title: string, description: string, is_private: boolean, releases: number[]) =>
      call<{ code: number }>('POST', `collectionMy/edit/${id}`, {
        body: { title, description, is_private, releases },
      }),
    delete: (id: number) => call<{ code: number }>('GET', `collectionMy/delete/${id}`),
  },

  comments: {
    releaseList: (releaseId: number, page = 0, sort = 1) =>
      call<PageResponse<CommentItem>>('GET', `release/comment/all/${releaseId}/${page}`, { query: { sort } }),
    releaseAdd: (releaseId: number, message: string, spoiler = false, parentCommentId?: number | null) =>
      call<{ code: number; comment?: CommentItem }>('POST', `release/comment/add/${releaseId}`, {
        body: {
          message,
          spoiler,
          ...(parentCommentId ? { parentCommentId, replyToProfileId: null } : {}),
        },
      }),
    releaseEdit: (commentId: number, message: string, spoiler = false) =>
      call<{ code: number }>('POST', `release/comment/edit/${commentId}`, { body: { message, spoiler } }),
    releaseDelete: (commentId: number) => call<{ code: number }>('GET', `release/comment/delete/${commentId}`),
    releaseVote: (commentId: number, vote: number) => call<{ code: number }>('GET', `release/comment/vote/${commentId}/${vote}`),
    releaseReplies: (commentId: number, page = 0) =>
      call<PageResponse<CommentItem>>('POST', `release/comment/replies/${commentId}/${page}`, { body: {} }),
    collectionList: (collectionId: number, page = 0, sort = 1) =>
      call<PageResponse<CommentItem>>('GET', `collection/comment/all/${collectionId}/${page}`, { query: { sort } }),
    collectionAdd: (collectionId: number, message: string, spoiler = false) =>
      call<{ code: number; comment?: CommentItem }>('POST', `collection/comment/add/${collectionId}`, {
        body: { message, spoiler },
      }),
    articleList: (articleId: number, page = 0, sort = 1) =>
      call<PageResponse<CommentItem>>('GET', `article/comment/all/${articleId}/${page}`, { query: { sort } }),
    articleAdd: (articleId: number, message: string, spoiler = false) =>
      call<{ code: number; comment?: CommentItem }>('POST', `article/comment/add/${articleId}`, {
        body: { message, spoiler },
      }),
  },

  social: {
    feed: (page = 0) => call<PageResponse<Article>>('GET', `feed/all/${page}`),
    feedLatest: (page = 0) => call<PageResponse<Article>>('GET', `feed/latest/all/${page}`),
    channels: (page = 0) => call<PageResponse<Channel>>('POST', `channel/all/${page}`, { body: {} }),
    channelSubs: (page = 0) => call<PageResponse<Channel>>('GET', `channel/subscription/all/${page}`),
    channelGet: (id: number) => call<{ code: number; channel?: Channel }>('GET', `channel/${id}`),
    channelArticles: (id: number, page = 0) => call<PageResponse<Article>>('POST', `channel/${id}/article/all/${page}`, { body: {} }),
    channelSubscribe: (id: number) => call<{ code: number }>('POST', `channel/subscribe/${id}`),
    channelUnsubscribe: (id: number) => call<{ code: number }>('POST', `channel/unsubscribe/${id}`),
    articleGet: (id: number) => call<{ code: number; article?: Article }>('GET', `article/${id}`),
    articleVote: (id: number, vote: number) => call<{ code: number }>('GET', `article/vote/${id}/${vote}`),
    articleCreate: (channelId: number, payload: unknown, contains_spoiler = false) =>
      call<{ code: number; article?: Article }>('POST', `article/create/${channelId}`, {
        body: { payload, contains_spoiler },
      }),
    profileInfo: (tokenOverride?: string) =>
      call<{ code: number; channel_id?: number | null; is_sponsor?: boolean; privilege_level?: number; rating_score?: number }>(
        'GET',
        'profile/info',
        tokenOverride ? { tokenOverride } : undefined,
      ),
    profile: (id: number) =>
      call<{ code: number; is_my_profile?: boolean; profile?: Profile }>('GET', `profile/${id}`),
    profileFriends: (id: number, page = 0) => call<PageResponse<Profile>>('GET', `profile/friend/all/${id}/${page}`),
    profileFriendAdd: (id: number) => call<{ code: number }>('GET', `profile/friend/request/send/${id}`),
    profileFriendRemove: (id: number) => call<{ code: number }>('GET', `profile/friend/remove/${id}`),
    profileBadges: (id: number) => call<{ code: number; badges?: Badge[] }>('GET', `profile/${id}/badge/list`),
    notifications: (page = 0) => call<PageResponse<NotificationItem>>('GET', `notification/all/${page}`),
    notificationsEpisodes: (page = 0) => call<PageResponse<NotificationItem>>('GET', `notification/episodes/${page}`),
    notificationCount: () => call<{ code: number; count?: number }>('GET', 'notification/count'),
    notificationRead: () => call<{ code: number }>('GET', 'notification/read'),
    notificationDeleteAll: () => call<{ code: number }>('GET', 'notification/delete/all'),
    prefReleaseNotifToggle: (releaseId: number) =>
      call<{ code: number }>('GET', `profile/preference/notification/release/type/${releaseId}`),
  },
};
