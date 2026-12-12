/** Wspólna informacja o ładowaniu każdej strony, zanim serwer przygotuje dane. */
export default function Loading() {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      Wczytuję stronę…
    </div>
  );
}
