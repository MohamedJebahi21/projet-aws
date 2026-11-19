import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { UserMediaItem } from '@/types/media';
import { validateNote, validateRating } from '@/lib/validation';
import { useToast } from '@/hooks/use-toast';
import { useTranslation } from 'react-i18next';

const WATCHED_QUERY_ID = 'watched';
const WATCHED_STORAGE_ID = 'mywatch_watched';
const WATCHED_OFFLINE_CACHE_PREFIX = 'mywatch_watched_cache_';

/**
 * Hook to fetch watched items from AWS API or localStorage
 */
export function useWatchedQuery() {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: [WATCHED_QUERY_ID, user?.id],
    queryFn: async () => {
      if (user) {
        try {
          const res = await fetch(`/api/user/watched?userId=${user.id}`);
          if (!res.ok) throw new Error('Failed to fetch watched');
          const json = await res.json();
          const items = Array.isArray(json.items) ? json.items : [];

          localStorage.setItem(
            `${WATCHED_OFFLINE_CACHE_PREFIX}${user.id}`,
            JSON.stringify(items),
          );

          return items as UserMediaItem[];
        } catch (error) {
          const cached = localStorage.getItem(`${WATCHED_OFFLINE_CACHE_PREFIX}${user.id}`);
          return cached ? (JSON.parse(cached) as UserMediaItem[]) : [];
        }
      } else {
        // Fetch from localStorage
        const stored = localStorage.getItem(WATCHED_STORAGE_ID);
        return stored ? (JSON.parse(stored) as UserMediaItem[]) : [];
      }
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

      if (user) {
        const newItem: UserMediaItem = {
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: user.id,
          rating: validatedRating,
          note: validatedNote,
          status: (params.status as UserMediaItem['status']) || 'completed',
          addedAt: new Date().toISOString(),
          watchedAt: new Date().toISOString(),
        };

        const res = await fetch(`/api/user/watched?userId=${user.id}`);
        const json = res.ok ? await res.json() : { items: [] };
        const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
        const filtered = existing.filter(
          (item) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
        );
        filtered.push(newItem);

        const postRes = await fetch(`/api/user/watched?userId=${user.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: filtered }),
        });
        if (!postRes.ok) throw new Error('Failed to save watched item');
      }
      return { ...params, rating: validatedRating, note: validatedNote };
    },
    onMutate: async (params) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });

      // Snapshot previous state
      const previousWatched = queryClient.getQueryData<UserMediaItem[]>([
        WATCHED_QUERY_ID,
        user?.id,
      ]);

      // Optimistic update
      queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], (old: UserMediaItem[] = []) => {
        const filtered = old.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType));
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

      // Update localStorage if not authenticated
      if (!user) {
        const stored = localStorage.getItem(WATCHED_STORAGE_ID);
        const list: UserMediaItem[] = stored ? JSON.parse(stored) as UserMediaItem[] : [];
        const newList = list.filter((item: UserMediaItem) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType));
        newList.push({
          id: `${params.mediaType}-${params.mediaId}`,
          mediaId: params.mediaId,
          mediaType: params.mediaType,
          userId: 'local',
          rating: validateRating(params.rating),
          note: validateNote(params.note),
          status: (params.status as UserMediaItem['status']) || 'completed',
          addedAt: new Date().toISOString(),
          watchedAt: new Date().toISOString(),
        });
        localStorage.setItem(WATCHED_STORAGE_ID, JSON.stringify(newList));
      }

      return { previousWatched };
    },
    onError: (error, variables, context) => {
      if (context?.previousWatched) {
        queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], context.previousWatched);
      }
      toast({
        title: t('actions.error', 'Error'),
        description: t('actions.watchedAddError', 'Failed to mark as watched'),
        variant: "destructive",
      });
    },
    onSuccess: () => {
      toast({
        title: t('actions.watchedAdded', 'Marked as watched'),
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
      if (user) {
        const res = await fetch(`/api/user/watched?userId=${user.id}`);
        const json = res.ok ? await res.json() : { items: [] };
        const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
        const filtered = existing.filter(
          (item) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType)
        );
        const postRes = await fetch(`/api/user/watched?userId=${user.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: filtered }),
        });
        if (!postRes.ok) throw new Error('Failed to remove watched item');
      }
      return params;
    },
    onMutate: async (params) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });

      // Snapshot previous state
      const previousWatched = queryClient.getQueryData<UserMediaItem[]>([
        WATCHED_QUERY_ID,
        user?.id,
      ]);

      // Optimistic update
      queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], (old: UserMediaItem[] = []) =>
        old.filter(item => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType))
      );

      // Update localStorage if not authenticated
      if (!user) {
        const stored = localStorage.getItem(WATCHED_STORAGE_ID);
        const list: UserMediaItem[] = stored ? JSON.parse(stored) as UserMediaItem[] : [];
        const newList = list.filter((item: UserMediaItem) => !(item.mediaId === params.mediaId && item.mediaType === params.mediaType));
        localStorage.setItem(WATCHED_STORAGE_ID, JSON.stringify(newList));
      }

      return { previousWatched };
    },
    onError: (error, variables, context) => {
      if (context?.previousWatched) {
        queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], context.previousWatched);
      }
      toast({
        title: t('actions.error', 'Error'),
        description: t('actions.watchedRemoveError', 'Failed to remove from watched'),
        variant: "destructive",
      });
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

      if (user) {
        const res = await fetch(`/api/user/watched?userId=${user.id}`);
        const json = res.ok ? await res.json() : { items: [] };
        const existing: UserMediaItem[] = Array.isArray(json.items) ? json.items : [];
        const updated = existing.map((item) =>
          item.mediaId === params.mediaId && item.mediaType === params.mediaType
            ? { ...item, ...validatedUpdates }
            : item
        );
        const postRes = await fetch(`/api/user/watched?userId=${user.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: updated }),
        });
        if (!postRes.ok) throw new Error('Failed to update watched item');
      }
      return params;
    },
    onMutate: async (params) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: [WATCHED_QUERY_ID, user?.id] });

      // Snapshot previous state
      const previousWatched = queryClient.getQueryData<UserMediaItem[]>([
        WATCHED_QUERY_ID,
        user?.id,
      ]);

      // Optimistic update
      queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], (old: UserMediaItem[] = []) =>
        old.map(item =>
          item.mediaId === params.mediaId && item.mediaType === params.mediaType
            ? { ...item, ...params.updates }
            : item
        )
      );

      // Update localStorage if not authenticated
      if (!user) {
        const stored = localStorage.getItem(WATCHED_STORAGE_ID);
        const list: UserMediaItem[] = stored ? JSON.parse(stored) as UserMediaItem[] : [];
        const newList = list.map((item: UserMediaItem) =>
          item.mediaId === params.mediaId && item.mediaType === params.mediaType
            ? { ...item, ...params.updates }
            : item
        );
        localStorage.setItem(WATCHED_STORAGE_ID, JSON.stringify(newList));
      }

      return { previousWatched };
    },
    onError: (error, variables, context) => {
      if (context?.previousWatched) {
        queryClient.setQueryData([WATCHED_QUERY_ID, user?.id], context.previousWatched);
      }
      toast({
        title: t('actions.error', 'Error'),
        description: t('actions.watchedUpdateError', 'Failed to update watched item'),
        variant: "destructive",
      });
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
