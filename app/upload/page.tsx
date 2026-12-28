import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import UploadForm, { type DocumentItem } from "@/components/UploadForm";
import { loginPath } from "@/lib/authRedirect";
import { getCurrentUser, getUserDb } from "@/lib/supabase/server";
import { formatVersion } from "@/lib/chunkingCore";
import { listDocuments } from "@/lib/knowledge";
import { isAdminEmail, NO_ACCESS } from "@/lib/admin";
import { logSecurityEvent } from "@/lib/securityEvents";

export const dynamic = "force-dynamic";

/** Baza wiedzy: wklejanie dokumentów i lista dokumentów. Tylko po zalogowaniu. */
export default async function UploadPage() {
  // Najpierw zweryfikowana sesja (serwer): bez logowania nie czytamy niczego z bazy.
  const user = await getCurrentUser();
  if (!user) redirect(loginPath("/upload"));
  // Dokumenty dodaje tylko administrator (ADMIN_EMAILS). Sprawdza serwer, zanim przeczytamy bazę.
  if (!isAdminEmail(user.email)) {
    await logSecurityEvent(user, "brak dostępu", "strona /upload bez uprawnień administratora");
    return (
      <main className="page page-wide">
        <AppHeader />
        <p role="alert" className="error">
          {NO_ACCESS}
        </p>
      </main>
    );
  }

  // Tylko własne dokumenty zalogowanej osoby (RLS).
  const db = await getUserDb();
  const configured = db !== null;
  const docs = configured ? await listDocuments(db, user.id) : null;
  const items: DocumentItem[] = (docs ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    version: formatVersion(d.createdAt),
    chunks: d.chunks,
  }));

  return (
    <main className="page page-wide">
      <AppHeader />
      <p className="note" style={{ marginTop: 0 }}>
        Wklej dokument, np. cennik albo opis produktu. Każdy akapit zostanie zapisany jako osobny fragment.
        Dokument o tym samym tytule zastępuje poprzednią wersję. Dokumenty z tytułem „Karta techniczna: …” czyta asystent
        każdej zalogowanej osoby. Pozostałe widzisz tylko Ty.
      </p>
      {configured ? (
        <>
          {docs === null && <p className="warning">Nie udało się wczytać listy dokumentów. Odśwież stronę za chwilę.</p>}
          <UploadForm initialDocuments={items} />
        </>
      ) : (
        <p className="warning">Baza wiedzy jest wyłączona – brak konfiguracji bazy na serwerze.</p>
      )}
    </main>
  );
}
