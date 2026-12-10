// Tylko serwer.
import "server-only";
import { isAdminEmail } from "./admin";
import { logSecurityEvent } from "./securityEvents";
import { getCurrentUser, type CurrentUser } from "./supabase/server";

/**
 * Dostęp do panelu administratora – jedna funkcja dla każdej strony i każdej akcji panelu.
 * Kolejność: zweryfikowana sesja (getClaims) → e-mail z ADMIN_EMAILS (serwer).
 * Osoba spoza listy: zapis „brak dostępu” w security_events i żadnego odczytu danych.
 */
export type AdminAccess = { ok: true; user: CurrentUser } | { ok: false; reason: "login" | "forbidden" };

export async function requireAdmin(where: string): Promise<AdminAccess> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, reason: "login" };
  if (!isAdminEmail(user.email)) {
    await logSecurityEvent(user, "brak dostępu", `${where} bez uprawnień administratora`);
    return { ok: false, reason: "forbidden" };
  }
  return { ok: true, user };
}
