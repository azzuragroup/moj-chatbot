// baza.sql ma odtworzyć całą bazę: każda tabela i funkcja używana w kodzie musi w nim być, z włączonym RLS. Bez sieci.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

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
