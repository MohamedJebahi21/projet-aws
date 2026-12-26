import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import { createLogger } from "@/lib/logger";

export type FollowMediaType = "movie" | "tv";

export interface FollowedTitle {
  id: string;
  mediaId: number;
  mediaType: FollowMediaType;
  title?: string;
  posterPath?: string | null;
  followedAt: string;
  userId?: string;
}

export interface FollowedTitleState {
  movie_id: string;
  media_type: FollowMediaType;
  tmdb_id: number;
  release_date: string | null;
  status: string | null;
  number_of_seasons: number | null;
  last_episode_air_date: string | null;
  last_episode_season_number: number | null;
  last_episode_number: number | null;
  updated_at?: string;
}

interface FollowTitleInput {
  mediaId: number;
  mediaType: FollowMediaType;
  title: string;
  posterPath: string | null;
  initialState?: FollowedTitleState;
}

const GUEST_FOLLOWS_KEY = "cinetrekker_guest_follows";
const GUEST_FOLLOWS_EVENT = "cinetrekker:guest-follows-updated";
const GUEST_TITLE_STATE_KEY = "cinetrekker_guest_followed_title_state";
const logger = createLogger("title-follows");

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function createFollowKey(mediaType: FollowMediaType, mediaId: number) {
  return `${mediaType}-${mediaId}`;
}

function dedupeTitles(items: FollowedTitle[]) {
  const unique = new Map<string, FollowedTitle>();
  for (const item of items) {
    unique.set(item.id, item);
  }
  return Array.from(unique.values()).sort(
    (left, right) =>
      new Date(right.followedAt).getTime() - new Date(left.followedAt).getTime(),
  );
}

export function readGuestTitleFollows(): FollowedTitle[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(GUEST_FOLLOWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? dedupeTitles(parsed as FollowedTitle[]) : [];
  } catch (error) {
    logger.warn("Failed to read guest title follows", error);
    return [];
  }
}

export function writeGuestTitleFollows(items: FollowedTitle[]) {
  const next = dedupeTitles(items);
  if (!canUseStorage()) return next;
  try {
    window.localStorage.setItem(GUEST_FOLLOWS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(GUEST_FOLLOWS_EVENT));
  } catch (error) {
    logger.warn("Failed to write guest title follows", error);
  }
  return next;
}

function clearGuestTitleFollows() {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(GUEST_FOLLOWS_KEY);
    window.dispatchEvent(new CustomEvent(GUEST_FOLLOWS_EVENT));
  } catch {}
}

export function readGuestFollowStates(): Record<string, FollowedTitleState> {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(GUEST_TITLE_STATE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function writeGuestFollowState(state: FollowedTitleState) {
  if (!canUseStorage()) return;
  try {
    const current = readGuestFollowStates();
    current[state.movie_id] = { ...state, updated_at: new Date().toISOString() };
    window.localStorage.setItem(GUEST_TITLE_STATE_KEY, JSON.stringify(current));
  } catch {}
}

export function removeGuestFollowState(movieId: string) {
  if (!canUseStorage()) return;
  try {
    const current = readGuestFollowStates();
    delete current[movieId];
    window.localStorage.setItem(GUEST_TITLE_STATE_KEY, JSON.stringify(current));
  } catch {}
}

function readUserTitleFollows(userId: string): FollowedTitle[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(`cinetrekker_user_follows_${userId}`);
    if (!raw) return [];
    return dedupeTitles(JSON.parse(raw) as FollowedTitle[]);
  } catch {
    return [];
  }
}

function writeUserTitleFollows(userId: string, items: FollowedTitle[]): FollowedTitle[] {
  const next = dedupeTitles(items);
  if (!canUseStorage()) return next;
  try {
    window.localStorage.setItem(`cinetrekker_user_follows_${userId}`, JSON.stringify(next));
  } catch {}
  return next;
}

export function isFollowStateSchemaMissing() {
  return true;
}

/** Build a FollowedTitleState snapshot from TMDB detail data. */
export function buildFollowedTitleState(
  mediaType: FollowMediaType,
  mediaId: number,
  details: {
    release_date?: string | null;
    status?: string | null;
    number_of_seasons?: number | null;
    last_episode_to_air?: {
      air_date?: string | null;
      season_number?: number | null;
      episode_number?: number | null;
    } | null;
  },
): FollowedTitleState {
  return {
    movie_id: `${mediaType}-${mediaId}`,
    media_type: mediaType,
    tmdb_id: mediaId,
    release_date: details.release_date ?? null,
    status: details.status ?? null,
    number_of_seasons: details.number_of_seasons ?? null,
    last_episode_air_date: details.last_episode_to_air?.air_date ?? null,
    last_episode_season_number:
      details.last_episode_to_air?.season_number ?? null,
    last_episode_number: details.last_episode_to_air?.episode_number ?? null,
    updated_at: new Date().toISOString(),
  };
}

export function useTitleFollows() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [guestFollows, setGuestFollows] = useState<FollowedTitle[]>(() =>
    readGuestTitleFollows(),
  );

  useEffect(() => {
    if (!canUseStorage()) return;
    const sync = () => setGuestFollows(readGuestTitleFollows());
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === GUEST_FOLLOWS_KEY) sync();
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener(GUEST_FOLLOWS_EVENT, sync as EventListener);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(GUEST_FOLLOWS_EVENT, sync as EventListener);
    };
  }, []);

  // Sync guest follows to user account upon login
  useEffect(() => {
    if (!user) return;
    const guestItems = readGuestTitleFollows();
    if (guestItems.length === 0) return;

    const existing = readUserTitleFollows(user.id);
    const updated = writeUserTitleFollows(user.id, [...guestItems, ...existing]);
    clearGuestTitleFollows();
    setGuestFollows([]);
    queryClient.setQueryData(["title-follows", user.id], updated);
  }, [user, queryClient]);

  const { data: remoteFollows = [], isLoading: isRemoteLoading } = useQuery({
    queryKey: ["title-follows", user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return [];
      return readUserTitleFollows(user.id);
    },
  });

  const followedTitles = user ? remoteFollows : guestFollows;

  const followMutation = useMutation({
    mutationFn: async ({
      mediaId,
      mediaType,
      title,
      posterPath,
      initialState,
    }: FollowTitleInput) => {
      const followId = createFollowKey(mediaType, mediaId);
      const newFollow: FollowedTitle = {
        id: followId,
        mediaId,
        mediaType,
        title,
        posterPath,
        followedAt: new Date().toISOString(),
        userId: user ? user.id : "guest",
      };

      if (!user) {
        const next = writeGuestTitleFollows([
          ...readGuestTitleFollows().filter((item) => item.id !== followId),
          newFollow,
        ]);
        setGuestFollows(next);
        if (initialState) writeGuestFollowState(initialState);
        return { initialState, mediaType, followId, title, userId: "guest" };
      }

      const existing = readUserTitleFollows(user.id);
      writeUserTitleFollows(user.id, [
        ...existing.filter((item) => item.id !== followId),
        newFollow,
      ]);
      return { initialState, mediaType, followId, title, userId: user.id };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["title-follows"] });
      queryClient.invalidateQueries({ queryKey: ["followed-shows"] });
      toast({
        title:
          result.mediaType === "tv"
            ? `Following ${result.title}`
            : `Tracking ${result.title}`,
        description: "You will receive updates for this title.",
      });
    },
  });

  const unfollowMutation = useMutation({
    mutationFn: async ({
      mediaId,
      mediaType,
    }: {
      mediaId: number;
      mediaType: FollowMediaType;
    }) => {
      const followId = createFollowKey(mediaType, mediaId);

      if (!user) {
        const next = writeGuestTitleFollows(
          readGuestTitleFollows().filter((item) => item.id !== followId),
        );
        setGuestFollows(next);
        removeGuestFollowState(followId);
        return { followId, mediaType };
      }

      const existing = readUserTitleFollows(user.id);
      writeUserTitleFollows(
        user.id,
        existing.filter((item) => item.id !== followId),
      );
      return { followId, mediaType };
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["title-follows"] });
      queryClient.invalidateQueries({ queryKey: ["followed-shows"] });
      toast({
        title:
          variables.mediaType === "tv" ? "Show unfollowed" : "Movie untracked",
      });
    },
  });

  const isFollowing = (mediaId: number, mediaType: FollowMediaType) => {
    const key = createFollowKey(mediaType, mediaId);
    return followedTitles.some((item) => item.id === key);
  };

  return {
    followedTitles,
    isLoading: user ? isRemoteLoading : false,
    followTitle: followMutation.mutate,
    unfollowTitle: unfollowMutation.mutate,
    isFollowing,
    isFollowPending: followMutation.isPending || unfollowMutation.isPending,
    isPending: followMutation.isPending || unfollowMutation.isPending,
  };
}
