import type { Media, UserMediaItem } from "@/types/media";
import { ALL_BUILTIN_MEDIA } from "@/data/builtinCatalog";

type FallbackExtras = Record<string, unknown>;

export function createFallbackMedia(
  item: Pick<UserMediaItem, "mediaId" | "mediaType"> & {
    title?: string;
    name?: string;
    poster_path?: string | null;
    posterPath?: string | null;
    release_date?: string;
    first_air_date?: string;
    year?: string | number;
  },
  extras: FallbackExtras = {},
): Media & FallbackExtras {
  // 1. Check built-in high quality catalog first
  const builtin = ALL_BUILTIN_MEDIA.find((m) => m.id === item.mediaId);
  if (builtin) {
    return {
      ...builtin,
      ...extras,
    } as Media & FallbackExtras;
  }

  // 2. Try to recover title/poster from the item itself or extras
  const anyItem = item as Record<string, unknown>;
  const anyExtras = extras as Record<string, unknown>;

  const recoveredTitle =
    (typeof item.title === "string" && item.title) ||
    (typeof anyItem.show_name === "string" && anyItem.show_name) ||
    (typeof anyItem.showName === "string" && anyItem.showName) ||
    (typeof anyExtras.title === "string" && anyExtras.title) ||
    (item.mediaType === "movie" ? `Movie #${item.mediaId}` : `TV Show #${item.mediaId}`);

  const recoveredPoster =
    (typeof item.poster_path === "string" && item.poster_path) ||
    (typeof item.posterPath === "string" && item.posterPath) ||
    (typeof anyItem.poster_path === "string" && (anyItem.poster_path as string)) ||
    (typeof anyExtras.poster_path === "string" && (anyExtras.poster_path as string)) ||
    null;

  const recoveredDate =
    (typeof item.release_date === "string" && item.release_date) ||
    (typeof item.first_air_date === "string" && item.first_air_date) ||
    (item.year ? `${item.year}-01-01` : undefined);

  return {
    id: item.mediaId,
    media_type: item.mediaType,
    title: item.mediaType === "movie" ? recoveredTitle : undefined,
    name: item.mediaType === "tv" ? recoveredTitle : undefined,
    overview: "",
    poster_path: recoveredPoster,
    backdrop_path: null,
    release_date: item.mediaType === "movie" ? recoveredDate : undefined,
    first_air_date: item.mediaType === "tv" ? recoveredDate : undefined,
    vote_average: typeof anyExtras.userRating === "number" ? anyExtras.userRating : 0,
    vote_count: 0,
    popularity: 0,
    genre_ids: [],
    genres: [],
    adult: false,
    ...extras,
  };
}
