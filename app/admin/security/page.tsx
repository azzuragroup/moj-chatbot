import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import AdminNav from "@/components/admin/AdminNav";
import { loginPath } from "@/lib/authRedirect";
import { getCurrentUser } from "@/lib/supabase/server";
import { isAdminEmail, SECURITY_NO_ACCESS } from "@/lib/admin";
import { loadSecurityDashboard, logSecurityEvent } from "@/lib/securityEvents";
import { DAILY_WARNING_SHARE, formatPolishTime, timeLeft } from "@/lib/securityEventsCore";
import { dailyTokenLimit, formatTokens } from "@/lib/rateLimitCore";

export const dynamic = "force-dynamic";

/**
 * Panel bezpieczeństwa: logi (50 ostatnich zdarzeń), alerty (kto dziś przekroczył limit)
 * i top użytkowników według tokenów zużytych dziś (od północy czasu polskiego).
 * Kolejność: zweryfikowana sesja → e-mail z ADMIN_EMAILS (serwer) → dopiero wtedy odczyt
 * tabel security_events i api_usage kluczem secret. Pozostali widzą „Brak dostępu”.
 */
export default async function SecurityPage() {
  const user = await getCurrentUser();
  if (!user) redirect(loginPath("/admin/security"));
  if (!isAdminEmail(user.email)) {
    await logSecurityEvent(user, "brak dostępu", "strona /admin/security bez uprawnień administratora");
    return (
      <main className="page page-wide">
        <AppHeader />
        <p role="alert" className="error">
          {SECURITY_NO_ACCESS}
        </p>
      </main>
    );
  }

  const dailyLimit = dailyTokenLimit(process.env.DAILY_TOKEN_LIMIT);
  const now = new Date();
  const data = await loadSecurityDashboard(dailyLimit, now);

  return (
    <main className="page page-wide admin-page">
      <AppHeader />
      <AdminNav current="/admin/security" />
      <p className="page-intro">
        Czas polski. Dzienny limit na osobę: {formatTokens(dailyLimit)} tokenów.
      </p>

      {data === null ? (
        <p role="alert" className="error">
          Nie udało się wczytać danych bezpieczeństwa. Odśwież stronę za chwilę.
        </p>
      ) : (
        <>
          <section className="card" aria-labelledby="dzien">
            <h2 id="dzien">Bieżący dzień</h2>
            <p>
              Liczony od <time dateTime={data.dayStart}>{formatPolishTime(data.dayStart)}</time> (północ czasu polskiego).
              <br />
              Limit odnowi się <time dateTime={data.resetsAt}>{formatPolishTime(data.resetsAt)}</time> – za{" "}
              <strong>{timeLeft(now, new Date(data.resetsAt))}</strong>.
            </p>
          </section>

          <section className="card" aria-labelledby="blisko">
            <h2 id="blisko">Alerty – {Math.round(DAILY_WARNING_SHARE * 100)}% dziennego limitu</h2>
            {data.nearLimit.length === 0 ? (
              <p className="note">Nikt dziś nie zużył {Math.round(DAILY_WARNING_SHARE * 100)}% dziennego limitu.</p>
            ) : (
              <div className="mission-table-wrap">
                <table className="mission-table">
                  <thead>
                    <tr>
                      <th scope="col">Osoba</th>
                      <th scope="col">Tokeny dzisiaj</th>
                      <th scope="col">Wykorzystanie limitu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.nearLimit.map((u) => (
                      <tr key={u.userId}>
                        <th scope="row">{u.email ?? "nieznana osoba"}</th>
                        <td>{formatTokens(u.tokens)}</td>
                        <td>
                          <span className={`status-badge ${u.exceeded ? "status-error" : "status-partial"}`}>
                            {u.percent}%{u.exceeded ? " – limit wyczerpany" : ""}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="alerty">
            <h2 id="alerty">Alerty – przekroczone limity dzisiaj</h2>
            {data.alerts.length === 0 ? (
              <p className="note">Dziś nikt nie przekroczył limitu.</p>
            ) : (
              <div className="mission-table-wrap">
                <table className="mission-table">
                  <thead>
                    <tr>
                      <th scope="col">Osoba</th>
                      <th scope="col">Limit</th>
                      <th scope="col">Wpisów (najwyżej 1 na 10 min)</th>
                      <th scope="col">Ostatnio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.alerts.map((a) => (
                      <tr key={`${a.userId ?? a.email}-${a.kind}`}>
                        <th scope="row">{a.email ?? "nieznana osoba"}</th>
                        <td>{a.kind}</td>
                        <td>{a.count}</td>
                        <td>
                          <time dateTime={a.last}>{formatPolishTime(a.last)}</time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="top">
            <h2 id="top">Top użytkowników – tokeny dzisiaj</h2>
            {data.top.length === 0 ? (
              <p className="note">Dziś nikt jeszcze nie korzystał z modelu.</p>
            ) : (
              <div className="mission-table-wrap">
                <table className="mission-table">
                  <thead>
                    <tr>
                      <th scope="col">Osoba</th>
                      <th scope="col">Tokeny (wejście + wyjście)</th>
                      <th scope="col">Wykorzystanie limitu</th>
                      <th scope="col">Zapytania</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.top.map((u) => (
                      <tr key={u.userId}>
                        <th scope="row">{u.email ?? "nieznana osoba"}</th>
                        <td>{formatTokens(u.tokens)}</td>
                        <td>{Math.round((u.tokens / dailyLimit) * 100)}%</td>
                        <td>{u.calls}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="logi">
            <h2 id="logi">Logi – 50 ostatnich zdarzeń</h2>
            {data.events.length === 0 ? (
              <p className="note">Nie ma jeszcze żadnych zdarzeń.</p>
            ) : (
              <div className="mission-table-wrap">
                <table className="mission-table">
                  <thead>
                    <tr>
                      <th scope="col">Czas</th>
                      <th scope="col">Osoba</th>
                      <th scope="col">Rodzaj</th>
                      <th scope="col">Powód</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.events.map((e, i) => (
                      <tr key={`${e.created_at}-${i}`}>
                        <th scope="row">
                          <time dateTime={e.created_at}>{formatPolishTime(e.created_at)}</time>
                        </th>
                        <td>{e.user_email ?? "—"}</td>
                        <td>{e.kind}</td>
                        <td>{e.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
