import "server-only";
import type { UserDb } from "./supabase/server";
import { parseStoredResult, runInput, runPreview, type MissionResponse, type MissionRun } from "./missionsCore";

/** Ile ostatnich wykonań pokazujemy pod misją. */
export const RECENT_RUNS = 5;

/**
 * Zapis wyniku misji w tabeli mission_runs – klientem zalogowanej osoby (jej sesja, RLS).
 * user_id wypełnia baza (domyślnie auth.uid()); nie przyjmujemy go od przeglądarki ani od modelu.
 */
export async function saveMissionRun(
  db: UserDb | null,
  mission: string,
  pola: Record<string, string>,
  result: Extract<MissionResponse, { ok: true }>,
): Promise<boolean> {
  if (!db) return false;
  const { zapisano: _, ...stored } = result;
  const { error } = await db.from("mission_runs").insert({ mission, input: runInput(pola), result: JSON.stringify(stored) });
  if (error) {
    console.error("[misja] nie udało się zapisać wyniku", error.code, error.message);
    return false;
  }
  return true;
}

/** Ostatnie wykonania misji zalogowanej osoby (RLS zwraca tylko jej wiersze), od najnowszego. */
export async function listMissionRuns(db: UserDb | null, mission: string, limit = RECENT_RUNS): Promise<MissionRun[] | null> {
  if (!db) return null;
  const { data, error } = await db
    .from("mission_runs")
    .select("id, created_at, input, result")
    .eq("mission", mission)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[misja] nie udało się wczytać wykonań", error.code, error.message);
    return null;
  }
  return (data ?? []).map((row) => ({
    id: Number(row.id),
    data: String(row.created_at),
    podglad: runPreview(row.input as string | null),
    wynik: parseStoredResult(row.result as string | null),
  }));
}
