import { createLogger } from "@/lib/logger";
import { profileService, type UserProfile } from "./profile";

const logger = createLogger("social");

export interface PublicProfile {
  user_id: string;
  display_name: string | null;
  bio: string | null;
  profile_photo: string | null;
  favorite_genres: number[] | null;
  favorite_titles: string[] | null;
  is_public: boolean;
  created_at: string;
}

export interface Comment {
  id: string;
  user_id: string;
  media_id: number;
  media_type: "movie" | "tv";
  content: string;
  parent_id?: string | null;
  contains_spoiler?: boolean;
  likes_count: number;
  created_at: string;
  updated_at: string;
  profile?: Partial<UserProfile> | null;
}

export interface Follow {
  id: string;
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface CommentLike {
  id: string;
  user_id: string;
  comment_id: string;
  created_at: string;
}

export interface PublicProfileSummary {
  user_id: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  favorite_genres: number[] | null;
  favorite_titles: string[] | null;
  favorite_actors: Array<{
    id: number;
    name: string;
    profile_path: string | null;
    character?: string;
  }> | null;
  total_movies_watched: number;
  total_episodes_watched: number;
  total_watch_time_minutes: number;
  followers_count: number;
  following_count: number;
  is_public: boolean;
  show_watchlist: boolean;
  show_stats: boolean;
  created_at: string;
  /** Alias for total_movies_watched */
  movies_count?: number;
  /** Alias for total_episodes_watched */
  episodes_count?: number;
  /** Total comments posted by this user */
  comments_count?: number;
}

export interface PublicProfileComment {
  id: string;
  media_id: number;
  media_type: "movie" | "tv";
  content: string;
  contains_spoiler: boolean;
  likes_count: number;
  created_at: string;
  user_id: string;
}

export interface PublicConnectionProfile {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  is_public: boolean;
  followers_count: number;
  following_count: number;
}

export interface DirectoryProfile {
  user_id: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_public: boolean;
  followers_count: number;
  following_count: number;
  total_movies_watched: number;
  total_episodes_watched: number;
  total_watch_time_minutes: number;
  /** Total comments posted by this user */
  comments_count?: number;
  /** Pinned favourite titles (mediaType-mediaId strings) */
  favorite_titles?: string[] | null;
}

export interface MediaEngagement {
  media_id: number;
  media_type: string;
  watch_count: number;
  watchlist_count: number;
  comments_count: number;
  average_rating: number | null;
}

// Local storage helpers
function getStoredFollows(): Follow[] {
  try {
    const raw = localStorage.getItem("cinetrekker_social_follows");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStoredFollows(follows: Follow[]): void {
  try {
    localStorage.setItem("cinetrekker_social_follows", JSON.stringify(follows));
  } catch {}
}

function getStoredComments(): Comment[] {
  try {
    const raw = localStorage.getItem("cinetrekker_social_comments");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStoredComments(comments: Comment[]): void {
  try {
    localStorage.setItem("cinetrekker_social_comments", JSON.stringify(comments));
  } catch {}
}

function getStoredLikes(): CommentLike[] {
  try {
    const raw = localStorage.getItem("cinetrekker_social_likes");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStoredLikes(likes: CommentLike[]): void {
  try {
    localStorage.setItem("cinetrekker_social_likes", JSON.stringify(likes));
  } catch {}
}

export const socialService = {
  // --- Follow functions ---
  async followUser(followerId: string, followingId: string): Promise<Follow> {
    const follows = getStoredFollows();
    const existing = follows.find((f) => f.follower_id === followerId && f.following_id === followingId);
    if (existing) return existing;

    const newFollow: Follow = {
      id: `f-${Date.now()}`,
      follower_id: followerId,
      following_id: followingId,
      created_at: new Date().toISOString(),
    };
    follows.push(newFollow);
    saveStoredFollows(follows);
    return newFollow;
  },

  async unfollowUser(followerId: string, followingId: string): Promise<void> {
    const follows = getStoredFollows();
    const filtered = follows.filter(
      (f) => !(f.follower_id === followerId && f.following_id === followingId),
    );
    saveStoredFollows(filtered);
  },

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const follows = getStoredFollows();
    return follows.some((f) => f.follower_id === followerId && f.following_id === followingId);
  },

  async getFollowers(userId: string): Promise<Follow[]> {
    const follows = getStoredFollows();
    return follows.filter((f) => f.following_id === userId);
  },

  async getFollowing(userId: string): Promise<Follow[]> {
    const follows = getStoredFollows();
    return follows.filter((f) => f.follower_id === userId);
  },

  async getFollowingIds(userId: string): Promise<string[]> {
    const follows = getStoredFollows();
    return follows.filter((f) => f.follower_id === userId).map((f) => f.following_id);
  },

  // --- Comments functions ---
  async getComments(
    mediaId: number,
    mediaType: "movie" | "tv",
    _sortBy: "newest" | "top" = "newest",
    _currentUserId?: string,
  ): Promise<Comment[]> {
    const comments = getStoredComments();
    return comments.filter((c) => c.media_id === mediaId && c.media_type === mediaType);
  },

  async addComment(
    mediaId: number,
    mediaType: "movie" | "tv",
    userId: string,
    content: string,
    parentId?: string,
    containsSpoiler: boolean = false,
  ): Promise<Comment> {
    const comments = getStoredComments();
    const profile = await profileService.getProfile(userId);
    const newComment: Comment = {
      id: `c-${Date.now()}`,
      media_id: mediaId,
      media_type: mediaType,
      user_id: userId,
      content,
      parent_id: parentId || null,
      contains_spoiler: containsSpoiler,
      likes_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      profile: profile || null,
    };
    comments.push(newComment);
    saveStoredComments(comments);
    return newComment;
  },

  async deleteComment(commentId: string, _userId?: string): Promise<void> {
    const comments = getStoredComments();
    const filtered = comments.filter((c) => c.id !== commentId);
    saveStoredComments(filtered);
  },

  async likeComment(userId: string, commentId: string): Promise<void> {
    const likes = getStoredLikes();
    if (!likes.some((l) => l.user_id === userId && l.comment_id === commentId)) {
      likes.push({
        id: `l-${Date.now()}`,
        user_id: userId,
        comment_id: commentId,
        created_at: new Date().toISOString(),
      });
      saveStoredLikes(likes);
      const comments = getStoredComments();
      const c = comments.find((item) => item.id === commentId);
      if (c) {
        c.likes_count = (c.likes_count || 0) + 1;
        saveStoredComments(comments);
      }
    }
  },

  async unlikeComment(userId: string, commentId: string): Promise<void> {
    const likes = getStoredLikes();
    const filtered = likes.filter(
      (l) => !(l.user_id === userId && l.comment_id === commentId),
    );
    saveStoredLikes(filtered);
    const comments = getStoredComments();
    const c = comments.find((item) => item.id === commentId);
    if (c && c.likes_count > 0) {
      c.likes_count -= 1;
      saveStoredComments(comments);
    }
  },

  async getLikedComments(userId: string): Promise<string[]> {
    const likes = getStoredLikes();
    return likes.filter((l) => l.user_id === userId).map((l) => l.comment_id);
  },

  // --- Profile functions ---
  async getPublicProfile(userId: string): Promise<PublicProfile | null> {
    const profile = await profileService.getProfile(userId);
    if (!profile) return null;
    return {
      user_id: profile.user_id,
      display_name: profile.display_name,
      bio: profile.bio,
      profile_photo: profile.profile_photo || profile.avatar_url,
      favorite_genres: profile.favorite_genres,
      favorite_titles: profile.favorite_titles,
      is_public: profile.is_public,
      created_at: profile.created_at,
    };
  },

  async getPublicProfileSummary(userId: string): Promise<PublicProfileSummary | null> {
    const profile = await profileService.getProfile(userId);
    if (!profile) return null;
    return {
      user_id: profile.user_id,
      display_name: profile.display_name,
      bio: profile.bio,
      avatar_url: profile.avatar_url || profile.profile_photo,
      favorite_genres: profile.favorite_genres,
      favorite_titles: profile.favorite_titles,
      favorite_actors: null,
      total_movies_watched: 0,
      total_episodes_watched: 0,
      total_watch_time_minutes: 0,
      followers_count: 0,
      following_count: 0,
      is_public: profile.is_public,
      show_watchlist: profile.show_watchlist,
      show_stats: profile.show_stats,
      created_at: profile.created_at,
    };
  },

  async getDiscoverableProfileSummary(userId: string): Promise<PublicProfileSummary | null> {
    return this.getPublicProfileSummary(userId);
  },

  async getPublicProfileComments(_userId: string): Promise<PublicProfileComment[]> {
    return [];
  },

  async getPublicProfileConnections(
    _userId: string,
    _kind: "followers" | "following",
  ): Promise<PublicConnectionProfile[]> {
    return [];
  },

  async listPublicProfiles(_searchTerm: string): Promise<DirectoryProfile[]> {
    return [];
  },

  async searchDiscoverableProfiles(_searchTerm: string): Promise<DirectoryProfile[]> {
    return [];
  },

  async getMediaEngagement(
    mediaIds: number[],
    mediaTypes: string[],
  ): Promise<MediaEngagement[]> {
    return mediaIds.map((id, index) => ({
      media_id: id,
      media_type: mediaTypes[index] || "movie",
      watch_count: 12,
      watchlist_count: 45,
      comments_count: 3,
      average_rating: 8.2,
    }));
  },
};
