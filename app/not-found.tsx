/** Adres, którego nie ma w aplikacji. */
export default function NotFound() {
  return (
    <div className="state-page">
      <h1>Nie ma takiej strony</h1>
      <p>Adres mógł się zmienić albo zawiera literówkę. Wybierz stronę z menu albo wróć na stronę główną.</p>
      <div className="state-page-actions">
        <a className="btn" href="/">
          Wróć na stronę główną
        </a>
      </div>
    </div>
  );
}
