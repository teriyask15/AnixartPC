import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Newspaper, Radio, Trash2, Trophy, User } from 'lucide-react';
import { AnixApi } from '../api/client';
import type { Article, Channel, NotificationItem, Profile } from '../api/types';
import { useApp } from '../stores/appStore';

function renderArticleSnippet(article: Article): string {
  const blocks = article.payload?.blocks ?? [];
  for (const b of blocks) {
    const text = (b.data as { text?: string })?.text;
    if (text) return text.replace(/<[^>]+>/g, '').slice(0, 220);
  }
  return '';
}

export const FeedPage: React.FC = () => {
  const { navigate, activeAccount, setAuthOpen } = useApp();
  const [articles, setArticles] = useState<Article[]>([]);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeAccount) {
      setNeedsAuth(true);
      setLoading(false);
      return;
    }
    setNeedsAuth(false);
    setLoading(true);
    (async () => {
      try {
        const res = await AnixApi.social.feedLatest(0);
        if (res?.code === 401) {
          setNeedsAuth(true);
          setArticles([]);
        } else {
          setArticles(res?.content ?? []);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [activeAccount]);

  if (needsAuth) {
    return (
      <div className="p-12 text-center space-y-4">
        <Newspaper size={40} className="mx-auto text-[var(--text-muted)]" />
        <div className="text-base font-semibold">Лента доступна после входа в аккаунт</div>
        <button type="button" onClick={() => setAuthOpen(true)} className="btn-primary px-6 py-2.5 text-sm">
          Войти
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-[1000px] mx-auto space-y-4">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <Newspaper size={20} className="text-[var(--accent)]" /> Лента записей
      </h1>
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-32 rounded-2xl skeleton" />)}
        </div>
      ) : articles.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">Лента пока пуста.</div>
      ) : (
        <div className="space-y-3">
          {articles.map((a) => (
            <div
              key={a.id}
              onClick={() => navigate({ page: 'article', articleId: a.id })}
              className="surface-card p-4 cursor-pointer hover:border-[var(--border-strong)] space-y-2"
            >
              <div className="flex items-center gap-2.5">
                {a.channel?.avatar && (
                  <img src={a.channel.avatar} alt="" className="w-8 h-8 rounded-full object-cover bg-[var(--bg-input)]" />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{a.channel?.title || a.author?.login || 'Запись'}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {a.creation_date ? new Date(a.creation_date * 1000).toLocaleDateString('ru-RU') : ''}
                  </div>
                </div>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">{renderArticleSnippet(a)}</p>
              <div className="text-xs text-[var(--text-muted)] flex gap-4">
                <span>Голосов: {a.vote_count ?? 0}</span>
                <span>Комментариев: {a.comment_count ?? 0}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ArticlePage: React.FC<{ articleId: number }> = ({ articleId }) => {
  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await AnixApi.social.articleGet(articleId);
        setArticle(res?.article ?? null);
      } finally {
        setLoading(false);
      }
    })();
  }, [articleId]);

  if (loading) return <div className="p-8 max-w-[900px] mx-auto"><div className="h-64 rounded-2xl skeleton" /></div>;
  if (!article) return <div className="p-10 text-center text-sm text-[var(--text-muted)]">Статья не найдена.</div>;

  return (
    <article className="p-6 max-w-[900px] mx-auto space-y-5">
      <div className="surface-card p-6 space-y-4">
        <div className="flex items-center gap-3 pb-4 border-b border-[var(--border)]">
          {article.channel?.avatar && (
            <img src={article.channel.avatar} alt="" className="w-10 h-10 rounded-full object-cover" />
          )}
          <div>
            <div className="font-bold text-sm">{article.channel?.title || article.author?.login}</div>
            <div className="text-xs text-[var(--text-muted)]">
              {article.creation_date ? new Date(article.creation_date * 1000).toLocaleString('ru-RU') : ''}
            </div>
          </div>
        </div>
        <div className="space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          {(article.payload?.blocks ?? []).map((b, i) => {
            const text = String((b.data as { text?: string })?.text ?? '').replace(/<[^>]+>/g, '');
            const url = (b.data as { file?: { url?: string }; url?: string })?.file?.url || (b.data as { url?: string })?.url;
            if (b.type === 'header') return <h2 key={i} className="text-xl font-bold text-[var(--text)]">{text}</h2>;
            if (b.type === 'quote') return <blockquote key={i} className="border-l-2 border-[var(--accent)] pl-4 italic">{text}</blockquote>;
            if (b.type === 'delimiter') return <hr key={i} className="border-[var(--border)] my-4" />;
            if ((b.type === 'image' || b.type === 'media') && url) {
              return <img key={i} src={url} alt="" className="rounded-xl max-h-[520px] object-contain mx-auto" />;
            }
            return text ? <p key={i}>{text}</p> : null;
          })}
        </div>
      </div>
    </article>
  );
};

export const ChannelsPage: React.FC = () => {
  const { activeAccount, setAuthOpen, toast } = useApp();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await AnixApi.social.channels(0);
        setChannels(res?.content ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="p-6 max-w-[1200px] mx-auto space-y-5">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <Radio size={20} className="text-[var(--accent)]" /> Каналы сообщества
      </h1>
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-28 rounded-2xl skeleton" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {channels.map((ch) => (
            <div key={ch.id} className="surface-card p-4 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <img src={ch.avatar || ''} alt="" className="w-12 h-12 rounded-xl object-cover bg-[var(--bg-input)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">{ch.title}</div>
                  <div className="text-xs text-[var(--text-muted)]">Подписчиков: {ch.subscriber_count ?? 0}</div>
                </div>
              </div>
              {ch.description && <p className="text-xs text-[var(--text-secondary)] line-clamp-2">{ch.description}</p>}
              <button
                type="button"
                onClick={async () => {
                  if (!activeAccount) { setAuthOpen(true); return; }
                  if (ch.is_subscribed) await AnixApi.social.channelUnsubscribe(ch.id);
                  else await AnixApi.social.channelSubscribe(ch.id);
                  setChannels((prev) => prev.map((x) => (x.id === ch.id ? { ...x, is_subscribed: !x.is_subscribed } : x)));
                  toast(ch.is_subscribed ? 'Отписка выполнена' : 'Вы подписались', 'success');
                }}
                className={ch.is_subscribed ? 'btn-ghost py-1.5 text-xs' : 'btn-primary py-1.5 text-xs'}
              >
                {ch.is_subscribed ? 'Вы подписаны' : 'Подписаться'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ProfilePage: React.FC<{ profileId?: number }> = ({ profileId }) => {
  const { activeAccount, setAuthOpen, navigate } = useApp();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isMyProfile, setIsMyProfile] = useState(false);
  const [loading, setLoading] = useState(true);

  const targetId = profileId ?? activeAccount?.id;

  useEffect(() => {
    if (!targetId) {
      setProfile(null);
      setIsMyProfile(false);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const res = await AnixApi.social.profile(targetId);
        if (!active) return;
        setProfile(res?.profile ?? null);
        setIsMyProfile(Boolean(res?.is_my_profile) || targetId === activeAccount?.id);
      } catch {
        if (active) setProfile(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [targetId, activeAccount?.id]);

  if (!targetId) {
    return (
      <div className="p-12 text-center space-y-4">
        <User size={40} className="mx-auto text-[var(--text-muted)]" />
        <div className="text-base font-semibold">Профиль Anixart</div>
        <button type="button" onClick={() => setAuthOpen(true)} className="btn-primary px-6 py-2.5 text-sm">
          Войти
        </button>
      </div>
    );
  }

  if (loading) return <div className="p-8 max-w-[1100px] mx-auto"><div className="h-56 rounded-2xl skeleton" /></div>;
  if (!profile) return <div className="p-10 text-center text-sm text-[var(--text-muted)]">Профиль не найден.</div>;

  const stats = [
    { status: 1, label: 'Смотрю', count: profile.watching_count ?? 0, color: '#3b82f6' },
    { status: 2, label: 'В планах', count: profile.plan_count ?? 0, color: '#a855f7' },
    { status: 3, label: 'Просмотрено', count: profile.completed_count ?? 0, color: '#10b981' },
    { status: 4, label: 'Отложено', count: profile.hold_on_count ?? 0, color: '#f59e0b' },
    { status: 5, label: 'Брошено', count: profile.dropped_count ?? 0, color: '#ef4444' },
  ];
  const hours = Math.round((profile.watched_time ?? 0) / 60);
  const badgeImg = profile.badge?.image_url || profile.badge?.image;

  return (
    <div className="p-6 max-w-[1100px] mx-auto space-y-6">
      <div className="surface-card p-6 flex flex-col sm:flex-row items-center gap-6">
        <div className="relative shrink-0">
          <img
            src={profile.avatar || ''}
            alt={profile.login}
            className="w-24 h-24 rounded-full object-cover border-2 border-[var(--accent)] bg-[var(--bg-input)]"
          />
          {profile.is_online && (
            <span
              title="В сети"
              className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-400 border-2 border-[var(--bg-card)]"
            />
          )}
        </div>
        <div className="flex-1 text-center sm:text-left space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h1 className="text-2xl font-extrabold truncate">{profile.login}</h1>
            {badgeImg && (
              <img
                src={badgeImg}
                alt={profile.badge?.name || 'Значок'}
                title={profile.badge?.name || 'Значок'}
                className="w-5 h-5 object-contain"
              />
            )}
            {profile.is_verified && (
              <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-400 text-[10px] font-bold">
                Подтверждён
              </span>
            )}
            {profile.is_sponsor && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 text-[10px] font-bold">
                Спонсор
              </span>
            )}
            {(profile.roles ?? []).map((role) => (
              <span
                key={role.id}
                className="px-2 py-0.5 rounded-md text-[10px] font-bold border border-[var(--border)]"
                style={role.color ? { color: role.color, borderColor: `${role.color}55`, backgroundColor: `${role.color}1a` } : undefined}
              >
                {role.name}
              </span>
            ))}
          </div>
          {profile.status && <p className="text-sm text-[var(--text-secondary)]">{profile.status}</p>}
          <div className="flex flex-wrap justify-center sm:justify-start gap-4 text-xs text-[var(--text-muted)] pt-1">
            <span>Серий просмотрено: <b className="text-[var(--text)]">{profile.watched_episode_count ?? 0}</b></span>
            <span>Время просмотра: <b className="text-[var(--text)]">{hours} ч.</b></span>
            <span>Избранное: <b className="text-[var(--text)]">{profile.favorite_count ?? 0}</b></span>
            <span>Друзей: <b className="text-[var(--text)]">{profile.friend_count ?? 0}</b></span>
            <span>Комментариев: <b className="text-[var(--text)]">{profile.comment_count ?? 0}</b></span>
          </div>
        </div>
        {isMyProfile && (
          <button type="button" onClick={() => setAuthOpen(true)} className="btn-ghost px-4 py-2 text-xs shrink-0">
            Сменить аккаунт
          </button>
        )}
      </div>

      <div className="surface-card p-5 space-y-3">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Trophy size={17} className="text-amber-400" /> Статистика списков
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {stats.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => isMyProfile && navigate({ page: 'bookmarks', status: s.status })}
              className={`p-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border)] text-center ${
                isMyProfile ? 'cursor-pointer hover:border-[var(--border-strong)]' : 'cursor-default'
              }`}
            >
              <div className="text-2xl font-extrabold" style={{ color: s.color }}>{s.count}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">{s.label}</div>
            </button>
          ))}
        </div>
      </div>

      {(profile.preferred_genres?.length ?? 0) > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-base font-bold">Предпочтительные жанры</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {profile.preferred_genres!.slice(0, 6).map((g) => (
              <div key={g.name} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)] capitalize">{g.name}</span>
                  <span className="font-semibold text-[var(--text)]">{Math.round(g.percentage)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--accent)]"
                    style={{ width: `${Math.min(100, Math.max(0, g.percentage))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(profile.history?.length ?? 0) > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-base font-bold">Недавний просмотр</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {profile.history!.slice(0, 6).map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => navigate({ page: 'release', releaseId: rel.id })}
                className="text-left space-y-1.5 cursor-pointer group"
              >
                <img
                  src={rel.image || ''}
                  alt={rel.title_ru || rel.title_original || ''}
                  className="w-full aspect-[2/3] object-cover rounded-xl bg-[var(--bg-input)] border border-[var(--border)] group-hover:border-[var(--accent)] transition-colors"
                />
                <div className="text-[11px] font-medium line-clamp-2 text-[var(--text-secondary)] group-hover:text-[var(--text)]">
                  {rel.title_ru || rel.title_original}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {(profile.votes?.length ?? 0) > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-base font-bold">Недавние оценки</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {profile.votes!.slice(0, 6).map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => navigate({ page: 'release', releaseId: rel.id })}
                className="text-left space-y-1.5 cursor-pointer group"
              >
                <div className="relative">
                  <img
                    src={rel.image || ''}
                    alt={rel.title_ru || rel.title_original || ''}
                    className="w-full aspect-[2/3] object-cover rounded-xl bg-[var(--bg-input)] border border-[var(--border)] group-hover:border-[var(--accent)] transition-colors"
                  />
                  {rel.your_vote ? (
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-amber-400 text-[10px] font-bold">
                      ★ {rel.your_vote}
                    </span>
                  ) : null}
                </div>
                <div className="text-[11px] font-medium line-clamp-2 text-[var(--text-secondary)] group-hover:text-[var(--text)]">
                  {rel.title_ru || rel.title_original}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {(profile.friends_preview?.length ?? 0) > 0 && (
        <div className="surface-card p-5 space-y-3">
          <h2 className="text-base font-bold">Друзья</h2>
          <div className="flex flex-wrap gap-3">
            {profile.friends_preview!.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => navigate({ page: 'profile', profileId: f.id })}
                className="flex flex-col items-center gap-1.5 w-16 cursor-pointer group"
              >
                <img
                  src={f.avatar || ''}
                  alt={f.login}
                  className="w-12 h-12 rounded-full object-cover bg-[var(--bg-input)] border border-[var(--border)] group-hover:border-[var(--accent)] transition-colors"
                />
                <span className="text-[11px] text-[var(--text-secondary)] group-hover:text-[var(--text)] truncate w-full text-center">
                  {f.login}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const NotificationsPage: React.FC = () => {
  const { activeAccount, setAuthOpen, navigate, refreshUnread, toast } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!activeAccount) return;
    setLoading(true);
    try {
      const res = await AnixApi.social.notifications(0);
      setItems(res?.content ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeAccount]);

  if (!activeAccount) {
    return (
      <div className="p-12 text-center space-y-4">
        <Bell size={40} className="mx-auto text-[var(--text-muted)]" />
        <div className="text-base font-semibold">Уведомления доступны после входа</div>
        <button type="button" onClick={() => setAuthOpen(true)} className="btn-primary px-6 py-2.5 text-sm">
          Войти
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-[960px] mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <Bell size={20} className="text-[var(--accent)]" /> Уведомления
        </h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              await AnixApi.social.notificationRead();
              await refreshUnread();
              toast('Отмечено прочитанным', 'success');
            }}
            className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <CheckCheck size={14} /> Прочитать все
          </button>
          <button
            type="button"
            onClick={async () => {
              await AnixApi.social.notificationDeleteAll();
              setItems([]);
              await refreshUnread();
            }}
            className="btn-ghost flex items-center gap-1.5 px-3 py-1.5 text-xs text-rose-400"
          >
            <Trash2 size={14} /> Очистить
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 rounded-xl skeleton" />)}</div>
      ) : items.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--text-muted)]">Новых уведомлений нет.</div>
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div
              key={n.id}
              onClick={() => n.release?.id && navigate({ page: 'release', releaseId: n.release.id })}
              className="surface-card p-3.5 flex items-center gap-3 cursor-pointer hover:border-[var(--border-strong)]"
            >
              {n.release?.image && (
                <img src={n.release.image} alt="" className="w-10 h-14 rounded-md object-cover shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">
                  {n.release?.title_ru || n.profile?.login || 'Уведомление'}
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate">
                  {n.episode?.name || n.message || n.type || ''}
                </div>
              </div>
              {n.is_new && <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
