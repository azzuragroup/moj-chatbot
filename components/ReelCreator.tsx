"use client";

import { useEffect, useRef, type RefObject } from "react";
import { COLORS, FONTS, reelLength, STYLES, TEMPOS, withLength, withStyle, withTempo, type Format, type OwnColors, type Reel, type StyleId, type Tempo } from "@/lib/contentPlanCore";
import { drawReel, REEL_H, REEL_W, type ReelAsset } from "@/lib/reelDraw";
import { drawSlide, SLIDE_H, SLIDE_W } from "@/lib/slideDraw";
import { firstMoment, FONT_CHOICES, layerColors, paletteOf, reelStyle, type Look } from "./reelStyle";

const LAYERS: [keyof OwnColors, string][] = [["tlo", "Tło"], ["akcent", "Wyróżnienie"], ["napis", "Napisy"]];
const TEMPO_LABEL: Record<Tempo, string> = { spokojne: "Spokojne", zwykle: "Zwykłe", dynamiczne: "Dynamiczne" };

/** Czy rolka ma ten styl. Długość scen i miejsce napisów można potem zmienić po swojemu. */
function has(reel: Reel, id: StyleId) {
  const x = withStyle(reel, id);
  return x.kolor === reel.kolor && x.tempo === reel.tempo && x.drobne === reel.drobne && x.sceny.every((s, i) => s.efekt === reel.sceny[i].efekt);
}

/** Kreator wyglądu: gotowe style z podglądem na zdjęciach z tego posta, a pod nimi kolory, tempo i wielkość napisów. */
export default function ReelCreator({ reel, format, look, assets, fresh, disabled, onStyle, onChange }: {
  reel: Reel;
  format: Format;
  look: Look;
  assets: RefObject<Map<string, ReelAsset>>;
  /** Rośnie, gdy wczytało się kolejne zdjęcie albo kroje pisma. */
  fresh: number;
  disabled: boolean;
  onStyle: (next: Reel, nazwa: string) => void;
  onChange: (change: Partial<Reel>) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const isReel = format === "rolka";
  // Grafika się nie rusza, więc styl oparty na ruchu ma sens tylko w rolce.
  const styles = STYLES.filter((x) => isReel || x.id !== "dynamiczna");
  const colors = paletteOf(look);
  const total = reelLength(reel.sceny);
  const layers = layerColors(look, reel);

  // Miniatury rysuje ta sama funkcja co film. Chwila przerwy, żeby nie rysować ich po każdej literze.
  useEffect(() => {
    const id = setTimeout(() => {
      const big = document.createElement("canvas");
      big.width = isReel ? REEL_W : SLIDE_W;
      big.height = isReel ? REEL_H : SLIDE_H;
      const small = document.createElement("canvas");
      small.width = 108;
      small.height = 192;
      const ctx = big.getContext("2d")!;
      for (const target of box.current?.querySelectorAll("canvas") ?? []) {
        const next = withStyle(reel, target.dataset.style as StyleId);
        const style = reelStyle(look, next);
        const first = next.sceny[0];
        if (!first) continue;
        if (isReel) drawReel(ctx, next, assets.current, Math.min(first.sekundy * 0.9, firstMoment(next.sceny, 0) + 1), style, small);
        else drawSlide(ctx, first, next.napisy, assets.current.get(first.plik), style, { index: 0, count: format === "post" ? 1 : next.sceny.length });
        const out = target.getContext("2d")!;
        out.imageSmoothingQuality = "high";
        out.drawImage(big, 0, 0, target.width, target.height);
      }
    }, 300);
    return () => clearTimeout(id);
  }, [reel, format, isReel, look, assets, fresh]);

  return (
    <section className="reel-box" aria-label="Kreator wyglądu">
      <h4>Kreator wyglądu</h4>
      <p className="note">Wybierz styl albo ustaw własne kolory i czcionkę. Zdjęcia, napisy i opis zostają.</p>
      <div ref={box} className="reel-styles">
        {styles.map((x) => (
          <button key={x.id} type="button" className="button-secondary" aria-pressed={has(reel, x.id)} disabled={disabled} onClick={() => onStyle(withStyle(reel, x.id), x.nazwa)}>
            <canvas data-style={x.id} width={216} height={isReel ? 384 : 270} aria-hidden="true" />
            {x.nazwa}
          </button>
        ))}
      </div>
      <div className="reel-row" role="group" aria-label="Kolory">
        <strong>Kolory</strong>
        {COLORS.map((key) => (
          <button key={key} type="button" className="button-secondary inline-btn reel-color" aria-pressed={!reel.barwy && (reel.kolor ?? "firmowe") === key} disabled={disabled} onClick={() => onChange({ kolor: key, barwy: undefined })}>
            <span aria-hidden="true" style={{ background: `linear-gradient(135deg, ${colors[key].probka[0]} 50%, ${colors[key].probka[1]} 50%)` }} />
            {colors[key].nazwa}
          </button>
        ))}
      </div>
      <div className="reel-row" role="group" aria-label="Własne kolory">
        <strong>Własne kolory</strong>
        {LAYERS.map(([key, label]) => (
          <label key={key} className="reel-picker">
            <input type="color" value={layers[key]} disabled={disabled} onChange={(e) => onChange({ barwy: { ...reel.barwy, [key]: e.target.value } })} />
            {label}
          </label>
        ))}
        {reel.barwy && (
          <button type="button" className="button-secondary inline-btn" disabled={disabled} onClick={() => onChange({ barwy: undefined })}>
            Przywróć
          </button>
        )}
      </div>
      <div className="reel-row" role="group" aria-label="Czcionka">
        <strong>Czcionka</strong>
        {[undefined, ...FONTS].map((key) => (
          <button key={key ?? "firmowa"} type="button" className="button-secondary inline-btn" aria-pressed={reel.kroj === key} disabled={disabled} style={key && { fontFamily: FONT_CHOICES[key].family }} onClick={() => onChange({ kroj: key })}>
            {key ? FONT_CHOICES[key].nazwa : "Firmowa"}
          </button>
        ))}
      </div>
      {isReel && (
        <div className="reel-row" role="group" aria-label="Tempo">
          <strong>Tempo</strong>
          {TEMPOS.map((key) => (
            <button key={key} type="button" className="button-secondary inline-btn" aria-pressed={(reel.tempo ?? "zwykle") === key} disabled={disabled} onClick={() => onChange({ tempo: key, sceny: withTempo(reel.sceny, key) })}>
              {TEMPO_LABEL[key]}
            </button>
          ))}
        </div>
      )}
      {isReel && (
        <label className="reel-length">
          <strong>Długość filmu</strong>
          <input
            type="range"
            min={Math.max(5, reel.sceny.length)}
            max={Math.max(60, Math.ceil(total))}
            step={1}
            value={Math.round(total)}
            aria-valuetext={`${Math.round(total)} sekund`}
            disabled={disabled}
            onChange={(e) => onChange({ sceny: withLength(reel.sceny, Number(e.target.value)) })}
          />
          <span>{Math.round(total)} s</span>
        </label>
      )}
      <div className="reel-row" role="group" aria-label="Wielkość napisów">
        <strong>Napisy</strong>
        {[true, false].map((key) => (
          <button key={String(key)} type="button" className="button-secondary inline-btn" aria-pressed={Boolean(reel.drobne) === key} disabled={disabled} onClick={() => onChange({ drobne: key })}>
            {key ? "Mniejsze" : "Zwykłe"}
          </button>
        ))}
      </div>
    </section>
  );
}
