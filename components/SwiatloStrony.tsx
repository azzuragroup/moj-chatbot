"use client";

import { useEffect, useRef } from "react";
import { cel, dymek, globus, kartka, karty, koperty, ksiazka, osoba, tarcza, telefon, wykres, zegar } from "./landing/ksztalty";
import type { NavIcon } from "./nav";

/**
 * Ten sam pomysł co na stronie głównej (landing/Swiatlo.tsx): punkty światła układają się przy tytule w kształt
 * pasujący do zakładki. Sama ozdoba: nie pobiera danych, a przy ograniczonych animacjach stoi nieruchomo.
 */
const KSZTALTY: Record<NavIcon, (n: number) => number[]> = {
  chat: dymek,
  history: zegar,
  knowledge: ksiazka,
  analyze: dymek,
  triage: koperty,
  compare: karty,
  missions: cel,
  briefings: wykres,
  travel: globus,
  planner: telefon,
  articles: kartka,
  profile: osoba,
  security: tarcza,
  panel: tarcza,
};

const N = 1300;
const RUCH = 1700;

export default function SwiatloStrony({ icon }: { icon: NavIcon }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const spokojnie = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const punkty = KSZTALTY[icon](N);
    const los = Float32Array.from({ length: N * 3 }, () => Math.random());
    const start = performance.now();
    let klatka = 0;
    let ostatnia = 0;
    let widac = false;
    let kolor = "";

    const rysuj = (teraz: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = kolor;
      const skala = Math.min(w / 2.7, h / 2.35);
      const kat = 0.32 + (spokojnie ? 0 : Math.sin(teraz / 4200) * 0.34);
      const c = Math.cos(kat);
      const s = Math.sin(kat);
      for (let i = 0; i < N; i++) {
        const j = i * 3;
        const t = spokojnie ? 1 : Math.max(0, Math.min(1, (teraz - start - los[j] * 500) / (RUCH - 500)));
        const e = 1 - Math.pow(1 - t, 3);
        const r0 = (k: number) => (los[j + k] - 0.5) * 3.4 * (1 - e) + punkty[j + k] * e;
        const x0 = r0(0);
        const z0 = r0(2);
        const x = x0 * c - z0 * s;
        const z = x0 * s + z0 * c;
        const y = r0(1) + z * 0.14;
        const p = 3.4 / (3.4 - z);
        const r = (0.9 + los[j + 2] * 0.9) * p;
        ctx.globalAlpha = Math.max(0.3, Math.min(1, 0.7 + z * 0.45)) * Math.min(1, t * 2);
        ctx.fillRect(w / 2 + x * skala * p - r / 2, h / 2 + y * skala * p - r / 2, r, r);
      }
    };

    const petla = (teraz: number) => {
      klatka = 0;
      if (!widac || document.hidden) return;
      // Około 30 klatek na sekundę wystarcza i nie obciąża komputera.
      if (teraz - ostatnia > 30) {
        ostatnia = teraz;
        rysuj(teraz);
      }
      klatka = requestAnimationFrame(petla);
    };
    const rusz = () => {
      if (spokojnie) rysuj(performance.now());
      else if (!klatka) klatka = requestAnimationFrame(petla);
    };
    const barwa = () => {
      kolor = getComputedStyle(canvas).color;
      rusz();
    };

    const naEkranie = new IntersectionObserver(([wpis]) => {
      widac = wpis.isIntersecting;
      rusz();
    });
    naEkranie.observe(canvas);
    const ro = new ResizeObserver(rusz);
    ro.observe(canvas);
    // Zmiana motywu zmienia kolor punktów.
    const motyw = new MutationObserver(barwa);
    motyw.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", rusz);
    barwa();
    return () => {
      cancelAnimationFrame(klatka);
      naEkranie.disconnect();
      ro.disconnect();
      motyw.disconnect();
      document.removeEventListener("visibilitychange", rusz);
    };
  }, [icon]);

  return <canvas ref={ref} className="page-light" aria-hidden="true" />;
}
