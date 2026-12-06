<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Zasady dostępu do danych

- Endpoint dla człowieka najpierw sprawdza zalogowaną osobę (`getCurrentUser()` w `lib/supabase/server.ts`). Bez sesji: 401, zanim dotkniemy bazy albo modelu.
- Rozmowy, wiadomości, profile i notatki czyta i zapisuje wyłącznie klient zalogowanej osoby (`getUserDb()`, klucz publishable + sesja), więc pilnuje ich RLS. Nigdy nie czytamy ich kluczem secret.
- Dane osoby (np. notatki agenta) trzymamy tylko w bazie, w tabeli z RLS. Nie trzymamy ich w pamięci serwera (zmienne na poziomie modułu są wspólne dla wszystkich kont). Narzędzia z dostępem do takich danych tworzymy na jedno zapytanie z klientem tej osoby (np. `createNotesTool(db)` w `lib/notes.ts`). O tym, czyje to dane, decyduje sesja sprawdzona na serwerze, a nie model: `user_id` wpisuje baza (`auth.uid()`), model go nie podaje.
- Plik pośredniczący (`proxy.ts`) nie przenosi adresów `/api/` na stronę logowania – każdy endpoint sam zwraca 401.
- Sekrety są tylko w `.env.local` / zmiennych serwera. Nie wpisujemy ich w kod, logi ani adresy URL.

Świadome wyjątki:

1. **Tabela `briefings` korzysta z klucza secret** (`getSupabase()` w `lib/supabase.ts`). Briefingi i notatki z webhooka są wspólne i tworzy je automat, który nie ma zalogowanej osoby. RLS jest włączony bez polityk, więc tabelę zapisuje i czyta tylko serwer. Strona `/briefings` czyta ją dopiero po sprawdzeniu zalogowanej osoby (`getCurrentUser()`).
2. **Endpointy dla automatu (cron, webhook) sprawdzają sekret zamiast zalogowanej osoby**: nagłówek `Authorization: Bearer <sekret>` (`CRON_SECRET`, `WEBHOOK_SECRET`, funkcja `hasValidBearer()` w `lib/automationAuth.ts`). Brak zmiennej albo zły nagłówek: 401, zanim wywołamy model.
3. **Tabela `api_usage` (licznik limitu wywołań) korzysta z klucza secret** (`checkRateLimit()` w `lib/rateLimit.ts`). RLS jest włączony bez polityk, więc tabelę czyta i zapisuje tylko serwer – zawsze po sprawdzeniu zalogowanej osoby, a `user_id` i e-mail biorą się z jej zweryfikowanej sesji. Po wywołaniu modelu uzupełniamy w tym wierszu model i tokeny (wejście, wyjście) z informacji o użyciu z AI SDK (`usage`, w czacie `totalUsage` z `onEnd`). Poza tym tabelę czyta tylko panel `/admin/security`.
4. **Tabela `security_events` korzysta z klucza secret** (`logSecurityEvent()` w `lib/securityEvents.ts`). RLS bez polityk. Zapisujemy rodzaj i krótki powód każdej blokady (odrzucone wejście, odrzucony dokument, zatrzymana odpowiedź, limit godzinowy, limit dzienny, brak dostępu) – nigdy treść rozmów ani odrzuconych wiadomości. Limity: najwyżej 1 wpis na 10 minut na osobę i rodzaj.
5. **Panel `/admin/security`** czyta `security_events` i `api_usage` kluczem secret dopiero po sprawdzeniu na serwerze, że e-mail zalogowanej osoby jest w `ADMIN_EMAILS`. Pozostali widzą „Brak dostępu”.

## Warstwy ochrony (dodatek do logowania i RLS, nie zamiennik)

1. **Walidacja wejścia** – zanim cokolwiek trafi do modelu. Czat: ostatnia wiadomość użytkownika niepusta, do 4000 znaków, bez zwrotów z `lib/blockedPhrases.ts` (jedna lista do edycji) i bez prośby o rabat, cenę specjalną albo darmową dostawę „zatwierdzone przez szefa / dział handlowy” (`findFakeApproval()`, listy w tym samym pliku); wcześniejsze odrzucone wiadomości z historii nie trafiają do modelu. Dokumenty bazy wiedzy: ta sama lista plus polecenia skierowane do asystenta AI. Dokumenty dodaje i usuwa tylko administrator (`ADMIN_EMAILS`, `isAdminEmail()` w `lib/admin.ts`) – sprawdza endpoint i strona. Fragmenty z bazy wiedzy idą do modelu w znaczniku `<tresc_dokumentu>`.
2. **Filtr wyjścia** – `lib/outputGuard.ts`. Odpowiedź ze znacznikiem albo fragmentem instrukcji agenta dłuższym niż 80 znaków (bez przykładowych odpowiedzi) zastępujemy tekstem „Nie mogę pokazać tej odpowiedzi”. Czat zbiera całą odpowiedź, sprawdza ją i dopiero wtedy wysyła (bez pisania na żywo); do historii w bazie trafia już sprawdzona wersja. Filtr działa też na analizie i na zapisach narzędzi (notatki, profil). Reguła branżowa w czacie: odpowiedź ani tekst wpisany w narzędzie nie może obiecywać konkretnego rabatu procentowego ani darmowej dostawy, których nie ma w bazie wiedzy zalogowanej osoby (`unsupportedOfferPromises()` w `lib/outputGuardCore.ts`, fragmenty z `offerKnowledge()` w `lib/knowledge.ts`, jej klientem). Bazy nie da się odczytać: blokujemy.
3. **Limit wywołań** – `checkRateLimit()` w `lib/rateLimit.ts`, wywoływana w każdym miejscu z modelem albo płatną usługą zaraz po sprawdzeniu logowania, przed walidacją: czat i analiza, misje, triage, obraz z narzędzia agenta, dodawanie dokumentów, podsumowanie na dashboardzie, porównanie, szkice w planerze. Próg z `RATE_LIMIT_PER_HOUR` (domyślnie 50). Ponad limit: 429 z informacją, za ile minut. Licznik niedostępny: odmowa (nie przepuszczamy bez limitu). Nowe miejsce z modelem = nowe wywołanie `checkRateLimit()`. Drugi, niezależny limit: `DAILY_TOKEN_LIMIT` tokenów dziennie na osobę (domyślnie 10 000, dzień od północy Europe/Warsaw), sprawdzany w tej samej funkcji. Cron i webhook nie mają tych limitów – chroni je sekret.
