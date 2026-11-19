import { useEffect, useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";

export interface AppNotification {
  id: string;
  user_id: string;
  movie_id: string;
  event_key?: string | null;
  group_key?: string | null;
  expires_at?: string | null;
  archived_at?: string | null;
  type: string;
  message: string;
  created_at: string;
  is_read: boolean;
}

const GUEST_NOTIFICATIONS_KEY = "cinetrekker_guest_notifications";
const GUEST_NOTIFICATIONS_EVENT = "cinetrekker:guest-notifications-updated";

function canUseStorage() {
  return (
    typeof window !== "undefined" && typeof window.localStorage !== "undefined"
  );
}

function dedupeNotifications(items: AppNotification[]) {
  const unique = new Map<string, AppNotification>();
  for (const item of items) {
    unique.set(item.event_key || item.id, item);
  }
  return Array.from(unique.values()).sort(
    (left, right) =>
      new Date(right.created_at).getTime() -
      new Date(left.created_at).getTime(),
  );
}

export function readGuestNotifications(): AppNotification[] {
  if (!canUseStorage()) return [];

  try {
    const raw = window.localStorage.getItem(GUEST_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? dedupeNotifications(parsed as AppNotification[])
      : [];
  } catch {
    return [];
  }
}

export function writeGuestNotifications(items: AppNotification[]): AppNotification[] {
  const next = dedupeNotifications(items);

  if (!canUseStorage()) return next;

  try {
    window.localStorage.setItem(GUEST_NOTIFICATIONS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(GUEST_NOTIFICATIONS_EVENT));
  } catch {}

  return next;
}

export function appendGuestNotifications(items: AppNotification[]): AppNotification[] {
  return writeGuestNotifications([...items, ...readGuestNotifications()]);
}

function clearGuestNotifications(): void {
  if (!canUseStorage()) return;

  try {
    window.localStorage.removeItem(GUEST_NOTIFICATIONS_KEY);
    window.dispatchEvent(new CustomEvent(GUEST_NOTIFICATIONS_EVENT));
  } catch {}
}

function readUserNotifications(userId: string): AppNotification[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(`cinetrekker_notifications_${userId}`);
    if (!raw) return [];
    return dedupeNotifications(JSON.parse(raw) as AppNotification[]);
  } catch {
    return [];
  }
}

function writeUserNotifications(userId: string, items: AppNotification[]): AppNotification[] {
  const next = dedupeNotifications(items);
  if (!canUseStorage()) return next;
  try {
    window.localStorage.setItem(`cinetrekker_notifications_${userId}`, JSON.stringify(next));
  } catch {}
  return next;
}

export function useNotifications() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [guestNotifications, setGuestNotifications] = useState<AppNotification[]>(
    () => readGuestNotifications(),
  );
  const userNotificationsKey = useMemo(() => ["notifications", user?.id] as const, [user?.id]);

  useEffect(() => {
    if (!canUseStorage()) return;

    const sync = () => setGuestNotifications(readGuestNotifications());

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === GUEST_NOTIFICATIONS_KEY) {
        sync();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(GUEST_NOTIFICATIONS_EVENT, sync as EventListener);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(GUEST_NOTIFICATIONS_EVENT, sync as EventListener);
    };
  }, []);

  // Merge guest notifications into user's account upon login
  useEffect(() => {
    if (!user) return;

    const guestItems = readGuestNotifications();
    if (guestItems.length === 0) return;

    const existingUserItems = readUserNotifications(user.id);
    const updated = writeUserNotifications(user.id, [...guestItems, ...existingUserItems]);
    clearGuestNotifications();
    setGuestNotifications([]);
    queryClient.setQueryData(userNotificationsKey, updated);
  }, [queryClient, user, userNotificationsKey]);

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: userNotificationsKey,
    queryFn: async () => {
      if (!user) return [];
      return readUserNotifications(user.id);
    },
    enabled: !!user,
  });

  const allNotifications = user ? notifications : guestNotifications;
  const unreadCount = allNotifications.filter((n) => !n.is_read).length;

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!user) {
        const next = writeGuestNotifications(
          readGuestNotifications().map((n) => (n.id === id ? { ...n, is_read: true } : n)),
        );
        setGuestNotifications(next);
        return;
      }

      const existing = readUserNotifications(user.id);
      writeUserNotifications(
        user.id,
        existing.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      );
    },
    onMutate: async (id: string) => {
      if (!user) return { previous: null };

      await queryClient.cancelQueries({ queryKey: userNotificationsKey });
      const previous = queryClient.getQueryData<AppNotification[]>(userNotificationsKey) ?? [];

      queryClient.setQueryData<AppNotification[]>(userNotificationsKey, (current) =>
        (current ?? previous).map((n) => (n.id === id ? { ...n, is_read: true } : n)),
      );

      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(userNotificationsKey, context.previous);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userNotificationsKey });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      if (!user) {
        const next = writeGuestNotifications(
          readGuestNotifications().map((n) => ({ ...n, is_read: true })),
        );
        setGuestNotifications(next);
        return;
      }

      const existing = readUserNotifications(user.id);
      writeUserNotifications(
        user.id,
        existing.map((n) => ({ ...n, is_read: true })),
      );
    },
    onMutate: async () => {
      if (!user) return { previous: null };

      await queryClient.cancelQueries({ queryKey: userNotificationsKey });
      const previous = queryClient.getQueryData<AppNotification[]>(userNotificationsKey) ?? [];

      queryClient.setQueryData<AppNotification[]>(userNotificationsKey, (current) =>
        (current ?? previous).map((n) => ({ ...n, is_read: true })),
      );

      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(userNotificationsKey, context.previous);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userNotificationsKey });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!user) {
        const next = writeGuestNotifications(
          readGuestNotifications().filter((n) => n.id !== id),
        );
        setGuestNotifications(next);
        return;
      }

      const existing = readUserNotifications(user.id);
      writeUserNotifications(
        user.id,
        existing.filter((n) => n.id !== id),
      );
    },
    onMutate: async (id: string) => {
      if (!user) return { previous: null };

      await queryClient.cancelQueries({ queryKey: userNotificationsKey });
      const previous = queryClient.getQueryData<AppNotification[]>(userNotificationsKey) ?? [];

      queryClient.setQueryData<AppNotification[]>(userNotificationsKey, (current) =>
        (current ?? previous).filter((n) => n.id !== id),
      );

      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(userNotificationsKey, context.previous);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userNotificationsKey });
    },
  });

  return {
    notifications: allNotifications,
    unreadCount,
    isLoading: user ? isLoading : false,
    markRead: markReadMutation.mutate,
    markAllRead: markAllReadMutation.mutate,
    archiveNotification: archiveMutation.mutate,
  };
}
