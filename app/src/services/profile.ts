import { createLogger } from "@/lib/logger";
import type { PersonDetails } from "@/services/tmdb";

const logger = createLogger("profile-service");

export interface UserProfile {
  id: string;
  user_id: string;
  display_name: string | null;
  bio: string | null;
  date_of_birth: string | null;
  profile_photo: string | null;
  avatar_url: string | null;
  favorite_genres: number[];
  favorite_titles: string[];
  is_public: boolean;
  show_watchlist: boolean;
  show_stats: boolean;
  allow_recommendations: boolean;
  show_age: boolean;
  age_verified: number | null;
  age_verified_at: string | null;
  maturity_rating: "strict" | "moderate" | "none";
  content_policy_confirmed_at: string | null;
  adult_content_enabled: boolean;
  strict_filtering_enabled: boolean;
  moderate_filtering_enabled: boolean;
  actor_matches: PersonDetails[] | null;
  actor_matches_updated_at: string | null;
  actor_matches_context: {
    age: number | null;
    genres: number[];
    language?: string | null;
  } | null;
  created_at: string;
  updated_at: string;
}

const DEFAULT_PROFILE: Omit<UserProfile, "id" | "user_id"> = {
  display_name: null,
  bio: null,
  date_of_birth: null,
  profile_photo: null,
  avatar_url: null,
  favorite_genres: [],
  favorite_titles: [],
  is_public: false,
  show_watchlist: true,
  show_stats: true,
  allow_recommendations: true,
  show_age: false,
  age_verified: null,
  age_verified_at: null,
  maturity_rating: "none",
  content_policy_confirmed_at: null,
  adult_content_enabled: false,
  strict_filtering_enabled: true,
  moderate_filtering_enabled: false,
  actor_matches: null,
  actor_matches_updated_at: null,
  actor_matches_context: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

function localKey(userId: string) {
  return `cinetrekker_profile_${userId}`;
}

function readLocalProfile(userId: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(localKey(userId));
    if (!raw) return null;
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

function writeLocalProfile(userId: string, profile: UserProfile): void {
  try {
    localStorage.setItem(localKey(userId), JSON.stringify(profile));
  } catch {}
}

export const profileService = {
  async getProfile(userId: string): Promise<UserProfile | null> {
    try {
      const res = await fetch(`/api/user/profile?userId=${encodeURIComponent(userId)}`);
      if (res.ok) {
        const data = await res.json() as { profile?: UserProfile };
        if (data.profile) {
          writeLocalProfile(userId, data.profile);
          return data.profile;
        }
      }
    } catch (err) {
      logger.warn("Profile fetch from server failed; trying localStorage", err);
    }
    // Fall back to localStorage cache
    return readLocalProfile(userId);
  },

  async saveProfile(
    userId: string,
    profile: Partial<UserProfile>,
  ): Promise<UserProfile> {
    const existing = await this.getProfile(userId);
    const merged: UserProfile = {
      id: existing?.id ?? `prof-${userId}`,
      user_id: userId,
      ...DEFAULT_PROFILE,
      ...existing,
      ...profile,
      updated_at: new Date().toISOString(),
    };

    try {
      const res = await fetch(`/api/user/profile?userId=${encodeURIComponent(userId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(merged),
      });
      if (res.ok) {
        const data = await res.json() as { profile?: UserProfile };
        const saved = data.profile ?? merged;
        writeLocalProfile(userId, saved);
        return saved;
      }
    } catch (err) {
      logger.warn("Profile save to server failed; saving to localStorage only", err);
    }

    // localStorage fallback
    writeLocalProfile(userId, merged);
    return merged;
  },

  async updateProfile(
    userId: string,
    updates: Partial<UserProfile>,
  ): Promise<UserProfile> {
    return this.saveProfile(userId, updates);
  },

  async initializeProfile(userId: string): Promise<UserProfile> {
    const existing = await this.getProfile(userId);
    if (existing) return existing;
    return this.saveProfile(userId, { created_at: new Date().toISOString() });
  },

  // subscribeToProfile is a no-op in the AWS deployment (no Supabase realtime)
  async subscribeToProfile(
    _userId: string,
    _callback: (profile: UserProfile) => void,
  ) {
    return { unsubscribe: () => {} };
  },
};
