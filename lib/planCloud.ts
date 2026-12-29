// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import path from "node:path";
import { addPost, cloudFileName, cloudKey, describeMonth, fileKey, freeName, isMonthFolder, MAX_CLOUD_FILE, mergeApprovals, MEDIA_TYPES, monthKey, parseContentPlan, pickMonth, removePost, type NewPost, type PostChange } from "./contentPlanCore";
import { getSupabase } from "./supabase";

/**
 * Plan miesiąca w wersji online: tabela content_plans i prywatny zasobnik „planer” w Supabase.
 * Świadomy wyjątek z AGENTS.md: klucz secret, RLS bez polityk, zawsze po sprawdzeniu sesji i ADMIN_EMAILS.
 * Pliki wychodzą tylko przez podpisane, czasowe linki.
 */
const TABLE = "content_plans";
const BUCKET = "planer";
/** Podfolder miesiąca na komputerze ↔ nazwa w zasobniku. */
export const CLOUD_FOLDERS = { materialy: "Materiały", gotowe: "Gotowe grafiki i filmy" } as const;
export type CloudFolder = keyof typeof CLOUD_FOLDERS;
export type CloudFile = { name: string; webkitRelativePath: string; lastModified: number; size: number; key: string; folder: CloudFolder };

export async function listCloudFiles(month: string): Promise<CloudFile[]> {
  const db = getSupabase();
  if (!db) return [];
  const parts = await Promise.all(
    (Object.keys(CLOUD_FOLDERS) as CloudFolder[]).map(async (folder) => {
      const prefix = `${monthKey(month)}/${folder}`;
      const out: CloudFile[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await db.storage.from(BUCKET).list(prefix, { limit: 500, offset, sortBy: { column: "name", order: "asc" } });
        // Bez pełnej listy nie wolno zgadywać, czego brakuje.
        if (error) throw new Error("Nie udało się odczytać plików online.");
        for (const o of data) {
          const name = cloudFileName(o.name);
          if (!name || !o.id) continue;
          out.push({ name, folder, key: `${prefix}/${o.name}`, size: Number(o.metadata?.size ?? 0), lastModified: Date.parse(o.updated_at ?? o.created_at ?? "") || 0, webkitRelativePath: `${month}/${CLOUD_FOLDERS[folder]}/${name}` });
        }
        if (data.length < 500) return out;
      }
    }),
  );
  return parts.flat();
}

/** Plany online po kolei. null: online nie jest jeszcze przygotowane (brak tabeli albo ustawień). */
async function cloudPlans() {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.from(TABLE).select("miesiac, nazwa, plan").order("miesiac");
  if (error) return null;
  return data as { miesiac: string; nazwa: string; plan: string }[];
}

export async function loadMonth(wanted: string | null) {
  const plans = await cloudPlans();
  if (!plans?.length) return { ok: false as const, off: true, message: "" };
  const months = plans.map((p) => p.nazwa);
  const month = wanted && months.includes(wanted.normalize("NFC")) ? wanted.normalize("NFC") : pickMonth(months, new Date())!;
  const parsed = parseContentPlan(plans.find((p) => p.nazwa === month)!.plan);
  if (!parsed.ok) return parsed;
  const before = plans.filter((p) => p.miesiac < monthKey(month)).slice(-12);
  const [files, ...older] = await Promise.all([month, ...before.map((p) => p.nazwa)].map(listCloudFiles));
  const earlier = before.map((p, i) => {
    const old = parseContentPlan(p.plan);
    return { month: p.nazwa, files: older[i], posty: old.ok ? old.plan.posty : [] };
  });
  return { ...describeMonth({ month, months, plan: parsed.plan, files, earlier }), online: true };
}

/** Podpisany link do pliku na godzinę. Z `pobierz` przeglądarka zapisuje plik zamiast go otwierać. */
export async function mediaLink(month: string, name: string, pobierz: boolean) {
  const db = getSupabase();
  if (!db || !isMonthFolder(month)) return null;
  // Ta sama nazwa może być w jednym z dwóch folderów.
  const hits = await Promise.all(
    (Object.keys(CLOUD_FOLDERS) as CloudFolder[]).map((folder) =>
      db.storage.from(BUCKET).createSignedUrl(cloudKey(month, folder, name), 3600, pobierz ? { download: name } : undefined),
    ),
  );
  return hits.find((h) => h.data)?.data?.signedUrl ?? null;
}

/** Kopia materiału z wcześniejszego miesiąca, wewnątrz zasobnika. Oryginał zostaje. */
export async function copyFromMonth(month: string, from: string, name: string) {
  const db = getSupabase();
  if (!db || !isMonthFolder(month) || !isMonthFolder(from)) return { ok: false as const, message: "Nie ma takiego miesiąca." };
  const [old, now] = await Promise.all([listCloudFiles(from), listCloudFiles(month)]);
  const hit = old.find((f) => f.folder === "materialy" && sameFile(f.name, name));
  if (!hit) return { ok: false as const, message: "Nie ma już tego pliku." };
  const target = freeName(hit.name, now.map((f) => f.name));
  const { error } = await db.storage.from(BUCKET).copy(hit.key, cloudKey(month, "materialy", target));
  return error ? { ok: false as const, message: "Nie udało się skopiować pliku. Spróbuj ponownie." } : { ok: true as const, name: target };
}

/** Jednorazowy adres do wgrania gotowej rolki, planszy albo własnego pliku prosto do zasobnika (funkcje w internecie nie przyjmują dużych plików). */
export async function uploadTicket(month: string, name: string, size: number) {
  const db = getSupabase();
  if (!db || !isMonthFolder(month)) return { ok: false as const, message: "Nie ma takiego miesiąca." };
  if (size > MAX_CLOUD_FILE) return { ok: false as const, message: "Plik jest za duży. Online najwyżej 50 MB." };
  const target = freeName(name, (await listCloudFiles(month)).map((f) => f.name));
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(cloudKey(month, "gotowe", target));
  if (error) return { ok: false as const, message: "Nie udało się przygotować miejsca na plik. Spróbuj ponownie." };
  return { ok: true as const, name: target, url: data.signedUrl };
}

export async function readCloudPlan(month: string) {
  const { data, error } = await getSupabase()!.from(TABLE).select("plan, wersja").eq("miesiac", monthKey(month)).maybeSingle();
  if (error) throw new Error("Wersja online nie jest jeszcze przygotowana w Supabase.");
  return data as { plan: string; wersja: number } | null;
}

/** Zapis tylko wtedy, gdy nikt nie zmienił planu w międzyczasie. */
export async function writeCloudPlan(month: string, plan: string, seen: number | null): Promise<boolean> {
  const db = getSupabase()!;
  const row = { plan, updated_at: new Date().toISOString() };
  if (seen === null) return !(await db.from(TABLE).insert({ ...row, miesiac: monthKey(month), nazwa: month.normalize("NFC") })).error;
  const { data, error } = await db.from(TABLE).update({ ...row, wersja: seen + 1 }).eq("miesiac", monthKey(month)).eq("wersja", seen).select("wersja");
  return !error && data.length === 1;
}

async function savePlan(month: string, edit: (text: string) => { ok: true; text: string } | { ok: false; message: string }) {
  if (!isMonthFolder(month)) return { ok: false as const, message: "Nie ma takiego miesiąca." };
  for (let i = 0; i < 4; i++) {
    const now = await readCloudPlan(month);
    if (!now) return { ok: false as const, message: "Tego miesiąca nie ma jeszcze online." };
    const next = edit(now.plan);
    if (!next.ok) return next;
    if (await writeCloudPlan(month, next.text, now.wersja)) return { ok: true as const };
  }
  return { ok: false as const, message: "Ktoś zapisuje plan w tej samej chwili. Spróbuj ponownie." };
}

export const saveChanges = (month: string, changes: PostChange[]) => savePlan(month, (text) => mergeApprovals(text, changes, month));
export const createPost = async (month: string, post: NewPost) =>
  post.data.startsWith(monthKey(month.normalize("NFC"))) ? savePlan(month, (text) => addPost(text, post)) : { ok: false as const, message: "Wybierz dzień z tego miesiąca." };
export const deletePost = (month: string, id: string) => savePlan(month, (text) => removePost(text, id));

export async function putCloudFile(month: string, folder: CloudFolder, name: string, data: Uint8Array) {
  const { error } = await getSupabase()!
    .storage.from(BUCKET)
    .upload(cloudKey(month, folder, name), data, { contentType: MEDIA_TYPES[path.extname(name).toLowerCase()], upsert: true });
  return !error;
}

export async function getCloudFile(key: string) {
  const { data } = await getSupabase()!.storage.from(BUCKET).download(key);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}

export const sameFile = (a: string, b: string) => fileKey(a) === fileKey(b);
