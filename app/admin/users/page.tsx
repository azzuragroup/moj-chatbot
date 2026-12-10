import { redirect } from "next/navigation";
import AdminNav, { AdminNoAccess } from "@/components/admin/AdminNav";
import BanButton from "@/components/admin/BanButton";
import { requireAdmin } from "@/lib/adminAccess";
import { loadAdminUsers } from "@/lib/adminStats";
import { filterAndSort, parseUsersQuery, SORTS, type SortKey, type UsersQuery } from "@/lib/adminStatsCore";
import { loginPath } from "@/lib/authRedirect";

export const dynamic = "force-dynamic";

const num = new Intl.NumberFormat("pl-PL");
const date = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const when = (iso: string | null) => (iso ? date.format(new Date(iso)) : "—");

/** Link do sortowania po kolumnie: pierwsze kliknięcie – malejąco (e-mail rosnąco), drugie – odwrotnie. */
function sortHref(query: UsersQuery, sort: SortKey) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  params.set("sort", sort);
  const defaultDir = sort === "email" ? "asc" : "desc";
  const dir = query.sort === sort ? (query.dir === "asc" ? "desc" : "asc") : defaultDir;
  params.set("kierunek", dir === "asc" ? "rosnaco" : "malejaco");
  return `/admin/users?${params.toString()}`;
}

function SortHeader({ query, sort, children }: { query: UsersQuery; sort: SortKey; children: string }) {
  const active = query.sort === sort;
  return (
    <th scope="col" aria-sort={active ? (query.dir === "asc" ? "ascending" : "descending") : "none"}>
      <a className={`sort-link${active ? " is-active" : ""}`} href={sortHref(query, sort)}>
        {children}
        <span aria-hidden="true">{active ? (query.dir === "asc" ? " ↑" : " ↓") : " ↕"}</span>
      </a>
    </th>
  );
}

/**
 * Zarządzanie użytkownikami: tabela kont, wyszukiwanie po e-mailu, sortowanie po zużyciu,
 * blokada i odblokowanie. Bez usuwania kont i bez podglądu cudzych rozmów.
 * Kolejność: sesja → ADMIN_EMAILS (serwer) → dopiero wtedy odczyt danych kluczem secret.
 */
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const access = await requireAdmin("strona /admin/users");
  if (!access.ok) {
    if (access.reason === "login") redirect(loginPath("/admin/users"));
    return <AdminNoAccess />;
  }

  const query = parseUsersQuery(await searchParams);
  const data = await loadAdminUsers();
  const rows = data ? filterAndSort(data.rows, query) : [];

  return (
    <main className="page page-wide admin-page">
      <AdminNav current="/admin/users" />

      <form className="admin-search" role="search" action="/admin/users" method="get">
        <label htmlFor="admin-q">Szukaj po adresie e-mail</label>
        <div className="admin-search-row">
          <input id="admin-q" name="q" type="search" defaultValue={query.q} maxLength={100} placeholder="np. jan@firma.pl" />
          <input type="hidden" name="sort" value={query.sort} />
          <input type="hidden" name="kierunek" value={query.dir === "asc" ? "rosnaco" : "malejaco"} />
          <button type="submit">Szukaj</button>
          {query.q && (
            <a className="btn button-secondary" href={`/admin/users?sort=${query.sort}&kierunek=${query.dir === "asc" ? "rosnaco" : "malejaco"}`}>
              Wyczyść
            </a>
          )}
        </div>
      </form>

      {data === null ? (
        <p role="alert" className="error">
          Nie udało się wczytać listy kont. Odśwież stronę za chwilę.
        </p>
      ) : (
        <>
          <p className="page-intro">
            {num.format(rows.length)} z {num.format(data.rows.length)} kont · sortowanie: {SORTS[query.sort]} (
            {query.dir === "asc" ? "rosnąco" : "malejąco"}). Tokeny i zablokowane próby: {data.period}, „dziś” od
            północy czasu polskiego. Rozmowy: wszystkie.
          </p>
          <div className="admin-table-wrap" tabIndex={0} aria-label="Tabela kont – przewijana w poziomie">
            <table className="mission-table admin-table">
              <thead>
                <tr>
                  <SortHeader query={query} sort="email">
                    E-mail
                  </SortHeader>
                  <SortHeader query={query} sort="zalozone">
                    Założone
                  </SortHeader>
                  <th scope="col">Ostatnie logowanie</th>
                  <SortHeader query={query} sort="rozmowy">
                    Rozmowy
                  </SortHeader>
                  <SortHeader query={query} sort="tokeny7">
                    Tokeny 7 dni
                  </SortHeader>
                  <SortHeader query={query} sort="tokenyDzis">
                    Tokeny dziś
                  </SortHeader>
                  <SortHeader query={query} sort="proby">
                    Zablokowane próby
                  </SortHeader>
                  <th scope="col">Stan</th>
                  <th scope="col">Akcja</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="note">
                      Brak kont pasujących do wyszukiwania.
                    </td>
                  </tr>
                )}
                {rows.map((r) => {
                  const self = r.id === access.user.id;
                  return (
                    <tr key={r.id}>
                      <th scope="row">
                        {r.email ?? "—"}
                        {r.isAdmin && <span className="admin-badge">administrator</span>}
                        {self && <span className="admin-badge admin-badge-self">Ty</span>}
                      </th>
                      <td>{when(r.createdAt)}</td>
                      <td>{when(r.lastSignInAt)}</td>
                      <td>{num.format(r.conversations)}</td>
                      <td>{num.format(r.tokens7)}</td>
                      <td>{num.format(r.tokensToday)}</td>
                      <td>{num.format(r.blockedAttempts)}</td>
                      <td>
                        <span className={`status-badge ${r.banned ? "status-error" : "status-ok"}`}>
                          {r.banned ? "zablokowane" : "aktywne"}
                        </span>
                      </td>
                      <td>
                        {/* Siebie ani administratora nie da się zablokować – serwer i tak to sprawdza. */}
                        {(self || r.isAdmin) && !r.banned ? (
                          <span className="note">—</span>
                        ) : (
                          <BanButton userId={r.id} email={r.email} banned={r.banned} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
