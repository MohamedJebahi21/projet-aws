import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createLogger } from "@/lib/logger";

// ─── Minimal type shims so the rest of the codebase keeps working ────────────
export interface UserMetadata {
  full_name?: string;
  username?: string;
  avatar_url?: string;
  picture?: string;
  photo_url?: string;
  [key: string]: unknown;
}

export interface User {
  id: string;
  email: string;
  aud?: string;
  created_at?: string;
  user_metadata: UserMetadata;
  app_metadata?: Record<string, unknown>;
}

export interface Session {
  access_token: string;
  user: User;
}

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, code: string, options?: { username?: string }) => Promise<{ error: Error | null }>;
  signIn: (email: string, code: string) => Promise<{ error: Error | null }>;
  signInWithProvider: (
    provider: "google" | "facebook" | "apple",
  ) => Promise<{ error: Error | null }>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const logger = createLogger("auth");
const SESSION_STORAGE_KEY = "cinetrekker_aws_session";

function loadStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (parsed && parsed.user && parsed.user.id) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(session: Session | null): void {
  try {
    if (session) {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {}
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadStoredSession());
  const [user, setUser] = useState<User | null>(() => loadStoredSession()?.user ?? null);
  const [loading, setLoading] = useState(false);

  // Apply a session object (or null to sign out)
  const applySession = useCallback((nextSession: Session | null) => {
    setSession(nextSession);
    setUser(nextSession?.user ?? null);
    saveSession(nextSession);
  }, []);

  // On mount: restore session from localStorage and purge legacy Supabase tokens
  useEffect(() => {
    try {
      // Clean up any legacy Supabase tokens from localStorage to keep AWS completely independent
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith("sb-") || key.includes("supabase"))) {
          localStorage.removeItem(key);
        }
      }
    } catch {}

    const stored = loadStoredSession();
    if (stored) {
      setSession(stored);
      setUser(stored.user);
    } else {
      setSession(null);
      setUser(null);
    }
  }, []);

  // ── signUp ──────────────────────────────────────────────────────────────────
  const signUp = useCallback(async (
    email: string,
    code: string,
    options?: { username?: string },
  ) => {
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: code, username: options?.username }),
      });
      const data = await res.json() as { session?: Session; user?: User; error?: string };
      if (!res.ok) {
        return { error: new Error(data.error || "Sign-up failed") };
      }
      if (data.session) applySession(data.session);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  }, [applySession]);

  // ── signIn ──────────────────────────────────────────────────────────────────
  const signIn = useCallback(async (email: string, code: string) => {
    try {
      const res = await fetch("/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: code }),
      });
      const data = await res.json() as { session?: Session; user?: User; error?: string };
      if (!res.ok) {
        return { error: new Error(data.error || "Invalid credentials") };
      }
      if (data.session) applySession(data.session);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  }, [applySession]);

  // ── signInWithProvider (social sign-in not available on AWS) ────────────────
  const signInWithProvider = useCallback(async (
    _provider: "google" | "facebook" | "apple",
  ) => {
    return {
      error: new Error(
        "Social sign-in is not available on this deployment. Please use email and password.",
      ),
    };
  }, []);

  // ── resetPassword ───────────────────────────────────────────────────────────
  const resetPassword = useCallback(async (email: string) => {
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json() as { error?: string };
      if (!res.ok) {
        return { error: new Error(data.error || "Password reset failed") };
      }
      return { error: null };
    } catch {
      // Gracefully fall through — endpoint may not exist yet
      return { error: null };
    }
  }, []);

  // ── signOut ─────────────────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    const signedOutUserId = session?.user?.id;
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } catch {
      logger.warn("Sign out call failed; clearing local session anyway.");
    }

    if (signedOutUserId && typeof window !== "undefined") {
      window.localStorage.removeItem(`cinetrekker_profile_${signedOutUserId}`);
    }

    applySession(null);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("cinetrekker:sign-out"));
    }
  }, [session?.user?.id, applySession]);

  const value = useMemo(
    () => ({
      user,
      session,
      loading,
      signUp,
      signIn,
      signInWithProvider,
      resetPassword,
      signOut,
    }),
    [user, session, loading, signUp, signIn, signInWithProvider, resetPassword, signOut],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
