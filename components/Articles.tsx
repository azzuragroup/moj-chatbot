"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { mentionsOmittedBrand } from "@/lib/omittedBrands";
import type { AuthorKey, BlogPost, SavedArticle, TopicInput, TopicStatus } from "@/lib/articlesCore";
import {
  missingGraphics,
  MAX_SOURCE,
  DETAILS,
  DETAIL_KEYS,
  PER_MONTH,
  PROPOSALS,
  PROMPT_TO_COPY,
  TOPIC_STATUSES,
  fullArticle,
  guidelines,
  linkedProducts,
  monthToPlan,
  publishProblems,
  readXlsx,
  rowsFromText,
  sections,
  seoChecks,
  similarPosts,
  suggestAuthor,
  topicsFromRows,
  topicsFromSheets,
} from "@/lib/articlesCore";
import AppHeader from "./AppHeader";
import ArticleMedia, { Figures } from "./ArticleMedia";
import MarkdownText from "./MarkdownText";
import { STEPS, call, chooseGraphics, loadPhotos, messageOf, photoTopic, send, sendToSite, usedPhotos, writeAll, type Brief, type Progress } from "./artykulyApi";
import { markdownToHtml } from "./markdown";

type Topic = TopicInput & { id: number; artykul: SavedArticle | null };
type Product = { slug: string; nazwa: string; link: string };
type Form = Brief & { id: number | null };

const EMPTY: Form = { id: null, tytul: "", fraza: "", frazy: "", produkt: "", material: "", wytyczne: "", slowa: "" };
const STATUS_LABEL: Record<TopicStatus, string> = { propozycja: "Propozycja", "do zrobienia": "Do zrobienia", "w trakcie": "W trakcie", gotowe: "Gotowe" };
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pl-PL", { month: "long", year: "numeric" });
const nextMonth = (m: string, n: number) => {
  const d = new Date(`${m}-15T12:00:00`);
  d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const briefOf = (t: Topic): Brief => ({ tytul: t.tytul, fraza: t.fraza || t.tytul.slice(0, 150), frazy: t.frazy, produkt: "", material: "", wytyczne: guidelines(t.szczegoly), slowa: t.szczegoly?.slowa ?? "" });

/** Plan tematu z tymi samymi polami co w Excelu. */
function TopicPlan({ t }: { t: Topic }) {
  const rows = [["Główna fraza", t.fraza], ["Frazy poboczne", t.frazy], ["Filar", t.grupa], ...DETAIL_KEYS.map((k) => [DETAILS[k], t.szczegoly?.[k]]), ["Priorytet", t.priorytet], ["Uwagi", t.uwagi]].filter((r) => r[1]);
  return (
    <details className="art-plan">
      <summary>Plan tematu</summary>
      <dl>
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function CopyButton({ text, html, label = "Kopiuj" }: { text: string; html?: string; label?: string }) {
  const [state, setState] = useState("");
  async function copy() {
    try {
      if (html && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
      } else await navigator.clipboard.writeText(text);
      setState("Skopiowano ✓");
    } catch {
      setState("Zaznacz i skopiuj ręcznie");
    }
    setTimeout(() => setState(""), 2500);
  }
  return (
    <button type="button" className="button-secondary inline-btn" onClick={copy}>
      {state || label}
    </button>
  );
}

function Result({ article, liczby, onEdit }: { article: SavedArticle; liczby: string[]; onEdit: (tekst: string) => void }) {
  const { plan, tekst, grafiki } = article;
  const [editing, setEditing] = useState(false);
  const checks = useMemo(() => seoChecks(article), [article]);
  const all = fullArticle(plan, tekst);
  const fields: [string, string][] = [
    ["Tytuł do Google", plan.metaTytul],
    ["Opis do Google", plan.metaOpis],
    ["Adres wpisu", plan.slug],
  ];
  return (
    <section className="art-result" aria-label="Gotowy szkic">
      <div className="art-main card">
        <div className="art-top">
          <CopyButton text={all} html={markdownToHtml(all)} label="Kopiuj cały artykuł" />
          <button type="button" className="button-secondary inline-btn" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? "Pokaż podgląd" : "Popraw tekst"}
          </button>
        </div>
        {editing ? (
          <textarea className="art-editor" aria-label="Tekst artykułu" value={tekst} onChange={(e) => onEdit(e.target.value)} />
        ) : (
          <article className="art-text">
            {plan.uklad && (
              <p className="note">
                Układ: {plan.uklad}. {plan.pomysl}
              </p>
            )}
            <Figures h2="" grafiki={grafiki} />
            <h2>{plan.h1}</h2>
            <MarkdownText text={plan.wstep} />
            {sections(tekst).map((s, i) => (
              <div key={i}>
                {s.h2 && <MarkdownText text={`## ${s.h2}`} />}
                {s.h2 && <Figures h2={s.h2} grafiki={grafiki} />}
                <MarkdownText text={s.tresc} />
              </div>
            ))}
          </article>
        )}
      </div>
      <div className="art-aside">
        <div className="card">
          <h3>Dane do Google</h3>
          <dl className="art-fields">
            {fields
              .filter(([, v]) => v)
              .map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                  <CopyButton text={value} />
                </div>
              ))}
          </dl>
        </div>
        <div className="card">
          <h3>Sprawdzenie SEO</h3>
          <ul className="art-checks">
            {checks.map((c) => (
              <li key={c.text} data-ok={c.ok}>
                <span aria-hidden="true">{c.ok ? "✓" : "!"}</span>
                <span>
                  {!c.ok && <strong>Do poprawy: </strong>}
                  {c.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
        {(plan.braki.length > 0 || liczby.length > 0) && (
          <div className="card">
            <h3>Sprawdź przed publikacją</h3>
            {plan.braki.length > 0 && (
              <ul>
                {plan.braki.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
            {liczby.length > 0 && <p>Tych liczb nie ma w danych produktu: {liczby.join(", ")}.</p>}
          </div>
        )}
      </div>
    </section>
  );
}

/** Zakładka „Artykuły SEO”: lista tematów , cztery artykuły na miesiąc i pisanie. Szkic może trafić do WordPressa od razu po napisaniu, a publikuje tylko osoba. */
export default function Articles({ produkty }: { produkty: Product[] }) {
  const [view, setView] = useState<"tematy" | "pisanie">("tematy");
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [posts, setPosts] = useState<BlogPost[] | null>(null);
  const [listError, setListError] = useState<{ text: string; missing: boolean } | null>(null);
  const [filter, setFilter] = useState<TopicStatus | "wszystkie">("wszystkie");
  const [pasted, setPasted] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const [step, setStep] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [article, setArticle] = useState<SavedArticle | null>(null);
  const [liczby, setLiczby] = useState<string[]>([]);
  const [unsaved, setUnsaved] = useState(false);
  const [saveNote, setSaveNote] = useState("");
  // Co już powstało, gdy pisanie się przerwało: „Dokończ” nie pisze wszystkiego od nowa.
  const [partial, setPartial] = useState<Progress | null>(null);
  const [month, setMonth] = useState(() => monthToPlan(new Date()));
  // Artykuł, który powstaje teraz w planie miesiąca, i prośba o przerwanie po nim.
  const [batch, setBatch] = useState<number | null>(null);
  const [batchError, setBatchError] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [proposing, setProposing] = useState(false);
  const stopRef = useRef(false);
  const [stopping, setStopping] = useState(false);
  const [authors, setAuthors] = useState<{ klucz: AuthorKey; nazwa: string }[] | null>(null);
  const [author, setAuthor] = useState<AuthorKey | "">("");
  const [sending, setSending] = useState("");
  // Zgoda osoby: gotowy artykuł trafia do WordPressa jako szkic od razu po napisaniu. Publikacja zawsze osobno.
  const [autoDraft, setAutoDraft] = useState(true);
  const [sentNote, setSentNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    try {
      const data = await call("/api/artykuly/tematy");
      setTopics(data.tematy);
      setPosts(data.wpisy);
      setListError(null);
    } catch (e) {
      setListError({ text: messageOf(e), missing: Boolean((e as { missing?: boolean }).missing) });
    }
  }
  useEffect(() => {
    // Pierwsze wczytanie listy z serwera.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // Pozostałe osoby dostają odmowę i nie widzą wysyłki.
    call("/api/artykuly/wordpress")
      .then((d) => setAuthors(d.autorzy))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!unsaved && step === null && !sending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [unsaved, step, sending]);

  async function addTopics(found: { tematy: TopicInput[]; zeStatusem: boolean }) {
    setNote("");
    if (!found.tematy.length) return setListError({ text: "Nie widzę tu tematów. Plik powinien mieć kolumnę „Tytuł” albo „Temat”.", missing: false });
    setSaving(true);
    try {
      // Tematy, które są już na stronie, nie wracają na listę do napisania.
      const onSite = found.tematy.filter((t) => t.status === "do zrobienia" && similarPosts(t.tytul, posts ?? [], 1, 0.6).length > 0);
      // O tej marce nie piszemy, więc tematu z nią nie zapisujemy wcale.
      const omitted = found.tematy.filter((t) => mentionsOmittedBrand(Object.values({ ...t, ...t.szczegoly }).join("\n")));
      const tematy = found.tematy.filter((t) => !onSite.includes(t) && !omitted.includes(t));
      if (tematy.length) await send("/api/artykuly/tematy", "POST", { tematy, zeStatusem: found.zeStatusem });
      setNote(`Wczytane tematy: ${tematy.length}.${onSite.length ? ` Pominięte, bo są już na stronie: ${onSite.length}.` : ""}${omitted.length ? ` Pominięte, bo dotyczą marki, o której nie piszemy: ${omitted.length}.` : ""}`);
      setPasted("");
      await load();
    } catch (e) {
      setListError({ text: messageOf(e), missing: Boolean((e as { missing?: boolean }).missing) });
    } finally {
      setSaving(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 5_000_000) return setListError({ text: "Plik jest za duży (najwyżej 5 MB).", missing: false });
    try {
      await addTopics(/\.xlsx$/i.test(file.name) ? topicsFromSheets(await readXlsx(await file.arrayBuffer())) : topicsFromRows(rowsFromText(await file.text())));
    } catch {
      setListError({ text: "Nie udało się odczytać pliku. Zapisz go jako .xlsx albo .csv i spróbuj ponownie.", missing: false });
    }
  }

  async function change(id: number, changes: { status?: TopicStatus; link?: string; miesiac?: string }) {
    try {
      const { temat } = await send("/api/artykuly/tematy", "PATCH", { id, ...changes });
      setTopics((list) => list?.map((t) => (t.id === id ? temat : t)) ?? null);
      setListError(null);
    } catch (e) {
      setListError({ text: messageOf(e), missing: false });
    }
  }

  async function remove(t: Topic) {
    if (!confirm(`Usunąć temat „${t.tytul}”${t.artykul ? " razem z zapisanym szkicem" : ""}? Tego nie da się cofnąć.`)) return;
    try {
      await call(`/api/artykuly/tematy?id=${t.id}`, { method: "DELETE" });
      setTopics((list) => list?.filter((x) => x.id !== t.id) ?? null);
      if (form.id === t.id) setForm({ ...form, id: null });
    } catch (e) {
      setListError({ text: messageOf(e), missing: false });
    }
  }

  function open(t: Topic) {
    if (step !== null || sending) return batch === null ? setView("pisanie") : setBatchError("Poczekaj, aż skończę pisać ten artykuł.");
    if (unsaved && !confirm("Masz niezapisany szkic. Otworzyć inny temat i go stracić?")) return;
    setForm({ id: t.id, ...briefOf(t), produkt: t.artykul?.produkt ?? "" });
    setArticle(t.artykul);
    setAuthor("");
    setLiczby([]);
    setUnsaved(false);
    setError("");
    setSaveNote("");
    setSentNote(null);
    setPartial(null);
    setView("pisanie");
    scrollTo({ top: 0 });
  }

  /** Zapis szkicu przy temacie. Zwraca true, gdy się udało. */
  async function save(draft: SavedArticle, id: number | null, extra: { status?: TopicStatus; link?: string } = {}) {
    if (!id) return false;
    const current = topics?.find((t) => t.id === id);
    try {
      const { temat } = await send("/api/artykuly/tematy", "PATCH", { id, artykul: draft, ...(current?.status === "do zrobienia" ? { status: "w trakcie" } : {}), ...extra });
      setTopics((list) => list?.map((t) => (t.id === id ? temat : t)) ?? null);
      setUnsaved(false);
      setSaveNote("Szkic zapisany przy temacie.");
      return true;
    } catch (e) {
      setSaveNote(`Szkic nie jest zapisany. ${messageOf(e)}`);
      return false;
    }
  }

  /** Autora losuje aplikacja (po równo), a osoba może go zmienić przed wysłaniem. `now`: podpisani przed chwilą. */
  const drawAuthor = (draft: SavedArticle, id: number | null, now: AuthorKey[] = []) =>
    authors?.length
      ? suggestAuthor(
          authors.map((a) => a.klucz),
          [...(topics ?? []).flatMap((t) => (t.id !== id && t.artykul?.wordpress?.id ? [t.artykul.wordpress.autor] : [])), ...now],
          draft.plan.slug,
        )
      : undefined;

  const earlierThan = (id: number | null) => (topics ?? []).filter((t) => t.id !== id && t.artykul).map((t) => t.artykul!);

  async function write(resume: boolean) {
    if (step !== null || sending) return;
    if (!resume && unsaved && !confirm("Napisać od nowa i zastąpić niezapisany szkic?")) return;
    setError("");
    setSaveNote("");
    setSentNote(null);
    const progress: Progress = resume && partial ? partial : { liczby: [] };
    try {
      const r = await writeAll(form, earlierThan(form.id), progress, setStep);
      // Ten sam wpis w WordPressie dostanie nową treść, zamiast powstać drugi raz.
      const draft = { ...r.article, ...(article?.wordpress && !article.wordpress.adres ? { wordpress: article.wordpress } : {}) };
      setPartial(null);
      setArticle(draft);
      setAuthor("");
      setLiczby(r.liczby);
      setUnsaved(true);
      setError(r.uwaga);
      await save(draft, form.id);
      // Szkicu, który już jest w WordPressie, sami nie zastępujemy: mogły tam dojść poprawki.
      const autor = drawAuthor(draft, form.id);
      if (autoDraft && autor && !draft.wordpress?.id) {
        setStep(null);
        await deliver(draft, form.id, autor, false);
      }
    } catch (e) {
      setPartial(progress.plan ? progress : null);
      setError(messageOf(e));
    } finally {
      setStep(null);
    }
  }

  /** Cztery artykuły na miesiąc: wybiera brakujące tematy i pisze po kolei te, które nie mają jeszcze szkicu. */
  async function writeMonth() {
    if (step !== null || sending || !topics) return;
    if (unsaved && !confirm("Masz niezapisany szkic w zakładce „Pisanie artykułu”. Zacząć mimo to?")) return;
    setBatchError("");
    stopRef.current = false;
    setStopping(false);
    const planned = topics.filter((t) => t.miesiac === month && t.status !== "propozycja");
    const earlier = topics.filter((t) => t.artykul).map((t) => t.artykul!);
    const signed: AuthorKey[] = [];
    const unsent: string[] = [];
    setStep(0);
    try {
      for (const t of planned) {
        if (t.artykul || t.status === "gotowe" || stopRef.current) continue;
        setBatch(t.id);
        const r = await writeAll(briefOf(t), earlier, { liczby: [] }, setStep);
        earlier.push(r.article);
        const { temat } = await send("/api/artykuly/tematy", "PATCH", { id: t.id, artykul: r.article, status: "w trakcie" });
        setTopics((list) => list?.map((x) => (x.id === t.id ? temat : x)) ?? null);
        if (r.uwaga) setBatchError(r.uwaga);
        const autor = drawAuthor(r.article, t.id, signed);
        if (!autoDraft || !autor) continue;
        // Nieudana wysyłka nie zatrzymuje pisania: szkic jest przy temacie i można go wysłać później.
        let latest = r.article;
        try {
          const sent = await sendToSite(autor, r.article, false, (a) => (latest = a), setSending);
          latest = sent.article;
          signed.push(autor);
          if (!sent.seo) unsent.push(`„${t.tytul}”: szkic jest w WordPressie, ale bez tytułu i opisu do Google.`);
        } catch (e) {
          unsent.push(`„${t.tytul}”: szkic nie trafił do WordPressa. ${messageOf(e)}`);
        } finally {
          setSending("");
        }
        if (latest !== r.article) {
          const saved = await send("/api/artykuly/tematy", "PATCH", { id: t.id, artykul: latest });
          setTopics((list) => list?.map((x) => (x.id === t.id ? saved.temat : x)) ?? null);
        }
      }
      if (unsent.length) setBatchError(unsent.join(" "));
    } catch (e) {
      setBatchError(`${messageOf(e)} Gotowe szkice są zapisane. Kliknij jeszcze raz, a dokończę pozostałe.`);
    } finally {
      setBatch(null);
      setStep(null);
      setStopping(false);
    }
  }

  /** Dziesięć propozycji na miesiąc. Poprzednie, niezatwierdzone, wracają na listę tematów. */
  async function propose() {
    if (step !== null || sending || proposing) return;
    setBatchError("");
    setPicked([]);
    setProposing(true);
    try {
      await send("/api/artykuly/propozycje", "POST", { miesiac: month });
      await load();
    } catch (e) {
      setBatchError(messageOf(e));
    } finally {
      setProposing(false);
    }
  }

  /** Zatwierdzone tematy zostają na ten miesiąc, a po komplecie reszta propozycji wraca na listę. */
  async function approve() {
    setProposing(true);
    setBatchError("");
    const full = planned.length + picked.length >= PER_MONTH;
    try {
      for (const t of proposals) {
        const yes = picked.includes(t.id);
        if (!yes && !full) continue;
        const { temat } = await send("/api/artykuly/tematy", "PATCH", { id: t.id, status: "do zrobienia", ...(!yes && { miesiac: "" }) });
        setTopics((list) => list?.map((x) => (x.id === t.id ? temat : x)) ?? null);
      }
      setPicked([]);
    } catch (e) {
      setBatchError(messageOf(e));
    } finally {
      setProposing(false);
    }
  }

  function edit(changes: Partial<SavedArticle>) {
    if (!article) return;
    setArticle({ ...article, ...changes });
    setUnsaved(true);
    setSaveNote("");
  }

  async function redoGraphics() {
    if (!article) return;
    setError("");
    setStep(3);
    try {
      const brief = { ...form, fraza: article.fraza };
      const { photos, powod } = await loadPhotos({ ...brief, tresc: photoTopic(article.tekst) }, Math.floor(Math.random() * 3), [...usedPhotos(earlierThan(form.id)), ...usedPhotos([article])]);
      const grafiki = await chooseGraphics(brief, article.tekst, photos, earlierThan(form.id));
      const next = { ...article, grafiki };
      setArticle(next);
      setUnsaved(true);
      await save(next, form.id);
      setError(missingGraphics(grafiki, powod));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setStep(null);
    }
  }

  async function publish(publikuj: boolean) {
    if (!article || step !== null || sending) return;
    if (!chosen) return;
    if (publikuj && !confirm(`Artykuł „${article.plan.h1}” (autor: ${chosen.nazwa}) będzie od razu widoczny dla wszystkich na azzuragroup.com. Dodać go na stronę?`)) return;
    await deliver(article, form.id, chosen.klucz, publikuj);
  }

  /** Wysyłka jednego artykułu: wszystkie grafiki, a potem wpis. */
  async function deliver(draft: SavedArticle, id: number | null, autor: AuthorKey, publikuj: boolean) {
    setSentNote(null);
    setSending("Przygotowuję grafiki");
    let latest = draft;
    const keep = (a: SavedArticle) => {
      latest = a;
      setArticle(a);
    };
    try {
      const r = await sendToSite(autor, draft, publikuj, keep, setSending);
      keep(r.article);
      const seo = r.seo ? "" : " Nie udało się zapisać tytułu i opisu do Google, więc wklej je w WordPressie i tam opublikuj wpis.";
      setSentNote({ ok: r.seo, text: r.opublikowany ? "Artykuł jest na stronie." : `Szkic jest w WordPressie.${seo}` });
      if (id) await save(r.article, id, r.opublikowany ? { status: "gotowe", link: r.article.wordpress!.adres } : {});
      else setUnsaved(false);
    } catch (e) {
      setSentNote({ ok: false, text: messageOf(e) });
      // Zapamiętujemy wysłane grafiki, żeby druga próba nie wgrywała ich jeszcze raz.
      if (latest !== draft) await save(latest, id);
    } finally {
      setSending("");
    }
  }

  const field = (key: keyof Form) => ({
    value: form[key] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      // Zmieniony temat zaczyna pisanie od nowa.
      setPartial(null);
      setForm({ ...form, [key]: e.target.value });
    },
    disabled: step !== null || Boolean(sending),
  });

  const count = (s: TopicStatus) => topics?.filter((t) => t.status === s).length ?? 0;
  const planned = topics?.filter((t) => t.miesiac === month && t.status !== "propozycja") ?? [];
  const proposals = topics?.filter((t) => t.miesiac === month && t.status === "propozycja") ?? [];
  const missing = Math.max(0, PER_MONTH - planned.length);
  const toWrite = planned.filter((t) => !t.artykul && t.status !== "gotowe").length;
  const busy = step !== null || Boolean(sending) || proposing;
  const drawn = article ? drawAuthor(article, form.id) : undefined;
  const chosen = authors?.find((a) => a.klucz === (author || (article?.wordpress?.id && article.wordpress.autor) || drawn)) ?? authors?.find((a) => a.klucz === drawn);
  const autoSwitch = authors?.length ? (
    <label className="art-auto">
      <input type="checkbox" checked={autoDraft} disabled={busy} onChange={(e) => setAutoDraft(e.target.checked)} />
      Po napisaniu dodaj szkic z grafikami do WordPressa
    </label>
  ) : null;
  const problems = article ? publishProblems(article) : [];
  const shown = topics?.filter((t) => filter === "wszystkie" || t.status === filter) ?? [];

  return (
    <div className="page page-wide">
      <AppHeader />
      <main className="art">
        <div className="art-tabs" role="group" aria-label="Widok">
          <button type="button" className="button-secondary" aria-pressed={view === "tematy"} onClick={() => setView("tematy")}>
            Lista tematów
          </button>
          <button type="button" className="button-secondary" aria-pressed={view === "pisanie"} onClick={() => setView("pisanie")}>
            Pisanie artykułu
          </button>
        </div>

        {view === "tematy" ? (
          <>
            {topics && (
              <section className="card art-month" aria-label="Artykuły na miesiąc">
                <div className="art-top">
                  <h2>Artykuły na</h2>
                  <select aria-label="Miesiąc" value={month} disabled={busy} onChange={(e) => (setMonth(e.target.value), setPicked([]))}>
                    {[0, 1, 2].map((n) => nextMonth(monthToPlan(new Date()), n)).map((m) => (
                      <option key={m} value={m}>
                        {monthName(m)}
                      </option>
                    ))}
                  </select>
                </div>
                {planned.length > 0 ? (
                  <ol className="art-month-list">
                    {planned.map((t) => (
                      <li key={t.id}>
                        <strong>{t.tytul}</strong>
                        <span className="note">
                          {t.id === batch ? `${sending || STEPS[step ?? 0]}…` : t.status === "gotowe" ? "Na stronie" : t.artykul ? `${t.artykul.wordpress?.id ? "Szkic w WordPressie" : "Szkic gotowy"}${t.artykul.plan.uklad ? `, układ: ${t.artykul.plan.uklad}` : ""}` : "Czeka na napisanie"}
                        </span>
                        <span className="art-row-buttons">
                          {t.artykul && (
                            <button type="button" className="inline-btn" onClick={() => open(t)}>
                              Otwórz szkic
                            </button>
                          )}
                          {t.artykul?.wordpress?.id && t.status !== "gotowe" ? (
                            <a href={t.artykul.wordpress.edycja} target="_blank" rel="noopener noreferrer">
                              Otwórz w WordPressie
                            </a>
                          ) : null}
                          {!t.artykul && t.status !== "gotowe" && (
                            <button type="button" className="button-secondary inline-btn" disabled={busy} onClick={() => change(t.id, { miesiac: "" })}>
                              Zdejmij z miesiąca
                            </button>
                          )}
                        </span>
                        <TopicPlan t={t} />
                      </li>
                    ))}
                  </ol>
                ) : proposals.length === 0 ? (
                  <p className="note">
                    Przygotuję {PROPOSALS} propozycji: część z Twojej listy, część nowych, z fraz wpisywanych w Google. Sprawdzę, czy nie ma ich już na blogu. Ty zatwierdzasz {PER_MONTH}.
                  </p>
                ) : null}
                {proposals.length > 0 && missing > 0 && (
                  <fieldset className="art-proposals" disabled={busy}>
                    <legend>
                      Propozycje. Wybierz {missing}, zaznaczone: {picked.length}
                    </legend>
                    <ul>
                      {proposals.map((t) => (
                        <li key={t.id}>
                          <label>
                            <input
                              type="checkbox"
                              checked={picked.includes(t.id)}
                              disabled={!picked.includes(t.id) && picked.length >= missing}
                              onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((id) => id !== t.id))}
                            />
                            <strong>{t.tytul}</strong>
                          </label>
                          <span className="note">{[t.fraza && `Fraza: ${t.fraza}`, t.szczegoly?.typ, t.szczegoly?.slowa && `${t.szczegoly.slowa} słów`, `priorytet ${t.priorytet}`].filter(Boolean).join(" · ")}</span>
                          <TopicPlan t={t} />
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                )}
                {batchError && (
                  <p role="alert" className="error">
                    {batchError}
                  </p>
                )}
                <div className="art-top">
                  {batch !== null ? (
                    <>
                      <button type="button" disabled>
                        Piszę…
                      </button>
                      <button
                        type="button"
                        className="button-secondary"
                        disabled={stopping}
                        onClick={() => {
                          stopRef.current = true;
                          setStopping(true);
                        }}
                      >
                        {stopping ? "Skończę na tym artykule" : "Przerwij po tym artykule"}
                      </button>
                    </>
                  ) : (
                    <>
                      {missing > 0 && proposals.length > 0 && (
                        <button type="button" disabled={busy || !picked.length} onClick={approve}>
                          Zatwierdź wybrane
                        </button>
                      )}
                      {missing > 0 && (
                        <button type="button" className={proposals.length ? "button-secondary" : undefined} disabled={busy} onClick={propose}>
                          {proposing ? "Chwila…" : proposals.length ? "Zaproponuj inne" : `Zaproponuj ${PROPOSALS} tematów`}
                        </button>
                      )}
                      {toWrite > 0 && (
                        <button type="button" disabled={busy} onClick={writeMonth}>
                          Napisz zatwierdzone ({toWrite})
                        </button>
                      )}
                      {missing === 0 && toWrite === 0 && <span className="note">Wszystkie {PER_MONTH} artykuły są napisane. Otwórz szkic, sprawdź i wrzuć na stronę.</span>}
                    </>
                  )}
                  {toWrite > 0 && autoSwitch}
                  {toWrite > 0 && <span className="note">Jeden artykuł zajmuje do 4 minut. Nie zamykaj w tym czasie tej karty.</span>}
                </div>
              </section>
            )}
            <details className="card art-add" open={topics?.length === 0 || undefined}>
              <summary>Dodaj tematy</summary>
              <div className="art-add-body">
                <label>
                  Plik z Excela (.xlsx albo .csv)
                  <input type="file" accept=".xlsx,.csv,.txt" disabled={saving} onChange={(e) => (void onFile(e.target.files?.[0]), (e.target.value = ""))} />
                </label>
                <label>
                  Albo wklej listę, każdy temat w osobnej linii
                  <textarea rows={4} value={pasted} disabled={saving} onChange={(e) => setPasted(e.target.value)} placeholder="np. Jaki poliwęglan na zadaszenie tarasu?" />
                </label>
                <button type="button" disabled={saving || !pasted.trim()} onClick={() => addTopics(topicsFromRows(rowsFromText(pasted)))}>
                  {saving ? "Zapisuję…" : "Dodaj do listy"}
                </button>
                <p className="note">Rozpoznaję kolumny: tytuł, główna fraza, frazy poboczne, filar, priorytet, status, link, uwagi i pozostałe pola z planu treści (typ, intencja, długość, CTA itd.). Tematy, które są już na stronie, pomijam. Listę widzisz tylko Ty.</p>
              </div>
            </details>

            {listError && (
              <p role="alert" className={listError.missing ? "warning" : "error"}>
                {listError.text}
              </p>
            )}
            {note && (
              <p role="status" className="note">
                {note}
              </p>
            )}
            {!topics && !listError && <p className="note">Wczytuję tematy…</p>}
            {topics && posts === null && <p className="note">Blog nie odpowiada, więc nie podpowiem, które tematy już na nim są.</p>}

            {topics && (
              <>
                <div className="art-tabs" role="group" aria-label="Pokaż tematy">
                  <button type="button" className="button-secondary inline-btn" aria-pressed={filter === "wszystkie"} onClick={() => setFilter("wszystkie")}>
                    Wszystkie ({topics.length})
                  </button>
                  {TOPIC_STATUSES.map((s) => (
                    <button key={s} type="button" className="button-secondary inline-btn" aria-pressed={filter === s} onClick={() => setFilter(s)}>
                      {STATUS_LABEL[s]} ({count(s)})
                    </button>
                  ))}
                </div>
                {shown.length === 0 && <p className="note">Nie ma tematów z tym statusem.</p>}
                <ul className="art-list">
                  {shown.map((t) => {
                    const similar = t.status !== "gotowe" && !t.link ? similarPosts(`${t.tytul} ${t.fraza}`, posts ?? [], 1)[0] : undefined;
                    return (
                      <li key={t.id} data-status={t.status}>
                        <div className="art-topic">
                          <strong>{t.tytul}</strong>
                          <span className="note">{[t.fraza && `Fraza: ${t.fraza}`, t.grupa, t.szczegoly?.typ, t.szczegoly?.slowa && `${t.szczegoly.slowa} słów`, t.uwagi].filter(Boolean).join(" · ")}</span>
                          {t.link && (
                            <a href={t.link} target="_blank" rel="noopener noreferrer">
                              Zobacz na blogu
                            </a>
                          )}
                          {similar && (
                            <span className="art-similar">
                              Podobny wpis na blogu:{" "}
                              <a href={similar.url} target="_blank" rel="noopener noreferrer">
                                {similar.nazwa}
                              </a>
                              <button type="button" className="button-secondary inline-btn" onClick={() => change(t.id, { status: "gotowe", link: similar.url })}>
                                To ten, oznacz jako gotowe
                              </button>
                            </span>
                          )}
                        </div>
                        <select aria-label={`Status: ${t.tytul}`} value={t.status} onChange={(e) => change(t.id, { status: e.target.value as TopicStatus })}>
                          {TOPIC_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                        <div className="art-row-buttons">
                          <button type="button" className="inline-btn" onClick={() => open(t)}>
                            {t.artykul ? "Otwórz szkic" : "Napisz"}
                          </button>
                          <button type="button" className="button-secondary inline-btn" aria-label={`Usuń temat: ${t.tytul}`} onClick={() => remove(t)}>
                            Usuń
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        ) : (
          <>
            <form
              className="card art-form"
              onSubmit={(e) => {
                e.preventDefault();
                void write(false);
              }}
            >
              <label className="art-wide">
                Temat
                <input required minLength={3} maxLength={200} placeholder="np. Jaki poliwęglan na zadaszenie tarasu?" {...field("tytul")} />
              </label>
              <label>
                Główna fraza, czyli co ludzie wpisują w Google
                <input required minLength={3} maxLength={150} placeholder="np. jaki poliwęglan na zadaszenie tarasu" {...field("fraza")} />
              </label>
              <label>
                Produkt
                <select {...field("produkt")}>
                  <option value="">Dobierz do tematu</option>
                  {produkty.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.nazwa}
                    </option>
                  ))}
                </select>
              </label>
              <label className="art-wide">
                Frazy poboczne (po przecinku, nieobowiązkowe)
                <input maxLength={600} {...field("frazy")} />
              </label>
              <details className="art-wide">
                <summary>Mam już artykuł albo notatki</summary>
                <label>
                  Wklej tekst, a asystent poprawi układ, uzupełni braki i doda pytania
                  <textarea rows={8} maxLength={MAX_SOURCE} {...field("material")} />
                </label>
              </details>
              <div className="art-wide art-top">
                <button type="submit" disabled={busy}>
                  {step !== null ? "Piszę…" : article ? "Napisz od nowa" : "Napisz artykuł"}
                </button>
                {autoSwitch}
                <span className="note">Zajmuje do 4 minut i liczy się jako 4 zapytania do limitu.</span>
              </div>
            </form>

            {step !== null && (
              <ol className="art-steps" role="status">
                {STEPS.map((s, i) => (
                  <li key={s} data-state={i < step ? "done" : i === step ? "now" : "next"}>
                    {s}
                    {i < step ? " ✓" : i === step ? "…" : ""}
                  </li>
                ))}
              </ol>
            )}
            {error && (
              <div role="alert" className="error art-top">
                <span>{error}</span>
                {partial && (
                  <button type="button" className="button-secondary inline-btn" onClick={() => write(true)}>
                    Dokończ od tego miejsca
                  </button>
                )}
              </div>
            )}
            {article && (step === null || step === 3) && batch === null && (
              <>
                <p className="note art-top" role="status">
                  {saveNote || (form.id ? "" : "Ten szkic nie jest zapisany. Skopiuj go albo dodaj temat do listy i pisz z listy.")}
                  {form.id && unsaved && (
                    <button type="button" className="inline-btn" onClick={() => save(article, form.id)}>
                      Zapisz zmiany
                    </button>
                  )}
                </p>
                {authors && (
                  <section className="card art-send" aria-label="Wysyłka na stronę">
                    {article.wordpress?.adres ? (
                      <p>
                        Ten artykuł jest już na stronie:{" "}
                        <a href={article.wordpress.adres} target="_blank" rel="noopener noreferrer">
                          zobacz wpis
                        </a>
                        . Dalsze poprawki zrób w WordPressie.
                      </p>
                    ) : !authors.length ? (
                      <p>WordPress nie jest jeszcze połączony. Po podłączeniu pojawi się tu przycisk „Wrzuć na stronę”.</p>
                    ) : (
                      <>
                        <label className="art-author">
                          Autor na blogu (wylosowany, możesz zmienić)
                          <select value={chosen?.klucz ?? ""} disabled={busy} onChange={(e) => setAuthor(e.target.value as AuthorKey)}>
                            {authors.map((a) => (
                              <option key={a.klucz} value={a.klucz}>
                                {a.nazwa}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="art-top">
                          <button type="button" disabled={busy || !chosen || problems.length > 0} onClick={() => publish(true)}>
                            {sending ? `${sending}…` : "Wrzuć na stronę"}
                          </button>
                          <button type="button" className="button-secondary" disabled={busy || !chosen} onClick={() => publish(false)}>
                            {article.wordpress?.id ? "Popraw szkic w WordPressie" : "Wyślij jako szkic"}
                          </button>
                        </div>
                        {problems.length > 0 && <p className="note">Zanim wrzucisz: {problems.join(" ")}</p>}
                      </>
                    )}
                    {sentNote && (
                      <p role="status" className={sentNote.ok ? "note" : "error"}>
                        {sentNote.text}{" "}
                        {article.wordpress?.edycja && !article.wordpress.adres && (
                          <a href={article.wordpress.edycja} target="_blank" rel="noopener noreferrer">
                            Otwórz w WordPressie
                          </a>
                        )}
                      </p>
                    )}
                    {article.wordpress?.id ? <SidePanel produkty={linkedProducts(`${article.plan.wstep}\n${article.tekst}`, produkty)} /> : null}
                  </section>
                )}
                <ArticleMedia article={article} tytul={form.tytul || article.plan.h1} disabled={busy} onChange={(grafiki) => edit({ grafiki })} onRedo={redoGraphics} />
                <Result article={article} liczby={liczby} onEdit={(tekst) => edit({ tekst })} />
              </>
            )}

            <details className="card art-add">
              <summary>Prompt, według którego pisze asystent</summary>
              <div className="art-add-body">
                <p className="note">Powstał z trzech grudniowych wpisów: szklarnia z poliwęglanu, płyty HPL i elewacja z drewna opalanego. Układ wybiera za każdym razem inny. Możesz go wkleić też w innym narzędziu.</p>
                <CopyButton text={PROMPT_TO_COPY} label="Kopiuj prompt" />
                <pre className="art-prompt">{PROMPT_TO_COPY}</pre>
              </div>
            </details>
          </>
        )}
      </main>
    </div>
  );
}

/** Czego aplikacja nie może wpisać sama: produkty i karty techniczne z panelu obok wpisu. */
function SidePanel({ produkty }: { produkty: Product[] }) {
  if (!produkty.length) return null;
  return (
    <div className="note">
      W WordPressie wybierz jeszcze we wpisie:
      <ul>
        <li>Produkty: {produkty.map((p) => p.nazwa).join(", ")}</li>
        <li>Dokumentacja: karty techniczne tych produktów</li>
      </ul>
    </div>
  );
}
