import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import UploadForm, { type DocumentItem } from "@/components/UploadForm";
import { loginPath } from "@/lib/authRedirect";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { formatVersion } from "@/lib/chunkingCore";
import { listDocuments } from "@/lib/knowledge";
import { isAdminEmail } from "@/lib/admin";

export const dynamic = "force-dynamic";

/** Baza wiedzy: wklejanie dokumentów i lista dokumentów. Tylko po zalogowaniu. */
export default async function UploadPage() {
  // Najpierw zweryfikowana sesja (serwer): bez logowania nie czytamy niczego z bazy.
  const user = await getCurrentUser();
  if (!user) redirect(loginPath("/upload"));
  // Własne dokumenty dodaje każda zalogowana osoba, wspólne tylko administrator (sprawdza to też endpoint).
  const admin = isAdminEmail(user.email);

  // Klient zalogowanej osoby: RLS pokazuje jej dokumenty i wspólne.
  const db = await getUserDb();
  const configured = db !== null;
  const docs = configured ? await listDocuments(db, user.id) : null;
  const items: DocumentItem[] = (docs ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    version: formatVersion(d.createdAt),
    chunks: d.chunks,
    own: d.own,
    shared: d.shared,
  }));

  return (
    <main className="page page-wide">
      <AppHeader />
      <p className="note" style={{ marginTop: 0 }}>
        {admin
          ? "Dokumenty dla wszystkich czyta asystent każdej zalogowanej osoby. Prywatne działają tylko w Twoich rozmowach."
          : "Dodaj własne materiały, a asystent skorzysta z nich w Twoich rozmowach. Nikt inny ich nie zobaczy. Ceny i rabaty asystent bierze tylko ze wspólnej bazy firmy."}
      </p>
      {configured ? (
        <>
          {docs === null && <p className="warning">Nie udało się wczytać listy dokumentów. Odśwież stronę za chwilę.</p>}
          <UploadForm initialDocuments={items} isAdmin={admin} />
        </>
      ) : (
        <p className="warning">Baza wiedzy jest wyłączona – brak konfiguracji bazy na serwerze.</p>
      )}
    </main>
  );
}
