// AWS deployment: TV episode progress stored in localStorage.

export interface MarkedTvEpisode {
  id: string;
  user_id: string;
  show_id: number;
  season_number: number;
  episode_number: number;
  episode_name: string | null;
  air_date: string | null;
  watched_at: string;
}

export interface MarkTvEpisodeInput {
  showId: number;
  seasonNumber: number;
  episodeNumber: number;
  episodeName?: string | null;
  airDate?: string | null;
  showName?: string | null;
  posterPath?: string | null;
}

export interface BatchTvEpisodeInput {
  showId: number;
  episodes: Array<{
    season_number: number;
    episode_number: number;
    episode_name?: string | null;
    air_date?: string | null;
  }>;
  showName?: string | null;
  posterPath?: string | null;
  lastWatchedSeason?: number | null;
  lastWatchedEpisode?: number | null;
  watchedStatus?: "watching" | "completed";
}

function getUserIdFromStorage(): string | null {
  try {
    // Try to get userId from auth storage keys
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("cinetrekker_tv_episodes_")) {
        return key.replace("cinetrekker_tv_episodes_", "");
      }
    }
  } catch { /* ignore */ }
  return null;
}

function getEpisodesKey(userId: string): string {
  return `cinetrekker_tv_episodes_${userId}`;
}

function readEpisodes(userId: string): MarkedTvEpisode[] {
  try {
    const raw = localStorage.getItem(getEpisodesKey(userId));
    if (!raw) return [];
    return JSON.parse(raw) as MarkedTvEpisode[];
  } catch {
    return [];
  }
}

function writeEpisodes(userId: string, episodes: MarkedTvEpisode[]): void {
  try {
    localStorage.setItem(getEpisodesKey(userId), JSON.stringify(episodes));
  } catch { /* ignore */ }
}

// We need userId for these operations. It's passed implicitly via the auth context.
// Store a "current user" key so these pure functions can reference it.
let _currentUserId: string | null = null;
export function setTvEpisodeProgressUserId(userId: string | null): void {
  _currentUserId = userId;
}

function requireUserId(): string {
  if (_currentUserId) return _currentUserId;
  const id = getUserIdFromStorage();
  if (id) return id;
  throw new Error("No authenticated user for TV episode progress");
}

export async function markTvEpisodeWatched(
  input: MarkTvEpisodeInput,
): Promise<MarkedTvEpisode> {
  const userId = requireUserId();
  const episodes = readEpisodes(userId);
  const id = `${userId}_${input.showId}_${input.seasonNumber}_${input.episodeNumber}`;
  const watchedAt = new Date().toISOString();

  const episode: MarkedTvEpisode = {
    id,
    user_id: userId,
    show_id: input.showId,
    season_number: input.seasonNumber,
    episode_number: input.episodeNumber,
    episode_name: input.episodeName ?? null,
    air_date: input.airDate ?? null,
    watched_at: watchedAt,
  };

  const filtered = episodes.filter(
    (e) =>
      !(e.show_id === input.showId &&
        e.season_number === input.seasonNumber &&
        e.episode_number === input.episodeNumber),
  );
  filtered.push(episode);
  writeEpisodes(userId, filtered);
  return episode;
}

export async function removeTvEpisodeWatched(
  showId: number,
  seasonNumber: number,
  episodeNumber: number,
): Promise<void> {
  const userId = requireUserId();
  const episodes = readEpisodes(userId);
  const filtered = episodes.filter(
    (e) =>
      !(e.show_id === showId &&
        e.season_number === seasonNumber &&
        e.episode_number === episodeNumber),
  );
  writeEpisodes(userId, filtered);
}

export async function markTvEpisodesBatch(input: BatchTvEpisodeInput): Promise<void> {
  const userId = requireUserId();
  const episodes = readEpisodes(userId);
  const watchedAt = new Date().toISOString();

  const newEpisodes: MarkedTvEpisode[] = input.episodes.map((ep) => ({
    id: `${userId}_${input.showId}_${ep.season_number}_${ep.episode_number}`,
    user_id: userId,
    show_id: input.showId,
    season_number: ep.season_number,
    episode_number: ep.episode_number,
    episode_name: ep.episode_name ?? null,
    air_date: ep.air_date ?? null,
    watched_at: watchedAt,
  }));

  // Upsert: remove existing entries for these episodes, add new ones
  const newKeys = new Set(newEpisodes.map((e) => e.id));
  const filtered = episodes.filter((e) => !newKeys.has(e.id));
  writeEpisodes(userId, [...filtered, ...newEpisodes]);
}
