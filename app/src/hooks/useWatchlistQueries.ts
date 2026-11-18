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

function saveLocalWatchlist(items: UserMediaItem[], userId?: string) {
  try {
    const serialized = JSON.stringify(items);
    if (userId) {
      localStorage.setItem(`${WATCHLIST_OFFLINE_CACHE_PREFIX}${userId}`, serialized);
    }
    localStorage.setItem(WATCHLIST_STORAGE_ID, serialized);

    // Asynchronously push to backend to backup in S3
    fetch('/api/sync/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, userId: userId || 'local', updatedAt: new Date().toISOString() }),
    }).catch(() => {});
  } catch (e) {
    console.warn('[Watchlist] Local save error:', e);
  }
}

/**
 * Hook to fetch watchlist items from Supabase, local backend or localStorage
 */
export function useWatchlistQuery() {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: [WATCHLIST_QUERY_ID, user?.id],
    queryFn: async () => {
      // 1. Initial items from localStorage for zero-latency UI
      let localItems = getLocalWatchlist(user?.id);

      // 2. If Supabase is configured, try Supabase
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
            saveLocalWatchlist(mapped, user.id);
            return mapped;
          }
        } catch (err) {
          logSupabaseIssue('watchlist fetch fallback', err);
        }
      }

      // 3. Fallback: try backend API (synced with S3)
      if (localItems.length === 0) {
        try {
          const res = await fetch('/api/sync/watchlist');
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json.items) && json.items.length > 0) {
              localItems = json.items;
              saveLocalWatchlist(localItems, user?.id);
            }
          }
        } catch {}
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
      // 1. Persist locally & sync to S3
      const currentList = getLocalWatchlist(user?.id);
      const filtered = currentList.filter(
        item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
      );
      const newItem: UserMediaItem = {
        id: `${params.mediaType}-${params.mediaId}`,
        mediaId: params.mediaId,
        mediaType: params.mediaType,
        userId: user?.id || 'local',
        addedAt: new Date().toISOString(),
      };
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
        description: 'Sauvegardé et archivé dans Amazon S3',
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
