# Asystent AI Azzura Group

Asystent dla handlowców i doradców technicznych Azzura Group. Odpowiada na pytania o produkty na podstawie katalogu i kart technicznych, porządkuje zapytania od klientów i pomaga planować posty. Przygotowuje szkice, niczego sam nie wysyła do klientów i nie podaje cen.

- Aplikacja: https://asystent.azzuragroup.com
- Repozytorium: https://github.com/azzuragroup/moj-chatbot

## Misja projektu: od pytania klienta do sprawdzonej odpowiedzi

Klient pyta o parametr płyty. Handlowiec wkleja pytanie do czatu, a asystent w jednej rozmowie korzysta z trzech rzeczy:

| Element | Co robi | Gdzie w kodzie |
|---|---|---|
| Narzędzia | katalog produktów, wyszukiwarka, kalkulator, sprawdzenie firmy, notatki i inne | `lib/agent.ts`, `lib/catalog.ts` |
| Pamięć | profil osoby i jej notatki, zapisane rozmowy | `lib/profile.ts`, `lib/notes.ts`, `lib/chatStore.ts` |
| RAG | wyszukiwanie w kartach technicznych po znaczeniu (pgvector) | `lib/knowledge.ts`, funkcja `match_chunks` w `baza.sql` |

Pozostałe misje: sortowanie zapytań (`/email-triage`), raport, porównanie trzech firm i notatki ze spotkania (`/misje`).

## Z czego jest zbudowany

Next.js 16 i React 19, AI SDK 7 z modelem przez OpenRouter, Supabase (logowanie, Postgres, pgvector), hosting na Vercel.

## Uruchomienie na własnym komputerze

Potrzebne są: Node.js 22 lub nowszy, konto Supabase i konto OpenRouter ze środkami.

### 1. Kod

```bash
git clone https://github.com/azzuragroup/moj-chatbot.git
cd moj-chatbot
npm install
```

### 2. Baza

1. Załóż nowy projekt w Supabase.
2. Otwórz SQL Editor, wklej całą zawartość `baza.sql` i kliknij Run.
3. W Authentication → URL Configuration ustaw Site URL na `http://localhost:3000` i dodaj do Redirect URLs adres `http://localhost:3000/**`.
4. Logowanie e-mailem i hasłem działa od razu. Logowanie przez Google wymaga włączenia dostawcy Google w Authentication.

### 3. Zmienne

```bash
cp .env.example .env.local
```

Uzupełnij `.env.local`. Ten plik jest w `.gitignore` i nie trafia do repozytorium.

| Zmienna | Skąd | Wymagana |
|---|---|---|
| `OPENROUTER_API_KEY` | OpenRouter → Keys | tak |
| `OPENROUTER_MODEL` | identyfikator modelu z OpenRouter, który obsługuje narzędzia | tak |
| `OPENROUTER_EMBEDDING_MODEL` | `openai/text-embedding-3-small` (baza ma kolumnę na 1536 liczb) | tak, dla bazy wiedzy |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` | adres projektu Supabase, w obu ten sam | tak |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys, klucz publishable | tak |
| `SUPABASE_SECRET_KEY` | Supabase → API Keys, klucz secret (tylko serwer) | tak, bez niego limity odmawiają |
| `ADMIN_EMAILS` | adresy administratorów po przecinku | tak, żeby dodać dokumenty |
| `PLANNER_EMAILS` | adresy osób, które widzą i zmieniają plan miesiąca w internecie, po przecinku | nie, administrator ma dostęp zawsze |
| `DAILY_TOKEN_LIMIT` | dzienny limit tokenów na osobę, domyślnie 10 000 | zalecana, patrz niżej |
| `RATE_LIMIT_PER_HOUR` | wywołania na godzinę na osobę, domyślnie 50 | nie |
| `CRON_SECRET`, `WEBHOOK_SECRET` | własne długie losowe teksty | tylko dla automatów |
| `OPENROUTER_BRIEFING_MODEL`, `APP_URL`, `NEXT_PUBLIC_SITE_URL` | opis w `.env.example` | nie |
| `WORDPRESS_USER`, `WORDPRESS_APP_PASSWORD` | jedno konto w WordPressie (rola Redaktor) i jego hasło aplikacji | tylko do przycisku „Wrzuć na stronę” |
| `WORDPRESS_AUTHOR_EMIL` (tak samo `_TOMEK`, `_WALENTYNA`, `_DAGMARA`) | numer osoby w WordPressie, którą podpisujemy wpis | tylko do przycisku „Wrzuć na stronę” |

Jedna odpowiedź w czacie zużywa średnio około 16 000 tokenów, bo liczą się wszystkie kroki z narzędziami. Do testów ustaw np. `DAILY_TOKEN_LIMIT=150000`, inaczej limit skończy się po pierwszym pytaniu.

### 4. Start

```bash
npm run dev
```

Otwórz http://localhost:3000, załóż konto i zaloguj się.

### 5. Baza wiedzy

Otwórz „Baza wiedzy” i dodaj dokument: wklej tekst albo wczytaj plik (PDF, Word, Excel, PowerPoint, CSV, tekst). Plik czyta przeglądarka, na serwer idzie sam tekst, który możesz przed zapisem poprawić. Potem zapytaj o niego w czacie. Każda osoba ma własne dokumenty, których nikt inny nie widzi. Administrator (`ADMIN_EMAILS`) może też dodać dokument dla wszystkich.

## Sprawdzenie

```bash
npm test
```

```bash
npm run build
```

Testy nie łączą się z siecią i nie potrzebują kluczy.

## Publikacja na Vercel

1. Zaimportuj repozytorium w Vercel i wpisz te same zmienne w Settings → Environment Variables.
2. Dodaj adres aplikacji do Redirect URLs w Supabase i ustaw go w `NEXT_PUBLIC_SITE_URL`.
3. Każde wysłanie do gałęzi `main` publikuje nową wersję.
4. Poranny briefing uruchamia `vercel.json` codziennie o 5:00 UTC. Wymaga `CRON_SECRET`.

## Bezpieczeństwo i koszty

- Każdy endpoint dla ludzi sprawdza sesję i bez niej odpowiada 401, zanim dotknie bazy albo modelu.
- Rozmowy, profile, notatki i wyniki misji mają RLS: każda osoba widzi tylko swoje wiersze. Wspólna baza wiedzy jest dla wszystkich tylko do odczytu.
- Limity: wywołania na godzinę i tokeny na dzień. Gdy licznik nie działa, aplikacja odmawia.
- Wejście jest sprawdzane przed modelem, a odpowiedź przed pokazaniem.
- Pełne zasady: `AGENTS.md`. Audyty: `AUDYT_BEZPIECZENSTWA.md` i `AUDYT_BEZPIECZENSTWA_2026-12-03.md`.

## Znane ograniczenia

- Do bazy wiedzy można wczytać PDF, Word, Excel, PowerPoint, CSV i tekst. Skan (zdjęcie strony) i stare pliki .doc, .xls, .ppt nie zadziałają.
- Kilka zapytań wysłanych w tej samej chwili może minimalnie przekroczyć limit godzinowy.
- Lista zakazanych zwrotów nie wyłapie każdej próby manipulacji, dlatego jest tylko jedną z kilku warstw.
- Odpowiedź pojawia się w całości, a nie słowo po słowie, bo najpierw przechodzi kontrolę.
- Parametry techniczne trzeba potwierdzić w karcie produktu przed wysłaniem do klienta.
