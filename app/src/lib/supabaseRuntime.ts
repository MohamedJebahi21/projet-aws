// AWS deployment: Supabase runtime disabled. All storage uses localStorage/AWS API.
export function logSupabaseIssue(context: string, error: unknown): void {
  if (import.meta.env.DEV) {
    console.warn(`[AWS] ${context}:`, error);
  }
}
export function isSupabaseRuntimeAvailable(): boolean { return false; }
