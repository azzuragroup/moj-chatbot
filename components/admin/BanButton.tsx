"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Przycisk „Zablokuj” / „Odblokuj” z pytaniem o potwierdzenie. Wysyła tylko identyfikator konta
 * i akcję – serwer sam sprawdza uprawnienia, istnienie konta, e-mail i to, czy wolno je zablokować.
 */
export default function BanButton({ userId, email, banned }: { userId: string; email: string | null; banned: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const who = email ?? "to konto";

  async function run() {
    const question = banned
      ? `Odblokować konto ${who}? Osoba znów będzie mogła się zalogować i korzystać z asystenta.`
      : `Zablokować konto ${who}? Osoba nie zaloguje się ponownie, a asystent od razu przestanie jej odpowiadać.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action: banned ? "odblokuj" : "zablokuj" }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      if (!res.ok || !body?.ok) {
        setError(body?.message ?? "Nie udało się zmienić stanu konta.");
        return;
      }
      router.refresh();
    } catch {
      setError("Brak połączenia z serwerem. Spróbuj ponownie.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ban-cell">
      <button type="button" className={banned ? "ban-btn ban-btn-unban" : "ban-btn"} onClick={run} disabled={busy}>
        {busy ? "Chwileczkę…" : banned ? "Odblokuj" : "Zablokuj"}
      </button>
      {error && (
        <span role="alert" className="ban-error">
          {error}
        </span>
      )}
    </div>
  );
}
