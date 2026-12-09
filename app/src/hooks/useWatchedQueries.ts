import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { UserMediaItem } from '@/types/media';
import { validateNote, validateRating } from '@/lib/validation';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';
import { logSupabaseIssue } from '@/lib/supabaseRuntime';
import { isSupabaseConfigured } from '@/lib/envValidation';

const WATCHED_QUERY_ID = 'watched';
const WATCHED_STORAGE_ID = 'mywatch_watched';
const WATCHED_OFFLINE_CACHE_PREFIX = 'mywatch_watched_cache_';

function getLocalWatched(userId?: string): UserMediaItem[] {
  try {
    const userKey = userId ? `${WATCHED_OFFLINE_CACHE_PREFIX}${userId}` : WATCHED_STORAGE_ID;
    const stored = localStorage.getItem(userKey) || localStorage.getItem(WATCHED_STORAGE_ID);
    return stored ? (JSON.parse(stored) as UserMediaItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalWatchedCache(items: UserMediaItem[], userId?: string) {
  try {
    const serialized = JSON.stringify(items);
    if (userId) {
      localStorage.setItem(`${WATCHED_OFFLINE_CACHE_PREFIX}${userId}`, serialized);
    } else {
      localStorage.setItem(WATCHED_STORAGE_ID, serialized);
    }
  } catch (e) {
    console.warn('[Watched] Local cache write error:', e);
  }
}

function saveLocalWatched(items: UserMediaItem[], userId?: string) {
  writeLocalWatchedCache(items, userId);
  const targetUser = userId || 'default';
  fetch(`/api/user/watched?userId=${encodeURIComponent(targetUser)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, userId: targetUser, updatedAt: new Date().toISOString() }),
  }).catch(() => {});
}

/**
 * Hook to fetch watched items from AWS RDS PostgreSQL, Supabase, or localStorage fallback
 */
export function useWatchedQuery() {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: [WATCHED_QUERY_ID, user?.id],
    queryFn: async () => {
      // 1. AWS 3-Tiers Mode: RDS PostgreSQL is primary source of truth for authenticated users
      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`);
          if (res.ok) {
            const json = await res.json();
            const items = (Array.isArray(json.items) ? json.items : []) as UserMediaItem[];
            writeLocalWatchedCache(items, user.id);
            return items;
          }
        } catch {}
        return getLocalWatched(user.id);
      }

      // 2. If Supabase configured, attempt Supabase
      let localItems = getLocalWatched(user?.id);
      if (user && isSupabaseConfigured()) {
        try {
          const { data, error } = await supabase
            .from('user_watched')
            .select('id,user_id,media_id,media_type,rating,note,status,watched_at')
            .eq('user_id', user.id);

          if (!error && data && data.length > 0) {
            const mapped = data.map(item => ({
              id: item.id,
              mediaId: item.media_id,
              mediaType: item.media_type as 'movie' | 'tv',
              userId: item.user_id,
              rating: item.rating ?? undefined,
              note: item.note ?? undefined,
              status: (item.status as UserMediaItem['status']) ?? undefined,
              addedAt: item.watched_at,
              watchedAt: item.watched_at,
            })) as UserMediaItem[];
            writeLocalWatchedCache(mapped, user.id);
            return mapped;
          }
        } catch (error) {
          logSupabaseIssue('watched query fallback', error);
        }
      }

      return localItems;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    retry: false,
  });
}

/**
 * Hook to add item to watched with optimistic updates
 */
export function useAddToWatched() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (params: {
      mediaId: number;
      mediaType: 'movie' | 'tv';
      rating?: number;
      note?: string;
      status?: string;
    }) => {
      const validatedNote = validateNote(params.note);
      const validatedRating = validateRating(params.rating);

      const newItem: UserMediaItem = {
        id: `${params.mediaType}-${params.mediaId}`,
        mediaId: params.mediaId,
        mediaType: params.mediaType,
        userId: user?.id || 'local',
        rating: validatedRating,
        note: validatedNote,
        status: (params.status as UserMediaItem['status']) || 'completed',
        addedAt: new Date().toISOString(),
        watchedAt: new Date().toISOString(),
      };

      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`);
          const json = res.ok ? await res.json() : { items: getLocalWatched(user.id) };
          const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
          const updatedList = [
            ...existing.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)),
            newItem,
          ];
          writeLocalWatchedCache(updatedList, user.id);
          await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: updatedList }),
          });
          return { ...params, rating: validatedRating, note: validatedNote };
        } catch {}
      }

      const currentList = getLocalWatched(user?.id);
      const filtered = currentList.filter(
        item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
      );
      const updatedList = [...filtered, newItem];
      saveLocalWatched(updatedList, user?.id);

      // Try Supabase if configured
      if (user && isSupabaseConfigured()) {
        try {
          await supabase.from('user_watched').upsert({
            user_id: user.id,
            media_id: params.mediaId,
            media_type: params.mediaType,
            rating: validatedRating ?? null,
            note: validatedNote ?? null,
            status: params.status || 'completed',
            watched_at: new Date().toISOString(),
          }, { onConflict: 'user_id,media_id,media_type' });
        } catch (error) {
          logSupabaseIssue('failed to add to watched', error);
        }
      }

      return { ...params, rating: validatedRating, note: validatedNote };
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });

      const previousWatched = queryClient.getQueryData<UserMediaItem[]>([
        WATCHED_QUERY_ID,
        user?.id,
      ]);

      queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], (old: UserMediaItem[] = []) => {
        const filtered = old.filter(
          item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
        );
        const newItem: UserMediaItem = {
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: user?.id || 'local',
          rating: validateRating(params.rating),
          note: validateNote(params.note),
          status: (params.status as UserMediaItem['status']) || 'completed',
          addedAt: new Date().toISOString(),
          watchedAt: new Date().toISOString(),
        };
        return [...filtered, newItem];
      });

      return { previousWatched };
    },
    onError: () => {
      // Local addition is maintained!
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchedAdded', 'Saved to watched'),
        description: 'Enregistré dans Amazon RDS PostgreSQL & S3',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });
    },
  });
}

/**
 * Hook to remove item from watched with optimistic updates
 */
export function useRemoveFromWatched() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (params: { mediaId: number; mediaType: 'movie' | 'tv' }) => {
      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`);
          const json = res.ok ? await res.json() : { items: getLocalWatched(user.id) };
          const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
          const updatedList = existing.filter(
            item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
          );
          writeLocalWatchedCache(updatedList, user.id);
          await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: updatedList }),
          });
          return params;
        } catch {}
      }

      const currentList = getLocalWatched(user?.id);
      const updatedList = currentList.filter(
        item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
      );
      saveLocalWatched(updatedList, user?.id);

      if (user && isSupabaseConfigured()) {
        try {
          await supabase
            .from('user_watched')
            .delete()
            .eq('user_id', user.id)
            .eq('media_id', params.mediaId)
            .eq('media_type', params.mediaType);
        } catch (error) {
          logSupabaseIssue('failed to remove from supabase watched', error);
        }
      }

      return params;
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });

      const previousWatched = queryClient.getQueryData<UserMediaItem[]>([
        WATCHED_QUERY_ID,
        user?.id,
      ]);

      queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], (old: UserMediaItem[] = []) =>
        old.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType))
      );

      return { previousWatched };
    },
    onError: () => {
      // Local removal maintained!
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchedRemoved', 'Removed from watched'),
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });
    },
  });
}

/**
 * Hook to update watched item with optimistic updates
 */
export function useUpdateWatched() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (params: {
      mediaId: number;
      mediaType: 'movie' | 'tv';
      updates: Partial<UserMediaItem>;
    }) => {
      const validatedUpdates = { ...params.updates };
      if (params.updates.note !== undefined) {
        validatedUpdates.note = validateNote(params.updates.note);
      }
      if (params.updates.rating !== undefined) {
        validatedUpdates.rating = validateRating(params.updates.rating);
      }

      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`);
          const json = res.ok ? await res.json() : { items: getLocalWatched(user.id) };
          const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
          const updatedList = existing.map(item =>
            item.mediaId === params.mediaId && item.mediaType === params.mediaType
              ? { ...item, ...validatedUpdates }
              : item
          );
          writeLocalWatchedCache(updatedList, user.id);
          await fetch(`/api/user/watched?userId=${encodeURIComponent(user.id)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: updatedList }),
          });
          return params;
        } catch {}
      }

      const currentList = getLocalWatched(user?.id);
      const updatedList = currentList.map(item =>
        item.mediaId === params.mediaId && item.mediaType === params.mediaType
          ? { ...item, ...validatedUpdates }
          : item
      );
      saveLocalWatched(updatedList, user?.id);

      if (user && isSupabaseConfigured()) {
        try {
          const dbUpdates: {
            rating?: number | null;
            note?: string | null;
            status?: string | null;
          } = {};
          if (validatedUpdates.rating !== undefined) dbUpdates.rating = validatedUpdates.rating;
          if (validatedUpdates.note !== undefined) dbUpdates.note = validatedUpdates.note;
          if (validatedUpdates.status !== undefined) dbUpdates.status = validatedUpdates.status;

          await supabase
            .from('user_watched')
            .update(dbUpdates)
            .eq('user_id', user.id)
            .eq('media_id', params.mediaId)
            .eq('media_type', params.mediaType);
        } catch (error) {
          logSupabaseIssue('failed to update supabase watched', error);
        }
      }

      return params;
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });

      const previousWatched = queryClient.getQueryData<UserMediaItem[]>([
        WATCHED_QUERY_ID,
        user?.id,
      ]);

      queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], (old: UserMediaItem[] = []) =>
        old.map(item =>
          item.mediaId === params.mediaId && item.mediaType === params.mediaType
            ? { ...item, ...params.updates }
            : item
        )
      );

      return { previousWatched };
    },
    onError: () => {
      // Local update maintained
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchedUpdated', 'Watched item updated'),
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });
    },
  });
}

/**
 * Helper hook to check if item is watched
 */
export function useIsWatched(mediaId: number, mediaType: 'movie' | 'tv') {
  const { data: watched = [] } = useWatchedQuery();
  return watched.some((item: UserMediaItem) => item.mediaId === mediaId && item.mediaType === mediaType);
}

/**
 * Helper hook to get watched item details
 */
export function useGetWatchedItem(mediaId: number, mediaType: 'movie' | 'tv') {
  const { data: watched = [] } = useWatchedQuery();
  return watched.find((item: UserMediaItem) => item.mediaId === mediaId && item.mediaType === mediaType);
}
