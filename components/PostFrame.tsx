"use client";

import { useState } from "react";
import { CHANNEL_LABEL, type Channel } from "@/lib/contentPlanCore";

const LONG = 150;

/** Wpis tak, jak zobaczy go odbiorca: profil, zdjęcie albo film i opis. Na LinkedIn i Facebooku opis jest nad zdjęciem. */
export default function PostFrame({ kanal, konto, kiedy, tekst, caly = false, children }: { kanal: Channel; konto: string; kiedy: string; tekst: string; /** Od razu cały opis, bez rozwijania. */ caly?: boolean; children: React.ReactNode }) {
  const [more, setMore] = useState(false);
  const long = !caly && (tekst.length > LONG || tekst.split("\n").length > 3);
  const above = kanal === "linkedin" || kanal === "facebook";
  const wood = /dragonwood/i.test(konto);
  const caption = (
    <div className="post-frame-text">
      <p data-more={more || !long}>
        {!above && tekst && <strong>{konto} </strong>}
        {tekst || <span className="note">Ten post nie ma jeszcze opisu.</span>}
      </p>
      {long && (
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "Zwiń opis" : "Pokaż cały opis"}
        </button>
      )}
    </div>
  );
  return (
    <div className="post-frame">
      <div className="post-frame-head">
        <span className="post-frame-avatar" data-wood={wood} aria-hidden="true">
          {wood ? "D" : "A"}
        </span>
        <span>
          <strong>{konto}</strong>
          <span>
            {CHANNEL_LABEL[kanal]}, {kiedy}
          </span>
        </span>
      </div>
      {above && caption}
      {children}
      {!above && caption}
    </div>
  );
}
