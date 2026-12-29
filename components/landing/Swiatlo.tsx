"use client";

import { useEffect, useRef } from "react";
import { dymek, gotowyDom, karty, koperty, szkielet, telefon, wykres } from "./ksztalty";

/**
 * Tło strony głównej: kolory z prezentacji (grafit, niebieski, granat) i punkty światła, które układają się w kształt widocznej sekcji.
 * Pilnuje też, która sekcja jest na ekranie. Nie pobiera żadnych danych.
 * Przy ograniczonych animacjach w systemie rysuje tylko nieruchomy kształt.
 */
type Barwa = { tlo: number[]; punkt: string };
const GRAFIT: Barwa = { tlo: [26, 26, 26], punkt: "#2f9fe0" };
const NIEBIESKI: Barwa = { tlo: [10, 79, 128], punkt: "#6cbdec" };
const GRANAT: Barwa = { tlo: [8, 45, 73], punkt: "#3fa6e2" };
/** `x`: gdzie na szerokim ekranie stoi środek kształtu (za oknem z przykładem, raz po prawej, raz po lewej). */
const SCENY: { ksztalt: (n: number) => number[]; x: number; barwa: Barwa }[] = [
  { ksztalt: szkielet, x: 0.72, barwa: GRAFIT },
  { ksztalt: dymek, x: 0.705, barwa: NIEBIESKI },
  { ksztalt: karty, x: 0.28, barwa: GRANAT },
  { ksztalt: koperty, x: 0.715, barwa: NIEBIESKI },
  { ksztalt: telefon, x: 0.32, barwa: GRANAT },
  { ksztalt: wykres, x: 0.68, barwa: NIEBIESKI },
  { ksztalt: gotowyDom, x: 0.73, barwa: GRAFIT },
];
const OSTATNIA = SCENY.length - 1;

const ZNIKA = 300; // poprzedni kształt znika (ms), potem następny pojawia się w swoim miejscu
const WCHODZI = 900;
const KOLOR = 1400; // tło powoli jaśnieje albo ciemnieje (ms)

export default function Swiatlo() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const box = canvas?.closest<HTMLElement>("[data-scena]");
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !box || !ctx) return;

    const spokojnie = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const n = window.innerWidth < 900 ? 1500 : 4200;
    const cele = SCENY.map((s) => s.ksztalt(n));
    const wielkosc = Float32Array.from({ length: n }, () => 1.25 + Math.random() * 1.15);

    let w = 0;
    let h = 0;
    let dpr = 1;
    let scena = 0;
    let poprzednia = 0;
    let start = performance.now() - ZNIKA;
    let tloOd = GRAFIT.tlo;
    let tloTeraz = GRAFIT.tlo;
    let klatka = 0;
    let widac = true;
    let mysz = 0;
    let obrot = 0;
    const teksty = SCENY.map((_, i) => box.querySelector(`[data-nr="${i}"] .ai-tekst`));

    const rozmiar = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      // Zmiana rozmiaru czyści płótno na czarno, więc od razu rysujemy je na nowo.
      rysuj(performance.now());
    };

    function rysuj(teraz: number) {
      if (!ctx) return;
      const minelo = spokojnie ? 1e6 : teraz - start;
      const nr = minelo < ZNIKA ? poprzednia : scena;
      const moc = minelo < ZNIKA ? 1 - minelo / ZNIKA : Math.min(1, (minelo - ZNIKA) / WCHODZI);
      const waski = w < 900;
      const cx = waski ? w * 0.5 : w * SCENY[nr].x;
      const skala = waski ? Math.min(w * 0.34, h * 0.17) * (nr === 0 ? 1.35 : 1) : Math.min(w * (nr === 0 || nr === OSTATNIA ? 0.2 : w < 1200 ? 0.26 : 0.3), h * 0.42);
      let cy = h * 0.5;
      if (waski) {
        // Na telefonie kształt stoi nad nagłówkiem i odjeżdża razem z nim, więc nie zasłania tekstu.
        const nagl = teksty[nr]?.getBoundingClientRect().top ?? h;
        cy = nr === 0 ? Math.max(h * 0.66, (teksty[0]?.getBoundingClientRect().bottom ?? 0) + skala * 1.05) : Math.min(h * 0.26, nagl - skala * 1.25);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      const t = Math.min(1, minelo / KOLOR);
      const e = t * t * (3 - 2 * t);
      tloTeraz = SCENY[scena].barwa.tlo.map((v, i) => tloOd[i] + (v - tloOd[i]) * e);
      ctx.fillStyle = `rgb(${tloTeraz.map(Math.round).join(", ")})`;
      ctx.fillRect(0, 0, w, h);

      // Poświata za kształtem.
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, skala * 2.3);
      g.addColorStop(0, "rgba(32, 146, 214, 0.36)");
      g.addColorStop(1, "rgba(32, 146, 214, 0)");
      ctx.globalAlpha = moc;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = SCENY[nr].barwa.punkt;

      if (!spokojnie) obrot += (mysz * 0.18 - obrot) * 0.05;
      const kat = (nr === 0 || nr === OSTATNIA ? 0.62 : 0.1) + (spokojnie ? 0 : Math.sin(teraz / 5200) * 0.16) + obrot;
      const c = Math.cos(kat);
      const s = Math.sin(kat);
      const pion = 0.2;
      const cel = cele[nr];

      for (let i = 0; i < n; i++) {
        const j = i * 3;
        const x0 = cel[j];
        const y0 = cel[j + 1];
        const z0 = cel[j + 2];
        const x = x0 * c - z0 * s;
        const z = x0 * s + z0 * c;
        const y = y0 * (1 - pion * 0.1) + z * pion;
        const p = 3.4 / (3.4 - z);
        const r = wielkosc[i] * p;
        ctx.globalAlpha = moc * Math.max(0.34, Math.min(1, 0.72 + z * 0.4));
        ctx.fillRect(cx + x * skala * p - r / 2, cy + y * skala * p - r / 2, r, r);
      }
      ctx.globalAlpha = 1;
    }

    const petla = (teraz: number) => {
      klatka = 0;
      if (!widac || document.hidden) return;
      rysuj(teraz);
      klatka = requestAnimationFrame(petla);
    };
    const rusz = () => {
      if (!spokojnie && !klatka) klatka = requestAnimationFrame(petla);
    };

    const zmien = (nr: number) => {
      if (nr === scena) return;
      poprzednia = scena;
      tloOd = tloTeraz;
      scena = nr;
      start = performance.now();
      if (spokojnie) rysuj(start);
    };

    // Aktywna jest sekcja, która przecina środek ekranu.
    const sekcje = [...box.querySelectorAll<HTMLElement>("[data-nr]")];
    const io = new IntersectionObserver(
      (wpisy) => {
        for (const wpis of wpisy) {
          if (!wpis.isIntersecting) continue;
          wpis.target.setAttribute("data-widac", "true");
          zmien(Number((wpis.target as HTMLElement).dataset.nr));
        }
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    sekcje.forEach((x) => io.observe(x));
    const naEkranie = new IntersectionObserver(([wpis]) => {
      widac = wpis.isIntersecting;
      rusz();
    });
    naEkranie.observe(canvas);

    const ruchMyszy = (e: PointerEvent) => {
      mysz = e.clientX / window.innerWidth - 0.5;
    };
    const ro = new ResizeObserver(rozmiar);
    ro.observe(canvas);
    window.addEventListener("pointermove", ruchMyszy, { passive: true });
    document.addEventListener("visibilitychange", rusz);
    const przewiniecie = () => {
      if (spokojnie) rysuj(performance.now());
    };
    window.addEventListener("scroll", przewiniecie, { passive: true });
    box.dataset.gotowe = "true";
    rozmiar();
    rusz();

    return () => {
      cancelAnimationFrame(klatka);
      io.disconnect();
      naEkranie.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", ruchMyszy);
      window.removeEventListener("scroll", przewiniecie);
      document.removeEventListener("visibilitychange", rusz);
    };
  }, []);

  return <canvas ref={ref} className="ai-canvas" aria-hidden="true" />;
}
