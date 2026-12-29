"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyScenes,
  CHANNEL_LABEL,
  CHANNEL_LIMIT,
  EFFECT_LABEL,
  EFFECTS,
  fileKey,
  FORMAT_LABEL,
  formatOf,
  FORMATS,
  initialReel,
  isVideo,
  joinHashtags,
  MAX_SCENES,
  mixEffects,
  postProblems,
  PROFILES,
  reelLength,
  sceneAt,
  splitHashtags,
  tidyHashtags,
  visibleScenes,
  type ContentPost,
  type Effect,
  type Format,
  type Reel,
  type rewriteOutputSchema,
  type Scene,
} from "@/lib/contentPlanCore";
import { drawReel, loadLogo, recordReel, REEL_H, REEL_W, syncVideos, type ReelAsset } from "@/lib/reelDraw";
import { drawSlide, SLIDE_H, SLIDE_W } from "@/lib/slideDraw";
import type { z } from "zod";
import DictateButton from "./DictateButton";
import PostExport from "./PostExport";
import ReelCreator from "./ReelCreator";
import { firstMoment, loadFonts, lookOf, reelStyle } from "./reelStyle";

type Added = { ok: true; name: string } | { ok: false; message: string };
type Snapshot = Pick<ContentPost, "tytul" | "tekst" | "rolka">;

const PLACES = [
  ["gora", "Góra"],
  ["srodek", "Środek"],
  ["dol", "Dół"],
] as const;
const IDEAS = ["Krótsze napisy", "Spokojniejszy opis", "Inny początek", "Wolniejsze tempo"];

/** W grafice liczą się cztery układy; ruch z rolki to tu zwykłe zdjęcie z napisem. */
const LAYOUTS: [Effect, string][] = [
  ["przyblizenie", "Zdjęcie z napisem"],
  ["plakat", "Plakat z wielkim napisem"],
  ["ramka", "Zdjęcie w ramce"],
  ["litery", "Zdjęcie w literach"],
];
const layoutOf = (e?: Effect): Effect => (e === "plakat" || e === "ramka" || e === "litery" ? e : "przyblizenie");

/** Ostatni dzień miesiąca, w którym jest post. */
const lastDay = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** Post, karuzela albo rolka: podgląd z napisami, a obok treść, sceny, pliki i prośba o zmianę. */
export default function ReelEditor({
  post: p,
  media,
  library,
  folders,
  older,
  onBorrow,
  inFolder,
  online,
  onChange,
  onExport,
  onAdd,
  onCopy,
  onRemove,
  onApprove,
}: {
  post: ContentPost;
  media: Record<string, string>;
  library: string[];
  /** Podfoldery „Materiały”, czyli produkty. */
  folders: Record<string, string[]>;
  /** Niewykorzystane pliki z wcześniejszych miesięcy. */
  older: { month: string; name: string; url: string }[];
  onBorrow: (file: { month: string; name: string }) => Promise<Added>;
  inFolder: boolean;
  /** Pliki zapisują się w wersji online, a nie w folderze na komputerze. */
  online: boolean;
  onChange: (change: Partial<ContentPost>) => void;
  /** Gotowy film albo plansza (wtedy z numerem). */
  onExport: (file: Blob, slide?: number) => Promise<Added>;
  /** Własne zdjęcie albo film wybrany przez osobę. */
  onAdd: (file: File) => Promise<Added>;
  /** Kopia posta na inny profil (numer z PROFILES). Zwraca opis problemu albo pusty tekst. */
  onCopy: (profil: number) => Promise<string>;
  /** Tylko dla posta dodanego w Planerze. */
  onRemove?: () => void;
  /** Zatwierdza post i przechodzi do następnego albo cofa zatwierdzenie. */
  onApprove: () => void;
}) {
  const reel = useMemo(() => initialReel(p), [p]);
  const format = formatOf(p);
  const isReel = format === "rolka";
  const shown = visibleScenes(format, reel.sceny);
  const total = reelLength(reel.sceny);
  const look = lookOf(p);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const smallRef = useRef<HTMLCanvasElement | null>(null);
  const assets = useRef(new Map<string, ReelAsset>());
  const abort = useRef<AbortController | null>(null);
  const latest = useRef(reel);
  const timeRef = useRef(1);
  const [time, setTime] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [broken, setBroken] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  // Scena, której zdjęcie zmieniamy. Bez niej nowy plik trafia na koniec.
  const [swap, setSwap] = useState<number | null>(null);
  const [gallery, setGallery] = useState(false);
  const [oldOnes, setOldOnes] = useState(false);
  const [ask, setAsk] = useState("");
  // Rośnie po wczytaniu zdjęcia albo krojów, żeby odświeżyć miniatury stylów.
  const [fresh, setFresh] = useState(0);
  const [previous, setPrevious] = useState<Snapshot | null>(null);
  const [text, setText] = useState(() => splitHashtags(p.tekst));

  const locked = Boolean(busy) || recording;

  const draw = useCallback(
    (t: number) => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      if (!isReel) {
        const { sceny, napisy } = latest.current;
        const slides = visibleScenes(format, sceny);
        const index = slides.length ? sceneAt(slides, t).index : 0;
        drawSlide(ctx, slides[index], napisy, assets.current.get(slides[index]?.plik ?? ""), reelStyle(look, latest.current), { index, count: slides.length });
        return;
      }
      if (!smallRef.current) {
        smallRef.current = document.createElement("canvas");
        smallRef.current.width = 108;
        smallRef.current.height = 192;
      }
      drawReel(ctx, latest.current, assets.current, t, reelStyle(look, latest.current), smallRef.current);
    },
    [look, format, isReel],
  );

  const seek = useCallback(
    (t: number) => {
      timeRef.current = t;
      setTime(t);
      syncVideos(latest.current, assets.current, t, false);
      draw(t);
    },
    [draw],
  );

  // Pliki scen: każdy wczytujemy raz. Po wczytaniu (albo przewinięciu filmu) klatka rysuje się od nowa.
  useEffect(() => {
    latest.current = reel;
    const again = () => draw(timeRef.current);
    const arrived = () => {
      again();
      setFresh((n) => n + 1);
    };
    for (const { plik } of reel.sceny) {
      const url = media[fileKey(plik)];
      if (!url || assets.current.has(plik)) continue;
      const failed = () => setBroken((b) => (b.includes(plik) ? b : [...b, plik]));
      if (isVideo(plik)) {
        const v = document.createElement("video");
        Object.assign(v, { crossOrigin: "anonymous", muted: true, playsInline: true, preload: "auto", loop: true, src: url, onerror: failed });
        v.onloadeddata = () => {
          syncVideos(latest.current, assets.current, timeRef.current, false);
          arrived();
        };
        v.onseeked = again;
        assets.current.set(plik, v);
      } else {
        const img = new Image();
        Object.assign(img, { crossOrigin: "anonymous", onload: arrived, onerror: failed, src: url });
        assets.current.set(plik, img);
      }
    }
    const style = reelStyle(look);
    Promise.all([loadLogo(), loadFonts(style, reel.sceny)]).then(arrived, arrived);
    again();
  }, [reel, media, draw, look]);

  useEffect(() => {
    const loaded = assets.current;
    return () => {
      abort.current?.abort();
      for (const a of loaded.values()) if (a instanceof HTMLVideoElement) a.pause();
      loaded.clear();
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const start = performance.now() - timeRef.current * 1000;
    const tick = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      const end = reelLength(latest.current.sceny);
      if (t >= end) {
        setPlaying(false);
        seek(Math.max(0, end - 0.05));
        return;
      }
      timeRef.current = t;
      setTime(t);
      syncVideos(latest.current, assets.current, t, true);
      draw(t);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    const loaded = assets.current;
    return () => {
      cancelAnimationFrame(id);
      for (const a of loaded.values()) if (a instanceof HTMLVideoElement) a.pause();
    };
  }, [playing, draw, seek]);

  const started = useRef(false);
  function togglePlay() {
    // Pierwsze odtworzenie i odtworzenie po końcu zaczynają od początku.
    if (!playing && (!started.current || timeRef.current >= total - 0.1)) seek(0);
    started.current = true;
    setPlaying(!playing);
  }

  /** Każda zmiana układu kasuje gotowy film, grafiki i zatwierdzenie: trzeba obejrzeć post od nowa. */
  function setReel(change: Partial<Reel>, showScene?: number) {
    const next = { ...reel, ...change, film: undefined, grafiki: undefined };
    latest.current = next;
    setNote("");
    onChange({ rolka: next, zatwierdzony: false });
    if (showScene !== undefined && !playing) seek(firstMoment(next.sceny, showScene));
  }
  const setScene = (i: number, change: Partial<Scene>) => setReel({ sceny: reel.sceny.map((s, n) => (n === i ? { ...s, ...change } : s)) }, i);

  function move(i: number, by: number) {
    const sceny = [...reel.sceny];
    [sceny[i], sceny[i + by]] = [sceny[i + by], sceny[i]];
    setReel({ sceny }, i + by);
  }

  function write(change: Partial<typeof text>) {
    const next = { ...text, ...change };
    setText(next);
    onChange({ tekst: joinHashtags(next.opis, next.hasztagi), zatwierdzony: false });
  }

  function setFormat(next: Format) {
    setPlaying(false);
    setSwap(null);
    setNote("");
    onChange({ format: next, zatwierdzony: false });
    seek(firstMoment(reel.sceny, 0));
  }

  function insert(names: string[]) {
    const sceny = [...reel.sceny];
    // Zwykły post ma jedno zdjęcie, więc nowe zastępuje obecne.
    const at = swap ?? (format === "post" && sceny.length ? 0 : null);
    let show = sceny.length;
    for (const [n, plik] of names.entries()) {
      if (at !== null && n === 0 && sceny[at]) {
        sceny[at] = { ...sceny[at], plik };
        show = at;
      } else if (sceny.length < MAX_SCENES) sceny.push({ plik, sekundy: isVideo(plik) ? 6 : 3, duzy: "", maly: "", cale: false, efekt: mixEffects([{ plik, sekundy: 3, duzy: "", maly: "", cale: false }], Math.floor(Math.random() * 2 ** 32), sceny.at(-1)?.efekt)[0].efekt });
    }
    setReel({ sceny }, Math.min(show, sceny.length - 1));
    setSwap(null);
    setGallery(false);
  }

  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  /** Zdjęcia i filmy z komputera albo telefonu, wybrane przez osobę. Zapisują się w „Gotowe grafiki i filmy”. */
  async function addOwn(files: File[]) {
    if (!files.length || locked) return;
    setError("");
    setNote("");
    const room = Math.max(1, MAX_SCENES - reel.sceny.length);
    const names: string[] = [];
    const bad: string[] = [];
    for (const [i, file] of files.slice(0, room).entries()) {
      setBusy(files.length > 1 ? `Dodaję plik ${i + 1} z ${Math.min(files.length, room)}…` : "Dodaję plik…");
      const reply = await onAdd(file);
      if (reply.ok) names.push(reply.name);
      else bad.push(`„${file.name}”: ${reply.message}`);
    }
    setBusy("");
    if (names.length) insert(names);
    if (files.length > room) bad.push(`W poście mieści się ${MAX_SCENES} plików, więc reszta została pominięta.`);
    if (bad.length) setError(bad.join(" "));
  }

  const [copyProfile, setCopyProfile] = useState(() => Math.max(0, PROFILES.findIndex((x) => x.kanal !== p.kanal && x.konto !== "dragonwood.pl")));
  async function makeCopy() {
    setError("");
    setBusy("Kopiuję post…");
    const problem = await onCopy(copyProfile);
    setBusy("");
    if (problem) setError(problem);
  }

  async function takeOlder(file: { month: string; name: string }) {
    setError("");
    setBusy("Kopiuję plik do tego miesiąca…");
    const reply = await onBorrow(file);
    setBusy("");
    if (!reply.ok) return setError(reply.message);
    insert([reply.name]);
    setOldOnes(false);
  }

  /** Czeka, aż wczytają się wszystkie zdjęcia, żeby żadna plansza ani scena nie zapisała się pusta. */
  async function allLoaded() {
    await Promise.all([loadLogo(), document.fonts.ready]);
    const wanted = [...new Set(shown.map((s) => s.plik))];
    const loaded = (n: string) => {
      const a = assets.current.get(n);
      return a instanceof HTMLVideoElement ? a.readyState >= 2 : Boolean(a?.complete && a.naturalWidth);
    };
    for (let i = 0; i < 150; i++) {
      if (wanted.every(loaded)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Nie wczytało się: ${wanted.filter((n) => !loaded(n)).join(", ")}. Spróbuj ponownie.`);
  }

  const snapshot = (): Snapshot => ({ tytul: p.tytul, tekst: p.tekst, rolka: reel });
  function restore(s: Snapshot) {
    if (s.rolka) latest.current = s.rolka;
    onChange({ ...s, zatwierdzony: false });
    setText(splitHashtags(s.tekst));
    setNote("");
    seek(Math.min(1, reelLength(s.rolka?.sceny ?? [])));
  }

  /** Inny układ tych samych zdjęć i napisów, bez pisania od nowa. */
  function surprise() {
    const before = snapshot();
    const places = PLACES.map(([key]) => key).filter((x) => x !== reel.napisy);
    setPlaying(false);
    setReel({ sceny: mixEffects(reel.sceny, Math.floor(Math.random() * 2 ** 32), reel.sceny[0]?.efekt), napisy: places[Math.floor(Math.random() * places.length)] });
    setPrevious(before);
    setNote(`Nowy układ gotowy. ${isReel ? "Kliknij „Odtwórz”, a jeśli" : "Jeśli"} wolisz poprzedni, wybierz „Przywróć poprzednią”.`);
    started.current = false;
    seek(Math.min(1, total));
  }

  /** Gotowy styl z kreatora. Poprzedni wygląd można przywrócić, a film od razu pokazuje nowy. */
  function applyStyle(next: Reel, nazwa: string) {
    const before = snapshot();
    setPlaying(false);
    setReel(next);
    setPrevious(before);
    setNote(`Styl „${nazwa}” gotowy. Jeśli wolisz poprzedni, wybierz „Przywróć poprzednią”.`);
    seek(isReel ? 0 : firstMoment(next.sceny, 0));
    if (isReel) {
      started.current = true;
      setPlaying(true);
    }
  }

  /** Pusty układ w tym samym poście. Opis zostaje, a poprzedni układ można przywrócić. */
  function startOver() {
    const before = snapshot();
    setPlaying(false);
    setSwap(null);
    setReel({ sceny: [] });
    setPrevious(before);
    setNote("Układ jest pusty. Dodaj zdjęcia, a opis został bez zmian.");
  }

  /** Nowa wersja treści albo zmiana opisana własnymi słowami. Poprzednią wersję można przywrócić. */
  async function rewrite(polecenie: string) {
    setBusy(polecenie ? "Wprowadzam zmianę…" : "Piszę nową wersję…");
    setError("");
    setNote("");
    setPlaying(false);
    try {
      const res = await fetch("/api/planer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "tresc",
          format,
          kanal: p.kanal,
          konto: p.konto,
          tytul: p.tytul,
          tekst: p.tekst,
          polecenie,
          napisy: reel.napisy,
          sceny: shown.map((s) => ({ film: isVideo(s.plik), sekundy: s.sekundy, duzy: s.duzy, maly: s.maly, cale: s.cale, efekt: s.efekt ?? "przyblizenie" })),
        }),
      });
      if (res.status === 401) throw new Error("Sesja wygasła. Zaloguj się ponownie.");
      const reply = (await res.json()) as { ok: true; wynik: z.infer<typeof rewriteOutputSchema> } | { ok: false; message: string };
      if (!reply.ok) throw new Error(reply.message);
      const { wynik } = reply;
      setPrevious(snapshot());
      const sceny = format === "post" ? [...applyScenes(shown, wynik.sceny).slice(0, 1), ...reel.sceny.slice(1)] : applyScenes(reel.sceny, wynik.sceny);
      const layoutSame = wynik.napisy === reel.napisy && JSON.stringify(sceny) === JSON.stringify(reel.sceny);
      const rolka = layoutSame ? reel : { ...reel, napisy: wynik.napisy, sceny, film: undefined, grafiki: undefined };
      const nextText = { opis: wynik.opis.trim(), hasztagi: tidyHashtags(wynik.hasztagi.join(" ")) };
      restore({ tytul: wynik.tytul.trim() || p.tytul, tekst: joinHashtags(nextText.opis, nextText.hasztagi), rolka });
      setAsk("");
      setNote(wynik.uwaga.trim() ? `Zmienione. ${wynik.uwaga.trim()}` : "Zmienione. Sprawdź podgląd i opis.");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Nie udało się. Spróbuj ponownie.");
    } finally {
      setBusy("");
    }
  }

  async function makeFilm() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setPlaying(false);
    setError("");
    setNote("");
    setRecording(true);
    abort.current = new AbortController();
    try {
      await allLoaded();
      syncVideos(latest.current, assets.current, 0, false);
      const film = await recordReel(
        canvas,
        reel,
        (t) => {
          syncVideos(latest.current, assets.current, t, true);
          draw(t);
        },
        setTime,
        abort.current.signal,
      );
      setBusy("Zapisuję film…");
      const reply = await onExport(film);
      if (!reply.ok) throw new Error(reply.message);
      if (inFolder) onChange({ rolka: { ...reel, film: reply.name } });
      setNote(inFolder ? (online ? "Film jest zapisany. Pobierzesz go pod postem." : `Film „${reply.name}” jest w folderze „Gotowe grafiki i filmy”.`) : "Film jest w Pobranych.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się zrobić filmu.");
    } finally {
      setRecording(false);
      setBusy("");
      seek(Math.min(1, total));
    }
  }

  /** Plansze jako pliki JPG, po kolei. */
  async function makeSlides() {
    setError("");
    setNote("");
    const names: string[] = [];
    setBusy("Wczytuję zdjęcia…");
    try {
      await allLoaded();
      const canvas = document.createElement("canvas");
      canvas.width = SLIDE_W;
      canvas.height = SLIDE_H;
      const ctx = canvas.getContext("2d")!;
      for (const [index, s] of shown.entries()) {
        setBusy(shown.length > 1 ? `Zapisuję planszę ${index + 1} z ${shown.length}…` : "Zapisuję grafikę…");
        drawSlide(ctx, s, reel.napisy, assets.current.get(s.plik), reelStyle(look, reel), { index, count: shown.length });
        const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.93));
        if (!file) throw new Error("Nie udało się zrobić grafiki. Spróbuj ponownie.");
        const reply = await onExport(file, index + 1);
        if (!reply.ok) throw new Error(reply.message);
        names.push(reply.name);
      }
      if (inFolder) onChange({ rolka: { ...reel, grafiki: names } });
      setNote(inFolder ? (online ? "Gotowe. Grafiki pobierzesz pod postem." : "Gotowe. Grafiki są w folderze „Gotowe grafiki i filmy”, a pobierzesz je pod postem.") : "Grafiki są w Pobranych.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nie udało się zapisać grafik.");
    } finally {
      setBusy("");
    }
  }

  const problems = postProblems(p);
  const missing = [...new Set(shown.map((s) => s.plik).filter((n) => !media[fileKey(n)] || broken.includes(n)))];
  const active = shown.length ? sceneAt(shown, time).index : -1;

  return (
    <article
      className="reel"
      data-dragging={dragging}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void addOwn([...e.dataTransfer.files]);
      }}
    >
      <div className="reel-preview">
        <div className="reel-screen" data-format={format}>
          <canvas ref={canvasRef} width={isReel ? REEL_W : SLIDE_W} height={isReel ? REEL_H : SLIDE_H} role="img" aria-label={`Podgląd (${FORMAT_LABEL[format].toLowerCase()}): ${p.tytul}`} />
          {reel.sceny.length === 0 && (
            <div className="reel-empty">
              <p>Ten post nie ma jeszcze zdjęć.</p>
              <button type="button" disabled={locked} onClick={() => setGallery(true)}>
                Wybierz z materiałów
              </button>
              <button type="button" className="button-secondary" disabled={locked} onClick={() => fileInput.current?.click()}>
                Wgraj własne
              </button>
            </div>
          )}
          {/* Tak opis wygląda pod rolką w aplikacji. Nie jest częścią filmu. */}
          {isReel && reel.sceny.length > 0 && !recording && (
            <div className="reel-caption">
              <strong>{p.konto}</strong>
              <p data-more={more}>{joinHashtags(text.opis, text.hasztagi) || "Tu pojawi się opis."}</p>
              <button type="button" onClick={() => setMore(!more)}>
                {more ? "mniej" : "więcej"}
              </button>
            </div>
          )}
        </div>
        {!isReel && shown.length > 0 && (
          <>
            {shown.length > 1 && (
              <div className="reel-controls slide-controls">
                <button type="button" className="button-secondary inline-btn" aria-label="Poprzednia plansza" disabled={locked || active === 0} onClick={() => seek(firstMoment(shown, active - 1))}>
                  ←
                </button>
                <span>
                  Plansza {active + 1} z {shown.length}
                </span>
                <button type="button" className="button-secondary inline-btn" aria-label="Następna plansza" disabled={locked || active === shown.length - 1} onClick={() => seek(firstMoment(shown, active + 1))}>
                  →
                </button>
              </div>
            )}
            <button type="button" className={reel.grafiki?.length ? "button-secondary" : undefined} disabled={locked || missing.length > 0} onClick={makeSlides}>
              {`${format === "post" ? "Zrób grafikę" : "Zrób grafiki"} i ${online ? "zapisz" : inFolder ? "zapisz w folderze" : "pobierz"}`}
            </button>
            <p className="note">{reel.grafiki?.length ? `Gotowe: ${reel.grafiki.length === 1 ? "1 grafika" : `grafiki, razem ${reel.grafiki.length}`}` : "Format 4:5 (1080 × 1350), pliki JPG."}</p>
          </>
        )}
        {isReel && reel.sceny.length > 0 && (
          <>
            <div className="reel-controls">
              <button type="button" className="inline-btn" disabled={locked} onClick={togglePlay}>
                {playing ? "Pauza" : "Odtwórz"}
              </button>
              <input type="range" aria-label="Miejsce w rolce" min={0} max={total} step={0.05} value={Math.min(time, total)} disabled={locked} onChange={(e) => { setPlaying(false); started.current = true; seek(Number(e.target.value)); }} />
              <span>
                {Math.floor(time)} / {Math.round(total)} s
              </span>
            </div>
            {recording ? (
              <button type="button" className="button-secondary" onClick={() => abort.current?.abort()}>
                Przerwij ({Math.min(100, Math.round((time / total) * 100))}%)
              </button>
            ) : (
              <button type="button" className={reel.film ? "button-secondary" : undefined} disabled={locked || missing.length > 0} onClick={makeFilm}>
                {online ? "Zrób film i zapisz" : inFolder ? "Zrób film i zapisz w folderze" : "Zrób film i pobierz"}
              </button>
            )}
            <p className="note">
              {recording
                ? "Zostaw to okno na wierzchu, aż film się skończy."
                : reel.film
                  ? `Gotowy film: ${reel.film}`
                  : `Film powstaje w ${Math.round(total)} s, bez dźwięku. Muzykę dodasz w Instagramie albo TikToku.`}
            </p>
          </>
        )}
      </div>

      <div className="reel-side">
        <p className="content-post-meta">
          <span className={`content-channel content-channel-${p.kanal}`}>{CHANNEL_LABEL[p.kanal]}</span>
          <span>
            {p.konto}, {p.godzina}
          </span>
        </p>

        <div className="new-reel-row">
          <label>
            Profil
            <select
              value={PROFILES.findIndex((x) => x.kanal === p.kanal && x.konto === p.konto)}
              disabled={locked}
              onChange={(e) => {
                const { kanal, konto } = PROFILES[Number(e.target.value)];
                onChange({ kanal, konto, zatwierdzony: false });
              }}
            >
              {!PROFILES.some((x) => x.kanal === p.kanal && x.konto === p.konto) && <option value={-1}>{`${CHANNEL_LABEL[p.kanal]}, ${p.konto}`}</option>}
              {PROFILES.map((x, i) => (
                <option key={x.nazwa} value={i}>
                  {x.nazwa}
                </option>
              ))}
            </select>
          </label>
          <label>
            Dzień
            <input type="date" required value={p.data} min={`${p.data.slice(0, 7)}-01`} max={lastDay(p.data)} disabled={locked} onChange={(e) => e.target.value.slice(0, 7) === p.data.slice(0, 7) && onChange({ data: e.target.value })} />
          </label>
          <label>
            Godzina
            <input type="time" required value={p.godzina} disabled={locked} onChange={(e) => e.target.value && onChange({ godzina: e.target.value })} />
          </label>
        </div>

        <div role="group" aria-label="Format posta" className="reel-chips">
          {FORMATS.map((f) => (
            <button key={f} type="button" className="button-secondary inline-btn" aria-pressed={format === f} disabled={locked} onClick={() => f !== format && setFormat(f)}>
              {FORMAT_LABEL[f]}
            </button>
          ))}
        </div>
        {format === "post" && reel.sceny.length > 1 && <p className="note">Post pokazuje pierwszą planszę. Pozostałe zdjęcia i napisy wrócą, gdy wybierzesz karuzelę albo rolkę.</p>}

        {shown.length > 0 && <ReelCreator reel={reel} format={format} look={look} assets={assets} fresh={fresh} disabled={locked} onStyle={applyStyle} onChange={setReel} />}

        <section className="reel-box">
          <div className="reel-heading">
            <label htmlFor={`prosba-${p.id}`}>Co chcesz zmienić?</label>
            <DictateButton label="co chcesz zmienić" value={ask} disabled={locked} onText={(t) => setAsk(t.slice(0, 500))} />
          </div>
          <textarea id={`prosba-${p.id}`} rows={2} maxLength={500} value={ask} placeholder="Np. zacznij od trzeciego zdjęcia i skróć napisy" disabled={locked} onChange={(e) => setAsk(e.target.value)} />
          <div className="reel-chips">
            {IDEAS.filter((x) => isReel || x !== "Wolniejsze tempo").map((x) => (
              <button key={x} type="button" className="button-secondary inline-btn" disabled={locked} onClick={() => setAsk(x)}>
                {x}
              </button>
            ))}
          </div>
          <div className="reel-buttons">
            <button type="button" disabled={locked || !ask.trim()} onClick={() => rewrite(ask.trim())}>
              Zmień
            </button>
            <button type="button" className="button-secondary" disabled={locked} onClick={() => rewrite("")}>
              Napisz inną wersję
            </button>
            {reel.sceny.length > 0 && (
              <button type="button" className="button-secondary" disabled={locked} onClick={surprise}>
                Zaskocz mnie
              </button>
            )}
            {reel.sceny.length > 0 && (
              <button type="button" className="button-secondary" disabled={locked} onClick={startOver}>
                Zacznij od pustego układu
              </button>
            )}
            {previous && (
              <button
                type="button"
                className="button-secondary"
                disabled={locked}
                onClick={() => {
                  restore(previous);
                  setPrevious(null);
                }}
              >
                Przywróć poprzednią
              </button>
            )}
          </div>
          <p role="status" className="note">
            {busy || note}
          </p>
          {error && (
            <p role="alert" className="content-post-hint">
              {error}
            </p>
          )}
        </section>

        <label>
          Tytuł roboczy
          <input
            type="text"
            value={p.tytul}
            maxLength={200}
            disabled={locked}
            // Plan nie przyjmuje posta bez tytułu.
            onChange={(e) => e.target.value.trim() && onChange({ tytul: e.target.value, zatwierdzony: false })}
          />
        </label>
        <div className="reel-heading">
          <label htmlFor={`opis-${p.id}`}>Opis pod postem</label>
          <DictateButton label="opis pod postem" value={text.opis} disabled={locked} onText={(t) => write({ opis: t })} />
        </div>
          <textarea id={`opis-${p.id}`} rows={7} value={text.opis} disabled={locked} onChange={(e) => write({ opis: e.target.value })} />
        <label>
          Hasztagi
          <textarea rows={2} value={text.hasztagi} placeholder="#dragonwood #elewacja" disabled={locked} onChange={(e) => write({ hasztagi: e.target.value })} onBlur={(e) => {
              const tidy = tidyHashtags(e.target.value);
              if (tidy !== text.hasztagi) write({ hasztagi: tidy });
            }} />
        </label>
        <p className="note">
          {p.tekst.length} z {CHANNEL_LIMIT[p.kanal]} znaków
        </p>

        <div className="reel-heading">
          <h4>
            {isReel ? "Sceny i napisy" : format === "post" ? "Zdjęcie i napisy" : "Plansze i napisy"}
            {format !== "post" && ` (${reel.sceny.length} z ${MAX_SCENES})`}
          </h4>
          <div role="group" aria-label="Miejsce napisów" className="reel-chips">
            {PLACES.map(([key, label]) => (
              <button key={key} type="button" className="button-secondary inline-btn" aria-pressed={reel.napisy === key} disabled={locked} onClick={() => setReel({ napisy: key })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {missing.length > 0 && <p className="content-post-hint">Nie da się otworzyć: {missing.join(", ")}. Zmień zdjęcie albo usuń scenę.</p>}

        <ol className="reel-scenes">
          {shown.map((s, i) => {
            const url = media[fileKey(s.plik)];
            return (
              <li key={i} data-active={i === active}>
                <button type="button" className="reel-thumb" aria-label={`Pokaż scenę ${i + 1}`} disabled={locked} onClick={() => { setPlaying(false); seek(firstMoment(reel.sceny, i)); }}>
                  {url && (isVideo(s.plik) ? <video src={`${url}#t=0.5`} muted playsInline preload="metadata" /> : <Thumb url={url} />)}
                  <span>{i + 1}</span>
                </button>
                <div className="reel-fields">
                  <input type="text" aria-label={`Duży napis, scena ${i + 1}`} placeholder="Duży napis" maxLength={80} value={s.duzy} disabled={locked} onChange={(e) => setScene(i, { duzy: e.target.value })} />
                  <input type="text" aria-label={`Mały napis, scena ${i + 1}`} placeholder="Mały napis" maxLength={120} value={s.maly} disabled={locked} onChange={(e) => setScene(i, { maly: e.target.value })} />
                  <div className="reel-row">
                    {isReel && <select aria-label={`Czas sceny ${i + 1}`} value={s.sekundy} disabled={locked} onChange={(e) => setScene(i, { sekundy: Number(e.target.value) })}>
                      {[...new Set([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, s.sekundy])].sort((a, b) => a - b).map((n) => (
                        <option key={n} value={n}>
                          {n.toLocaleString("pl-PL")} s
                        </option>
                      ))}
                    </select>}
                    <select aria-label={`${isReel ? "Efekt sceny" : "Układ planszy"} ${i + 1}`} value={isReel ? (s.efekt ?? "przyblizenie") : layoutOf(s.efekt)} disabled={locked} onChange={(e) => setScene(i, { efekt: e.target.value as Effect })}>
                      {(isReel ? EFFECTS.map((x) => [x, EFFECT_LABEL[x]] as const) : LAYOUTS).map(([x, label]) => (
                        <option key={x} value={x}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <label className="reel-check">
                      <input type="checkbox" checked={s.cale} disabled={locked} onChange={(e) => setScene(i, { cale: e.target.checked })} />
                      Bez przycinania
                    </label>
                  </div>
                  <div className="reel-row">
                    {format !== "post" && <><button type="button" className="button-secondary inline-btn" aria-label={`Scena ${i + 1} wcześniej`} disabled={locked || i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </button>
                    <button type="button" className="button-secondary inline-btn" aria-label={`Scena ${i + 1} później`} disabled={locked || i === shown.length - 1} onClick={() => move(i, 1)}>
                      ↓
                    </button></>}
                    <button type="button" className="button-secondary inline-btn" aria-pressed={swap === i} disabled={locked} onClick={() => { setSwap(i); setGallery(true); }}>
                      Zmień zdjęcie
                    </button>
                    <button type="button" className="button-secondary inline-btn" aria-label={`Usuń scenę ${i + 1}`} disabled={locked} onClick={() => setReel({ sceny: reel.sceny.filter((_, n) => n !== i) }, Math.max(0, Math.min(i, reel.sceny.length - 2)))}>
                      Usuń
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <section className="reel-box">
          <h4>{swap !== null ? `Nowe zdjęcie lub film do sceny ${swap + 1}` : format === "post" && shown.length ? "Inne zdjęcie" : "Dodaj zdjęcie lub film"}</h4>
          <div className="reel-buttons">
            {library.length > 0 && (
              <button type="button" aria-expanded={gallery} disabled={locked} onClick={() => setGallery(!gallery)}>
                Z materiałów ({library.length})
              </button>
            )}
            <button type="button" className={library.length ? "button-secondary" : undefined} disabled={locked || (swap === null && format !== "post" && reel.sceny.length >= MAX_SCENES)} onClick={() => fileInput.current?.click()}>
              Wgraj z komputera lub telefonu
            </button>
            <input
              ref={fileInput}
              type="file"
              hidden
              multiple
              aria-label="Własne zdjęcia i filmy"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                void addOwn(files);
              }}
            />
            {older.length > 0 && (
              <button type="button" className="button-secondary" aria-expanded={oldOnes} disabled={locked} onClick={() => setOldOnes(!oldOnes)}>
                Z wcześniejszych miesięcy ({older.length})
              </button>
            )}
            {swap !== null && (
              <button type="button" className="button-secondary" onClick={() => { setSwap(null); setGallery(false); }}>
                Anuluj
              </button>
            )}
          </div>
          <p className="note">Możesz też przeciągnąć pliki na ten post. JPG, PNG, WebP, MP4, MOV albo WebM, najwyżej {online ? 50 : 200} MB.</p>
          {gallery && <Gallery library={library} folders={folders} media={media} disabled={locked || (swap === null && format !== "post" && reel.sceny.length >= MAX_SCENES)} onPick={(n) => insert([n])} />}
          {oldOnes && (
            <>
              <p className="note">Tych plików nie ma jeszcze w żadnym poście. Kliknięty plik skopiuje się do materiałów tego miesiąca.</p>
              <ul className="reel-gallery">
                {older.map((x) => (
                  <li key={`${x.month}/${x.name}`}>
                    <button type="button" title={`${x.name} (${x.month.slice(3)})`} aria-label={`Wybierz ${x.name}, ${x.month.slice(3)}`} disabled={locked || (swap === null && format !== "post" && reel.sceny.length >= MAX_SCENES)} onClick={() => takeOlder(x)}>
                      {isVideo(x.name) ? <video src={`${x.url}#t=0.5`} muted playsInline preload="metadata" /> : <Thumb url={x.url} />}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {p.uwaga && <p className="content-post-hint">Sprawdź: {p.uwaga}</p>}
        <PostExport post={p} media={media}>
          <span className="note">{isReel ? "Film do pobrania powstanie po kliknięciu „Zrób film” pod podglądem." : "Grafiki do pobrania powstaną po kliknięciu przycisku pod podglądem."}</span>
        </PostExport>
        <div className="reel-copy">
          <label>
            Ten sam post na innym profilu
            <select value={copyProfile} disabled={locked} onChange={(e) => setCopyProfile(Number(e.target.value))}>
              {PROFILES.map((x, i) => (
                <option key={x.nazwa} value={i}>
                  {x.nazwa}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="button-secondary" disabled={locked} onClick={makeCopy}>
            Utwórz kopię
          </button>
        </div>
        {onRemove && (
          <button type="button" className="button-secondary" disabled={locked} onClick={onRemove}>
            Usuń ten post z planu
          </button>
        )}
      </div>

      <div className="reel-finish">
        <div>
          {problems.length > 0 ? problems.map((x) => <p key={x} className="content-post-hint">{x}</p>) : <p className="note">{p.zatwierdzony ? "Ten post jest zatwierdzony." : "Wszystko się zgadza? Zatwierdzenie niczego nie publikuje."}</p>}
        </div>
        <button type="button" className={p.zatwierdzony ? "button-secondary" : undefined} disabled={locked || (!p.zatwierdzony && problems.length > 0)} onClick={onApprove}>
          {p.zatwierdzony ? "Cofnij zatwierdzenie" : "Zatwierdź i przejdź dalej"}
        </button>
      </div>
    </article>
  );
}

const PAGE = 48;

/** Wszystkie materiały: wybór produktu, szukanie po nazwie i po kilkadziesiąt zdjęć naraz. */
function Gallery({ library, folders, media, disabled, onPick }: { library: string[]; folders: Record<string, string[]>; media: Record<string, string>; disabled: boolean; onPick: (name: string) => void }) {
  const [folder, setFolder] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const names = (folder ? (folders[folder] ?? []) : library).filter((n) => fileKey(n).includes(fileKey(query.trim())));
  return (
    <>
      <div className="gallery-filter">
        {Object.keys(folders).length > 0 && (
          <select aria-label="Produkt" value={folder} onChange={(e) => { setFolder(e.target.value); setLimit(PAGE); }}>
            <option value="">Wszystkie materiały</option>
            {Object.entries(folders).map(([name, files]) => (
              <option key={name} value={name}>
                {name} ({files.length})
              </option>
            ))}
          </select>
        )}
        <input type="search" aria-label="Szukaj po nazwie pliku" placeholder="Szukaj po nazwie" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} />
      </div>
      <ul className="reel-gallery">
        {names.slice(0, limit).map((n) => (
          <li key={n}>
            <button type="button" title={n} aria-label={`Wybierz ${n}`} disabled={disabled} onClick={() => onPick(n)}>
              {isVideo(n) ? <video src={`${media[fileKey(n)]}#t=0.5`} muted playsInline preload="metadata" /> : <Thumb url={media[fileKey(n)]} />}
            </button>
          </li>
        ))}
      </ul>
      {names.length === 0 && <p className="note">Nie ma takiego pliku.</p>}
      {names.length > limit && (
        <button type="button" className="button-secondary" onClick={() => setLimit(limit + PAGE)}>
          Pokaż więcej (zostało {names.length - limit})
        </button>
      )}
    </>
  );
}

function Thumb({ url }: { url?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url?.startsWith("/api/") ? `${url}&mini=1` : url} alt="" loading="lazy" />;
}
