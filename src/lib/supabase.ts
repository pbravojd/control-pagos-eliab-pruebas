import { createClient, type SupabaseClient } from '@supabase/supabase-js';

interface PublicSupabaseConfigResponse {
  configured: boolean;
  url: string | null;
  publishableKey: string | null;
}

export interface SupabaseHealthStatus {
  configured: boolean;
  connected: boolean;
  authStatus: number | null;
  restStatus: number | null;
  message: string;
}

let supabaseClient: SupabaseClient | null = null;
let supabaseConfigured = false;
let initPromise: Promise<{ configured: boolean; client: SupabaseClient | null }> | null = null;

export async function initSupabase(): Promise<{
  configured: boolean;
  client: SupabaseClient | null;
}> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      const response = await fetch('/api/supabase/config', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        supabaseConfigured = false;
        supabaseClient = null;
        return { configured: false, client: null };
      }

      const data = (await response.json()) as PublicSupabaseConfigResponse;
      if (!data.configured || !data.url || !data.publishableKey) {
        supabaseConfigured = false;
        supabaseClient = null;
        return { configured: false, client: null };
      }

      supabaseClient = createClient(data.url, data.publishableKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      });
      supabaseConfigured = true;
      return { configured: true, client: supabaseClient };
    } catch {
      supabaseConfigured = false;
      supabaseClient = null;
      return { configured: false, client: null };
    }
  })();

  return initPromise;
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabaseClient;
}

export function isSupabaseConfigured(): boolean {
  return supabaseConfigured && supabaseClient !== null;
}

export async function checkSupabaseConnection(): Promise<SupabaseHealthStatus> {
  const response = await fetch('/api/supabase/health', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return (await response.json()) as SupabaseHealthStatus;
}
