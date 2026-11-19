import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { followRequestSchema } from '@/lib/schemas/apiContracts';

export interface MovieFollower {
  id: string;
  user_id: string;
  movie_id: string;
  created_at: string;
}

function getLocalFollowedMovies(userId: string): MovieFollower[] {
  try {
    const raw = localStorage.getItem(`cinetrekker_movie_followers_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalFollowedMovies(userId: string, items: MovieFollower[]): void {
  try {
    localStorage.setItem(`cinetrekker_movie_followers_${userId}`, JSON.stringify(items));
  } catch {}
}

export function useMovieFollowers() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: followedMovies = [], isLoading } = useQuery({
    queryKey: ['movie-followers', user?.id],
    queryFn: async () => {
      if (!user) return [];
      return getLocalFollowedMovies(user.id);
    },
    enabled: !!user,
  });

  const followMutation = useMutation({
    mutationFn: async (movieId: string) => {
      if (!user) throw new Error('Not authenticated');
      const payload = followRequestSchema.parse({ user_id: user.id, movie_id: movieId });
      const current = getLocalFollowedMovies(user.id);
      if (!current.some((f) => f.movie_id === payload.movie_id)) {
        current.unshift({
          id: `mf-${payload.movie_id}`,
          user_id: user.id,
          movie_id: payload.movie_id,
          created_at: new Date().toISOString(),
        });
        saveLocalFollowedMovies(user.id, current);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['movie-followers'] });
      toast({ title: 'Movie followed successfully' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const unfollowMutation = useMutation({
    mutationFn: async (movieId: string) => {
      if (!user) throw new Error('Not authenticated');
      const payload = followRequestSchema.parse({ user_id: user.id, movie_id: movieId });
      const current = getLocalFollowedMovies(user.id);
      const filtered = current.filter((f) => f.movie_id !== payload.movie_id);
      saveLocalFollowedMovies(user.id, filtered);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['movie-followers'] });
      toast({ title: 'Movie unfollowed' });
    },
    onError: (error: Error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const isFollowing = (movieId: string) =>
    followedMovies.some((f) => f.movie_id === movieId);

  return {
    followedMovies,
    isLoading,
    follow: followMutation.mutate,
    unfollow: unfollowMutation.mutate,
    isFollowingPending: followMutation.isPending || unfollowMutation.isPending,
    isFollowing,
  };
}
