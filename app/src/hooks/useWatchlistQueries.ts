import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { UserMediaItem } from '@/types/media';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';

const WATCHLIST_QUERY_ID = 'watchlist';
const WATCHLIST_STORAGE_ID = 'mywatch_watchlist';
const WATCHLIST_OFFLINE_CACHE_PREFIX = 'mywatch_watchlist_cache_';

/**
 * Hook to fetch watchlist items from AWS API or localStorage
 */
export function useWatchlistQuery() {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: [WATCHLIST_QUERY_ID, user?.id],
    queryFn: async () => {
      if (user) {
        try {
          const res = await fetch(`/api/user/watchlist?userId=${user.id}`);
          if (!res.ok) throw new Error('Failed to fetch watchlist');
          const json = await res.json();
          const items: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];

          localStorage.setItem(
            `${WATCHLIST_OFFLINE_CACHE_PREFIX}${user.id}`,
            JSON.stringify(items),
          );

          return items;
        } catch (err) {
          const cached = localStorage.getItem(`${WATCHLIST_OFFLINE_CACHE_PREFIX}${user.id}`);
          return cached ? (JSON.parse(cached) as UserMediaItem[]) : [];
        }
      } else {
        // Fetch from localStorage
        const stored = localStorage.getItem(WATCHLIST_STORAGE_ID);
        return stored ? (JSON.parse(stored) as UserMediaItem[]) : [];
      }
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
      if (user) {
        const newItem: UserMediaItem = {
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: user.id,
          addedAt: new Date().toISOString(),
        };

        const res = await fetch(`/api/user/watchlist?userId=${user.id}`);
        const json = res.ok ? await res.json() : { items: [] };
        const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
        const filtered = existing.filter(
          (item) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
        );
        filtered.push(newItem);

        const postRes = await fetch(`/api/user/watchlist?userId=${user.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: filtered }),
        });
        if (!postRes.ok) throw new Error('Failed to save watchlist item');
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
        const filtered = old.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType));
        const newItem: UserMediaItem = {
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: user?.id || 'local',
          addedAt: new Date().toISOString(),
        };
        return [...filtered, newItem];
      });

      if (!user) {
        const stored = localStorage.getItem(WATCHLIST_STORAGE_ID);
        const list: UserMediaItem[] = stored ? JSON.parse(stored) as UserMediaItem[] : [];
        const newList = list.filter((item: UserMediaItem) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType));
        newList.push({
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: 'local',
          addedAt: new Date().toISOString(),
        });
        localStorage.setItem(WATCHLIST_STORAGE_ID, JSON.stringify(newList));
      }

      return { previousWatchlist };
    },
    onError: (error, variables, context) => {
      if (context?.previousWatchlist) {
        queryClient.setQueryData([WATCHLIST_QUERY_ID, user?.id], context.previousWatchlist);
      }
      toast({
        title: t('actions.error', 'Error'),
        description: t('actions.watchlistAddError', 'Failed to add to watchlist'),
        variant: "destructive",
      });
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchlistAdded', 'Added to watchlist'),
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
      if (user) {
        const res = await fetch(`/api/user/watchlist?userId=${user.id}`);
        const json = res.ok ? await res.json() : { items: [] };
        const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
        const filtered = existing.filter(
          (item) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
        );
        const postRes = await fetch(`/api/user/watchlist?userId=${user.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: filtered }),
        });
        if (!postRes.ok) throw new Error('Failed to remove watchlist item');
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

      if (!user) {
        const stored = localStorage.getItem(WATCHLIST_STORAGE_ID);
        const list: UserMediaItem[] = stored ? JSON.parse(stored) as UserMediaItem[] : [];
        const newList = list.filter((item: UserMediaItem) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType));
        localStorage.setItem(WATCHLIST_STORAGE_ID, JSON.stringify(newList));
      }

      return { previousWatchlist };
    },
    onError: (error, variables, context) => {
      if (context?.previousWatchlist) {
        queryClient.setQueryData([WATCHLIST_QUERY_ID, user?.id], context.previousWatchlist);
      }
      toast({
        title: t('actions.error', 'Error'),
        description: t('actions.watchlistRemoveError', 'Failed to remove from watchlist'),
        variant: "destructive",
      });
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
