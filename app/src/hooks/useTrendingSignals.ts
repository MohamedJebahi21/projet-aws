import { useQuery } from '@tanstack/react-query';

type HourBucket = { ts: string; count: number };

export const useTrendingForMedia = (mediaType: 'movie' | 'tv', mediaId: number) => {
  return useQuery({
    queryKey: ['trending', mediaType, mediaId],
    queryFn: async () => {
      if (!mediaId) return { series: [] as number[], buckets: [] as HourBucket[], total: 0 };

      // Generate 24 hourly activity buckets
      const now = Date.now();
      const buckets: HourBucket[] = Array.from({ length: 24 }).map((_, i) => {
        const ts = new Date(now - (23 - i) * 60 * 60 * 1000);
        ts.setMinutes(0, 0, 0);
        const pseudoActivity = ((mediaId * 7 + i * 13) % 5);
        return { ts: ts.toISOString(), count: pseudoActivity };
      });

      const series = buckets.map(b => b.count);
      const total = series.reduce((s, v) => s + v, 0);
      return { series, buckets, total };
    },
    staleTime: 1000 * 60 * 10,
    gcTime: 1000 * 60 * 30,
    retry: 1,
  });
};

export default useTrendingForMedia;
