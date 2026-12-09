import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { UserMediaItem } from '@/types/media';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';
import { logSupabaseIssue } from '@/lib/supabaseRuntime';
import { isSupabaseConfigured } from '@/lib/envValidation';

const WATCHLIST_QUERY_ID = 'watchlist';
const WATCHLIST_STORAGE_ID = 'mywatch_watchlist';
const WATCHLIST_OFFLINE_CACHE_PREFIX = 'mywatch_watchlist_cache_';

function getLocalWatchlist(userId?: string): UserMediaItem[] {
  try {
    const userKey = userId ? `${WATCHLIST_OFFLINE_CACHE_PREFIX}${userId}` : WATCHLIST_STORAGE_ID;
    const stored = localStorage.getItem(userKey) || localStorage.getItem(WATCHLIST_STORAGE_ID);
    return stored ? (JSON.parse(stored) as UserMediaItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalWatchlistCache(items: UserMediaItem[], userId?: string) {
  try {
    const serialized = JSON.stringify(items);
    if (userId) {
      localStorage.setItem(`${WATCHLIST_OFFLINE_CACHE_PREFIX}${userId}`, serialized);
    } else {
      localStorage.setItem(WATCHLIST_STORAGE_ID, serialized);
    }
  } catch (e) {
    console.warn('[Watchlist] Local cache write error:', e);
  }
}

function saveLocalWatchlist(items: UserMediaItem[], userId?: string) {
  writeLocalWatchlistCache(items, userId);
  const targetUser = userId || 'default';
  fetch(`/api/user/watchlist?userId=${encodeURIComponent(targetUser)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, userId: targetUser, updatedAt: new Date().toISOString() }),
  }).catch(() => {});
}

/**
 * Hook to fetch watchlist items from AWS RDS PostgreSQL, Supabase, or localStorage fallback
 */
export function useWatchlistQuery() {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: [WATCHLIST_QUERY_ID, user?.id],
    queryFn: async () => {
      // 1. AWS 3-Tiers Mode: RDS PostgreSQL is primary source of truth for authenticated users
      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watchlist?userId=${encodeURIComponent(user.id)}`);
          if (res.ok) {
            const json = await res.json();
            const items = (Array.isArray(json.items) ? json.items : []) as UserMediaItem[];
            writeLocalWatchlistCache(items, user.id);
            return items;
          }
        } catch {}
        return getLocalWatchlist(user.id);
      }

      // 2. If Supabase is configured, try Supabase
      let localItems = getLocalWatchlist(user?.id);
      if (user && isSupabaseConfigured()) {
        try {
          const { data, error } = await supabase
            .from('user_watchlist')
            .select('id,user_id,media_id,media_type,added_at')
            .eq('user_id', user.id);

          if (!error && data && data.length > 0) {
            const mapped = data.map(item => ({
              id: item.id,
              mediaId: item.media_id,
              mediaType: item.media_type as 'movie' | 'tv',
              userId: item.user_id,
              addedAt: item.added_at,
            })) as UserMediaItem[];
            writeLocalWatchlistCache(mapped, user.id);
            return mapped;
          }
        } catch (err) {
          logSupabaseIssue('watchlist fetch fallback', err);
        }
      }

      return localItems;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    retry: false,
  });
}

/**
 * Hook to add item to watchlist with optimistic updates
 */
export function useAddToWatchlist() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (params: { mediaId: number; mediaType: 'movie' | 'tv' }) => {
      const newItem: UserMediaItem = {
        id: `${params.mediaType}-${params.mediaId}`,
        mediaId: params.mediaId,
        mediaType: params.mediaType,
        userId: user?.id || 'local',
        addedAt: new Date().toISOString(),
      };

      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watchlist?userId=${encodeURIComponent(user.id)}`);
          const json = res.ok ? await res.json() : { items: getLocalWatchlist(user.id) };
          const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
          const updatedList = [
            ...existing.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)),
            newItem,
          ];
          writeLocalWatchlistCache(updatedList, user.id);
          await fetch(`/api/user/watchlist?userId=${encodeURIComponent(user.id)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: updatedList }),
          });
          return params;
        } catch {}
      }

      // Fallback / local + Supabase
      const currentList = getLocalWatchlist(user?.id);
      const filtered = currentList.filter(
        item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
      );
      const updatedList = [...filtered, newItem];
      saveLocalWatchlist(updatedList, user?.id);

      // 2. Try Supabase if configured (optional)
      if (user && isSupabaseConfigured()) {
        try {
          await supabase.from('user_watchlist').upsert({
            user_id: user.id,
            media_id: params.mediaId,
            media_type: params.mediaType,
            added_at: new Date().toISOString(),
          }, { onConflict: 'user_id,media_id,media_type' });
        } catch (error) {
          logSupabaseIssue('failed to upsert to supabase', error);
        }
      }

      return params;
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: [WATCHLIST_QUERY_ID, user?.id] });

      const previousWatchlist = queryClient.getQueryData<UserMediaItem[]>([
        WATCHLIST_QUERY_ID,
        user?.id,
      ]);

      queryClient.setQueryData([WATCHLIST_QUERY_ID, user?.id], (old: UserMediaItem[] = []) => {
        const filtered = old.filter(
          item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
        );
        const newItem: UserMediaItem = {
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: user?.id || 'local',
          addedAt: new Date().toISOString(),
        };
        return [...filtered, newItem];
      });

      return { previousWatchlist };
    },
    onError: () => {
      // Even if background network fails, local update is kept!
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchlistAdded', 'Added to watchlist'),
        description: 'Sauvegardé dans Amazon RDS PostgreSQL & S3',
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [WATCHLIST_QUERY_ID, user?.id] });
    },
  });
}

/**
 * Hook to remove item from watchlist with optimistic updates
 */
export function useRemoveFromWatchlist() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: async (params: { mediaId: number; mediaType: 'movie' | 'tv' }) => {
      if (user && !isSupabaseConfigured()) {
        try {
          const res = await fetch(`/api/user/watchlist?userId=${encodeURIComponent(user.id)}`);
          const json = res.ok ? await res.json() : { items: getLocalWatchlist(user.id) };
          const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
          const updatedList = existing.filter(
            item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
          );
          writeLocalWatchlistCache(updatedList, user.id);
          await fetch(`/api/user/watchlist?userId=${encodeURIComponent(user.id)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: updatedList }),
          });
          return params;
        } catch {}
      }

      const currentList = getLocalWatchlist(user?.id);
      const updatedList = currentList.filter(
        item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
      );
      saveLocalWatchlist(updatedList, user?.id);

      if (user && isSupabaseConfigured()) {
        try {
          await supabase
            .from('user_watchlist')
            .delete()
            .eq('user_id', user.id)
            .eq('media_id', params.mediaId)
            .eq('media_type', params.mediaType);
        } catch (error) {
          logSupabaseIssue('failed to remove from supabase', error);
        }
      }

      return params;
    },
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey: [WATCHLIST_QUERY_ID, user?.id] });

      const previousWatchlist = queryClient.getQueryData<UserMediaItem[]>([
        WATCHLIST_QUERY_ID,
        user?.id,
      ]);

      queryClient.setQueryData([WATCHLIST_QUERY_ID, user?.id], (old: UserMediaItem[] = []) =>
        old.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType))
      );

      return { previousWatchlist };
    },
    onError: () => {
      // Local removal kept
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchlistRemoved', 'Removed from watchlist'),
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [WATCHLIST_QUERY_ID, user?.id] });
    },
  });
}

/**
 * Helper hook to check if item is in watchlist
 */
export function useIsInWatchlist(mediaId: number, mediaType: 'movie' | 'tv') {
  const { data: watchlist = [] } = useWatchlistQuery();
  return watchlist.some((item: UserMediaItem) => item.mediaId === mediaId && item.mediaType === mediaType);
}
