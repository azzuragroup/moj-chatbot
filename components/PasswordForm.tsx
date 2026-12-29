"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AUTH_MESSAGES, MIN_PASSWORD, authErrorMessage, resetUrl, validateNewPassword } from "@/lib/authMessages";

/**
 * Zmiana własnego hasła w Profilu. Po wejściu z linku w e-mailu (`fromLink`, sprawdza serwer)
 * nie pytamy o obecne hasło; w pozostałych przypadkach trzeba je podać.
 */
export default function PasswordForm({ email, fromLink, hasPassword }: { email: string; fromLink: boolean; hasPassword: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [byLink, setByLink] = useState(fromLink);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const canType = byLink || hasPassword;

  async function run(action: () => Promise<{ ok: boolean; text: string }>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await action());
    } catch {
      setMessage({ ok: false, text: AUTH_MESSAGES.network });
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const invalid = !byLink && !current ? AUTH_MESSAGES.emptyCurrent : validateNewPassword(next, repeat);
    if (invalid) return setMessage({ ok: false, text: invalid });
    void run(async () => {
      const { auth } = createClient();
      if (!byLink) {
        const { error } = await auth.signInWithPassword({ email, password: current });
        if (error) return { ok: false, text: error.code === "invalid_credentials" ? AUTH_MESSAGES.wrongCurrent : authErrorMessage(error) };
      }
      const { error } = await auth.updateUser({ password: next, ...(!byLink && { current_password: current }) });
      if (error) return { ok: false, text: authErrorMessage(error) };
      // Kto znał stare hasło, traci dostęp na innych urządzeniach.
      const { error: others } = await auth.signOut({ scope: "others" });
      setCurrent("");
      setNext("");
      setRepeat("");
      setByLink(false);
      return { ok: true, text: `Hasło zmienione ✓${others ? "" : " Na innych urządzeniach trzeba zalogować się ponownie."}` };
    });
  }

  const sendLink = () =>
    run(async () => {
      const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: resetUrl(window.location.origin) });
      return error ? { ok: false, text: authErrorMessage(error) } : { ok: true, text: AUTH_MESSAGES.resetSent };
    });

  return (
    <section className="card profile-card" id="haslo">
      <h3>{byLink ? "Ustaw nowe hasło" : "Hasło"}</h3>
      {canType ? (
        <form className="password-form" onSubmit={save} noValidate>
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          {!byLink && (
            <label>
              Obecne hasło
              <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} disabled={busy} />
            </label>
          )}
          <label>
            Nowe hasło
            <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} placeholder={`Co najmniej ${MIN_PASSWORD} znaków`} disabled={busy} autoFocus={byLink} />
          </label>
          <label>
            Powtórz nowe hasło
            <input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} disabled={busy} />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? "Chwileczkę…" : "Zmień hasło"}
          </button>
        </form>
      ) : (
        <p className="note" style={{ margin: 0 }}>
          Logujesz się przez Google, więc nie masz tu osobnego hasła. Możesz je ustawić przez link w e-mailu.
        </p>
      )}
      {!byLink && (
        <button type="button" className="link-button" onClick={sendLink} disabled={busy}>
          {hasPassword ? "Nie pamiętam obecnego hasła" : "Wyślij link do ustawienia hasła"}
        </button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={message.ok ? "note" : "error"}>
          {message.text}
        </p>
      )}
    </section>
  );
}
