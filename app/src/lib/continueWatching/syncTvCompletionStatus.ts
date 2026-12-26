// AWS deployment: TV completion status synced via localStorage.

function getStorageKey(userId: string) {
  return `cinetrekker_cw_completion_${userId}`;
}

interface CompletionEntry {
  user_id: string;
  media_id: number;
  media_type: "tv";
  status: "completed" | "watching";
  watched_at: string;
}

export async function syncTvCompletionStatuses(params: {
  userId: string;
  toComplete: number[];
  toReopen: number[];
}): Promise<void> {
  const { userId, toComplete, toReopen } = params;
  if (toComplete.length === 0 && toReopen.length === 0) return;

  const watchedAt = new Date().toISOString();
  try {
    const key = getStorageKey(userId);
    const raw = localStorage.getItem(key);
    const existing: CompletionEntry[] = raw ? (JSON.parse(raw) as CompletionEntry[]) : [];

    const entryMap = new Map<number, CompletionEntry>();
    for (const e of existing) {
      entryMap.set(e.media_id, e);
    }

    for (const mediaId of toComplete) {
      entryMap.set(mediaId, { user_id: userId, media_id: mediaId, media_type: "tv", status: "completed", watched_at: watchedAt });
    }
    for (const mediaId of toReopen) {
      entryMap.set(mediaId, { user_id: userId, media_id: mediaId, media_type: "tv", status: "watching", watched_at: watchedAt });
    }

    localStorage.setItem(key, JSON.stringify(Array.from(entryMap.values())));
  } catch {
    // Best-effort; ignore storage errors
  }
}
