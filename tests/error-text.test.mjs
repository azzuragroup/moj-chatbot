import assert from "node:assert/strict";
import { test } from "node:test";
import { CONNECTION_PROBLEM, GENERIC_PROBLEM, friendlyError } from "../components/errorText.ts";

test("komunikaty błędów: zwykłe zdania po polsku, bez „Błąd:” i bez tekstów technicznych", () => {
  // Polskie zdania z serwera przechodzą bez zmian (limit, blokada konta).
  const banned = "To konto jest zablokowane, więc asystent teraz nie odpowie.";
  assert.equal(friendlyError(banned), banned);
  assert.equal(friendlyError(new Error(banned)), banned);
  assert.equal(friendlyError("Błąd: Za dużo zapytań naraz. Spróbuj ponownie za chwilę."), "Za dużo zapytań naraz. Spróbuj ponownie za chwilę.");
  // Teksty przeglądarki i serwera po angielsku zamieniamy na spokojne zdanie.
  assert.equal(friendlyError(new TypeError("Failed to fetch")), CONNECTION_PROBLEM);
  assert.equal(friendlyError("Load failed"), CONNECTION_PROBLEM);
  assert.equal(friendlyError("Internal Server Error"), GENERIC_PROBLEM);
  assert.equal(friendlyError('{"ok":false,"message":"Wpisz opis obrazu."}'), "Wpisz opis obrazu.");
  assert.equal(friendlyError('{"ok":false}'), GENERIC_PROBLEM);
  assert.equal(friendlyError(""), GENERIC_PROBLEM);
  assert.equal(friendlyError(undefined), GENERIC_PROBLEM);
});
