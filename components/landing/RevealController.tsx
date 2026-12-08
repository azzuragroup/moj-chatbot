"use client";

import { useEffect } from "react";

/**
 * Płynne wejście sekcji przy przewijaniu (strona powitalna). Ukrywa tylko elementy, których
 * jeszcze nie widać na ekranie, i pokazuje je, gdy się zbliżą – więc nic nie znika na oczach
 * i bez JavaScriptu wszystko jest widoczne. Przy ograniczonych animacjach w systemie nic nie robi.
 * Rodzaj ruchu wybiera atrybut data-reveal (style w app/globals.css, sekcja „Strona powitalna”).
 */
export default function RevealController() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!("IntersectionObserver" in window)) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-shown", "true");
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );

    const limit = window.innerHeight * 0.9;
    document.querySelectorAll<HTMLElement>(".lp [data-reveal]").forEach((el) => {
      if (el.getBoundingClientRect().top < limit) return; // już widoczny – zostaje bez zmian
      el.setAttribute("data-shown", "false");
      io.observe(el);
    });

    return () => io.disconnect();
  }, []);

  return null;
}
