import { redirect } from "next/navigation";
import AdminNav, { AdminNoAccess } from "@/components/admin/AdminNav";
import DashboardCharts from "@/components/admin/DashboardCharts";
import { requireAdmin } from "@/lib/adminAccess";
import { loadAdminDashboard } from "@/lib/adminStats";
import { loginPath } from "@/lib/authRedirect";
import { PRICES_CHECKED_AT } from "@/lib/modelPrices";

export const dynamic = "force-dynamic";

const num = new Intl.NumberFormat("pl-PL");
const usd = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

function Tile({ label, value, note, sub }: { label: string; value: string; note: string; sub?: string }) {
  return (
    <div className="admin-tile">
      <span className="admin-tile-label">{label}</span>
      <strong className="admin-tile-value">{value}</strong>
      {sub && <span className="admin-tile-sub">{sub}</span>}
      <span className="admin-tile-note">{note}</span>
    </div>
  );
}

/**
 * Pulpit administratora: cztery liczby z 7 dni i wykresy dzień po dniu.
 * Kolejność: sesja → ADMIN_EMAILS (serwer) → dopiero wtedy odczyt danych kluczem secret.
 */
export default async function AdminDashboardPage() {
  const access = await requireAdmin("strona /admin/dashboard");
  if (!access.ok) {
    if (access.reason === "login") redirect(loginPath("/admin/dashboard"));
    return <AdminNoAccess />;
  }

  const data = await loadAdminDashboard();

  return (
    <main className="page page-wide admin-page">
      <AdminNav current="/admin/dashboard" />

      {data === null ? (
        <p role="alert" className="error">
          Nie udało się wczytać danych panelu. Odśwież stronę za chwilę.
        </p>
      ) : (
        <>
          <p className="page-intro">
            Ostatnie 7 dni ({data.period}), czas polski. Dzień bez danych liczy się jako zero.
          </p>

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
              sub="wejście + wyjście"
              note={`Tabela api_usage – suma input_tokens i output_tokens, ${data.period}.`}
            />
            <Tile
              label="Koszty"
              value={data.totals.cost === null ? "brak danych" : usd.format(data.totals.cost)}
              sub={data.totals.cost === null ? "żadne wywołanie nie ma ceny modelu" : "szacunek"}
              note={
                `Szacunek: tokeny z api_usage × ceny z lib/modelPrices.ts (OpenRouter, ${PRICES_CHECKED_AT}), ${data.period}.` +
                (data.totals.unpriced > 0
                  ? ` Pominięto ${num.format(data.totals.unpriced)} wywoł. bez ceny modelu.`
                  : "")
              }
            />
          </div>

          <DashboardCharts
            days={data.days.map(({ label, users, conversations, tokens, cost }) => ({ label, users, conversations, tokens, cost }))}
          />
        </>
      )}
    </main>
  );
}
