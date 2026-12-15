// Supabase settings come from the build (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) or, for forks
// without build variables, from Settings (stored in localStorage). The anon key is public by design;
// row-level security in supabase/schema.sql is what protects data.
export interface SocialConfig {
  url: string
  key: string
}

export function socialConfig(): SocialConfig | null {
  try {
    const o = JSON.parse(localStorage.getItem('lockin-supabase') ?? 'null')
    if (o?.url && o?.key) return o
  } catch {
    /* ignore */
  }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  return url && key ? { url, key } : null
}

export function saveSocialConfig(c: SocialConfig | null) {
  if (c) localStorage.setItem('lockin-supabase', JSON.stringify(c))
  else localStorage.removeItem('lockin-supabase')
}
