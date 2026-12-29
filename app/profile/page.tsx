import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import PasswordForm from "@/components/PasswordForm";
import ProfileEditor from "@/components/ProfileEditor";
import { loginPath } from "@/lib/authRedirect";
import { getCurrentUser, getPasswordState, getUserDb } from "@/lib/supabase/server";
import { loadProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

/** Profil użytkownika: co agent o mnie pamięta. Dane tylko po sprawdzeniu sesji. */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ haslo?: string | string[] }> }) {
  // Najpierw zweryfikowana sesja (serwer): bez logowania nie czytamy niczego z bazy.
  const user = await getCurrentUser();
  if (!user) redirect(loginPath("/profile"));
  const { hasPassword, fromLink } = await getPasswordState();
  // Po kliknięciu linku z e-maila formularz hasła stoi na samej górze.
  const newPassword = fromLink && (await searchParams).haslo === "nowe";
  const password = user.email && <PasswordForm email={user.email} fromLink={newPassword} hasPassword={hasPassword} />;

  // Własny profil zalogowanej osoby (RLS).
  const db = await getUserDb();
  const persistence = db !== null;
  const profile = persistence ? await loadProfile(db) : null;

  return (
    <main className="page page-wide">
      <AppHeader />
      {newPassword && password}
      <p className="note" style={{ marginTop: 0 }}>
        To agent o Tobie pamięta. Wszystko możesz poprawić albo usunąć. Hasła i dane wrażliwe nigdy nie są zapisywane.
      </p>
      {persistence ? (
        <ProfileEditor initialName={profile?.name ?? ""} initialPreferences={profile?.preferences ?? {}} />
      ) : (
        <p className="warning">Profil jest wyłączony – brak konfiguracji bazy na serwerze.</p>
      )}
      {!newPassword && password}
    </main>
  );
}
