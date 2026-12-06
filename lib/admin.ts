/**
 * Administratorzy bazy wiedzy: adresy e-mail ze zmiennej ADMIN_EMAILS (po przecinku).
 * Sprawdzamy na serwerze – w endpoincie i na stronie – po e-mailu z zweryfikowanej sesji.
 * Brak zmiennej = nikt nie jest administratorem.
 * Bez importów – testowany bezpośrednio w Node.
 */
export function adminEmails(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined, raw: string | undefined = process.env.ADMIN_EMAILS): boolean {
  if (!email) return false;
  return adminEmails(raw).includes(email.trim().toLowerCase());
}

export const NO_ACCESS = "Brak dostępu. Dokumenty do bazy wiedzy dodaje tylko administrator.";

/** Komunikat na /admin/security dla osoby spoza ADMIN_EMAILS. */
export const SECURITY_NO_ACCESS = "Brak dostępu. Panel bezpieczeństwa widzi tylko administrator.";
