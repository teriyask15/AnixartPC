import type {
  DubPreference,
  DubType,
  Episode,
  EpisodeSource,
  Release,
  WatchProgressEntry,
} from '../api/types';

export interface DubSourceSelectionOpts {
  explicitTypeId?: number;
  explicitSourceId?: number;
  localProgress?: WatchProgressEntry | null;
  dubPref?: DubPreference | null;
  release?: Release | null;
}

export type ResumeReason =
  | 'local'
  | 'cloud-last'
  | 'cloud-next'
  | 'watched-next'
  | 'start';

export interface ResumeTarget {
  episodeIndex: number;
  episode: Episode | null;
  startTime: number;
  reason: ResumeReason;
  lastWatchedName?: string;
}

/**
 * Normalizes Unix timestamps in seconds (< 1e12) or milliseconds to milliseconds.
 */
export function normalizeTimestampMs(ts?: number | null): number {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return 0;
  return ts < 1e12 ? ts * 1000 : ts;
}

function getServerLastInfo(
  release?: Release | null,
  localProgress?: WatchProgressEntry | null,
): {
  serverMs: number;
  serverTypeId?: number;
  serverSourceId?: number;
  serverIsNewer: boolean;
} {
  const serverMs = normalizeTimestampMs(release?.last_view_timestamp);
  const lastEp = release?.last_view_episode;
  const serverTypeId = lastEp?.source?.type?.id;
  const serverSourceId = lastEp?.source?.id ?? lastEp?.sourceId;
  const serverIsNewer =
    Boolean(serverTypeId || serverSourceId) &&
    (!localProgress || serverMs > localProgress.updatedAt);

  return { serverMs, serverTypeId, serverSourceId, serverIsNewer };
}

export function pickInitialDubType(
  types: DubType[],
  opts: DubSourceSelectionOpts = {},
): DubType | null {
  if (!types.length) return null;
  const { serverTypeId, serverIsNewer } = getServerLastInfo(opts.release, opts.localProgress);
  const byId = (id?: number | null) =>
    typeof id === 'number' && id > 0 ? types.find((t) => t.id === id) ?? null : null;

  return (
    byId(opts.explicitTypeId) ??
    (serverIsNewer ? byId(serverTypeId) : null) ??
    byId(opts.localProgress?.typeId) ??
    byId(opts.dubPref?.typeId) ??
    types.find((t) => t.pinned) ??
    byId(serverTypeId) ??
    types[0]
  );
}

export function pickInitialSource(
  sources: EpisodeSource[],
  chosenTypeId: number | undefined,
  opts: DubSourceSelectionOpts = {},
): EpisodeSource | null {
  if (!sources.length) return null;
  const { serverSourceId, serverIsNewer } = getServerLastInfo(opts.release, opts.localProgress);
  const byId = (id?: number | null) =>
    typeof id === 'number' && id > 0 ? sources.find((s) => s.id === id) ?? null : null;

  const localSourceForType =
    opts.localProgress && opts.localProgress.typeId === chosenTypeId
      ? opts.localProgress.sourceId
      : undefined;
  const prefSourceForType =
    opts.dubPref && opts.dubPref.typeId === chosenTypeId
      ? opts.dubPref.sourceId
      : undefined;

  return (
    byId(opts.explicitSourceId) ??
    (serverIsNewer ? byId(serverSourceId) : null) ??
    byId(localSourceForType) ??
    byId(prefSourceForType) ??
    byId(serverSourceId) ??
    sources[0]
  );
}

export function pickInitialDubAndSource(
  types: DubType[],
  sources: EpisodeSource[],
  opts: DubSourceSelectionOpts = {},
): { type: DubType | null; source: EpisodeSource | null } {
  const type = pickInitialDubType(types, opts);
  const source = pickInitialSource(sources, type?.id, opts);
  return { type, source };
}

export function resolveResumeTarget(
  episodes: Episode[],
  localProgress?: WatchProgressEntry | null,
  release?: Release | null,
): ResumeTarget {
  if (!episodes.length) {
    return { episodeIndex: 0, episode: null, startTime: 0, reason: 'start' };
  }

  const serverMs = normalizeTimestampMs(release?.last_view_timestamp);
  const lastEp = release?.last_view_episode;

  const localIdx = localProgress
    ? episodes.findIndex((e) => e.position === localProgress.position)
    : -1;
  const cloudIdx = lastEp
    ? episodes.findIndex((e) => e.position === lastEp.position)
    : -1;

  // Priority 1: Local progress (unless cloud points to a different episode watched more recently)
  if (
    localIdx >= 0 &&
    localProgress &&
    (cloudIdx < 0 || cloudIdx === localIdx || localProgress.updatedAt >= serverMs)
  ) {
    const nearEnd =
      localProgress.duration > 0 &&
      localProgress.currentTime / localProgress.duration >= 0.92;
    if (nearEnd && localIdx + 1 < episodes.length) {
      return {
        episodeIndex: localIdx + 1,
        episode: episodes[localIdx + 1],
        startTime: 0,
        reason: 'local',
        lastWatchedName: episodes[localIdx].name,
      };
    }
    return {
      episodeIndex: localIdx,
      episode: episodes[localIdx],
      startTime: Math.max(0, localProgress.currentTime),
      reason: 'local',
      lastWatchedName: episodes[localIdx].name,
    };
  }

  // Priority 2: Cloud last_view_episode synced from phone or another device
  if (cloudIdx >= 0) {
    const isWatched = Boolean(episodes[cloudIdx].is_watched || lastEp?.is_watched);
    if (isWatched && cloudIdx + 1 < episodes.length) {
      return {
        episodeIndex: cloudIdx + 1,
        episode: episodes[cloudIdx + 1],
        startTime: 0,
        reason: 'cloud-next',
        lastWatchedName: episodes[cloudIdx].name,
      };
    }
    return {
      episodeIndex: cloudIdx,
      episode: episodes[cloudIdx],
      startTime: 0,
      reason: 'cloud-last',
      lastWatchedName: episodes[cloudIdx].name,
    };
  }

  // Priority 3: Account-synced episode watched flags fallback
  let lastWatchedIdx = -1;
  for (let i = 0; i < episodes.length; i++) {
    if (episodes[i].is_watched) lastWatchedIdx = i;
  }
  if (lastWatchedIdx >= 0) {
    const nextIdx =
      lastWatchedIdx + 1 < episodes.length ? lastWatchedIdx + 1 : lastWatchedIdx;
    return {
      episodeIndex: nextIdx,
      episode: episodes[nextIdx],
      startTime: 0,
      reason: 'watched-next',
      lastWatchedName: episodes[lastWatchedIdx].name,
    };
  }

  return { episodeIndex: 0, episode: episodes[0], startTime: 0, reason: 'start' };
}
