"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fileKey, FORMAT_LABEL, formatOf, initialReel, isVideo, postProblems, reelLength, sceneAt, visibleScenes, type ContentPost } from "@/lib/contentPlanCore";
import { drawReel, loadLogo, REEL_H, REEL_W, syncVideos, type ReelAsset } from "@/lib/reelDraw";
import { drawSlide, SLIDE_H, SLIDE_W } from "@/lib/slideDraw";
import PostExport from "./PostExport";
import PostFrame from "./PostFrame";
import { firstMoment, loadFonts, lookOf, reelStyle } from "./reelStyle";

type Media = Record<string, string>;

/** Zdjęcie albo film do rysowania. Czeka, aż da się go pokazać. */
function loadAsset(name: string, url: string): Promise<ReelAsset> {
  return new Promise((done, fail) => {
    if (isVideo(name)) {
      const v = document.createElement("video");
      v.onloadeddata = () => done(v);
      Object.assign(v, { crossOrigin: "anonymous", muted: true, playsInline: true, preload: "auto", loop: true, onerror: fail, src: url });
    } else {
      const img = new Image();
      img.onload = () => done(img);
      Object.assign(img, { crossOrigin: "anonymous", onerror: fail, src: url });
    }
  });
}

/** Strzałki i licznik pod planszami albo ujęciami. */
function Steps({ index, count, label, onGo }: { index: number; count: number; label: string; onGo: (i: number) => void }) {
  if (count < 2) return null;
  return (
    <div className="post-steps">
      <button type="button" className="button-secondary inline-btn" aria-label={`${label}: poprzednie`} disabled={index === 0} onClick={() => onGo(index - 1)}>
        ←
      </button>
      <span>
        {index + 1} z {count}
      </span>
      <button type="button" className="button-secondary inline-btn" aria-label={`${label}: następne`} disabled={index === count - 1} onClick={() => onGo(index + 1)}>
        →
      </button>
    </div>
  );
}

/** Cały wpis: jak będzie wyglądał, a pod nim kopiowanie, pobieranie, zmiana i zatwierdzenie. */
export default function PostPreview({ post: p, media, dzien, status, onEdit, onApprove }: { post: ContentPost; media: Media; dzien: string; status: React.ReactNode; onEdit: () => void; onApprove: () => void }) {
  const format = formatOf(p);
  const isReel = format === "rolka";
  const reel = useMemo(() => initialReel(p), [p]);
  const scenes = useMemo(() => visibleScenes(format, reel.sceny), [format, reel]);
  const look = lookOf(p);
  const url = useCallback((name: string) => media[fileKey(name)], [media]);
  const film = isReel && p.rolka?.film ? url(p.rolka.film) : undefined;
  const ready = isReel ? [] : (p.rolka?.grafiki ?? []).filter(url);
  const drawn = !film && !ready.length && scenes.length > 0;
  const count = ready.length || scenes.length;

  const [at, setAt] = useState(0);
  const index = Math.min(at, Math.max(0, count - 1));
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState("");
  const [near, setNear] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const small = useRef<HTMLCanvasElement | null>(null);
  const assets = useRef(new Map<string, ReelAsset>());
  const jobs = useRef(new Map<string, Promise<unknown>>());

  const load = useCallback(
    (name: string) => {
      const known = jobs.current.get(name);
      if (known) return known;
      const src = url(name);
      const job = src ? loadAsset(name, src).then((a) => assets.current.set(name, a)) : Promise.reject(new Error("brak pliku"));
      // Nieudane wczytanie można powtórzyć.
      job.catch(() => jobs.current.delete(name));
      jobs.current.set(name, job);
      return job;
    },
    [url],
  );

  const draw = useCallback(
    (time: number, target = canvas.current, slide = 0) => {
      const ctx = target?.getContext("2d");
      if (!ctx) return;
      if (!isReel) return drawSlide(ctx, scenes[slide], reel.napisy, assets.current.get(scenes[slide]?.plik ?? ""), reelStyle(look), { index: slide, count: scenes.length });
      if (!small.current) {
        small.current = document.createElement("canvas");
        small.current.width = 108;
        small.current.height = 192;
      }
      drawReel(ctx, reel, assets.current, time, reelStyle(look), small.current);
    },
    [isReel, look, reel, scenes],
  );

  // Zdjęcia wczytują się dopiero, gdy wpis zbliża się do ekranu.
  useEffect(() => {
    if (!stage.current) return;
    const eye = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "400px" });
    eye.observe(stage.current);
    return () => eye.disconnect();
  }, []);

  // Wybrana plansza albo ujęcie, bez ruchu.
  useEffect(() => {
    if (!drawn || !near || playing) return;
    let live = true;
    const name = scenes[index].plik;
    const time = firstMoment(scenes, index);
    Promise.all([load(name), loadLogo(), loadFonts(reelStyle(look), scenes)]).then(
      () => {
        if (!live) return;
        setProblem("");
        const a = assets.current.get(name);
        if (a instanceof HTMLVideoElement) a.onseeked = () => live && draw(time, canvas.current, index);
        syncVideos(reel, assets.current, time, false);
        draw(time, canvas.current, index);
      },
      () => live && setProblem(`Nie ma pliku „${name}”.`),
    );
    return () => {
      live = false;
    };
  }, [drawn, near, playing, index, scenes, reel, look, load, draw]);

  // Odtwarzanie rolki z napisami, zanim powstanie gotowy film.
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const total = reelLength(scenes);
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.max(0, now - start) / 1000;
      if (t >= total) {
        setAt(0);
        return setPlaying(false);
      }
      setAt(sceneAt(scenes, t).index);
      syncVideos(reel, assets.current, t, true);
      draw(t);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    const loaded = assets.current;
    return () => {
      cancelAnimationFrame(id);
      for (const a of loaded.values()) if (a instanceof HTMLVideoElement) a.pause();
    };
  }, [playing, scenes, reel, draw]);

  const all = () => Promise.all([loadLogo(), loadFonts(reelStyle(look), scenes), ...scenes.map((s) => load(s.plik))]);

  async function play() {
    if (playing) return setPlaying(false);
    setWaiting(true);
    try {
      await all();
      setPlaying(true);
    } catch {
      setProblem("Nie wczytały się wszystkie zdjęcia. Spróbuj ponownie.");
    }
    setWaiting(false);
  }

  /** Grafiki od ręki, bez wchodzenia w edytor. Zapisują się w Pobranych. */
  async function save() {
    setWaiting(true);
    try {
      await all();
      const c = document.createElement("canvas");
      c.width = SLIDE_W;
      c.height = SLIDE_H;
      for (const i of scenes.keys()) {
        draw(0, c, i);
        const file = await new Promise<Blob | null>((done) => c.toBlob(done, "image/jpeg", 0.93));
        if (!file) throw new Error();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download = `${format}-${p.data}-${p.kanal}${scenes.length > 1 ? `-${i + 1}` : ""}.jpg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
        // Przeglądarka gubi pliki zapisywane w tej samej chwili.
        await new Promise((r) => setTimeout(r, 250));
      }
    } catch {
      setProblem("Nie udało się zrobić grafik. Sprawdź, czy wszystkie zdjęcia są w folderze.");
    }
    setWaiting(false);
  }

  const problems = postProblems(p);
  return (
    <article className="post-preview" data-approved={p.zatwierdzony}>
      <h3>{dzien}</h3>
      <div className="post-preview-top">
        <span className="content-format">{FORMAT_LABEL[format]}</span>
        {status}
      </div>
      <h4>{p.tytul}</h4>

      <PostFrame kanal={p.kanal} konto={p.konto} kiedy={p.godzina} tekst={p.tekst} caly>
        <div ref={stage} className="post-stage" data-format={format}>
          {film ? (
            <video src={`${film}#t=1.8`} controls playsInline preload="metadata" aria-label={`Rolka: ${p.tytul}`} />
          ) : ready.length ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url(ready[index])} alt={`Plansza ${index + 1}: ${p.tytul}`} loading="lazy" />
          ) : drawn ? (
            <canvas ref={canvas} width={isReel ? REEL_W : SLIDE_W} height={isReel ? REEL_H : SLIDE_H} role="img" aria-label={`Podgląd (${FORMAT_LABEL[format].toLowerCase()}): ${p.tytul}`} />
          ) : p.obraz ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.obraz} alt={p.tytul} loading="lazy" />
          ) : (
            <p>Ten post nie ma jeszcze zdjęcia.</p>
          )}
        </div>
        {!film && count > 0 && (isReel || count > 1) && (
          <div className="post-stage-bar">
            {isReel && (
              <button type="button" className="inline-btn" disabled={waiting} aria-label={`${playing ? "Zatrzymaj" : "Odtwórz"}: ${p.tytul}`} onClick={play}>
                {waiting ? "Wczytuję…" : playing ? "Zatrzymaj" : "Odtwórz"}
              </button>
            )}
            {!playing && <Steps index={index} count={count} label={isReel ? "Ujęcie" : "Plansza"} onGo={setAt} />}
          </div>
        )}
      </PostFrame>

      {problem && (
        <p role="alert" className="content-post-hint">
          {problem}
        </p>
      )}
      <PostExport post={p} media={media}>
        {isReel && drawn && (
          <button type="button" className="button-secondary inline-btn" aria-label={`Zrób film: ${p.tytul}`} onClick={onEdit}>
            Zrób film do pobrania
          </button>
        )}
        {!isReel && drawn && (
          <button type="button" className="button-secondary inline-btn" disabled={waiting} aria-label={`Pobierz gotową grafikę: ${p.tytul}`} onClick={save}>
            {waiting ? "Przygotowuję…" : scenes.length > 1 ? `Pobierz grafiki (${scenes.length})` : "Pobierz grafikę"}
          </button>
        )}
      </PostExport>
      {p.uwaga && <p className="content-post-hint">Sprawdź: {p.uwaga}</p>}
      {problems.map((x) => (
        <p key={x} className="content-post-hint">
          {x}
        </p>
      ))}
      <div className="post-preview-actions">
        <button type="button" className={p.zatwierdzony ? "button-secondary" : undefined} disabled={!p.zatwierdzony && problems.length > 0} aria-label={`${p.zatwierdzony ? "Cofnij zatwierdzenie" : "Zatwierdź"}: ${p.tytul}`} onClick={onApprove}>
          {p.zatwierdzony ? "Cofnij zatwierdzenie" : "Zatwierdź"}
        </button>
        <button type="button" className="button-secondary" aria-label={`Zmień: ${p.tytul}`} onClick={onEdit}>
          Zmień
        </button>
      </div>
    </article>
  );
}
