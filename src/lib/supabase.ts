import { createClient, SupabaseClient } from '@supabase/supabase-js';

const RUNTIME_CONFIG_KEY = 'rupeeflow_supabase_runtime_v1';

export interface SupabaseRuntimeConfig {
  url: string;
  key: string;
}

export function getSupabaseConfig(): SupabaseRuntimeConfig | null {
  const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  const envKey = (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
  )?.trim();

  if (envUrl && envKey) {
    return { url: envUrl, key: envKey };
  }

  try {
    const raw = window.localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseRuntimeConfig>;
    if (parsed.url && parsed.key) {
      return { url: parsed.url.trim(), key: parsed.key.trim() };
    }
  } catch {
    return null;
  }

  return null;
}

export function saveRuntimeSupabaseConfig(config: SupabaseRuntimeConfig): void {
  try {
    window.localStorage.setItem(RUNTIME_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}

export function createSupabaseClientInstance(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export let supabase: SupabaseClient | null = createSupabaseClientInstance();

export function refreshSupabaseClient(): SupabaseClient | null {
  supabase = createSupabaseClientInstance();
  return supabase;
}
