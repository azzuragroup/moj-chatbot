"use client";

import { useState } from "react";
import AppHeader from "./AppHeader";
import ContentPlan from "./ContentPlan";
import DraftPreview from "./DraftPreview";
import { monthKey, productPhotos, type Channel, type NewPost } from "@/lib/contentPlanCore";
import type { PlannerPlan, ProductCard } from "@/lib/planner";

type Draft = { data: string; linkedin: string; instagram: string; tiktok: string; uwagi: string[]; przygotowano: string; zrodla: string[] };

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pl-PL", { day: "numeric", month: "long", timeZone: "UTC" });
const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pl-PL", { day: "numeric", month: "short", timeZone: "UTC" });
const isHttp = (url: string) => /^https?:\/\//i.test(url);

/** Od 20. dnia miesiąca podpowiadamy następny, żeby nie rozpisywać dni, które już minęły. */
function defaultMonth() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [year, month, day] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + (day >= 20 ? 1 : 0), 15)).toISOString().slice(0, 7);
}

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function SocialPlanner() {
  const [month, setMonth] = useState(defaultMonth);
  const [plan, setPlan] = useState<PlannerPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState("");
  const [products, setProducts] = useState<Record<string, ProductCard>>({});
  const [productTimes, setProductTimes] = useState<Record<string, string>>({});
  const [productLoading, setProductLoading] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  // Dni, dla których model właśnie pisze szkic, i dni, których nie udało się rozpisać (z powodem).
  const [writing, setWriting] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string | null>(null);
  // Zdjęcia z „Materiały” do podglądu szkiców. Bez dostępu do folderu lista jest pusta.
  const [photos, setPhotos] = useState<{ month: string; months: string[]; folders: Record<string, string[]> } | null>(null);

  async function post(body: unknown) {
    const res = await fetch("/api/planer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 401) throw new Error("Sesja wygasła. Odśwież stronę i zaloguj się.");
    const data = await res.json().catch(() => null);
    if (!data?.ok) throw new Error(data?.message ?? "Coś poszło nie tak. Spróbuj ponownie.");
    return data;
  }

  /** Jedno kliknięcie: plan dni i produktów, a zaraz potem szkice do wszystkich tygodni. */
  async function makePlan(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (Object.keys(drafts).length > 0 && !window.confirm("Rozpisać miesiąc od nowa? Szkice z listy, których nie dodano do planu, znikną.")) return;
    setPlanLoading(true);
    setPlanError("");
    let next: PlannerPlan;
    try {
      next = (await post({ mode: "plan", miesiac: month })).plan;
      setPlan(next);
      setProducts(next.produkty);
      setProductTimes({});
      setDrafts({});
      setFailed({});
      setPicked(null);
    } catch (err) {
      setPlan(null);
      setPlanError(err instanceof Error ? err.message : "Nie udało się przygotować planu.");
      return;
    } finally {
      setPlanLoading(false);
    }
    await draftPosts(next, next.produkty);
  }

  /** Szkice dla podanych dni, a bez nich dla całego miesiąca. Każdy tydzień to osobne zapytanie, więc błąd jednego nie psuje reszty. */
  async function draftPosts(forPlan: PlannerPlan, cards: Record<string, ProductCard>, days?: string[]) {
    loadPhotos();
    await Promise.all(
      forPlan.tygodnie.map(async (week) => {
        const posty = week.posty.filter((p) => cards[p.data] && (!days || days.includes(p.data))).map((p) => ({ data: p.data, slug: cards[p.data].slug }));
        if (posty.length === 0) return;
        const mark = <T,>(value: T) => Object.fromEntries(posty.map((p) => [p.data, value]));
        setWriting((s) => ({ ...s, ...mark(true) }));
        setFailed((s) => ({ ...s, ...mark("") }));
        try {
          const data = await post({ mode: "tydzien", posty });
          const ready = Object.fromEntries((data.szkice as Draft[]).map((d) => [d.data, { ...d, przygotowano: data.przygotowano, zrodla: data.zrodla }]));
          setDrafts((s) => ({ ...s, ...ready }));
          const missing = posty.filter((p) => !ready[p.data]).map((p) => [p.data, "Model pominął ten post."]);
          setFailed((s) => ({ ...s, ...Object.fromEntries(missing) }));
        } catch (err) {
          setFailed((s) => ({ ...s, ...mark(err instanceof Error ? err.message : "Nie udało się rozpisać posta.") }));
        } finally {
          setWriting((s) => ({ ...s, ...mark(false) }));
        }
      }),
    );
  }

  async function changeProduct(date: string) {
    if (!plan) return;
    const current = products[date];
    if (!current) return;
    setProductLoading((s) => ({ ...s, [date]: true }));
    try {
      const data = await post({
        mode: "produkt",
        miesiac: plan.miesiac,
        obecny: current.slug,
        wyklucz: Object.values(products).map((p) => p.slug),
      });
      setProducts((s) => ({ ...s, [date]: data.produkt }));
      setProductTimes((s) => ({ ...s, [date]: data.przygotowano }));
      // Szkic dotyczył poprzedniego produktu – trzeba go rozpisać od nowa.
      setDrafts((s) => {
        const next = { ...s };
        delete next[date];
        return next;
      });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Nie udało się zmienić produktu.");
    } finally {
      setProductLoading((s) => ({ ...s, [date]: false }));
    }
  }

  async function loadPhotos() {
    if (photos) return;
    try {
      const res = await fetch("/api/planer/folder");
      const reply = res.ok ? await res.json() : null;
      if (reply?.ok) setPhotos({ month: reply.month, months: reply.months, folders: reply.folders });
    } catch {
      // Szkic działa też bez zdjęcia.
    }
  }

  // Każdy dopisany szkic wczytuje listę postów od nowa.
  const [added, setAdded] = useState(0);
  // Post z planu otwarty na całą stronę: szkice z katalogu czekają schowane.
  const [postOpen, setPostOpen] = useState(false);

  /** Szkic z katalogu → post w planie miesiąca, niezatwierdzony. Dalej poprawia się go jak każdy inny. */
  async function addToPlan(data: string, tytul: string, kanal: Channel, konto: string, tekst: string, zdjecie?: string): Promise<string> {
    const miesiac = photos?.months.find((m) => monthKey(m) === data.slice(0, 7));
    if (!miesiac) return "Tego miesiąca nie ma jeszcze w planie.";
    const post: NewPost = { id: `nowa-${Date.now().toString(36)}`, data, godzina: "18:00", kanal, konto, format: kanal === "tiktok" ? "rolka" : "post", tytul: tytul.slice(0, 200) };
    const send = async (method: string, body: object) => {
      const res = await fetch("/api/planer/folder", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ miesiac, ...body }) });
      if (res.status === 401) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
      const reply = await res.json();
      if (!reply.ok) throw new Error(reply.message || "Nie udało się dodać posta.");
    };
    try {
      await send("POST", { post });
      const sceny = zdjecie ? [{ plik: zdjecie, sekundy: 3, duzy: "", maly: "", cale: false }] : [];
      await send("PATCH", { zmiany: [{ id: post.id, zatwierdzony: false, tekst, rolka: { napisy: "dol", sceny } }] });
      setAdded((n) => n + 1);
      return `Dodano do planu: ${miesiac.slice(3)}.`;
    } catch (err) {
      return err instanceof Error && err.message ? err.message : "Nie udało się dodać posta.";
    }
  }

  const photosOf = (slug: string) =>
    photos ? productPhotos(photos.folders, slug).map((name) => ({ name, url: `/api/planer/folder/plik?miesiac=${encodeURIComponent(photos.month)}&nazwa=${encodeURIComponent(name)}` })) : [];

  const posts = plan ? plan.tygodnie.flatMap((w) => w.posty) : [];
  const isWriting = posts.some((p) => writing[p.data]);
  const busy = planLoading || isWriting;
  const ready = posts.filter((p) => drafts[p.data]).length;
  const missing = posts.filter((p) => products[p.data] && !drafts[p.data] && !writing[p.data]).map((p) => p.data);
  const reasons = [...new Set(posts.map((p) => failed[p.data]).filter(Boolean))];
  const shown = posts.find((p) => p.data === picked) ?? posts[0];
  const statusOf = (data: string) => (drafts[data] ? "Gotowy" : writing[data] ? "Piszę…" : failed[data] ? "Nie udało się" : "Bez szkicu");

  /** Podgląd jednego dnia: produkt, szkice na trzy kanały i dodanie do planu. */
  function preview(p: (typeof posts)[number]) {
    const product = products[p.data];
    const draft = drafts[p.data];
    const waiting = writing[p.data] || productLoading[p.data];
    return (
      <article key={p.data} className="trip-card planner-card">
        <h4 style={{ margin: 0 }}>
          {upperFirst(p.dzienTygodnia)}, {longDate(p.data)}
        </h4>
        {p.przesunieto && (
          <p className="planner-moved">
            Przesunięto z: {p.przesunieto.dzien}, {longDate(p.przesunieto.z)} ({p.przesunieto.powod})
          </p>
        )}
        <div className="planner-field">
          <span className="planner-label">Okazja / święto</span>
          <span>{p.okazje === null ? "Brak danych" : p.okazje.join(", ") || "brak okazji"}</span>
        </div>
        <div className="planner-field">
          <span className="planner-label">Produkt dnia</span>
          {product ? (
            <span>
              {isHttp(product.link) ? (
                <a href={product.link} target="_blank" rel="noopener noreferrer">
                  {product.nazwa}
                </a>
              ) : (
                product.nazwa
              )}{" "}
              <span className="note">({product.marka})</span>
            </span>
          ) : (
            <span className="trip-value-missing">Brak danych</span>
          )}
          <button type="button" className="button-secondary inline-btn" onClick={() => changeProduct(p.data)} disabled={!product || waiting}>
            {productLoading[p.data] ? "Zmieniam…" : "Inny produkt"}
          </button>
        </div>
        {draft ? (
          <>
            <DraftPreview
              texts={draft}
              wood={product?.slug === "dragonwood"}
              kiedy={longDate(p.data)}
              nazwa={product?.nazwa ?? "wpis"}
              photos={product ? photosOf(product.slug) : []}
              start={Number(p.data.slice(8))}
              onAdd={photos ? (kanal, konto, tekst, zdjecie) => addToPlan(p.data, product?.nazwa ?? "Nowy post", kanal, konto, tekst, zdjecie) : undefined}
            />
            {draft.uwagi.map((u) => (
              <p key={u} className="warning" style={{ margin: 0 }}>
                {u}
              </p>
            ))}
          </>
        ) : writing[p.data] ? (
          <p className="note">Piszę szkic…</p>
        ) : (
          <button type="button" disabled={!product || waiting} onClick={() => plan && draftPosts(plan, products, [p.data])}>
            Rozpisz ten post
          </button>
        )}
        <p className="trip-source">
          Źródła: {(draft?.zrodla ?? plan?.zrodla ?? []).join(" · ")} · przygotowano {clock(draft?.przygotowano ?? productTimes[p.data] ?? plan?.przygotowano ?? "")}
        </p>
      </article>
    );
  }

  return (
    <main className="page page-wide">
      <AppHeader />
      <ContentPlan odswiez={added} onOpen={setPostOpen} />
      <div hidden={postOpen}>
      <h2>Nowe szkice z katalogu</h2>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        Cały miesiąc od razu: 3 posty w tygodniu (pon., śr., pt.), każdy z produktem z katalogu Azzura Group i tekstem na
        Instagram, LinkedIn i TikTok.
      </p>

      <form className="card trip-form" onSubmit={makePlan}>
        <label>
          <span>Miesiąc</span>
          <input type="month" value={month} min="2024-01" max="2035-12" disabled={busy} onChange={(e) => setMonth(e.target.value)} required />
        </label>
        <button type="submit" disabled={!month || busy}>
          {busy ? "Rozpisuję miesiąc…" : "Rozpisz cały miesiąc"}
        </button>
      </form>

      {planError && (
        <div role="alert" className="error" style={{ marginTop: 16 }}>
          {planError}
        </div>
      )}

      {plan && (
        <section style={{ marginTop: 20 }} aria-label="Szkice na cały miesiąc">
          {plan.swietaBlad && (
            <p className="warning">
              Nie udało się sprawdzić świąt ({plan.swietaBlad}). Posty nie zostały przesunięte, okazje: brak danych.
            </p>
          )}
          {plan.pominiete.length > 0 && (
            <p className="warning">
              Pominięte dni: {plan.pominiete.map((p) => `${longDate(p.data)} (${p.powod})`).join("; ")}.
            </p>
          )}

          <p role="status" style={{ fontWeight: 600 }}>
            {isWriting ? `Piszę szkice: gotowe ${ready} z ${posts.length}. To potrwa około minuty.` : `Gotowe szkice: ${ready} z ${posts.length}.`}
          </p>
          {!isWriting && missing.length > 0 && (
            <div className="post-export" style={{ marginBottom: 12 }}>
              {reasons.length > 0 && <span role="alert" className="error">{reasons.join(" ")}</span>}
              <button type="button" className="inline-btn" onClick={() => draftPosts(plan, products, missing)}>
                Rozpisz brakujące ({missing.length})
              </button>
            </div>
          )}

          {shown && (
            <div className="plan-split">
              <ul className="plan-list">
                {posts.map((p) => {
                  const product = products[p.data];
                  const pictures = product ? photosOf(product.slug) : [];
                  const photo = pictures[Number(p.data.slice(8)) % pictures.length];
                  return (
                    <li key={p.data} className="plan-row" data-picked={p === shown}>
                      <span className="plan-row-date">
                        <strong>{shortDate(p.data)}</strong>
                        {new Date(`${p.data}T12:00:00Z`).toLocaleDateString("pl-PL", { weekday: "short", timeZone: "UTC" })}
                      </span>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {photo ? <img className="plan-thumb" src={`${photo.url}&mini=1`} alt="" loading="lazy" /> : <span className="plan-thumb">Bez zdjęcia</span>}
                      <span className="plan-row-title">
                        <strong>{product?.nazwa ?? "Brak danych"}</strong>
                        {p.okazje && p.okazje.length > 0 && <span className="plan-row-info">{p.okazje.join(", ")}</span>}
                      </span>
                      <span className="plan-row-end">
                        <span className={`plan-status${drafts[p.data] ? " plan-status-zatwierdzony" : failed[p.data] ? " plan-status-popraw" : ""}`}>{statusOf(p.data)}</span>
                        <button type="button" className="button-secondary inline-btn" aria-pressed={p === shown} aria-label={`Podgląd: ${longDate(p.data)}, ${product?.nazwa ?? "post"}`} onClick={() => setPicked(p.data)}>
                          Podgląd
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <aside className="plan-side" data-open={picked === shown.data} aria-label="Podgląd szkicu">
                <button type="button" className="button-secondary plan-side-close" onClick={() => setPicked(null)}>
                  Zamknij podgląd
                </button>
                {preview(shown)}
              </aside>
            </div>
          )}

          <p className="planner-footer">
            To szkice, sprawdź je przed publikacją. Planer niczego nie publikuje. Szkic zostaje na stałe dopiero po kliknięciu „Dodaj do planu”.
          </p>
        </section>
      )}
      </div>
    </main>
  );
}
