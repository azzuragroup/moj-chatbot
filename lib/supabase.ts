// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Klient z kluczem SUPABASE_SECRET_KEY. Ten klucz omija RLS, dlatego zostaje wyłącznie
 * na serwerze (bez przedrostka NEXT_PUBLIC_, bez importów w komponentach klienckich).
 *
 * Do czego służy:
 * - tabela briefings (poranny briefing, lib/briefing.ts) – świadomy wyjątek opisany w AGENTS.md:
 *   briefing jest wspólny i tworzy go harmonogram (cron), który nie ma zalogowanej osoby.
 *   RLS jest włączony bez polityk, więc tę tabelę zapisuje i czyta tylko serwer;
 * - tabela api_usage (licznik limitu wywołań, lib/rateLimit.ts) – też RLS bez polityk,
 *   zawsze po sprawdzeniu zalogowanej osoby (wyjątek opisany w AGENTS.md);
 * - znacznik wspolny na karcie technicznej (documents), tylko po sprawdzeniu administratora (lib/knowledge.ts).
 *
 * Rozmowy, wiadomości i profil NIE idą tędy: czyta je i zapisuje klient zalogowanej
 * osoby (getUserDb w lib/supabase/server.ts – klucz publishable + jej sesja), więc pilnuje ich RLS.
 */
let client: SupabaseClient | null = null;

export function isSupabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim());
}

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  client ??= createClient(process.env.SUPABASE_URL!.trim(), process.env.SUPABASE_SECRET_KEY!.trim(), {
    // Serwer nie loguje użytkowników przez Supabase – bez sesji i odświeżania tokenów.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
