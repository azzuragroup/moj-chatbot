"use client";

import { useEffect, useRef, useState } from "react";
import DictateButton from "./DictateButton";
import PostExport from "./PostExport";
import ReelEditor from "./ReelEditor";
import {
  blankPost,
  CHANNEL_LABEL,
  CHANNELS,
  fileKey,
  FORMAT_LABEL,
  formatOf,
  FORMATS,
  findPlanFile,
  freeName,
  groupByDay,
  monthKey,
  newMaterials,
  isImage,
  isVideo,
  looksLikeMedia,
  MEDIA_TYPES,
  MAX_PLAN_BYTES,
  parseContentPlan,
  postProblems,
  postStatus,
  PROFILES,
  reelFiles,
  reelLength,
  safeMediaName,
  sortPosts,
  suggestFormat,
  visibleScenes,
  type Channel,
  type ContentPlan as Plan,
  type ContentPost,
  type Format,
  type NewPost,
  type PostChange,
  type PostStatus,
} from "@/lib/contentPlanCore";

const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const STATUS_LABEL: Record<PostStatus, string> = {
  zatwierdzony: "Zatwierdzony",
  sprawdz: "Do sprawdzenia",
  popraw: "Do poprawy",
};
const SAVE_ONLINE = { "": "wersja online", zapis: "zapisuję…", zapisane: "zapisano online", blad: "nie zapisano" };
const SAVE_LABEL = { "": "z folderu na tym komputerze", zapis: "zapisuję…", zapisane: "zapisano w folderze", blad: "nie zapisano" };
const STEPS = ["Plan miesiąca", "Sprawdź i zatwierdź", "Gotowe do publikacji"];

type Older = { month: string; name: string };

type FolderReply =
  | { ok: true; online: boolean; month: string; months: string[]; plan: Plan; media: string[]; library: string[]; older: Older[]; fresh: { total: number; names: string[] } }
  | { ok: false; off?: boolean; message: string };

const mediaUrl = (month: string, name: string) =>
  `/api/planer/folder/plik?miesiac=${encodeURIComponent(month)}&nazwa=${encodeURIComponent(name)}`;

/** Miniatura w liście: zdjęcie, klatka filmu albo puste pole z pierwszą literą kanału. */
function PlanThumb({ post, media }: { post: ContentPost; media: Record<string, string> }) {
  const ready = formatOf(post) === "rolka" ? post.rolka?.film : post.rolka?.grafiki?.[0];
  const name = ready ?? post.rolka?.sceny[0]?.plik ?? post.pliki?.[0];
  const url = name && media[fileKey(name)];
  if (!url) return <span className="plan-thumb" aria-hidden="true">brak zdjęcia</span>;
  return /\.(mp4|mov|webm)$/i.test(name) ? (
    <video className="plan-thumb" src={`${url}#t=0.8`} muted playsInline preload="metadata" aria-hidden="true" />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="plan-thumb" src={url} alt="" loading="lazy" />
  );
}

/** Co jest w poście: liczba ujęć, długość i pliki, których nie ma w folderze. */
function postSummary(p: ContentPost, media: Record<string, string>) {
  const format = formatOf(p);
  const scenes = visibleScenes(format, p.rolka?.sceny ?? []);
  const names = p.rolka ? reelFiles({ ...p.rolka, sceny: scenes, film: format === "rolka" ? p.rolka.film : undefined }) : (p.pliki ?? []);
  const shots = scenes.length || names.length;
  const lost = names.filter((n) => !media[fileKey(n)]);
  return [
    format === "post" ? "Jedna grafika" : shots ? `${format === "karuzela" ? "Plansze" : "Ujęcia"}: ${shots}` : "",
    format === "rolka" && scenes.length ? `${Math.round(reelLength(scenes))} s` : "",
    format === "rolka" && p.rolka?.film ? "film gotowy" : "",
    format !== "rolka" && p.rolka?.grafiki?.length ? "grafiki gotowe" : "",
    lost.length ? `brakuje plików: ${lost.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Nowy post: temat, format, profil i dzień. Format podpowiada harmonogram, żeby nie szły dwa takie same pod rząd. Po dodaniu otwiera się edytor ze zdjęciami i napisami. */
function NewPostForm({ month, posts, onCreate, onClose }: { month: string; posts: ContentPost[]; onCreate: (post: NewPost) => Promise<string>; onClose: () => void }) {
  const last = `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`;
  const today = new Date().toLocaleDateString("sv-SE");
  const [tytul, setTytul] = useState("");
  const [profil, setProfil] = useState(0);
  const [data, setData] = useState(today.startsWith(month) ? today : `${month}-01`);
  const [godzina, setGodzina] = useState("18:00");
  const [picked, setPicked] = useState<Format | null>(null);
  const format = picked ?? suggestFormat(posts, { ...PROFILES[profil], data: data || `${month}-01`, godzina: godzina || "18:00" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="reel-box new-reel"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!tytul.trim()) return setError("Napisz albo powiedz, o czym ma być post.");
        setBusy(true);
        setError("");
        const { kanal, konto } = PROFILES[profil];
        const problem = await onCreate({ id: `nowa-${Date.now().toString(36)}`, data, godzina, kanal, konto, format, tytul: tytul.trim() });
        // Udane dodanie zamyka formularz.
        if (problem) {
          setError(problem);
          setBusy(false);
        }
      }}
    >
      <div className="reel-heading">
        <label htmlFor="nowa-temat">O czym ma być post?</label>
        <DictateButton label="o czym ma być post" value={tytul} disabled={busy} onText={(t) => setTytul(t.slice(0, 200))} />
      </div>
      <input id="nowa-temat" type="text" value={tytul} maxLength={200} placeholder="Np. Dragonwood na elewacji domu w górach" disabled={busy} autoFocus onChange={(e) => setTytul(e.target.value)} />
      <div className="new-reel-row">
        <label>
          Profil
          <select value={profil} disabled={busy} onChange={(e) => setProfil(Number(e.target.value))}>
            {PROFILES.map((x, i) => (
              <option key={x.nazwa} value={i}>
                {x.nazwa}
              </option>
            ))}
          </select>
        </label>
        <label>
          Format
          <select value={format} disabled={busy} onChange={(e) => setPicked(e.target.value as Format)}>
            {FORMATS.map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dzień
          <input type="date" required value={data} min={`${month}-01`} max={last} disabled={busy} onChange={(e) => setData(e.target.value)} />
        </label>
        <label>
          Godzina
          <input type="time" required value={godzina} disabled={busy} onChange={(e) => setGodzina(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="content-post-hint">
          {error}
        </p>
      )}
      <div className="reel-buttons">
        <button type="submit" disabled={busy}>
          {busy ? "Dodaję…" : "Utwórz i dodaj zdjęcia"}
        </button>
        <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>
          Anuluj
        </button>
      </div>
    </form>
  );
}

/** Cały post: podgląd pliku, tekst do poprawy i zatwierdzenie. */
function PostCard({
  post: p,
  media,
  onChange,
  onOpen,
}: {
  post: ContentPost;
  media: Record<string, string>;
  onChange: (change: Partial<ContentPost>) => void;
  onOpen: () => void;
}) {
  const problems = postProblems(p);
  return (
    <article className="content-post" data-approved={p.zatwierdzony}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.obraz && <img src={p.obraz} alt="" loading="lazy" />}
      <PostMedia names={previewFiles(p)} media={media} />
      <div className="content-post-body">
        <p className="content-post-meta">
          <span className={`content-channel content-channel-${p.kanal}`}>{CHANNEL_LABEL[p.kanal]}</span>
          <span>
            {p.konto}, {p.godzina}
          </span>
        </p>
        <h4>{p.tytul}</h4>
        <textarea
          aria-label={`Tekst: ${p.tytul}`}
          value={p.tekst}
          rows={7}
          // Zmieniony tekst trzeba zatwierdzić od nowa.
          onChange={(e) => onChange({ tekst: e.target.value, zatwierdzony: false })}
        />
        {p.uwaga && <p className="content-post-hint">Sprawdź: {p.uwaga}</p>}
        {problems.map((x) => (
          <p key={x} className="content-post-hint">
            {x}
          </p>
        ))}
        <button type="button" className="button-secondary" onClick={onOpen}>
          Zobacz i zmień
        </button>
        <button
          type="button"
          className={p.zatwierdzony ? "button-secondary" : undefined}
          disabled={!p.zatwierdzony && problems.length > 0}
          onClick={() => onChange({ zatwierdzony: !p.zatwierdzony })}
        >
          {p.zatwierdzony ? "Cofnij zatwierdzenie" : "Zatwierdź"}
        </button>
        <PostExport post={p} media={media} />
      </div>
    </article>
  );
}

/** Pliki do podglądu: gotowy film albo grafiki, a gdy ich nie ma, zdjęcia ze scen. */
function previewFiles(p: ContentPost) {
  const format = formatOf(p);
  if (!p.rolka) return p.pliki ?? [];
  const ready = format === "rolka" ? (p.rolka.film ? [p.rolka.film] : []) : (p.rolka.grafiki ?? []);
  return ready.length ? ready : visibleScenes(format, p.rolka.sceny).map((s) => s.plik);
}

/** Pierwszy plik posta: film z przyciskiem odtwarzania albo zdjęcie. */
function PostMedia({ names, media }: { names: string[]; media: Record<string, string> }) {
  if (!names.length) return null;
  const url = media[fileKey(names[0])];
  if (!url) return <p className="content-post-missing">Nie ma pliku „{names[0]}” w tym folderze.</p>;
  return (
    <>
      {/\.(mp4|mov|webm)$/i.test(names[0]) ? (
        <video src={url} controls playsInline preload="metadata" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" />
      )}
      {names.length > 1 && <p className="content-post-more">Razem plików w poście: {names.length}</p>}
    </>
  );
}

/**
 * Plan treści z folderu na komputerze: podgląd, poprawki i zatwierdzanie.
 * Na komputerze z folderem Azzura-Studio (localhost) posty widać od razu, a zatwierdzenia zapisują się w folderze.
 * Gdzie indziej: wybór folderu w przeglądarce i „Pobierz zatwierdzony plan”. Niczego stąd nie publikujemy.
 */
export default function ContentPlan() {
  const folderRef = useRef<HTMLInputElement>(null);
  // Adresy podglądu zdjęć i filmów z wybranego folderu (tylko w tej przeglądarce).
  const [media, setMedia] = useState<Record<string, string>>({});
  // Zdjęcia i filmy, które można wstawić do rolki.
  const [library, setLibrary] = useState<string[]>([]);
  // Niewykorzystane pliki z wcześniejszych miesięcy (tylko plan z folderu na tym komputerze).
  const [older, setOlder] = useState<Older[]>([]);
  const blobs = useRef<string[]>([]);
  const dropBlobs = () => blobs.current.splice(0).forEach((url) => URL.revokeObjectURL(url));
  useEffect(() => dropBlobs, []);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [channel, setChannel] = useState<Channel | "all">("all");
  // Nowe zdjęcia i filmy z „Materiały”: podgląd najwyżej 12, liczba dla wszystkich.
  const [fresh, setFresh] = useState<{ total: number; items: { name: string; url: string }[] }>({ total: 0, items: [] });
  useEffect(() => () => fresh.items.forEach((x) => x.url.startsWith("blob:") && URL.revokeObjectURL(x.url)), [fresh]);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState<"lista" | "dni">("lista");
  const [kind, setKind] = useState<Format | "all">("all");
  const [status, setStatus] = useState<PostStatus | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  // Plan prosto z folderu na tym komputerze: nazwa miesiąca i lista miesięcy z planem.
  const [auto, setAuto] = useState<{ month: string; months: string[]; online: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"" | "zapis" | "zapisane" | "blad">("");
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState("");
  const [syncNote, setSyncNote] = useState("");
  const pending = useRef(new Map<string, PostChange>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function loadAuto(month?: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/planer/folder${month ? `?miesiac=${encodeURIComponent(month)}` : ""}`);
      if (res.status === 401) return setError("Sesja wygasła. Zaloguj się ponownie.");
      const reply = (await res.json()) as FolderReply;
      if (!reply.ok) {
        if (!reply.off) setError(reply.message);
        return;
      }
      setError("");
      setSaveState("");
      setAuto({ month: reply.month, months: reply.months, online: reply.online });
      setLibrary(reply.library);
      setOlder(reply.older);
      setMedia(Object.fromEntries([...reply.media, ...reply.library].map((n) => [fileKey(n), mediaUrl(reply.month, n)])));
      setFresh({ total: reply.fresh.total, items: reply.fresh.names.map((name) => ({ name, url: mediaUrl(reply.month, name) })) });
      setPlan(reply.plan);
      setOpenId(null);
      setKind("all");
      setStatus("all");
      setChannel("all");
    } catch {
      setError("Nie udało się wczytać planu. Odśwież stronę.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAuto();
    return () => clearTimeout(timer.current);
  }, []);

  // Niezapisane zmiany: przeglądarka pyta przed zamknięciem karty.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function flush(month: string) {
    clearTimeout(timer.current);
    const zmiany = [...pending.current.values()];
    if (!zmiany.length) return true;
    pending.current.clear();
    setSaveState("zapis");
    try {
      const res = await fetch("/api/planer/folder", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ miesiac: month, zmiany }),
      });
      const reply = res.status === 401 ? { ok: false, message: "Sesja wygasła. Zaloguj się ponownie." } : await res.json();
      if (!reply.ok) throw new Error(reply.message);
      setError("");
      if (!pending.current.size) {
        setSaveState("zapisane");
        setDirty(false);
      }
      return true;
    } catch (e) {
      // Zmiany czekają na kolejną próbę; nowsze mają pierwszeństwo.
      for (const z of zmiany) if (!pending.current.has(z.id)) pending.current.set(z.id, z);
      setSaveState("blad");
      setError(`Nie zapisano zmian. ${e instanceof Error && e.message ? e.message : "Spróbuj ponownie."}`);
      return false;
    }
  }

  /** Folder na komputerze i wersja online: pliki w obie strony, plan post po poście. */
  async function sync() {
    if (!auto || !(await flush(auto.month))) return;
    setError("");
    setSyncing("Sprawdzam, co się zmieniło…");
    try {
      for (;;) {
        const res = await fetch("/api/planer/synchronizacja", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        if (res.status === 401) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
        const r = (await res.json()) as { ok: false; message: string } | { ok: true; done: false; month: string; left: number } | { ok: true; done: true; conflicts: string[]; tooBig: string[] };
        if (!r.ok) throw new Error(r.message);
        if (!r.done) {
          setSyncing(`${r.month.slice(3)}: zostało plików ${r.left}`);
          continue;
        }
        await loadAuto(auto.month);
        setSyncNote(
          [
            "Folder i wersja online są takie same.",
            r.conflicts.length && `Te posty zmieniły się w obu miejscach, została wersja z komputera: ${r.conflicts.join(", ")}.`,
            r.tooBig.length && `Za duże na wersję online (ponad 50 MB): ${r.tooBig.join(", ")}.`,
          ]
            .filter(Boolean)
            .join(" "),
        );
        return;
      }
    } catch (e) {
      setError(`Synchronizacja przerwana. ${e instanceof Error ? e.message : ""} Kliknij jeszcze raz, a ruszy od miejsca, w którym stanęła.`);
    } finally {
      setSyncing("");
    }
  }

  async function changeMonth(month: string) {
    if (auto && !(await flush(auto.month))) return;
    await loadAuto(month);
  }

  async function loadFolder(files: File[]) {
    if (!files.length) return;
    const file = findPlanFile(files);
    if (!file) {
      setError("W tym folderze nie ma jeszcze planu. Wybierz folder miesiąca, np. „01 Styczeń 2027”.");
      return;
    }
    if (dirty && !confirm("Masz niepobrane zmiany w planie. Otworzyć inny folder i je stracić?")) return;
    setError("");
    if (file.size > MAX_PLAN_BYTES) {
      setError("Plik jest za duży. Wybierz plik .json z folderu „plany”.");
      return;
    }
    const result = parseContentPlan(await file.text());
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const usable = files.filter((f) => (isImage(f.name) || isVideo(f.name)) && /^(image|video)\//.test(f.type));
    dropBlobs();
    setMedia(Object.fromEntries(usable.map((f) => [fileKey(f.name), blobUrl(f)])));
    setLibrary(usable.map((f) => f.name));
    const extra = newMaterials(files, result.plan.posty);
    setFresh({ total: extra.length, items: extra.slice(0, 12).map((f) => ({ name: f.name, url: URL.createObjectURL(f) })) });
    setAuto(null);
    setOlder([]);
    pending.current.clear();
    setPlan(result.plan);
    setChannel("all");
    setKind("all");
    setStatus("all");
    setOpenId(null);
    setSaved(false);
    setDirty(false);
  }

  function blobUrl(file: Blob) {
    const url = URL.createObjectURL(file);
    blobs.current.push(url);
    return url;
  }

  /** Plik do folderu miesiąca (na tym komputerze) albo tylko do podglądu w tej karcie. */
  async function addFile(file: Blob, name: string, kind: "material" | "rolka" | "grafika"): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
    const safe = safeMediaName(name);
    if (!safe) return { ok: false, message: "wybierz zdjęcie JPG, PNG, WebP albo film MP4, MOV, WebM." };
    if (file.size > 200 * 1024 * 1024) return { ok: false, message: "plik jest za duży, najwyżej 200 MB." };
    let saved = safe;
    let url: string;
    if (auto?.online) {
      try {
        const res = await fetch("/api/planer/folder/plik/adres", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ miesiac: auto.month, rodzaj: kind, nazwa: safe, rozmiar: file.size }),
        });
        if (res.status === 401) return { ok: false, message: "Sesja wygasła. Zaloguj się ponownie." };
        const ticket = (await res.json()) as { ok: true; name: string; url: string } | { ok: false; message: string };
        if (!ticket.ok) return ticket;
        if (!looksLikeMedia(safe, new Uint8Array(await file.slice(0, 16).arrayBuffer()))) return { ok: false, message: "Zawartość pliku nie zgadza się z jego nazwą. Zapisz go jeszcze raz jako JPG albo MP4." };
        const put = await fetch(ticket.url, { method: "PUT", headers: { "Content-Type": MEDIA_TYPES[safe.slice(safe.lastIndexOf(".")).toLowerCase()] }, body: file });
        if (!put.ok) return { ok: false, message: "Nie udało się wgrać pliku. Spróbuj ponownie." };
        saved = ticket.name;
        url = mediaUrl(auto.month, saved);
      } catch {
        return { ok: false, message: "Nie udało się wgrać pliku. Sprawdź internet i spróbuj ponownie." };
      }
    } else if (auto) {
      try {
        const res = await fetch(`${mediaUrl(auto.month, safe)}&rodzaj=${kind}`, {
          method: "POST",
          headers: { "Content-Type": file.type || (isVideo(safe) ? "video/mp4" : "image/jpeg") },
          body: file,
        });
        if (res.status === 401) return { ok: false, message: "Sesja wygasła. Zaloguj się ponownie." };
        const reply = (await res.json()) as { ok: true; name: string } | { ok: false; message: string };
        if (!reply.ok) return reply;
        saved = reply.name;
        url = mediaUrl(auto.month, saved);
      } catch {
        return { ok: false, message: "Nie udało się zapisać pliku. Spróbuj ponownie." };
      }
    } else {
      saved = freeName(safe, Object.keys(media));
      url = blobUrl(file);
      if (kind !== "material") {
        const a = document.createElement("a");
        a.href = url;
        a.download = saved;
        a.click();
        return { ok: true, name: saved };
      }
    }
    setMedia((m) => ({ ...m, [fileKey(saved)]: url }));
    setLibrary((l) => [saved, ...l]);
    return { ok: true, name: saved };
  }

  /** Plik z wcześniejszego miesiąca: kopia trafia do „Materiały” bieżącego, oryginał zostaje na miejscu. */
  async function borrow({ month, name }: Older): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
    try {
      const res = await fetch(mediaUrl(month, name));
      if (!res.ok) return { ok: false, message: "Nie udało się otworzyć pliku z wcześniejszego miesiąca." };
      const reply = await addFile(await res.blob(), name, "material");
      if (reply.ok) setOlder((o) => o.filter((x) => fileKey(x.name) !== fileKey(name)));
      return reply;
    } catch {
      return { ok: false, message: "Nie udało się skopiować pliku. Spróbuj ponownie." };
    }
  }

  function update(id: string, change: Partial<ContentPost>) {
    setPlan((p) => p && { ...p, posty: p.posty.map((x) => (x.id === id ? { ...x, ...change } : x)) });
    setDirty(true);
    setSaved(false);
    const post = plan?.posty.find((x) => x.id === id);
    if (!auto || !post) return;
    // Do pliku trafiają tylko zmienione pola.
    const { format, tytul, tekst, rolka } = change;
    pending.current.set(id, {
      ...pending.current.get(id),
      id,
      zatwierdzony: change.zatwierdzony ?? pending.current.get(id)?.zatwierdzony ?? post.zatwierdzony,
      ...(format !== undefined && { format }),
      ...(tytul !== undefined && { tytul }),
      ...(tekst !== undefined && { tekst }),
      ...(rolka !== undefined && { rolka }),
    });
    setSaveState("zapis");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(auto.month), Object.keys(change).some((k) => k !== "zatwierdzony") ? 900 : 0);
  }

  /** Dodanie albo usunięcie posta w pliku planu. Zwraca opis problemu albo pusty tekst. */
  async function editPlan(method: "POST" | "DELETE", body: object): Promise<string> {
    if (!auto) return "";
    if (!(await flush(auto.month))) return "Najpierw trzeba zapisać poprzednie zmiany. Kliknij „Zapisz ponownie”.";
    try {
      const res = await fetch("/api/planer/folder", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ miesiac: auto.month, ...body }),
      });
      if (res.status === 401) return "Sesja wygasła. Zaloguj się ponownie.";
      const reply = (await res.json()) as { ok: boolean; message?: string };
      return reply.ok ? "" : (reply.message ?? "Nie udało się zapisać.");
    } catch {
      return "Nie udało się zapisać. Spróbuj ponownie.";
    }
  }

  async function createReel(post: NewPost) {
    const problem = await editPlan("POST", { post });
    if (problem) return problem;
    setPlan((p) => p && { ...p, posty: sortPosts([...p.posty, blankPost(post)]) });
    if (!auto) setDirty(true);
    setSaved(false);
    // Nowy post ma być widoczny od razu, więc wyłączamy filtry i otwieramy edytor.
    setStatus("all");
    setChannel("all");
    setKind("all");
    setView("lista");
    setOpenId(post.id);
    setCreating(false);
    setTimeout(() => document.getElementById(`post-${post.id}`)?.scrollIntoView({ block: "start" }), 50);
    return "";
  }

  async function removeReel(post: ContentPost) {
    if (!confirm(`Usunąć z planu post „${post.tytul}”? Zdjęcia i filmy zostaną.`)) return;
    const problem = await editPlan("DELETE", { id: post.id });
    if (problem) return setError(problem);
    setPlan((p) => p && { ...p, posty: p.posty.filter((x) => x.id !== post.id) });
    if (!auto) setDirty(true);
    setOpenId(null);
  }

  function download() {
    if (!plan) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${plan.nazwa.toLowerCase().replace(/[^\p{L}\d]+/gu, "-")}-zatwierdzony.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDirty(false);
    setSaved(true);
  }

  const approved = plan?.posty.filter((p) => p.zatwierdzony).length ?? 0;
  const visible = plan?.posty.filter((p) => (channel === "all" || p.kanal === channel) && (kind === "all" || formatOf(p) === kind) && (status === "all" || postStatus(p) === status)) ?? [];
  const count = (x: PostStatus) => plan?.posty.filter((p) => postStatus(p) === x).length ?? 0;
  const allApproved = Boolean(plan && approved === plan.posty.length);
  const step = !plan ? 0 : allApproved || saved ? 2 : 1;
  const used = CHANNELS.filter((c) => plan?.posty.some((p) => p.kanal === c));

  return (
    <section className="content-plan" aria-labelledby="plan-z-folderu">
      <div className="content-plan-top">
        <div>
          <h2 id="plan-z-folderu">{plan ? plan.nazwa : "Plan miesiąca"}</h2>
          <p className="note">
            {plan
              ? `Zatwierdzone: ${approved} z ${plan.posty.length}${auto ? ` · ${(auto.online ? SAVE_ONLINE : SAVE_LABEL)[saveState]}` : ""}`
              : loading
                ? "Wczytuję plan…"
                : "Wybierz folder miesiąca z Dokumenty / Azzura-Studio. Zdjęcia i teksty zostają na Twoim komputerze."}
          </p>
        </div>
        <div className="content-plan-actions">
          {auto && saveState === "blad" && (
            <button type="button" onClick={() => flush(auto.month)}>
              Zapisz ponownie
            </button>
          )}
          {auto && auto.months.length > 1 && (
            <select aria-label="Miesiąc" value={auto.month} disabled={loading} onChange={(e) => changeMonth(e.target.value)}>
              {auto.months.map((m) => (
                <option key={m} value={m}>
                  {m.slice(3)}
                </option>
              ))}
            </select>
          )}
          {plan && (
            <button type="button" aria-expanded={creating} onClick={() => setCreating(!creating)}>
              Nowy post
            </button>
          )}
          {!auto && !loading && <button type="button" className={plan ? "button-secondary" : undefined} onClick={() => folderRef.current?.click()}>
            {plan ? "Inny miesiąc" : "Wybierz folder miesiąca"}
          </button>}
          {auto && !auto.online && (
            <button type="button" className="button-secondary" disabled={Boolean(syncing)} onClick={sync}>
              {syncing ? "Synchronizuję…" : "Synchronizuj z wersją online"}
            </button>
          )}
          {plan && !auto && (
            <button type="button" onClick={download}>
              Pobierz zatwierdzony plan
            </button>
          )}
          <input
            ref={(el) => {
              folderRef.current = el;
              // React nie zna tego atrybutu jako właściwości: wybór całego folderu.
              el?.setAttribute("webkitdirectory", "");
            }}
            type="file"
            aria-label="Folder miesiąca"
            hidden
            onChange={(e) => {
              loadFolder([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      <p role="status" className="note">
        {syncing || syncNote}
      </p>

      {plan && creating && <NewPostForm posts={plan.posty} month={auto ? monthKey(auto.month) : plan.posty[0].data.slice(0, 7)} onCreate={createReel} onClose={() => setCreating(false)} />}

      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}

      <ol className="plan-steps">
        {STEPS.map((label, i) => (
          <li key={label} data-state={i < step || (allApproved && i === step) ? "done" : i === step ? "now" : "next"} aria-current={i === step ? "step" : undefined}>
            <span aria-hidden="true">{i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      {plan && (
        <>
          <div className="plan-tiles" role="group" aria-label="Status postów">
            {(
              [
                ["all", "Wszystkie posty", plan.posty.length],
                ["sprawdz", "Do sprawdzenia", count("sprawdz")],
                ["popraw", "Do poprawy", count("popraw")],
                ["zatwierdzony", "Zatwierdzone", count("zatwierdzony")],
              ] as const
            ).map(([key, label, n]) => (
              <button key={key} type="button" className="plan-tile" aria-pressed={status === key} onClick={() => setStatus(key)}>
                <span>{label}</span>
                <strong>{n}</strong>
              </button>
            ))}
          </div>

          {fresh.total > 0 && (
            <section className="plan-fresh" aria-labelledby="nowe-materialy">
              <h3 id="nowe-materialy">Nowe materiały: {fresh.total}</h3>
              <p className="note">Tych zdjęć i filmów nie ma jeszcze w żadnym poście. Możesz poprosić Claude o posty na ich podstawie.</p>
              <ul>
                {fresh.items.map((x) => (
                  <li key={x.url} title={x.name}>
                    {/\.(mp4|mov|webm)$/i.test(x.name) ? (
                      <video src={`${x.url}#t=0.8`} muted playsInline preload="metadata" aria-label={x.name} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={x.url} alt={x.name} loading="lazy" />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {older.length > 0 && (
            <p className="note">
              Z wcześniejszych miesięcy zostało niewykorzystanych plików: {older.length}. Znajdziesz je w poście pod „Z wcześniejszych miesięcy”.
            </p>
          )}

          <div className="content-plan-filter" role="group" aria-label="Widok">
            {(["lista", "dni"] as const).map((v) => (
              <button key={v} type="button" className="button-secondary inline-btn" aria-pressed={view === v} onClick={() => setView(v)}>
                {v === "lista" ? "Lista" : "Dzień po dniu"}
              </button>
            ))}
          </div>

          <div className="content-plan-filter" role="group" aria-label="Kanał">
            {(["all", ...used] as const).map((c) => (
              <button key={c} type="button" className="button-secondary inline-btn" aria-pressed={channel === c} onClick={() => setChannel(c)}>
                {c === "all" ? "Wszystkie kanały" : CHANNEL_LABEL[c]}
              </button>
            ))}
          </div>

          <div className="content-plan-filter" role="group" aria-label="Format">
            {(["all", ...FORMATS] as const).map((f) => (
              <button key={f} type="button" className="button-secondary inline-btn" aria-pressed={kind === f} onClick={() => setKind(f)}>
                {f === "all" ? "Wszystkie formaty" : `${FORMAT_LABEL[f]} (${plan.posty.filter((p) => formatOf(p) === f).length})`}
              </button>
            ))}
          </div>

          {visible.length === 0 && <p className="note">W tym widoku nie ma postów.</p>}

          {view === "lista" && visible.length > 0 && (
            <ul className="plan-list">
              {visible.map((p) => {
                const open = openId === p.id;
                return (
                  <li key={p.id} id={`post-${p.id}`} className="plan-row" data-open={open}>
                    <div className="plan-row-main">
                      <span className="plan-row-date">
                        <strong>{shortDate(p.data)}</strong>
                        {p.godzina}
                      </span>
                      <PlanThumb post={p} media={media} />
                      <span className="plan-row-title">
                        <strong>{p.tytul}</strong>
                        <span className="content-post-meta">
                          <span className={`content-channel content-channel-${p.kanal}`}>{CHANNEL_LABEL[p.kanal]}</span>
                          <span className="content-format">{FORMAT_LABEL[formatOf(p)]}</span>
                          {p.konto}
                        </span>
                        <span className="plan-row-info">{postSummary(p, media)}</span>
                        {!open && p.tekst && <span className="plan-row-text">{p.tekst}</span>}
                        {!open && p.uwaga && <span className="plan-row-info">Sprawdź: {p.uwaga}</span>}
                        {!open && postProblems(p).map((x) => <span key={x} className="plan-row-info">{x}</span>)}
                      </span>
                      <span className={`plan-status plan-status-${postStatus(p)}`}>{STATUS_LABEL[postStatus(p)]}</span>
                      <span className="plan-row-actions">
                        <button
                          type="button"
                          className="button-secondary inline-btn"
                          aria-expanded={open}
                          aria-label={`${open ? "Zwiń" : "Zobacz i zmień"}: ${p.tytul}`}
                          onClick={() => setOpenId(open ? null : p.id)}
                        >
                          {open ? "Zwiń" : "Zobacz i zmień"}
                        </button>
                        <button
                          type="button"
                          className={`inline-btn${p.zatwierdzony ? " button-secondary" : ""}`}
                          disabled={!p.zatwierdzony && postProblems(p).length > 0}
                          aria-label={`${p.zatwierdzony ? "Cofnij zatwierdzenie" : "Zatwierdź"}: ${p.tytul}`}
                          onClick={() => update(p.id, { zatwierdzony: !p.zatwierdzony })}
                        >
                          {p.zatwierdzony ? "Cofnij" : "Zatwierdź"}
                        </button>
                      </span>
                    </div>
                    {open && (
                      <ReelEditor
                        post={p}
                        media={media}
                        library={library}
                        older={older.map((x) => ({ ...x, url: mediaUrl(x.month, x.name) }))}
                        onBorrow={borrow}
                        inFolder={Boolean(auto)}
                        online={Boolean(auto?.online)}
                        onChange={(change) => update(p.id, change)}
                        onRemove={p.wlasny ? () => removeReel(p) : undefined}
                        onAdd={(file) => addFile(file, file.name, "material")}
                        onExport={(file, slide) =>
                          slide
                            ? addFile(file, `${formatOf(p)}-${p.id}-${p.data}-${slide}.jpg`, "grafika")
                            : addFile(file, `rolka-${p.id}-${p.data}.${file.type.includes("mp4") ? "mp4" : "webm"}`, "rolka")
                        }
                      />
                    )}
                    <PostExport post={p} media={media} />
                  </li>
                );
              })}
            </ul>
          )}

          {view === "dni" &&
            groupByDay(visible).map((day) => (
              <div key={day.data} className="content-day">
                <h3>{dayLabel(day.data)}</h3>
                <div className="content-day-posts">
                  {day.posty.map((p) => (
                    <PostCard
                      key={p.id}
                      post={p}
                      media={media}
                      onChange={(change) => update(p.id, change)}
                      onOpen={() => {
                        setView("lista");
                        setOpenId(p.id);
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
          <p className="planner-footer">
            {auto
              ? "Zatwierdzenia i poprawki zapisują się same w folderze tego miesiąca. Niczego stąd nie publikujemy."
              : "Zatwierdzenie niczego nie publikuje. Pobierz plan i zapisz go w folderze „Zatwierdzone” tego miesiąca."}
          </p>
        </>
      )}
    </section>
  );
}
