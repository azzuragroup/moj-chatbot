import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import AdminNav, { AdminNoAccess } from "@/components/admin/AdminNav";
import DashboardCharts from "@/components/admin/DashboardCharts";
import { requireAdmin } from "@/lib/adminAccess";
import { loadAdminDashboard, loadAnswerReports, type AnswerReport } from "@/lib/adminStats";
import { PERIODS, PRODUCTS_COUNTED_SINCE, parsePeriod, plural, type DashboardData, type PeriodDays } from "@/lib/adminStatsCore";
import { formatVersion } from "@/lib/chunkingCore";
import { loginPath } from "@/lib/authRedirect";
import { produktPoSlugu } from "@/lib/catalogData";
import { PRICES_CHECKED_AT } from "@/lib/modelPrices";

export const dynamic = "force-dynamic";

const num = new Intl.NumberFormat("pl-PL");
const usd = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

const BASE = "/admin/dashboard";
const periodHref = (days: PeriodDays) => (days === 7 ? BASE : `${BASE}?okres=${days}`);
const calls = (n: number) => `${num.format(n)} ${plural(n, "wywołanie", "wywołania", "wywołań")}`;

function Tile({ label, value, note, sub, children }: { label: string; value: string; note: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="admin-tile">
      <span className="admin-tile-label">{label}</span>
      <strong className="admin-tile-value">{value}</strong>
      {sub && <span className="admin-tile-sub">{sub}</span>}
      {children}
      <span className="admin-tile-note">{note}</span>
    </div>
  );
}

const sinceLabel = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(
  new Date(`${PRODUCTS_COUNTED_SINCE}T12:00:00Z`),
);
const questions = (n: number) => `${num.format(n)} ${plural(n, "pytanie", "pytania", "pytań")}`;

/**
 * Piąta metryka (osobno od czterech głównych): pytania w czacie o produkty wskazane z nazwy albo marki
 * i 5 najczęściej sprawdzanych produktów. Same identyfikatory z api_usage – bez treści pytań i bez osób.
 */
function ProductQuestions({ data }: { data: DashboardData }) {
  const { questions: total, top } = data.products;
  const max = Math.max(1, ...top.map((t) => t.questions));
  const startsBeforeCounting = (data.days[0]?.day ?? "") < PRODUCTS_COUNTED_SINCE;
  return (
    <section className="admin-products" aria-labelledby="admin-products-title">
      <Tile
        label="Pytania o produkty"
        value={num.format(total)}
        sub="z nazwą produktu albo marki"
        note={`Tabela api_usage – kolumna catalog_products: pytania w czacie z nazwą produktu albo marki, przy których asystent sprawdził katalog, ${data.period}.${startsBeforeCounting ? ` Liczone od ${sinceLabel}.` : ""}`}
      />
      <div className="admin-products-top">
        <h2 id="admin-products-title" className="admin-chart-title">
          Najczęściej sprawdzane produkty
        </h2>
        {top.length === 0 ? (
          <p className="admin-products-empty">W tym okresie nikt nie zapytał o produkt z nazwy ani marki.</p>
        ) : (
          <ol className="admin-products-list">
            {top.map((t, i) => {
              const product = produktPoSlugu(t.slug);
              return (
                <li key={t.slug}>
                  <span className="admin-products-rank">{i + 1}.</span>
                  <span className="admin-products-name">
                    {product ? (
                      <a href={product.link} target="_blank" rel="noopener noreferrer">
                        {product.nazwa}
                      </a>
                    ) : (
                      t.slug
                    )}
                  </span>
                  <span className="admin-products-count">{questions(t.questions)}</span>
                  <span className="admin-products-bar" aria-hidden="true">
                    <i style={{ width: `${(t.questions / max) * 100}%` }} />
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="admin-chart-note">Produkt liczy się raz na pytanie. Ogólne pytania („co na elewację”) nie trafiają na listę.</p>
      </div>
    </section>
  );
}

/** Zgłoszenia z przycisku „Zgłoś błąd” w czacie. Tylko opis i e-mail, bez treści rozmowy. */
function Reports({ reports }: { reports: AnswerReport[] | null }) {
  return (
    <section className="admin-reports" aria-labelledby="admin-reports-title">
      <h2 id="admin-reports-title" className="admin-chart-title">
        Zgłoszone błędy
      </h2>
      {reports === null ? (
        <p className="warning">Nie udało się wczytać zgłoszeń.</p>
      ) : reports.length === 0 ? (
        <p className="admin-products-empty">Nikt nie zgłosił jeszcze błędnej odpowiedzi.</p>
      ) : (
        <ul className="history-list">
          {reports.map((r) => (
            <li key={r.id} className="history-row">
              <div className="history-item">
                <span className="admin-report-text">{r.opis}</span>
                <span className="history-meta">
                  {r.email ?? "nieznane konto"} · {formatVersion(r.createdAt)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Przełącznik 7 / 30 dni – zwykłe linki, więc kafelki, wykresy i tabela zmieniają się razem (liczy serwer). */
function PeriodSwitch({ current }: { current: PeriodDays }) {
  return (
    <nav className="admin-period" aria-label="Okres">
      {PERIODS.map((d) => (
        <Link key={d} href={periodHref(d)} aria-current={d === current ? "page" : undefined} scroll={false}>
          {d} dni
        </Link>
      ))}
    </nav>
  );
}

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

/**
 * Pulpit administratora: cztery liczby z 7 albo 30 dni, pytania o produkty z katalogu,
 * wykresy i tabela dzień po dniu.
 * Kolejność: sesja → ADMIN_EMAILS (serwer) → dopiero wtedy odczyt danych kluczem secret.
 * Osoba spoza ADMIN_EMAILS dostaje „Brak dostępu” i serwer nie czyta dla niej żadnych danych –
 * wykresy dostają gotowe liczby z tej strony, osobnego adresu z danymi nie ma.
 */
export default async function AdminDashboardPage({ searchParams }: Props) {
  const days = parsePeriod((await searchParams).okres);
  const access = await requireAdmin("strona /admin/dashboard");
  if (!access.ok) {
    if (access.reason === "login") redirect(loginPath(periodHref(days)));
    return <AdminNoAccess />;
  }

  const [data, reports] = await Promise.all([loadAdminDashboard(days), loadAnswerReports()]);

  return (
    <main className="page page-wide admin-page">
      <AdminNav current="/admin/dashboard" />

      <div className="admin-toolbar">
        <p className="page-intro">
          {data ? `Ostatnie ${days} dni (${data.period}), czas polski.` : `Ostatnie ${days} dni, czas polski.`} Dzień bez
          danych liczy się jako zero.
        </p>
        <PeriodSwitch current={days} />
      </div>

      {data === null ? (
        <p role="alert" className="error">
          Nie udało się wczytać danych panelu. Odśwież stronę za chwilę.
        </p>
      ) : (
        <>
          <div className="admin-tiles">
            <Tile
              label="Użytkownicy"
              value={num.format(data.totals.users)}
              sub="aktywne osoby"
              note={`Tabela api_usage – różne osoby z co najmniej jednym wywołaniem modelu, ${data.period}.`}
            />
            <Tile
              label="Rozmowy"
              value={num.format(data.totals.conversations)}
              sub="nowe rozmowy"
              note={`Tabela conversations – rozmowy założone w okresie ${data.period}.`}
            />
            <Tile
              label="Tokeny"
              value={num.format(data.totals.tokens)}
              note={`Tabela api_usage – input_tokens (wejście) i output_tokens (wyjście), ${data.period}.`}
            >
              <span className="admin-tile-split">
                <span>
                  <i className="admin-swatch admin-swatch-in" aria-hidden="true" />
                  wejście <b>{num.format(data.totals.inputTokens)}</b>
                </span>
                <span>
                  <i className="admin-swatch admin-swatch-out" aria-hidden="true" />
                  wyjście <b>{num.format(data.totals.outputTokens)}</b>
                </span>
              </span>
            </Tile>
            <Tile
              label="Koszty"
              value={data.totals.cost === null ? "brak danych" : usd.format(data.totals.cost)}
              sub="szacunek"
              note={`Tokeny z api_usage × ceny z lib/modelPrices.ts (OpenRouter, ${PRICES_CHECKED_AT}), ${data.period}. Pytanie z dwoma modelami (wyszukiwanie w bazie wiedzy i odpowiedź) liczone po cenie droższego – górna granica.`}
            >
              {data.totals.unpriced > 0 && (
                <span className="admin-tile-warn">
                  {data.totals.cost === null
                    ? `Bez ceny: ${calls(data.totals.unpriced)} – to wszystkie wywołania z tokenami w tym okresie.`
                    : `Bez ceny: ${calls(data.totals.unpriced)}. Ten koszt nie jest wliczony do sumy.`}
                </span>
              )}
            </Tile>
          </div>

          <ProductQuestions data={data} />

          <DashboardCharts
            days={data.days.map(({ label, title, users, conversations, inputTokens, outputTokens, cost, unpriced }) => ({
              label,
              title,
              users,
              conversations,
              inputTokens,
              outputTokens,
              cost,
              unpriced,
            }))}
          />

          <details className="admin-day-table">
            <summary>Dane dzień po dniu (tabela)</summary>
            <div className="mission-table-wrap" tabIndex={0} aria-label="Dane dzień po dniu – przewijane w poziomie">
              <table className="mission-table">
                <thead>
                  <tr>
                    <th scope="col">Dzień</th>
                    <th scope="col">Użytkownicy</th>
                    <th scope="col">Rozmowy</th>
                    <th scope="col">Tokeny – wejście</th>
                    <th scope="col">Tokeny – wyjście</th>
                    <th scope="col">Koszt (szacunek)</th>
                    <th scope="col">Wywołania bez ceny</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((d) => (
                    <tr key={d.day}>
                      <th scope="row">{d.title}</th>
                      <td>{num.format(d.users)}</td>
                      <td>{num.format(d.conversations)}</td>
                      <td>{num.format(d.inputTokens)}</td>
                      <td>{num.format(d.outputTokens)}</td>
                      <td>{usd.format(d.cost)}</td>
                      <td>{num.format(d.unpriced)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
      <Reports reports={reports} />
    </main>
  );
}
