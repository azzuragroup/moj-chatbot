// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import { request } from "node:https";
import path from "node:path";
import { addPost, cloudFileName, cloudKey, describeMonth, fileKey, freeName, isImage, isMonthFolder, MAX_CLOUD_FILE, mergeApprovals, MEDIA_TYPES, monthKey, parseContentPlan, pickMonth, putDrafts, removePost, type DraftPost, type NewPost, type PostChange } from "./contentPlanCore";
import { getSupabase } from "./supabase";

/**
 * Plan miesiąca w wersji online: tabela content_plans i prywatny zasobnik „planer” w Supabase.
 * Świadomy wyjątek z AGENTS.md: klucz secret, RLS bez polityk, zawsze po sprawdzeniu sesji i canEditPlan() (ADMIN_EMAILS, PLANNER_EMAILS).
 * Pliki wychodzą tylko przez podpisane, czasowe linki.
 */
const TABLE = "content_plans";
const BUCKET = "planer";
/** Folder na komputerze ↔ nazwa w zasobniku. Pliki są wspólne dla wszystkich miesięcy. */
export const CLOUD_FOLDERS = { materialy: "Materiały", gotowe: "Gotowe grafiki i filmy" } as const;
export type CloudFolder = keyof typeof CLOUD_FOLDERS;
export type CloudFile = { name: string; webkitRelativePath: string; lastModified: number; size: number; key: string; folder: CloudFolder };

export async function listCloudFiles(): Promise<CloudFile[]> {
  const db = getSupabase();
  if (!db) return [];
  const parts = await Promise.all(
    (Object.keys(CLOUD_FOLDERS) as CloudFolder[]).map(async (folder) => {
      const prefix = `wspolne/${folder}`;
      const out: CloudFile[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await db.storage.from(BUCKET).list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
        // Bez pełnej listy nie wolno zgadywać, czego brakuje.
        if (error) throw new Error("Nie udało się odczytać plików online.");
        for (const o of data) {
          const file = cloudFileName(o.name);
          if (!file || !o.id) continue;
          const { name, podfolder } = file;
          out.push({ name, folder, key: `${prefix}/${o.name}`, size: Number(o.metadata?.size ?? 0), lastModified: Date.parse(o.updated_at ?? o.created_at ?? "") || 0, webkitRelativePath: `Azzura-Studio/${CLOUD_FOLDERS[folder]}/${podfolder ? `${podfolder}/` : ""}${name}` });
        }
        if (data.length < 1000) return out;
      }
    }),
  );
  seen = { at: Date.now(), keys: new Map(parts.flat().map((f) => [fileKey(f.name), f.key])) };
  return parts.flat();
}

// Adresy plików w zasobniku na minutę, żeby każda miniatura nie pytała o całą listę. To wspólne pliki firmy, nie dane osoby.
let seen = { at: 0, keys: new Map<string, string>() };
async function keyOf(name: string) {
  const age = Date.now() - seen.at;
  // Nowy plik kolegi może nie być jeszcze na liście: wtedy pytamy ponownie, ale nie częściej niż co 2 sekundy.
  if (age > 60_000 || (!seen.keys.has(fileKey(name)) && age > 2000)) await listCloudFiles();
  return seen.keys.get(fileKey(name));
}

/** Plany online po kolei. null: online nie jest jeszcze przygotowane (brak tabeli albo ustawień). */
export async function cloudPlans() {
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
  const usedElsewhere = plans.flatMap((p) => {
    const other = p.nazwa === month ? null : parseContentPlan(p.plan);
    return other?.ok ? other.plan.posty : [];
  });
  return { ...describeMonth({ month, months, plan: parsed.plan, files: await listCloudFiles(), usedElsewhere }), online: true };
}

/** Podpisany link do pliku na godzinę. Z `pobierz` przeglądarka zapisuje plik zamiast go otwierać, z `mini` dostaje małą wersję, jeśli jest. */
export async function mediaLink(name: string, { pobierz, mini }: { pobierz: boolean; mini: boolean }) {
  const db = getSupabase();
  if (!db) return null;
  const sign = async (key: string) => (await db.storage.from(BUCKET).createSignedUrl(key, 3600, pobierz ? { download: name } : undefined)).data?.signedUrl ?? null;
  const small = mini && !pobierz ? await sign(cloudKey("mini", name)) : null;
  if (small) return small;
  const key = await keyOf(name);
  return key ? sign(key) : null;
}

/** Podpisany link do zdjęcia z „Materiały” (do artykułów). Plik z innego folderu: null. */
export async function materialLink(plik: string, mini: boolean) {
  const [top, ...rest] = plik.normalize("NFC").split("/");
  const name = rest.at(-1) ?? "";
  if (top !== CLOUD_FOLDERS.materialy || !isImage(name)) return null;
  const key = cloudKey("materialy", name, rest.length > 1 ? rest[0] : "");
  return (await keyOf(name)) === key ? mediaLink(name, { pobierz: false, mini }) : null;
}

/** Jednorazowy adres do wgrania gotowej rolki, planszy albo własnego pliku prosto do zasobnika (funkcje w internecie nie przyjmują dużych plików). */
export async function uploadTicket(month: string, name: string, size: number) {
  const db = getSupabase();
  if (!db || !isMonthFolder(month)) return { ok: false as const, message: "Nie ma takiego miesiąca." };
  if (size > MAX_CLOUD_FILE) return { ok: false as const, message: "Plik jest za duży. Online najwyżej 50 MB." };
  const target = freeName(name, (await listCloudFiles()).map((f) => f.name));
  const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(cloudKey("gotowe", target));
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

async function savePlan(month: string, edit: (text: string | null) => { ok: true; text: string } | { ok: false; message: string }) {
  if (!isMonthFolder(month)) return { ok: false as const, message: "Nie ma takiego miesiąca." };
  for (let i = 0; i < 4; i++) {
    const now = await readCloudPlan(month);
    const next = edit(now?.plan ?? null);
    if (!next.ok) return next;
    if (await writeCloudPlan(month, next.text, now?.wersja ?? null)) return { ok: true as const };
  }
  return { ok: false as const, message: "Ktoś zapisuje plan w tej samej chwili. Spróbuj ponownie." };
}

const missing = { ok: false as const, message: "Tego miesiąca nie ma jeszcze online." };
export const saveChanges = (month: string, changes: PostChange[]) => savePlan(month, (text) => (text === null ? missing : mergeApprovals(text, changes, month)));
/** Szkice rozpisanego miesiąca. Bez planu na ten miesiąc: zakłada go. */
export const saveDrafts = (month: string, drafts: DraftPost[]) => savePlan(month, (text) => putDrafts(text, month, drafts));
export const createPost = async (month: string, post: NewPost) =>
  post.data.startsWith(monthKey(month.normalize("NFC"))) ? savePlan(month, (text) => (text === null ? missing : addPost(text, post))) : { ok: false as const, message: "Wybierz dzień z tego miesiąca." };
export const deletePost = (month: string, id: string) => savePlan(month, (text) => (text === null ? missing : removePost(text, id)));

/**
 * Wysyła plik osobnym połączeniem HTTP/1.1. Zwykły fetch w nowym Node prowadzi wszystko jednym połączeniem HTTP/2
 * i na wolnym łączu jeden duży plik potrafi zablokować całą resztę.
 */
function putBytes(url: string, data: Uint8Array, type: string) {
  return new Promise<string>((done) => {
    const req = request(url, { method: "PUT", headers: { "Content-Type": type, "Content-Length": data.length, "x-upsert": "true" }, timeout: 60_000 }, (res) => {
      res.resume();
      res.on("end", () => done(res.statusCode === 200 ? "" : `status ${res.statusCode}`));
    });
    req.on("timeout", () => req.destroy(new Error("przekroczony czas")));
    req.on("error", (e) => done(e.message || "błąd połączenia"));
    req.end(data);
  });
}

export async function putCloudFile(folder: CloudFolder | "mini", name: string, data: Uint8Array, podfolder = "") {
  const type = folder === "mini" ? "image/webp" : MEDIA_TYPES[path.extname(name).toLowerCase()];
  let problem = "";
  // Chwilowa przerwa w internecie: druga próba, zanim pokażemy błąd.
  for (let i = 0; i < 2; i++) {
    const { data: ticket, error } = await getSupabase()!.storage.from(BUCKET).createSignedUploadUrl(cloudKey(folder, name, podfolder), { upsert: true });
    problem = error ? error.message : await putBytes(ticket.signedUrl, data, type);
    if (!problem) return true;
  }
  console.error("[planer] wysyłanie", problem);
  return false;
}

/** Zakończony miesiąc znika z wersji online tylko w tej wersji, którą właśnie zapisaliśmy na komputerze. */
export async function removeCloudPlan(month: string, seen: number) {
  const { data, error } = await getSupabase()!.from(TABLE).delete().eq("miesiac", monthKey(month)).eq("wersja", seen).select("miesiac");
  return !error && data.length === 1;
}

/** Usuwa gotowe pliki z wersji online razem z małymi wersjami. Zdjęć z „Materiały” nie rusza. */
export async function removeCloudFiles(files: CloudFile[]) {
  const keys = files.filter((f) => f.folder === "gotowe").flatMap((f) => [f.key, cloudKey("mini", f.name)]);
  for (let i = 0; i < keys.length; i += 500) {
    if ((await getSupabase()!.storage.from(BUCKET).remove(keys.slice(i, i + 500))).error) throw new Error("Nie udało się usunąć z internetu plików zakończonego miesiąca.");
  }
}

export async function getCloudFile(key: string) {
  const { data } = await getSupabase()!.storage.from(BUCKET).download(key);
  return data ? new Uint8Array(await data.arrayBuffer()) : null;
}
