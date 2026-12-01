<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Zasady dostępu do danych

- Endpoint dla człowieka najpierw sprawdza zalogowaną osobę (`getCurrentUser()` w `lib/supabase/server.ts`). Bez sesji: 401, zanim dotkniemy bazy albo modelu.
- Rozmowy, wiadomości i profile czyta i zapisuje wyłącznie klient zalogowanej osoby (`getUserDb()`, klucz publishable + sesja), więc pilnuje ich RLS. Nigdy nie czytamy ich kluczem secret.
- Plik pośredniczący (`proxy.ts`) nie przenosi adresów `/api/` na stronę logowania – każdy endpoint sam zwraca 401.
- Sekrety są tylko w `.env.local` / zmiennych serwera. Nie wpisujemy ich w kod, logi ani adresy URL.

Dwa świadome wyjątki:

1. **Tabela `briefings` korzysta z klucza secret** (`getSupabase()` w `lib/supabase.ts`). Briefingi i notatki z webhooka są wspólne i tworzy je automat, który nie ma zalogowanej osoby. RLS jest włączony bez polityk, więc tabelę zapisuje i czyta tylko serwer. Strona `/briefings` czyta ją dopiero po sprawdzeniu zalogowanej osoby (`getCurrentUser()`).
2. **Endpointy dla automatu (cron, webhook) sprawdzają sekret zamiast zalogowanej osoby**: nagłówek `Authorization: Bearer <sekret>` (`CRON_SECRET`, `WEBHOOK_SECRET`, funkcja `hasValidBearer()` w `lib/automationAuth.ts`). Brak zmiennej albo zły nagłówek: 401, zanim wywołamy model.
