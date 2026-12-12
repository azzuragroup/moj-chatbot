import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import { loginPath } from "@/lib/authRedirect";
import { listBriefings } from "@/lib/briefing";
import { splitBriefingContent } from "@/lib/briefingCore";
import { getCurrentUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const LIMIT = 20;

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("pl-PL", {
    timeZone: "Europe/Warsaw",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const TRIGGER_LABEL: Record<string, string> = { cron: "cron", "ręcznie": "ręcznie", webhook: "webhook" };

/** Status wpisu: ok / częściowy / błąd (oraz „w toku”, gdy notatka z webhooka jeszcze powstaje). */
const STATUS_CLASS: Record<string, string> = {
  ok: "status-ok",
  "częściowy": "status-partial",
  "błąd": "status-error",
  "w toku": "status-pending",
};

/** Zwykły tekst; pojedyncze adresy w tekście (np. w starszych wpisach) też są klikalne. */
function TextWithLinks({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

/** Treść wpisu: wiadomości jako klikalne tytuły (nowa karta) zamiast długich adresów Google News. */
function Content({ text }: { text: string }) {
  return (
    <div className="briefing-content">
      {splitBriefingContent(text).map((block, i) =>
        block.type === "news" ? (
          <p key={i} className="briefing-news">
            {block.nr}.{" "}
            <a href={block.url} target="_blank" rel="noopener noreferrer">
              {block.title}
              <span className="visually-hidden"> (otwiera się w nowej karcie)</span>
            </a>
            {block.meta && <span className="briefing-news-meta"> – {block.meta}</span>}
          </p>
        ) : (
          <p key={i} className="briefing-text">
            <TextWithLinks text={block.text.replace(/^\n+|\n+$/g, "")} />
          </p>
        ),
      )}
    </div>
  );
}

/**
 * Wspólne raporty z tabeli briefings (poranne briefingi i notatki z webhooka).
 * Najpierw zweryfikowana sesja – dopiero potem serwer czyta tabelę kluczem secret (wyjątek z AGENTS.md).
 */
export default async function BriefingsPage() {
  if (!(await getCurrentUser())) redirect(loginPath("/briefings"));

  const briefings = await listBriefings(LIMIT);

  return (
    <main className="page page-wide">
      <AppHeader />
      <p className="page-intro">Poranny briefing powstaje sam codziennie między 6:00 a 7:00. Najnowsze na górze, najwyżej {LIMIT} ostatnich.</p>

      {briefings === null && (
        <p role="alert" className="error">
          Nie udało się wczytać raportów z bazy. Odśwież stronę za chwilę.
        </p>
      )}
      {briefings && briefings.length === 0 && (
        <div className="empty-state">
          <strong>Nie ma jeszcze żadnego briefingu</strong>
          <p>Briefing powstaje sam codziennie między 6:00 a 7:00: pogoda w Rzeszowie, kursy EUR i USD oraz wiadomości z branży. Pierwszy pojawi się tu po najbliższym porannym uruchomieniu.</p>
        </div>
      )}
      {briefings && briefings.length > 0 && (
        <ol className="briefing-list">
          {briefings.map((b) => (
            <li key={b.id} className="card briefing-item">
              <div className="briefing-meta">
                <time dateTime={b.created_at}>{fmtDate(b.created_at)}</time>
                <span className="badge" title="Wyzwalacz">
                  {TRIGGER_LABEL[b.trigger_type] ?? b.trigger_type}
                </span>
                <span className={`status-badge ${STATUS_CLASS[b.status] ?? "status-pending"}`}>
                  <span className="visually-hidden">Status: </span>
                  {b.status}
                </span>
              </div>
              <Content text={b.content} />
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
