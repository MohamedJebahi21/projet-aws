import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { User, Session } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/envValidation";
import { createLogger } from "@/lib/logger";
import { loadSupabaseModule } from "@/lib/loadSupabaseModule";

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

const AuthContext = createContext<AuthContextType | undefined>(
  undefined,
);

const logger = createLogger("auth");
const AUTH_INIT_TIMEOUT_MS = 4000;
const LOCAL_SESSION_KEY = "cinetrekker_aws_session";

function toAuthError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function createLocalUser(email: string, username?: string): User {
  const userId = "aws-user-" + Math.abs(email.split("").reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0)).toString(16);
  return {
    id: userId,
    app_metadata: { provider: "cinetrekker-aws" },
    user_metadata: { username: username || email.split("@")[0], name: username || email.split("@")[0] },
    aud: "authenticated",
    confirmation_sent_at: new Date().toISOString(),
    recovery_sent_at: undefined,
    email_change_sent_at: undefined,
    new_email: undefined,
    invited_at: undefined,
    action_link: undefined,
    email,
    phone: undefined,
    created_at: new Date().toISOString(),
    confirmed_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
    phone_confirmed_at: undefined,
    last_sign_in_at: new Date().toISOString(),
    role: "authenticated",
    updated_at: new Date().toISOString(),
    identities: [],
    is_anonymous: false,
    factors: [],
  };
}

function createLocalSession(user: User): Session {
  return {
    access_token: "aws-session-token-" + Date.now(),
    token_type: "bearer",
    expires_in: 3600 * 24 * 7,
    expires_at: Math.floor(Date.now() / 1000) + 3600 * 24 * 7,
    refresh_token: "aws-refresh-token",
    user,
  };
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      // Standalone Mode (AWS 3-Tiers architecture — RDS PostgreSQL Auth)
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && (key.startsWith("sb-") || key.includes("supabase"))) {
            localStorage.removeItem(key);
          }
        }
        const saved = localStorage.getItem(LOCAL_SESSION_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Session;
          setSession(parsed);
          setUser(parsed.user);
        } else {
          setSession(null);
          setUser(null);
        }
      } catch (e) {
        logger.warn("Could not parse local session", e);
        setSession(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
      return;
    }

    let isMounted = true;
    let unsubscribe: () => void = () => {};

    const applySession = (nextSession: Session | null) => {
      if (!isMounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
    };

    void (async () => {
      try {
        const { supabase } = await loadSupabaseModule();

        if (!isMounted) {
          return;
        }

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          applySession(nextSession);
          if (isMounted) {
            setLoading(false);
          }
        });

        unsubscribe = () => subscription.unsubscribe();

        let timeoutId: number | null = null;
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
            reject(new Error("Auth session check timed out."));
          }, AUTH_INIT_TIMEOUT_MS);
        });

        let sessionResult: Awaited<ReturnType<typeof supabase.auth.getSession>>;
        try {
          sessionResult = await Promise.race([
            supabase.auth.getSession(),
            timeoutPromise,
          ]);
        } finally {
          if (timeoutId !== null) {
            window.clearTimeout(timeoutId);
            timeoutId = null;
          }
        }

        const {
          data: { session: currentSession },
          error,
        } = sessionResult;

        if (error) {
          throw error;
        }

        applySession(currentSession);
      } catch (error) {
        logger.warn("Failed to initialize session state.", toAuthError(error));
        applySession(null);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const signUp = useCallback(async (email: string, code: string, options?: { username?: string }) => {
    if (!isSupabaseConfigured()) {
      // Standalone Mode (AWS 3-Tiers RDS PostgreSQL Auth)
      try {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: code, username: options?.username }),
        });
        const data = (await res.json()) as { session?: Partial<Session> & { user?: Partial<User> }; error?: string };
        if (!res.ok) {
          return { error: new Error(data.error || "Sign-up failed") };
        }
        const apiUser = data.session?.user;
        const normalizedUser: User = {
          ...createLocalUser(email, options?.username),
          ...(apiUser as Partial<User>),
          id: apiUser?.id || createLocalUser(email, options?.username).id,
          email: apiUser?.email || email,
        };
        const awsSession: Session = {
          ...createLocalSession(normalizedUser),
          access_token: data.session?.access_token || `aws-session-token-${Date.now()}`,
          user: normalizedUser,
        };
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(awsSession));
        setSession(awsSession);
        setUser(normalizedUser);
        return { error: null };
      } catch (e) {
        // Fallback if running static dev client without Node backend
        try {
          const localUser = createLocalUser(email, options?.username);
          const localSession = createLocalSession(localUser);
          localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(localSession));
          setSession(localSession);
          setUser(localUser);
          return { error: null };
        } catch (fallbackErr) {
          return { error: toAuthError(e || fallbackErr) };
        }
      }
    }

    try {
      const { supabase } = await loadSupabaseModule();
      const { error } = await supabase.auth.signUp({
        email,
        password: code,
        options: {
          data: {
            username: options?.username,
          },
        },
      });
      return { error: (error as Error | null) ?? null };
    } catch (error) {
      return { error: toAuthError(error) };
    }
  }, []);

  const signIn = useCallback(async (email: string, code: string) => {
    if (!isSupabaseConfigured()) {
      // Standalone Mode (AWS 3-Tiers RDS PostgreSQL Auth)
      try {
        const res = await fetch("/api/auth/signin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password: code }),
        });
        const data = (await res.json()) as { session?: Partial<Session> & { user?: Partial<User> }; error?: string };
        if (!res.ok) {
          return { error: new Error(data.error || "Invalid credentials") };
        }
        const apiUser = data.session?.user;
        const normalizedUser: User = {
          ...createLocalUser(email),
          ...(apiUser as Partial<User>),
          id: apiUser?.id || createLocalUser(email).id,
          email: apiUser?.email || email,
        };
        const awsSession: Session = {
          ...createLocalSession(normalizedUser),
          access_token: data.session?.access_token || `aws-session-token-${Date.now()}`,
          user: normalizedUser,
        };
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(awsSession));
        setSession(awsSession);
        setUser(normalizedUser);
        return { error: null };
      } catch (e) {
        try {
          const localUser = createLocalUser(email);
          const localSession = createLocalSession(localUser);
          localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(localSession));
          setSession(localSession);
          setUser(localUser);
          return { error: null };
        } catch (fallbackErr) {
          return { error: toAuthError(e || fallbackErr) };
        }
      }
    }

    try {
      const { supabase } = await loadSupabaseModule();
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password: code,
      });
      return { error: (error as Error | null) ?? null };
    } catch (error) {
      return { error: toAuthError(error) };
    }
  }, []);

  const signInWithProvider = useCallback(async (
    provider: "google" | "facebook" | "apple",
  ) => {
    if (!isSupabaseConfigured()) {
      // Standalone Demo OAuth fallback
      const demoEmail = `${provider}.demo@cinetrekker.aws`;
      const localUser = createLocalUser(demoEmail, `${provider.toUpperCase()} Explorer`);
      const localSession = createLocalSession(localUser);
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(localSession));
      setSession(localSession);
      setUser(localUser);
      return { error: null };
    }

    try {
      const { supabase } = await loadSupabaseModule();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          skipBrowserRedirect: false,
        },
      });

      if (error) {
        return { error: error as Error };
      }

      if (data?.url) {
        window.location.assign(data.url);
      }
      return { error: null };
    } catch (error) {
      return { error: toAuthError(error) };
    }
  }, []);

  const signOut = useCallback(async () => {
    const signedOutUserId = session?.user?.id;
    try {
      if (isSupabaseConfigured()) {
        const { supabase } = await loadSupabaseModule();
        const { error } = await supabase.auth.signOut();
        if (error) {
          throw error;
        }
      } else {
        await fetch("/api/auth/signout", { method: "POST" }).catch(() => {});
      }
    } catch (error) {
      logger.warn("Sign out failed on the auth server; clearing the local session.", toAuthError(error));
    } finally {
      if (signedOutUserId && typeof window !== "undefined") {
        window.localStorage.removeItem(`cinetrekker_profile_${signedOutUserId}`);
      }
      localStorage.removeItem(LOCAL_SESSION_KEY);
      setSession(null);
      setUser(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("cinetrekker:sign-out"));
      }
    }
  }, [session?.user?.id]);

  const resetPassword = useCallback(async (email: string) => {
    if (!isSupabaseConfigured()) {
      return { error: null };
    }

    try {
      const { supabase } = await loadSupabaseModule();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth`,
      });
      return { error: (error as Error | null) ?? null };
    } catch (error) {
      return { error: toAuthError(error) };
    }
  }, []);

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
    [
      user,
      session,
      loading,
      signUp,
      signIn,
      signInWithProvider,
      resetPassword,
      signOut,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
