// baza.sql ma odtworzyć całą bazę: każda tabela i funkcja używana w kodzie musi w nim być, z włączonym RLS. Bez sieci.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { isSharedTitle } from "../lib/chunkingCore.ts";

const root = new URL("../", import.meta.url);
const sql = readFileSync(new URL("baza.sql", root), "utf8");
const code = ["lib", "app"]
  .flatMap((dir) => readdirSync(new URL(`${dir}/`, root), { recursive: true }).map((f) => `${dir}/${f}`))
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => readFileSync(new URL(f, root), "utf8"))
  .join("\n");

test("każda tabela z kodu jest w baza.sql i ma włączony RLS", () => {
  const tables = new Set([...code.matchAll(/\.from\(\s*"([a-z_]+)"/g)].map((m) => m[1]));
  assert.ok(tables.size >= 10, `znalezione tabele: ${[...tables]}`);
  for (const t of tables) {
    if (sql.includes(`values ('${t}',`)) continue; // zasobnik na pliki, nie tabela
    assert.ok(sql.includes(`create table if not exists public.${t} (`), `brak tabeli ${t}`);
    assert.ok(sql.includes(`alter table public.${t} enable row level security`), `brak RLS: ${t}`);
  }
});

test("każda funkcja bazy z kodu jest w baza.sql, a niezalogowani nie mogą jej uruchomić", () => {
  const functions = new Set([...code.matchAll(/\.rpc\(\s*"([a-z_]+)"/g)].map((m) => m[1]));
  assert.ok(functions.has("match_chunks"));
  for (const f of functions) {
    assert.ok(sql.includes(`create or replace function public.${f}(`), `brak funkcji ${f}`);
    assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
  }
});

test("wspólny dokument: odczyt dla zalogowanych, a znacznika nie da się ustawić z przeglądarki", () => {
  assert.match(sql, /for select to authenticated\s+using \(wspolny\)/);
  assert.match(sql, /with check \(\(select auth\.uid\(\)\) = user_id and wspolny = false\)/);
  // Znacznik ustawia jedno miejsce w kodzie, a endpoint wcześniej sprawdza administratora.
  assert.equal([...code.matchAll(/update\(\{ wspolny/g)].length, 1);
  const upload = readFileSync(new URL("app/api/upload/route.ts", root), "utf8");
  assert.match(upload, /const admin = isAdminEmail\(user\.email\);/);
  assert.match(upload, /result\.ok && admin && \(shared \|\| isSharedTitle\(result\.title\)\) && !\(await shareDocument\(/);
  assert.match(upload, /if \(!admin && shared\)/);
  const documents = readFileSync(new URL("app/api/documents/route.ts", root), "utf8");
  assert.ok(documents.indexOf("isAdminEmail(user.email)") < documents.indexOf("await shareDocument("));
});

test("karta techniczna jest zawsze wspólna", () => {
  assert.equal(isSharedTitle("Karta techniczna: BoardeX"), true);
  assert.equal(isSharedTitle(" karta techniczna: HPL"), true);
  for (const t of ["Cennik 2026", "Karta techniczna:", "Moja karta techniczna: X"]) assert.equal(isSharedTitle(t), false, t);
});
