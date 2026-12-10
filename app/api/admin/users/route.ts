import { requireAdmin } from "@/lib/adminAccess";
import { setAccountBan } from "@/lib/adminStats";
import { banRequestSchema } from "@/lib/adminStatsCore";

/**
 * Blokada i odblokowanie konta z panelu /admin/users.
 * Kolejność: sesja (401) → ADMIN_EMAILS na serwerze (403) → to samo źródło i JSON (403/415) →
 * kształt danych (400) → konto istnieje w Supabase (404) → nie siebie, nie administratora (400) → zmiana.
 * Każda zmiana trafia do security_events (lib/adminStats.ts).
 */
export async function POST(req: Request) {
  const access = await requireAdmin("akcja /api/admin/users");
  if (!access.ok) {
    return access.reason === "login"
      ? Response.json({ ok: false, message: "Brak dostępu. Zaloguj się." }, { status: 401 })
      : Response.json({ ok: false, message: "Brak dostępu. Tę akcję może wykonać tylko administrator." }, { status: 403 });
  }

  // Dodatkowa ochrona przed wysłaniem formularza z obcej strony: tylko to samo źródło i tylko JSON.
  const origin = req.headers.get("origin");
  if (origin && !sameHost(origin, req.url)) {
    return Response.json({ ok: false, message: "Nieprawidłowe źródło zapytania." }, { status: 403 });
  }
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ ok: false, message: "Zapytanie musi być w formacie JSON." }, { status: 415 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ ok: false, message: "Nieprawidłowe zapytanie." }, { status: 400 });
  }
  const parsed = banRequestSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ ok: false, message: parsed.error.issues[0]?.message ?? "Nieprawidłowe dane." }, { status: 400 });
  }

  const result = await setAccountBan({ id: access.user.id, email: access.user.email }, parsed.data);
  if (!result.ok) return Response.json({ ok: false, message: result.message }, { status: result.status });
  return Response.json({ ok: true, banned: result.banned });
}

/** Czy nagłówek Origin wskazuje ten sam host co adres zapytania (zły adres = nie). */
function sameHost(origin: string, url: string): boolean {
  try {
    return new URL(origin).host === new URL(url).host;
  } catch {
    return false;
  }
}
