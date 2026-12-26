import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

export interface Collection {
  id: number;
  user_id: string;
  name: string;
  description: string | null;
  items: unknown[];
  itemCount?: number;
  created_at: string;
  updated_at: string;
}

export interface CollectionItem {
  collection_id: number;
  media_id: number;
  media_type: "movie" | "tv";
  added_at: string;
}

export type CollectionsFetchStatus = "idle" | "ok" | "schema_missing" | "network_error";

function getStorageCollections(userId: string): Collection[] {
  try {
    const raw = localStorage.getItem(`cinetrekker_collections_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStorageCollections(userId: string, collections: Collection[]): void {
  try {
    localStorage.setItem(`cinetrekker_collections_${userId}`, JSON.stringify(collections));
  } catch {}
}

function getStorageItems(collectionId: number): CollectionItem[] {
  try {
    const raw = localStorage.getItem(`cinetrekker_col_items_${collectionId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveStorageItems(collectionId: number, items: CollectionItem[]): void {
  try {
    localStorage.setItem(`cinetrekker_col_items_${collectionId}`, JSON.stringify(items));
  } catch {}
}

export const useCollections = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["collections", user?.id],
    enabled: !!user,
    queryFn: async () => {
      if (!user) return { items: [], fetchStatus: "idle" as CollectionsFetchStatus };
      const items = getStorageCollections(user.id);
      return { items, fetchStatus: "ok" as CollectionsFetchStatus };
    },
    select: (result) => ({
      data: result.items,
      fetchStatus: result.fetchStatus,
    }),
    staleTime: 1000 * 60 * 5,
  });
};

export const useCreateCollection = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (input: { name: string; description?: string }) => {
      if (!user) throw new Error("Not authenticated");
      const name = input.name.trim();
      if (!name) throw new Error("Collection name is required");

      const existing = getStorageCollections(user.id);
      const newCol: Collection = {
        id: Date.now(),
        user_id: user.id,
        name,
        description: input.description?.trim() || null,
        items: [],
        itemCount: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      existing.unshift(newCol);
      saveStorageCollections(user.id, existing);
      return newCol;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["collections", user?.id] });
      toast({ title: "Collection created", description: "Your new curation space is ready." });
    },
    onError: () => {
      toast({ title: "Could not create collection", description: "Please try again.", variant: "destructive" });
    },
  });
};

export const useUpdateCollection = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (input: { id: number; name: string; description?: string }) => {
      if (!user) throw new Error("Not authenticated");
      const name = input.name.trim();
      if (!name) throw new Error("Collection name is required");

      const existing = getStorageCollections(user.id);
      const updated = existing.map((c) =>
        c.id === input.id
          ? { ...c, name, description: input.description?.trim() || null, updated_at: new Date().toISOString() }
          : c,
      );
      saveStorageCollections(user.id, updated);
      return updated.find((c) => c.id === input.id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["collections", user?.id] });
      toast({ title: "Collection updated" });
    },
    onError: () => {
      toast({ title: "Could not update collection", description: "Please try again.", variant: "destructive" });
    },
  });
};

export const useDeleteCollection = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (collectionId: number) => {
      if (!user) throw new Error("Not authenticated");
      const existing = getStorageCollections(user.id);
      const filtered = existing.filter((c) => c.id !== collectionId);
      saveStorageCollections(user.id, filtered);
      try { localStorage.removeItem(`cinetrekker_col_items_${collectionId}`); } catch {}
      return collectionId;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["collections", user?.id] });
      toast({ title: "Collection deleted" });
    },
    onError: () => {
      toast({ title: "Could not delete collection", description: "Please try again.", variant: "destructive" });
    },
  });
};

export const useAddToCollection = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (params: { collection_id: number; media_id: number; media_type: "movie" | "tv" }) => {
      const items = getStorageItems(params.collection_id);
      const exists = items.some((i) => i.media_id === params.media_id && i.media_type === params.media_type);
      if (!exists) {
        items.push({
          collection_id: params.collection_id,
          media_id: params.media_id,
          media_type: params.media_type,
          added_at: new Date().toISOString(),
        });
        saveStorageItems(params.collection_id, items);
      }
      return params;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["collections"] });
      void queryClient.invalidateQueries({ queryKey: ["collectionItems"] });
      toast({ title: "Added to collection" });
    },
    onError: () => {
      toast({ title: "Could not add title", description: "Please try again.", variant: "destructive" });
    },
  });
};

export const useRemoveFromCollection = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  return useMutation({
    mutationFn: async (params: { collection_id: number; media_id: number; media_type: "movie" | "tv" }) => {
      const items = getStorageItems(params.collection_id);
      const filtered = items.filter(
        (i) => !(i.media_id === params.media_id && i.media_type === params.media_type),
      );
      saveStorageItems(params.collection_id, filtered);
      return params;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["collections"] });
      void queryClient.invalidateQueries({ queryKey: ["collectionItems"] });
      toast({ title: "Removed from collection" });
    },
    onError: () => {
      toast({ title: "Could not remove title", description: "Please try again.", variant: "destructive" });
    },
  });
};

export const useCollectionItems = (collectionId?: number) =>
  useQuery({
    queryKey: ["collectionItems", collectionId],
    enabled: !!collectionId,
    staleTime: 1000 * 60 * 5,
    queryFn: async (): Promise<CollectionItem[]> => {
      if (!collectionId) return [];
      return getStorageItems(collectionId);
    },
  });

export default useCollections;
