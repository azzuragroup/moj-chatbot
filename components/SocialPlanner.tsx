"use client";

import { useEffect, useRef, useState } from "react";
import AppHeader from "./AppHeader";
import ContentPlan from "./ContentPlan";
import DraftPreview from "./DraftPreview";
import { monthFolder, monthKey, productPhotos, type DraftPost } from "@/lib/contentPlanCore";
import type { ProductOption } from "./productImage";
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

/** Instagram na zmianę: karuzela, post, rolka. */
const ROTATION = ["karuzela", "post", "rolka"] as const;

type Photos = { month: string; months: string[]; folders: Record<string, string[]> };

const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default function SocialPlanner({ produkty }: { produkty: ProductOption[] }) {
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
  const [photos, setPhotos] = useState<Photos | null>(null);
  const [saved, setSaved] = useState("");
  const [saveError, setSaveError] = useState("");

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
    setPlanLoading(true);
    setPlanError("");
    setSaved("");
    setSaveError("");
    // Rozpisany miesiąc nie pyta o nic drugi raz: po prostu pokazuje się na liście u góry.
    if ((await loadPhotos())?.months.some((m) => monthKey(m) === month)) {
      setAdded({ miesiac: monthFolder(month) });
      return setPlanLoading(false);
    }
    if (Object.keys(drafts).length > 0 && !window.confirm("Rozpisać miesiąc od nowa? Obecne szkice znikną.")) return setPlanLoading(false);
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
    const access = await loadPhotos();
    const order = forPlan.tygodnie.flatMap((w) => w.posty).map((p) => p.data);
    let writes = Promise.resolve(0);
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
          // Każdy gotowy tydzień od razu zapisuje się w planie, jeden po drugim.
          if (access) writes = writes.then(async (n) => n + (await saveToPlan(forPlan.miesiac, Object.values(ready), cards, access, order)));
          const missing = posty.filter((p) => !ready[p.data]).map((p) => [p.data, "Model pominął ten post."]);
          setFailed((s) => ({ ...s, ...Object.fromEntries(missing) }));
        } catch (err) {
          setFailed((s) => ({ ...s, ...mark(err instanceof Error ? err.message : "Nie udało się rozpisać posta.") }));
        } finally {
          setWriting((s) => ({ ...s, ...mark(false) }));
        }
      }),
    );
    const n = await writes;
    if (n) {
      setSaved(`Zapisano w planie: ${monthFolder(forPlan.miesiac).slice(3)}. Posty są na liście u góry i zostają tam na stałe.`);
      setAdded({ miesiac: monthFolder(forPlan.miesiac) });
      // Nowy miesiąc jest już na liście miesięcy z planem.
      photosRef.current = null;
      await loadPhotos();
    }
  }

  /** Szkice → posty w planie miesiąca: Instagram, LinkedIn i TikTok na każdy dzień, ze zdjęciami produktu. */
  async function saveToPlan(miesiac: string, ready: Draft[], cards: Record<string, ProductCard>, access: Photos, order: string[]) {
    const posty = ready.flatMap((d): DraftPost[] => {
      const card = cards[d.data];
      const wood = card.slug === "dragonwood";
      const all = productPhotos(access.folders, card.slug);
      const at = order.indexOf(d.data);
      // Każdy dzień zaczyna od innego zdjęcia.
      const pick = (n: number, from: number) => Array.from({ length: Math.min(n, all.length) }, (_, i) => all[(at * 4 + from + i) % all.length]);
      const kind = all.length > 1 ? ROTATION[at % ROTATION.length] : "post";
      const base = { data: d.data, godzina: "18:00", tytul: card.nazwa.slice(0, 200) };
      const id = `nowa-k${d.data.replaceAll("-", "")}`;
      return [
        { ...base, id: `${id}i`, kanal: "instagram", konto: wood ? "dragonwood.pl" : "azzuragroup", format: kind, tekst: d.instagram, pliki: pick(kind === "post" ? 1 : 4, 0) },
        { ...base, id: `${id}l`, kanal: "linkedin", konto: "Azzura Group", format: "post", tekst: d.linkedin, pliki: pick(1, 1) },
        { ...base, id: `${id}t`, kanal: "tiktok", konto: "konto do podłączenia", format: "rolka", tekst: d.tiktok, pliki: pick(4, 2) },
      ];
    });
    try {
      const res = await fetch("/api/planer/folder", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ miesiac: monthFolder(miesiac), posty }) });
      if (res.status === 401) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
      const reply = await res.json();
      if (!reply.ok) throw new Error(reply.message);
      return posty.length;
    } catch (err) {
      setSaveError(`Część szkiców nie zapisała się w planie. ${err instanceof Error ? err.message : ""}`);
      return 0;
    }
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

  // To samo co „photos”, ale dostępne od razu, w trakcie rozpisywania.
  const photosRef = useRef<Photos | null>(null);
  /** Zdjęcia i miesiące z planem. null: ta osoba nie ma dostępu do planu, więc szkice zostają tylko na ekranie. */
  async function loadPhotos(): Promise<Photos | null> {
    if (photosRef.current) return photosRef.current;
    try {
      const res = await fetch("/api/planer/folder");
      if (!res.ok) return null;
      const reply = await res.json();
      const next: Photos = reply.ok ? { month: reply.month, months: reply.months, folders: reply.folders } : { month: "", months: [], folders: {} };
      photosRef.current = next;
      setPhotos(next);
      return next;
    } catch {
      return null;
    }
  }

  // Od razu wiadomo, które miesiące są już rozpisane.
  // Formularz sam ustawia się na pierwszy miesiąc, który nie ma jeszcze planu.
  useEffect(() => {
    void loadPhotos().then((p) => {
      const taken = new Set(p?.months.map((m) => monthKey(m)));
      if (taken.size) setMonth((m) => {
        while (taken.has(m)) m = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 15)).toISOString().slice(0, 7);
        return m;
      });
    });
  }, []);

  // Po rozpisaniu lista u góry pokazuje ten miesiąc.
  const [added, setAdded] = useState<{ miesiac: string } | undefined>(undefined);
  // Post z planu otwarty na całą stronę: szkice z katalogu czekają schowane.
  const [postOpen, setPostOpen] = useState(false);

  const planned = photos?.months.some((m) => monthKey(m) === month) ?? false;

  /** Miesiąc, który ma już plan, od razu pokazuje się na liście u góry. */
  async function pickMonth(value: string) {
    setMonth(value);
    if (value && (await loadPhotos())?.months.some((m) => monthKey(m) === value)) setAdded({ miesiac: monthFolder(value) });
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
      <ContentPlan produkty={produkty} odswiez={added} onOpen={setPostOpen} />
      <div hidden={postOpen}>
      <h2>Rozpisz kolejny miesiąc</h2>
      <p style={{ color: "var(--muted)", marginTop: 0 }}>
        Cały miesiąc od razu: 3 posty w tygodniu (pon., śr., pt.), każdy z produktem z katalogu Azzura Group i tekstem na
        Instagram, LinkedIn i TikTok. Gotowe posty zapisują się w planie miesiąca u góry.
      </p>

      <form className="card trip-form" onSubmit={makePlan}>
        <label>
          <span>Miesiąc</span>
          <input type="month" value={month} min="2024-01" max="2035-12" disabled={busy} onChange={(e) => pickMonth(e.target.value)} required />
        </label>
        {(!planned || busy) && (
          <button type="submit" disabled={!month || busy}>
            {busy ? "Rozpisuję miesiąc…" : "Rozpisz cały miesiąc"}
          </button>
        )}
      </form>
      {planned && !busy && <p role="status" className="note">{saved || "Ten miesiąc jest już rozpisany. Na liście u góry widać, co jest zatwierdzone, a co czeka."}</p>}

      {planError && (
        <div role="alert" className="error" style={{ marginTop: 16 }}>
          {planError}
        </div>
      )}

      {/* Wszystko zapisane: posty są już na liście u góry, więc nie pokazujemy ich drugi raz. */}
      {plan && !(saved && !isWriting && !saveError && missing.length === 0) && (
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
          {saved && <p role="status" className="note">{saved}</p>}
          {saveError && <p role="alert" className="error">{saveError}</p>}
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
            To szkice, sprawdź je przed publikacją. Planer niczego nie publikuje.{!photos && " Twoje konto nie ma dostępu do planu miesiąca, więc szkice znikną po odświeżeniu strony."}
          </p>
        </section>
      )}
      </div>
    </main>
  );
}
