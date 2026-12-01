import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Dostęp dla automatu (cron, webhook): nagłówek „Authorization: Bearer <sekret>”.
 * Automat nie ma sesji ani ciasteczek, więc zamiast zalogowanej osoby sprawdzamy sekret.
 * Sekret nigdy nie trafia do adresu URL ani do logów.
 *
 * Zwraca false, gdy sekretu nie ustawiono albo nagłówek się nie zgadza.
 * Porównanie skrótów SHA-256 w stałym czasie – długość i treść sekretu nie wyciekają przez czas odpowiedzi.
 */
export function hasValidBearer(authorization: string | null, secret: string | undefined): boolean {
  const expected = secret?.trim();
  if (!expected || !authorization) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${expected}`));
}
