/**
 * Doradca Azzury zagląda zza okna rozmowy (obrazy z przezroczystym tłem w public/ludek).
 * `bok`: wychyla się zza lewej krawędzi, na szerokim ekranie. `gora`: znad górnej krawędzi, na węższym i na telefonie.
 * Dłoń to osobny obraz, bo leży na krawędzi okna, a reszta postaci jest za nim.
 * Sama ozdoba, więc czytnik ekranu ją pomija.
 */
export function Mascot({ view }: { view: "bok" | "gora" }) {
  /* eslint-disable @next/next/no-img-element */
  return (
    <div className={`mascot mascot-${view}`} aria-hidden="true">
      <div className="mascot-clip">
        <img src={`/ludek/${view}.webp`} alt="" draggable={false} />
      </div>
      {view === "bok" && <img className="mascot-hand" src="/ludek/dlon.webp" alt="" draggable={false} />}
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
}

/** Małe zdjęcie przy odpowiedziach asystenta. */
export function MascotAvatar() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="mascot-avatar" src="/ludek/glowa.webp" alt="" width={32} height={32} />;
}
