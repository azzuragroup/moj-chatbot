"use client";

import { useState } from "react";
import { fileKey, FORMAT_LABEL, formatOf, isVideo, visibleScenes, type ContentPost } from "@/lib/contentPlanCore";

type Media = Record<string, string>;

/** Jeden plik: od razu link. Kilka: rozwijana lista z podglądem. */
function Files({ names, media, one, many, title }: { names: string[]; media: Media; one: string; many: string; title: string }) {
  const url = (name: string) => media[fileKey(name)];
  // Plik z serwera zapisuje się pod swoją nazwą także w wersji online.
  const save = (name: string) => (url(name)?.startsWith("/api/") ? `${url(name)}&pobierz=1` : url(name));
  if (!names.length) return null;
  if (names.length === 1) {
    return (
      <a className="post-export-link" href={save(names[0])} download={names[0]} aria-label={`${one}: ${title}`}>
        {one}
      </a>
    );
  }
  return (
    <details>
      <summary className="post-export-link">
        {many} ({names.length})
      </summary>
      <ul>
        {names.map((name) => (
          <li key={name}>
            <a href={save(name)} download={name}>
              {isVideo(name) ? (
                <video src={`${url(name)}#t=0.8`} muted playsInline preload="none" aria-hidden="true" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={url(name)} alt="" loading="lazy" />
              )}
              {name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Post do ręki: treść do schowka, gotowy film albo grafiki i użyte zdjęcia. Niczego nie wysyła. */
export default function PostExport({ post: p, media }: { post: ContentPost; media: Media }) {
  const [note, setNote] = useState("");
  const format = formatOf(p);
  const there = (names: string[]) => [...new Set(names)].filter((n) => media[fileKey(n)]);
  const ready = there(format === "rolka" ? (p.rolka?.film ? [p.rolka.film] : []) : (p.rolka?.grafiki ?? []));
  const photos = there(p.rolka?.sceny.length ? visibleScenes(format, p.rolka.sceny).map((s) => s.plik) : (p.pliki ?? []));
  const video = photos.length === 1 && isVideo(photos[0]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(p.tekst);
      setNote("Skopiowano treść z hasztagami.");
    } catch {
      setNote("Nie udało się skopiować. Otwórz post i zaznacz tekst ręcznie.");
    }
    setTimeout(() => setNote(""), 3000);
  }

  return (
    <div className="post-export">
      <button type="button" className="button-secondary inline-btn" disabled={!p.tekst.trim()} aria-label={`Skopiuj treść: ${p.tytul}`} onClick={copy}>
        Skopiuj treść
      </button>
      <Files names={ready} media={media} title={p.tytul} one={format === "rolka" ? "Pobierz wideo" : "Pobierz grafikę"} many="Pobierz grafiki" />
      <Files names={photos} media={media} title={p.tytul} one={video ? "Pobierz film" : "Pobierz samo zdjęcie"} many="Pobierz same zdjęcia" />
      {!ready.length && photos.length > 0 && (
        <span className="plan-row-info">
          {format === "rolka" ? "Wideo" : FORMAT_LABEL[format]} do pobrania pojawi się po kliknięciu „{format === "rolka" ? "Zrób film" : format === "post" ? "Zrób grafikę" : "Zrób grafiki"}”.
        </span>
      )}
      <span role="status" className="plan-row-info">
        {note}
      </span>
    </div>
  );
}
