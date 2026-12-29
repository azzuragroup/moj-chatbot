"use client";

import { useState } from "react";
import DictateButton from "./DictateButton";
import type { ProductOption } from "./productImage";

/** Produkt bez zdjęć: zdjęcie z naszej strony albo realistyczny obraz AI. */
export default function ProductImageBox({ products, guess, disabled, onPick }: { products: ProductOption[]; guess: string; disabled: boolean; onPick: (tryb: "strona" | "ai", slug: string, pomysl: string) => void }) {
  const [slug, setSlug] = useState(guess);
  const [idea, setIdea] = useState("");
  return (
    <section className="reel-box product-image">
      <h4>Nie masz zdjęcia produktu?</h4>
      <label>
        Produkt
        <select value={slug} disabled={disabled} onChange={(e) => setSlug(e.target.value)}>
          <option value="">Wybierz produkt</option>
          {products.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.nazwa}
            </option>
          ))}
        </select>
      </label>
      <div className="reel-heading">
        <label htmlFor="obraz-pomysl">Co ma być na obrazie AI? (niekoniecznie)</label>
        <DictateButton label="co ma być na obrazie" value={idea} disabled={disabled} onText={(t) => setIdea(t.slice(0, 300))} />
      </div>
      <input id="obraz-pomysl" type="text" value={idea} maxLength={300} placeholder="Np. jasny salon z dużym oknem" disabled={disabled} onChange={(e) => setIdea(e.target.value)} />
      <div className="reel-buttons">
        <button type="button" disabled={disabled || !slug} onClick={() => onPick("ai", slug, idea.trim())}>
          Wygeneruj realistyczny obraz
        </button>
        <button type="button" className="button-secondary" disabled={disabled || !slug} onClick={() => onPick("strona", slug, "")}>
          Weź zdjęcie ze strony
        </button>
      </div>
      <p className="note">Obraz AI powstaje na wzór zdjęcia z azzuragroup.com, zwykle w mniej niż minutę. Zdjęcie ze strony jest od razu.</p>
    </section>
  );
}
