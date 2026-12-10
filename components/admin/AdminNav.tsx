import { PRODUCT_NAME } from "@/lib/product";

const LINKS = [
  { href: "/admin/dashboard", label: "Pulpit" },
  { href: "/admin/users", label: "Użytkownicy" },
  { href: "/admin/security", label: "Bezpieczeństwo" },
] as const;

/** Wspólne menu panelu administratora. Dostępu pilnuje każda strona osobno, na serwerze. */
export default function AdminNav({ current }: { current: (typeof LINKS)[number]["href"] }) {
  return (
    <div className="admin-top">
      <p className="admin-eyebrow">{PRODUCT_NAME} · panel administratora</p>
      <nav className="admin-tabs" aria-label="Panel administratora">
        {LINKS.map((l) => (
          <a key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined}>
            {l.label}
          </a>
        ))}
      </nav>
    </div>
  );
}

/** Ekran dla zalogowanej osoby spoza ADMIN_EMAILS – bez żadnych danych. */
export function AdminNoAccess() {
  return (
    <main className="page page-wide">
      <p role="alert" className="error">
        Brak dostępu. Panel administratora widzi tylko administrator.
      </p>
    </main>
  );
}
