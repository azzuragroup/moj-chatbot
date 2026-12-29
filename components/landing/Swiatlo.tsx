"use client";

import { useEffect, useRef } from "react";
import { dymek, gotowyDom, karty, koperty, szkielet, telefon, wykres } from "./ksztalty";

/**
 * Tło strony głównej: punkty światła układają się w kształt widocznej sekcji, a tło łagodnie
 * przechodzi w następny kolor. Pilnuje też, która sekcja jest na ekranie (data-scena
 * na otoczeniu – kolory tekstu są w CSS). Nie pobiera żadnych danych.
 * Przy ograniczonych animacjach w systemie rysuje tylko nieruchomy kształt.
 */
type Barwy = { tlo: string; punkt: string; poswiata: string };

const CIEMNA = "32, 146, 214, 0.42";
const JASNA = "255, 255, 255, 0.95";
/** `x`: gdzie na szerokim ekranie stoi środek kształtu (za oknem z przykładem, raz po prawej, raz po lewej). */
const SCENY: { ksztalt: (n: number) => number[]; x: number; barwy: Barwy }[] = [
  { ksztalt: szkielet, x: 0.72, barwy: { tlo: "#1a1a1a", punkt: "#2f9fe0", poswiata: CIEMNA } },
  { ksztalt: dymek, x: 0.705, barwy: { tlo: "#082d49", punkt: "#3fa6e2", poswiata: CIEMNA } },
  { ksztalt: karty, x: 0.28, barwy: { tlo: "#cfe8f9", punkt: "#0b76b8", poswiata: JASNA } },
  { ksztalt: koperty, x: 0.715, barwy: { tlo: "#086aa9", punkt: "#93cff3", poswiata: CIEMNA } },
  { ksztalt: telefon, x: 0.32, barwy: { tlo: "#082d49", punkt: "#3fa6e2", poswiata: CIEMNA } },
  { ksztalt: wykres, x: 0.68, barwy: { tlo: "#e9f4fc", punkt: "#0b76b8", poswiata: JASNA } },
  { ksztalt: gotowyDom, x: 0.73, barwy: { tlo: "#1a1a1a", punkt: "#2f9fe0", poswiata: CIEMNA } },
];
const OSTATNIA = SCENY.length - 1;

const RUCH = 1900; // układanie punktów w nowy kształt (ms)
const KOLOR = 950; // przejście tła w nowy kolor (ms)
const wygladz = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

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
    // Stałe losowe wartości na punkt: opóźnienie, wychylenie w locie, wielkość.
    const los = Float32Array.from({ length: n * 3 }, () => Math.random());
    const od = Float32Array.from({ length: n * 3 }, () => (Math.random() - 0.5) * 4);
    const poz = Float32Array.from(od);

    let w = 0;
    let h = 0;
    let dpr = 1;
    let scena = 0;
    let poprzednia = 0;
    let start = performance.now();
    let klatka = 0;
    let widac = true;
    let mysz = 0;
    let obrot = 0;
    let cyTeraz = 0;
    let cyOd = 0;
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
      const { barwy } = SCENY[scena];
      const waski = w < 900;
      const cx = waski ? w * 0.5 : w * SCENY[scena].x;
      const skala = waski ? Math.min(w * 0.34, h * 0.17) * (scena === 0 ? 1.35 : 1) : Math.min(w * (scena === 0 || scena === OSTATNIA ? 0.2 : w < 1200 ? 0.26 : 0.3), h * 0.42);
      let cy = h * 0.5;
      if (waski) {
        // Na telefonie kształt stoi nad nagłówkiem i odjeżdża razem z nim, więc nie zasłania tekstu.
        const nagl = teksty[scena]?.getBoundingClientRect().top ?? h;
        cy = scena === 0 ? Math.max(h * 0.66, (teksty[0]?.getBoundingClientRect().bottom ?? 0) + skala * 1.05) : Math.min(h * 0.26, nagl - skala * 1.25);
        const e = wygladz(Math.min(1, minelo / KOLOR));
        cy += (Math.max(cyOd, -skala) - cy) * (1 - e);
      }
      cyTeraz = cy;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = SCENY[poprzednia].barwy.tlo;
      ctx.fillRect(0, 0, w, h);
      const k = Math.min(1, minelo / KOLOR);
      // Nowy kolor rozlewa się kołem od środka kształtu.
      ctx.fillStyle = barwy.tlo;
      if (k < 1) {
        ctx.beginPath();
        ctx.arc(cx, cy, wygladz(k) * Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)), 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(0, 0, w, h);

      // Poświata za kształtem.
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, skala * 2.3);
      const [cr, cg, cb] = barwy.poswiata.split(",");
      g.addColorStop(0, `rgba(${barwy.poswiata})`);
      g.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
      ctx.globalAlpha = wygladz(k);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = barwy.punkt;

      if (!spokojnie) obrot += (mysz * 0.18 - obrot) * 0.05;
      const kat = (scena === 0 || scena === OSTATNIA ? 0.62 : 0.1) + (spokojnie ? 0 : Math.sin(teraz / 5200) * 0.16) + obrot;
      const c = Math.cos(kat);
      const s = Math.sin(kat);
      const pion = 0.2;
      const cel = cele[scena];

      for (let i = 0; i < n; i++) {
        const j = i * 3;
        const t = Math.max(0, Math.min(1, (minelo - los[j] * 500) / (RUCH - 500)));
        const e = wygladz(t);
        const lot = Math.sin(t * Math.PI) * 0.3;
        const x0 = od[j] + (cel[j] - od[j]) * e + (los[j + 1] - 0.5) * lot;
        const y0 = od[j + 1] + (cel[j + 1] - od[j + 1]) * e + (los[j + 2] - 0.5) * lot;
        const z0 = od[j + 2] + (cel[j + 2] - od[j + 2]) * e + (los[j] - 0.5) * lot;
        poz[j] = x0;
        poz[j + 1] = y0;
        poz[j + 2] = z0;
        const x = x0 * c - z0 * s;
        const z = x0 * s + z0 * c;
        const y = y0 * (1 - pion * 0.1) + z * pion;
        const p = 3.4 / (3.4 - z);
        const r = (1.25 + los[j + 2] * 1.15) * p;
        ctx.globalAlpha = Math.max(0.34, Math.min(1, 0.72 + z * 0.4));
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
      scena = nr;
      od.set(poz);
      cyOd = cyTeraz;
      start = performance.now();
      box.dataset.scena = String(nr);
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
