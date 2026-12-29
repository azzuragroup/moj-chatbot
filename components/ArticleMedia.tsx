"use client";

import { useEffect, useState } from "react";
import type { ArticlePhoto, Diagram, Graphics, SavedArticle } from "@/lib/articlesCore";
import { headingsForGraphics } from "@/lib/articlesCore";
import { loadPhotos, messageOf, photoTopic, photoUrl, type Photo } from "./artykulyApi";
import { drawDiagram } from "./schemat";

/** Adres podglądu pliku z pamięci przeglądarki. */
function useBlobUrl(load: () => Promise<Blob> | undefined, key: string) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let made = "";
    let gone = false;
    load()
      ?.then((b) => {
        if (gone) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
    // Rysujemy od nowa tylko wtedy, gdy zmieni się treść grafiki.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return url;
}

export function DiagramImage({ d }: { d: Diagram }) {
  const url = useBlobUrl(() => drawDiagram(d), JSON.stringify(d));
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={d.alt} width={1200} height={750} /> : <span className="art-img-wait">Rysuję schemat…</span>;
}

export function PhotoImage({ z }: { z: ArticlePhoto }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photoUrl(z.plik)} alt={z.alt} width={1200} height={675} loading="lazy" className="art-photo" />;
}

/** Grafiki pod śródtytułem (pusty = grafika główna) do podglądu artykułu. */
export function Figures({ h2, grafiki }: { h2: string; grafiki?: Graphics }) {
  return (
    <>
      {grafiki?.zdjecia
        .filter((z) => z.h2 === h2)
        .map((z) => (
          <figure key={z.plik}>
            <PhotoImage z={z} />
          </figure>
        ))}
      {h2 &&
        grafiki?.schematy
          .filter((d) => d.h2 === h2)
          .map((d) => (
            <figure key={d.tytul}>
              <DiagramImage d={d} />
            </figure>
          ))}
    </>
  );
}

const EMPTY: Graphics = { zdjecia: [], schematy: [], kategorie: [], marki: [], tagi: [] };

/** Zmiana grafik: opis, miejsce, inne zdjęcie, tylko z folderu „Materiały”. */
export default function ArticleMedia({
  article,
  tytul,
  disabled,
  onChange,
  onRedo,
}: {
  article: SavedArticle;
  tytul: string;
  disabled: boolean;
  onChange: (g: Graphics) => void;
  onRedo: () => void;
}) {
  const g = article.grafiki ?? EMPTY;
  const headings = headingsForGraphics(article.tekst);
  // Które miejsce zmieniamy: numer zdjęcia albo „nowe”.
  const [slot, setSlot] = useState<number | "nowe" | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [page, setPage] = useState(0);
  const [note, setNote] = useState("");
  const cover = g.zdjecia.some((z) => !z.h2);

  async function browse(strona: number) {
    setNote("Szukam zdjęć…");
    try {
      const list = await loadPhotos({ tytul, fraza: article.fraza, produkt: article.produkt ?? "", tresc: photoTopic(article.tekst) }, strona);
      setPhotos(list);
      setPage(strona);
      setNote(list.length ? "" : "Nie ma zdjęć do tego tematu.");
    } catch (e) {
      setNote(messageOf(e));
    }
  }

  function openSlot(s: number | "nowe") {
    setSlot(s);
    if (!photos.length) void browse(0);
  }

  function use(plik: string) {
    if (slot === null) return;
    const free = headings.find((h) => ![...g.zdjecia, ...g.schematy].some((x) => x.h2 === h)) ?? headings[0] ?? "";
    // Opis starego zdjęcia nie pasuje do nowego, więc trzeba go wpisać.
    const next: ArticlePhoto = { plik, alt: "", h2: slot === "nowe" ? (cover ? free : "") : g.zdjecia[slot].h2 };
    onChange({ ...g, zdjecia: slot === "nowe" ? [...g.zdjecia, next] : g.zdjecia.map((z, i) => (i === slot ? next : z)) });
    setSlot(null);
  }

  const setPhoto = (i: number, change: Partial<ArticlePhoto>) => onChange({ ...g, zdjecia: g.zdjecia.map((z, j) => (j === i ? { ...z, ...change } : z)) });

  return (
    <div className="card art-media">
      <div className="art-top">
        <h3>Grafiki</h3>
        <button type="button" className="button-secondary inline-btn" disabled={disabled} onClick={onRedo}>
          Dobierz od nowa
        </button>
        <button type="button" className="button-secondary inline-btn" disabled={disabled || g.zdjecia.length >= 6} onClick={() => openSlot("nowe")}>
          Dodaj zdjęcie
        </button>
      </div>
      <ul className="art-media-list">
        {g.zdjecia.map((z, i) => (
          <li key={z.plik}>
            <PhotoImage z={z} />
            <label>
              Miejsce
              <select value={z.h2} disabled={disabled} onChange={(e) => setPhoto(i, { h2: e.target.value })}>
                <option value="">Grafika główna</option>
                {headings.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
            <label>
              Opis zdjęcia (alt)
              <input value={z.alt} maxLength={300} disabled={disabled} placeholder="Co widać na zdjęciu" onChange={(e) => setPhoto(i, { alt: e.target.value })} />
            </label>
            <div className="art-row-buttons">
              <button type="button" className="button-secondary inline-btn" disabled={disabled} onClick={() => openSlot(i)}>
                Inne zdjęcie
              </button>
              <button type="button" className="button-secondary inline-btn" disabled={disabled} onClick={() => onChange({ ...g, zdjecia: g.zdjecia.filter((_, j) => j !== i) })}>
                Usuń
              </button>
            </div>
          </li>
        ))}
        {g.schematy.map((d, i) => (
          <li key={d.tytul}>
            <DiagramImage d={d} />
            <span className="note">Schemat pod: {d.h2}</span>
            <button type="button" className="button-secondary inline-btn" disabled={disabled} onClick={() => onChange({ ...g, schematy: g.schematy.filter((_, j) => j !== i) })}>
              Usuń schemat
            </button>
          </li>
        ))}
      </ul>
      {slot !== null && (
        <div className="art-picker">
          <div className="art-photos">
            {photos.map((p) => (
              <button key={p.plik} type="button" onClick={() => use(p.plik)} aria-label={`Wybierz zdjęcie ${p.plik.split("/").at(-1)}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.mini} alt="" />
              </button>
            ))}
          </div>
          <div className="art-top">
            {photos.length > 0 && (
              <button type="button" className="button-secondary inline-btn" onClick={() => browse(page + 1)}>
                Pokaż kolejne
              </button>
            )}
            <button type="button" className="button-secondary inline-btn" onClick={() => setSlot(null)}>
              Zamknij
            </button>
          </div>
        </div>
      )}
      {note && (
        <p className="note" role="status">
          {note}
        </p>
      )}
      {[...g.kategorie, ...g.marki, ...g.tagi].length > 0 && (
        <p className="note">
          Kategorie: {g.kategorie.join(", ") || "Poradniki"}
          {g.marki.length > 0 && `. Marka: ${g.marki.join(", ")}`}
          {g.tagi.length > 0 && `. Tagi: ${g.tagi.join(", ")}`}.
        </p>
      )}
    </div>
  );
}
