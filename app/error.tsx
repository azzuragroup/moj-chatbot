"use client";

import { useEffect } from "react";

/** Gdy strona się nie wczyta: spokojny komunikat po polsku i przycisk do ponownej próby. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Szczegóły tylko w konsoli przeglądarki, nie na ekranie.
    console.error(error);
  }, [error]);

  return (
    <div className="state-page" role="alert">
      <h1>Nie udało się wczytać tej strony</h1>
      <p>To zwykle chwilowy problem z połączeniem albo z serwerem. Spróbuj ponownie za chwilę.</p>
      <div className="state-page-actions">
        <button type="button" onClick={() => retry()}>
          Spróbuj ponownie
        </button>
        <a className="btn" href="/">
          Wróć na stronę główną
        </a>
      </div>
    </div>
  );
}
