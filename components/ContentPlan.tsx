"use client";

import { useEffect, useRef, useState } from "react";
import DictateButton from "./DictateButton";
import ReelEditor from "./ReelEditor";
import {
  blankPost,
  CHANNEL_LABEL,
  CHANNELS,
  fileKey,
  FORMAT_LABEL,
  formatOf,
  initialReel,
  FORMATS,
  monthKey,
  isFinished,
  isVideo,
  looksLikeMedia,
  MEDIA_TYPES,
  postProblems,
  postStatus,
  PROFILES,
  reelFiles,
  safeMediaName,
  sortPosts,
  suggestFormat,
  type Channel,
  type ContentPlan as Plan,
  type ContentPost,
  type Format,
  type NewPost,
  type PostChange,
  type PostStatus,
} from "@/lib/contentPlanCore";
import { guessProduct } from "@/lib/productImageCore";
import { productImage, type ProductOption } from "./productImage";

const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const STATUS_LABEL: Record<PostStatus, string> = {
  zatwierdzony: "Zatwierdzony",
  sprawdz: "Czeka na zatwierdzenie",
  popraw: "Do uzupełnienia",
};
const SAVE_ONLINE = { "": "wersja online", zapis: "zapisuję…", zapisane: "zapisano online", blad: "nie zapisano" };
const SAVE_LABEL = { "": "z folderu na tym komputerze", zapis: "zapisuję…", zapisane: "zapisano w folderze", blad: "nie zapisano" };
const STEPS = ["Plan miesiąca", "Sprawdź i zatwierdź", "Gotowe do publikacji"];

type FolderReply =
  | { ok: true; online: boolean; month: string; months: string[]; plan: Plan; media: string[]; library: string[]; folders: Record<string, string[]>; fresh: { total: number; names: string[] } }
  | { ok: false; off?: boolean; message: string };

const mediaUrl = (month: string, name: string) =>
  `/api/planer/folder/plik?miesiac=${encodeURIComponent(month)}&nazwa=${encodeURIComponent(name)}`;

/** Mała wersja zdjęcia z serwera, żeby listy wczytywały się szybko. */
const PAGE_HASH = "#post";

/** Ostatnio oglądany miesiąc w tej przeglądarce. Bez niego otwiera się bieżący. */
const LAST_MONTH = "azzura-planer-miesiac";
function lastMonth() {
  try {
    const m = localStorage.getItem(LAST_MONTH);
    return m && !isFinished(m, new Date().toLocaleDateString("sv-SE")) ? m : undefined;
  } catch {
    return undefined;
  }
}

const thumbUrl = (url: string) => (url.startsWith("/api/") ? `${url}&mini=1` : url);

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
    <img className="plan-thumb" src={thumbUrl(url)} alt="" loading="lazy" />
  );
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

/**
 * Plan treści z folderu na komputerze: podgląd, poprawki i zatwierdzanie.
 * Na komputerze z folderem Azzura-Studio (localhost) posty widać od razu, a zatwierdzenia zapisują się w folderze.
 * Innego folderu nie da się wybrać. Niczego stąd nie publikujemy.
 */
export default function ContentPlan({ produkty, odswiez, onOpen }: { /** Produkty z katalogu, do zdjęć ze strony i obrazów AI. */ produkty: ProductOption[]; /** Post otwarty na całą stronę: reszta Planera się chowa. */ onOpen?: (open: boolean) => void; /** Nowy obiekt wczytuje plan od nowa, np. po rozpisaniu miesiąca. */ odswiez?: { miesiac: string } }) {
  // Adresy podglądu zdjęć i filmów.
  const [media, setMedia] = useState<Record<string, string>>({});
  // Zdjęcia i filmy, które można wstawić do rolki.
  const [library, setLibrary] = useState<string[]>([]);
  const [folders, setFolders] = useState<Record<string, string[]>>({});
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [channel, setChannel] = useState<Channel | "all">("all");
  // Nowe zdjęcia i filmy z „Materiały”: podgląd najwyżej 12, liczba dla wszystkich.
  const [fresh, setFresh] = useState<{ total: number; items: { name: string; url: string }[] }>({ total: 0, items: [] });
  const [dirty, setDirty] = useState(false);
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

  async function loadAuto(month?: string, keepView = false) {
    if (!keepView) setLoading(true);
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
      try {
        localStorage.setItem(LAST_MONTH, reply.month);
      } catch {
        // Bez pamięci przeglądarki otworzy się bieżący miesiąc.
      }
      setAuto({ month: reply.month, months: reply.months, online: reply.online });
      setLibrary(reply.library);
      setFolders(reply.folders);
      setMedia(Object.fromEntries([...reply.media, ...reply.library].map((n) => [fileKey(n), mediaUrl(reply.month, n)])));
      setFresh({ total: reply.fresh.total, items: reply.fresh.names.map((name) => ({ name, url: mediaUrl(reply.month, name) })) });
      setPlan(reply.plan);
      loadedAt.current = Date.now();
      if (keepView) return;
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
    loadAuto(lastMonth());
    return () => {
      clearTimeout(timer.current);
      clearTimeout(syncTimer.current);
    };
  }, []);

  // Posty dopisane poza tą listą: najpierw zapisujemy zmiany, potem pokazujemy ten miesiąc.
  const refreshed = useRef(odswiez);
  useEffect(() => {
    if (!odswiez || refreshed.current === odswiez || loading) return;
    refreshed.current = odswiez;
    void changeMonth(odswiez.miesiac);
  });

  // Stan dla zadań w tle, które działają dłużej niż jedno wyświetlenie strony.
  const now = useRef({ month: "", online: false, open: false });
  useEffect(() => {
    now.current = { month: auto?.month ?? "", online: Boolean(auto?.online), open: Boolean(openId) || creating };
  });
  const stale = useRef(false);
  const loadedAt = useRef(0);
  /** Cudze zmiany pokazujemy, gdy nikt nie edytuje posta i wszystko jest zapisane. */
  function refreshQuietly() {
    if (!stale.current || now.current.open || !now.current.month || pending.current.size) return;
    stale.current = false;
    void loadAuto(now.current.month, true);
  }
  useEffect(refreshQuietly, [openId, creating]);

  const month = auto?.month;
  const online = auto?.online;
  useEffect(() => {
    if (!month) return;
    if (online) {
      // Powrót do karty: ktoś mógł w tym czasie zmienić plan.
      const back = () => {
        if (document.hidden || Date.now() - loadedAt.current < 60_000) return;
        stale.current = true;
        refreshQuietly();
      };
      document.addEventListener("visibilitychange", back);
      return () => document.removeEventListener("visibilitychange", back);
    }
    // Na komputerze z folderem: od razu po otwarciu, a potem co 5 minut.
    const first = setTimeout(() => sync(true), 1500);
    const every = setInterval(() => sync(true), 5 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
    // sync i refreshQuietly czytają bieżący stan z refów.
  }, [month, online]);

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
        if (!now.current.online) syncSoon();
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

  // Synchronizacja z wersją online: jedna naraz. „again” to plany do wysłania przed resztą zdjęć.
  const syncOn = useRef(false);
  const again = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function syncSoon() {
    again.current = true;
    clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => sync(true), 8000);
  }

  /** Folder na komputerze i wersja online: najpierw plany i zdjęcia z postów, potem reszta folderu. `quiet`: w tle, bez kliknięcia. */
  async function sync(quiet = false) {
    if (syncOn.current || !now.current.month) return;
    syncOn.current = true;
    if (!quiet) setError("");
    const conflicts = new Set<string>();
    let sent = false;
    try {
      if (!(await flush(now.current.month))) return;
      if (!quiet) setSyncing("Sprawdzam, co się zmieniło…");
      again.current = true;
      for (;;) {
        const etap = again.current ? "plany" : "wszystko";
        again.current = false;
        const res = await fetch("/api/planer/synchronizacja", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etap }) });
        if (res.status === 409 && quiet) return;
        if (res.status === 401) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
        const r = (await res.json()) as { ok: false; message: string } | { ok: true; done: false; left: number } | { ok: true; done: true; conflicts: string[]; tooBig: string[]; changed: boolean };
        if (!r.ok) throw new Error(r.message);
        if (!r.done) {
          sent = true;
          if (etap === "plany") again.current = true;
          setSyncing(etap === "plany" ? `Wysyłam zdjęcia z postów do wersji online. Zostało: ${r.left}.` : `Plan jest już online. Wysyłam resztę zdjęć z folderu, zostało: ${r.left}. Zostaw tę stronę otwartą.`);
          continue;
        }
        r.conflicts.forEach((t) => conflicts.add(t));
        if (r.changed) {
          stale.current = true;
          refreshQuietly();
        }
        if (etap === "plany") continue;
        if (again.current) continue;
        const at = new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
        setSyncNote(
          [
            quiet && !sent && !conflicts.size ? `Wersja online jest aktualna (${at}).` : `Folder i wersja online są takie same (${at}).`,
            conflicts.size && `Te posty zmieniły się w obu miejscach, została wersja z komputera: ${[...conflicts].join(", ")}.`,
            r.tooBig.length && `Za duże na wersję online (ponad 50 MB): ${r.tooBig.join(", ")}.`,
          ]
            .filter(Boolean)
            .join(" "),
        );
        return;
      }
    } catch (e) {
      const why = e instanceof Error ? e.message : "";
      if (quiet) setSyncNote(`Wersja online nie jest aktualna. ${why} Spróbuję ponownie za kilka minut.`);
      else setError(`Synchronizacja przerwana. ${why} Kliknij jeszcze raz, a ruszy od miejsca, w którym stanęła.`);
    } finally {
      syncOn.current = false;
      setSyncing("");
    }
  }

  async function changeMonth(month: string) {
    if (auto && !(await flush(auto.month))) return;
    await loadAuto(month);
  }

  /** Gotowa rolka, plansza albo plik wybrany przez osobę. Trafia do „Gotowe grafiki i filmy”. */
  async function addFile(file: Blob, name: string, kind: "rolka" | "grafika" | "dodane"): Promise<{ ok: true; name: string } | { ok: false; message: string }> {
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
    } else return { ok: false, message: "Plan nie jest wczytany. Odśwież stronę." };
    setMedia((m) => ({ ...m, [fileKey(saved)]: url }));
    setLibrary((l) => [saved, ...l]);
    return { ok: true, name: saved };
  }

  function update(id: string, change: Partial<ContentPost>) {
    setPlan((p) => p && { ...p, posty: sortPosts(p.posty.map((x) => (x.id === id ? { ...x, ...change } : x))) });
    setDirty(true);
    const post = plan?.posty.find((x) => x.id === id);
    if (!auto || !post) return;
    // Do pliku trafiają tylko zmienione pola.
    const { data, godzina, kanal, konto, format, tytul, tekst, rolka } = change;
    pending.current.set(id, {
      ...pending.current.get(id),
      id,
      zatwierdzony: change.zatwierdzony ?? pending.current.get(id)?.zatwierdzony ?? post.zatwierdzony,
      ...(data !== undefined && { data }),
      ...(godzina !== undefined && { godzina }),
      ...(kanal !== undefined && { kanal }),
      ...(konto !== undefined && { konto }),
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
      if (reply.ok && !auto.online) syncSoon();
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
    // Nowy post ma być widoczny od razu, więc wyłączamy filtry i otwieramy edytor.
    setStatus("all");
    setChannel("all");
    setKind("all");
    setCreating(false);
    openPost(post.id);
    return "";
  }

  /** Ten sam post na inny profil: osobna kopia z tą samą treścią i zdjęciami, do sprawdzenia od nowa. */
  async function copyTo(post: ContentPost, profil: number): Promise<string> {
    const { kanal, konto, nazwa } = PROFILES[profil];
    const x: NewPost = { id: `nowa-${Date.now().toString(36)}`, data: post.data, godzina: post.godzina, kanal, konto, format: formatOf(post), tytul: post.tytul };
    const problem = await editPlan("POST", { post: x });
    if (problem || !auto) return problem;
    const rolka = initialReel(post);
    const copy: ContentPost = { ...blankPost(x), tekst: post.tekst, rolka };
    setPlan((p) => p && { ...p, posty: sortPosts([...p.posty, copy]) });
    pending.current.set(x.id, { id: x.id, zatwierdzony: false, tekst: post.tekst, rolka });
    setDirty(true);
    if (!(await flush(auto.month))) return "Kopia jest dodana, ale jej treść się nie zapisała. Kliknij „Zapisz ponownie”.";
    openPost(x.id);
    setSyncNote(`Kopia jest gotowa: ${nazwa}. Dopasuj opis do tego profilu.`);
    return "";
  }

  const show = (id: string) => setTimeout(() => document.getElementById(`post-${id}`)?.scrollIntoView({ block: "start" }), 50);

  // Otwarty post to osobny krok w historii przeglądarki, więc „Wstecz” wraca do listy.
  function openPost(id: string) {
    if (window.location.hash !== PAGE_HASH) window.history.pushState(null, "", PAGE_HASH);
    setOpenId(id);
    show(id);
  }
  function closePost() {
    if (window.location.hash === PAGE_HASH) window.history.back();
    else setOpenId(null);
  }
  const lastOpen = useRef<string | null>(null);
  useEffect(() => {
    onOpen?.(Boolean(openId));
    // Po powrocie lista stoi przy poście, z którego wracamy.
    if (!openId && lastOpen.current) show(lastOpen.current);
    lastOpen.current = openId;
  }, [openId, onOpen]);
  useEffect(() => {
    // Po odświeżeniu strony żaden post nie jest otwarty.
    if (window.location.hash === PAGE_HASH) window.history.replaceState(null, "", window.location.pathname);
    const back = () => window.location.hash !== PAGE_HASH && setOpenId(null);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  /** Zatwierdzenie otwiera następny niezatwierdzony post, a po ostatnim wraca do listy. */
  function approve(p: ContentPost) {
    update(p.id, { zatwierdzony: !p.zatwierdzony });
    if (p.zatwierdzony) return;
    const next = [...inView.slice(inView.indexOf(p) + 1), ...inView.slice(0, Math.max(0, inView.indexOf(p)))].find((x) => !x.zatwierdzony);
    if (next) openPost(next.id);
    else closePost();
  }

  async function removeReel(post: ContentPost) {
    if (!confirm(`Usunąć z planu post „${post.tytul}”? Zdjęcia i filmy zostaną.`)) return;
    const problem = await editPlan("DELETE", { id: post.id });
    if (problem) return setError(problem);
    setPlan((p) => p && { ...p, posty: p.posty.filter((x) => x.id !== post.id) });
    if (!auto) setDirty(true);
    closePost();
  }

  const empty = (p: ContentPost) => !p.zatwierdzony && !p.obraz && !(p.rolka ? reelFiles(p.rolka) : (p.pliki ?? [])).length;
  const noPhoto = plan?.posty.filter(empty) ?? [];
  const planNow = useRef(plan);
  useEffect(() => {
    planNow.current = plan;
  });
  const [filling, setFilling] = useState("");
  const [fillNote, setFillNote] = useState("");
  /** Posty bez zdjęć: jeden obraz na produkt, wspólny dla jego postów. Najwyżej trzy naraz. */
  async function fillPhotos(tryb: "strona" | "ai") {
    if (filling || !auto) return;
    setFillNote("");
    const groups = new Map<string, ContentPost[]>();
    for (const p of noPhoto) {
      const slug = guessProduct(p, produkty);
      groups.set(slug, [...(groups.get(slug) ?? []), p]);
    }
    const unknown = groups.get("")?.length ?? 0;
    groups.delete("");
    const queue = [...groups];
    const problems = new Set<string>();
    let done = 0;
    let added = 0;
    const progress = () => setFilling(`${tryb === "ai" ? "Generuję obrazy" : "Pobieram zdjęcia"}: ${done} z ${groups.size}. Zostaw tę stronę otwartą.`);
    progress();
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [slug, posts] = next;
        const reply = await productImage(tryb === "ai" ? { tryb, slug, pionowy: false, pomysl: "" } : { tryb, slug });
        const saved = reply.ok ? await addFile(reply.file, reply.file.name, "dodane") : reply;
        if (saved.ok) {
          for (const p of posts) {
            // W tym czasie ktoś mógł sam dodać zdjęcie albo zmienić post: jego wersja zostaje.
            const current = planNow.current?.posty.find((x) => x.id === p.id) ?? p;
            if (!empty(current)) continue;
            update(p.id, { rolka: initialReel({ ...current, rolka: undefined, pliki: [saved.name] }), zatwierdzony: false });
            added++;
          }
        } else problems.add(`${produkty.find((x) => x.slug === slug)?.nazwa ?? slug}: ${saved.message}`);
        done++;
        progress();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setFilling("");
    setFillNote([`Dodano zdjęcia do postów: ${added}.${tryb === "ai" && added ? " Sprawdź, czy produkty wyglądają jak prawdziwe." : ""}`, unknown && `Nie wiem, o jakim produkcie są posty: ${unknown}. Otwórz je i wybierz produkt.`, ...problems].filter(Boolean).join(" "));
  }

  const approved = plan?.posty.filter((p) => p.zatwierdzony).length ?? 0;
  const inView = plan?.posty.filter((p) => (channel === "all" || p.kanal === channel) && (kind === "all" || formatOf(p) === kind)) ?? [];
  const visible = inView.filter((p) => status === "all" || postStatus(p) === status);
  const count = (x: PostStatus) => plan?.posty.filter((p) => postStatus(p) === x).length ?? 0;
  const allApproved = Boolean(plan && approved === plan.posty.length);
  const step = !plan ? 0 : allApproved ? 2 : 1;
  const edited = plan?.posty.find((p) => p.id === openId);
  const used = CHANNELS.filter((c) => plan?.posty.some((p) => p.kanal === c));

  const editor = (p: ContentPost) => (
    <ReelEditor
      key={p.id}
      post={p}
      media={media}
      library={library}
      folders={folders}
      inFolder={Boolean(auto)}
      online={Boolean(auto?.online)}
      products={produkty}
      onChange={(change) => update(p.id, change)}
      onAdd={(file) => addFile(file, file.name, "dodane")}
      onCopy={(profil) => copyTo(p, profil)}
      onApprove={() => approve(p)}
      onRemove={p.wlasny ? () => removeReel(p) : undefined}
      onExport={(file, slide) =>
        slide
          ? addFile(file, `${formatOf(p)}-${p.id}-${p.data}-${slide}.jpg`, "grafika")
          : addFile(file, `rolka-${p.id}-${p.data}.${file.type.includes("mp4") ? "mp4" : "webm"}`, "rolka")
      }
    />
  );

  if (plan && edited) {
    const at = plan.posty.indexOf(edited);
    const step = (by: number) => plan.posty[at + by] && openPost(plan.posty[at + by].id);
    return (
      <section id={`post-${edited.id}`} className="plan-edit" aria-label={`Post: ${edited.tytul}`}>
        <div className="plan-edit-top">
          <button type="button" className="button-secondary" onClick={closePost}>
            ← Wróć do listy
          </button>
          <div>
            <h2>{edited.tytul}</h2>
            <p className="note">
              {dayLabel(edited.data)}, post {at + 1} z {plan.posty.length}
              {auto && ` · ${(auto.online ? SAVE_ONLINE : SAVE_LABEL)[saveState]}`}
            </p>
          </div>
          <span className={`plan-status plan-status-${postStatus(edited)}`}>{STATUS_LABEL[postStatus(edited)]}</span>
          {saveState === "blad" && auto && (
            <button type="button" onClick={() => flush(auto.month)}>
              Zapisz ponownie
            </button>
          )}
          <button type="button" className="button-secondary" disabled={at === 0} onClick={() => step(-1)}>
            Poprzedni
          </button>
          <button type="button" className="button-secondary" disabled={at === plan.posty.length - 1} onClick={() => step(1)}>
            Następny
          </button>
        </div>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        {syncNote && (
          <p role="status" className="note">
            {syncNote}
          </p>
        )}
        {editor(edited)}
      </section>
    );
  }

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
                : "Nie ma tu jeszcze planu albo Twoje konto nie ma do niego dostępu. Poniżej możesz przygotować szkice."}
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
          {auto && !auto.online && (
            <button type="button" className="button-secondary" disabled={Boolean(syncing)} onClick={() => sync()}>
              {syncing ? "Synchronizuję…" : "Synchronizuj teraz"}
            </button>
          )}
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
                ["sprawdz", "Czekają na zatwierdzenie", count("sprawdz")],
                ["popraw", "Do uzupełnienia", count("popraw")],
                ["zatwierdzony", "Zatwierdzone", count("zatwierdzony")],
              ] as const
            ).map(([key, label, n]) => (
              <button key={key} type="button" className="plan-tile" aria-pressed={status === key} onClick={() => setStatus(key)}>
                <span>{label}</span>
                <strong>{n}</strong>
              </button>
            ))}
          </div>

          {(noPhoto.length > 0 || filling) && (
            <div className="reel-box plan-fill">
              <p>
                {filling || `Posty bez zdjęcia: ${noPhoto.length}. Dodam po jednym obrazie na produkt, a Ty potem je sprawdzisz.`}
              </p>
              <div className="reel-buttons">
                <button type="button" disabled={Boolean(filling)} onClick={() => fillPhotos("ai")}>
                  Wygeneruj realistyczne obrazy
                </button>
                <button type="button" className="button-secondary" disabled={Boolean(filling)} onClick={() => fillPhotos("strona")}>
                  Weź zdjęcia ze strony
                </button>
              </div>
            </div>
          )}
          {fillNote && <p role="status" className="note">{fillNote}</p>}

          {fresh.total > 0 && (
            <details className="plan-fresh">
              <summary>Jeszcze niewykorzystane zdjęcia i filmy: {fresh.total}</summary>
              <p className="note">Tych zdjęć i filmów nie ma jeszcze w żadnym poście. Możesz poprosić Claude o posty na ich podstawie.</p>
              <ul>
                {fresh.items.map((x) => (
                  <li key={x.url} title={x.name}>
                    {/\.(mp4|mov|webm)$/i.test(x.name) ? (
                      <video src={`${x.url}#t=0.8`} muted playsInline preload="metadata" aria-label={x.name} />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumbUrl(x.url)} alt={x.name} loading="lazy" />
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="plan-bar">
            <h3>Wpisy na cały miesiąc</h3>
            <select aria-label="Kanał" value={channel} onChange={(e) => setChannel(e.target.value as Channel | "all")}>
              {(["all", ...used] as const).map((c) => (
                <option key={c} value={c}>
                  {c === "all" ? "Wszystkie kanały" : CHANNEL_LABEL[c]}
                </option>
              ))}
            </select>
            <select aria-label="Format" value={kind} onChange={(e) => setKind(e.target.value as Format | "all")}>
              {(["all", ...FORMATS] as const).map((f) => (
                <option key={f} value={f}>
                  {f === "all" ? "Wszystkie formaty" : `${FORMAT_LABEL[f]} (${plan.posty.filter((p) => formatOf(p) === f).length})`}
                </option>
              ))}
            </select>
          </div>

          {visible.length === 0 && <p className="note">W tym widoku nie ma postów.</p>}

                <ul className="plan-list">
                  {visible.map((p) => (
                    <li key={p.id} id={`post-${p.id}`} className="plan-row">
                      <span className="plan-row-date">
                        <strong>{shortDate(p.data)}</strong>
                        {p.godzina}
                      </span>
                      <PlanThumb post={p} media={media} />
                      <span className="plan-row-title">
                        <strong>{p.tytul}</strong>
                        <span className="plan-row-info">
                          {CHANNEL_LABEL[p.kanal]}
                          {p.konto === "dragonwood.pl" ? " Dragonwood" : ""}, {FORMAT_LABEL[formatOf(p)].toLowerCase()}
                        </span>
                        {postStatus(p) === "popraw" && <span className="plan-row-missing">{postProblems(p).join(" ")}</span>}
                      </span>
                      <span className="plan-row-end">
                        <span className={`plan-status plan-status-${postStatus(p)}`}>{STATUS_LABEL[postStatus(p)]}</span>
                        <button type="button" className="button-secondary inline-btn" aria-label={`Podgląd i zmiana: ${p.tytul}`} onClick={() => openPost(p.id)}>
                          Podgląd
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>

          <p className="planner-footer">
            {auto
              ? "Zatwierdzenia i poprawki zapisują się same. Niczego stąd nie publikujemy."
              : "Zatwierdzenie niczego nie publikuje. Pobierz plan i zapisz go w folderze „Plan”."}
          </p>
        </>
      )}
    </section>
  );
}
