"use client";

import { useEffect, useState } from "react";
import type { Channel } from "@/lib/contentPlanCore";
import PostFrame from "./PostFrame";

type Photo = { name: string; url: string };
const TABS = [
  ["instagram", "Instagram"],
  ["linkedin", "LinkedIn"],
  ["tiktok", "TikTok"],
] as const satisfies readonly (readonly [Channel, string])[];

/** Szkic z katalogu pokazany jak gotowy wpis: zdjęcie produktu, tekst i kopiowanie. Osobno dla każdego kanału. */
export default function DraftPreview({ texts, wood, kiedy, nazwa, photos, start }: { texts: Record<"linkedin" | "instagram" | "tiktok", string>; wood: boolean; kiedy: string; nazwa: string; photos: Photo[]; /** Numer pierwszego zdjęcia, żeby wpisy obok siebie nie miały tego samego. */ start: number }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("instagram");
  const [at, setAt] = useState(start);
  // Własne zdjęcie zostaje w tej przeglądarce, niczego nie wysyłamy.
  const [own, setOwn] = useState<Photo | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => () => void (own && URL.revokeObjectURL(own.url)), [own]);
  const photo = own ?? photos[at % photos.length];
  const text = texts[tab];

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNote("Skopiowano.");
    } catch {
      setNote("Nie udało się skopiować. Zaznacz tekst ręcznie.");
    }
    setTimeout(() => setNote(""), 3000);
  }

  return (
    <div className="draft-preview">
      <div className="content-plan-filter" role="group" aria-label={`Kanał: ${nazwa}`}>
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className="button-secondary inline-btn" aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      <PostFrame key={tab} kanal={tab} konto={wood && tab === "instagram" ? "dragonwood.pl" : tab === "instagram" ? "azzuragroup" : "Azzura Group"} kiedy={kiedy} tekst={text}>
        <div className="post-stage" data-format={tab === "tiktok" ? "rolka" : "post"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <img src={photo.url} alt={`Zdjęcie do wpisu: ${nazwa}`} loading="lazy" /> : <p>Nie ma jeszcze zdjęcia tego produktu w materiałach. Dodaj swoje z komputera.</p>}
        </div>
      </PostFrame>
      {tab === "tiktok" && <p className="note">Na TikToka jest scenariusz filmu, a zdjęcie pokazuje, od czego zacząć.</p>}
      <div className="post-export">
        <button type="button" className="inline-btn" onClick={copy}>
          {tab === "tiktok" ? "Skopiuj scenariusz" : "Skopiuj treść"}
        </button>
        {photo && (
          <a className="post-export-link" href={photo.url.startsWith("/api/") ? `${photo.url}&pobierz=1` : photo.url} download={photo.name}>
            Pobierz zdjęcie
          </a>
        )}
        {!own && photos.length > 1 && (
          <button type="button" className="button-secondary inline-btn" onClick={() => setAt(at + 1)}>
            Inne zdjęcie
          </button>
        )}
        <label className="post-export-link draft-photo">
          Dodaj swoje zdjęcie
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) setOwn({ name: f.name, url: URL.createObjectURL(f) });
              e.target.value = "";
            }}
          />
        </label>
        <span role="status" className="plan-row-info">
          {note}
        </span>
      </div>
    </div>
  );
}
