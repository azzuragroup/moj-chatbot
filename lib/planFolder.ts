// Tylko serwer: import tego pliku w komponencie klienckim przerwie build.
import "server-only";
import { execFile } from "node:child_process";
import { link, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { addPost, describeMonth, fileKey, freeName, isMonthFolder, MAX_PLAN_BYTES, MEDIA_TYPES, mergeApprovals, monthKey, parseContentPlan, pickMonth, removePost, type NewPost, type PostChange } from "./contentPlanCore";

/**
 * Folder Dokumenty/Azzura-Studio na komputerze, na którym działa aplikacja (http://localhost:3000).
 * Na serwerze w internecie tego folderu nie ma, więc funkcja jest wyłączona poza trybem deweloperskim.
 */
export const planFolderEnabled = () => process.env.NODE_ENV === "development";
const root = () => path.join(/*turbopackIgnore: true*/ homedir(), "Documents", "Azzura-Studio");

type DiskFile = { name: string; webkitRelativePath: string; lastModified: number; size: number; full: string };

/** Wspólne foldery na wszystkie miesiące. Plan ma jeden plik na miesiąc, np. „Plan/01 Styczeń 2027.json”. */
const SHARED = ["Materiały", "Gotowe grafiki i filmy"] as const;

/**
 * Zakaz bez wyjątków: przed każdym odczytem i zapisem sprawdzamy prawdziwe położenie pliku na dysku.
 * Wszystko poza trzema podfolderami Azzura-Studio (także przez dowiązanie albo „..”) kończy się błędem.
 */
export async function onlyStudio(full: string) {
  const [base, real] = await Promise.all([realpath(root()), realpath(/*turbopackIgnore: true*/ full)]);
  const top = path.relative(base, real).split(path.sep)[0];
  if (![...SHARED, "Plan"].some((name) => fileKey(name) === fileKey(top))) throw new Error("Plik spoza folderu Azzura-Studio.");
  return real;
}

/** Prawdziwy podfolder Azzura-Studio, bez dowiązań (nazwy z macOS mogą mieć inaczej zapisane polskie litery). */
async function subfolder(name: string) {
  const entries = await readdir(root(), { withFileTypes: true }).catch(() => []);
  const hit = entries.find((e) => e.isDirectory() && fileKey(e.name) === fileKey(name));
  return hit ? path.join(/*turbopackIgnore: true*/ root(), hit.name) : null;
}

async function planFiles() {
  const dir = await subfolder("Plan");
  return dir ? (await walk(dir, "Plan", 5)).filter((f) => /\.json$/i.test(f.name) && isMonthFolder(f.name.replace(/\.json$/i, ""))) : [];
}

/** Pliki z folderu. Bez dowiązań, żeby nic spoza folderu nie trafiło na stronę. */
async function walk(dir: string, rel: string, depth = 0): Promise<DiskFile[]> {
  if (depth > 5) return [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries
      .filter((e) => !e.name.startsWith("."))
      .map(async (e): Promise<DiskFile[]> => {
        const full = path.join(dir, e.name);
        const next = `${rel}/${e.name.normalize("NFC")}`;
        if (e.isDirectory()) return walk(full, next, depth + 1);
        if (!e.isFile()) return [];
        const info = await stat(full).catch(() => null);
        return info ? [{ name: e.name, webkitRelativePath: next, lastModified: info.mtimeMs, size: info.size, full }] : [];
      }),
  );
  return nested.flat();
}

/** Plan miesiąca i wszystkie wspólne pliki. Nieznany miesiąc: null, więc nazwa z adresu nie wyprowadzi poza Azzura-Studio. */
export async function filesOf(month: string) {
  const plan = (await planFiles()).find((f) => fileKey(f.name) === fileKey(`${month}.json`));
  if (!plan) return null;
  const media = await Promise.all(SHARED.map(async (name) => ((dir) => (dir ? walk(dir, `Azzura-Studio/${name}`) : []))(await subfolder(name))));
  return [{ ...plan, webkitRelativePath: `Azzura-Studio/Plan/${plan.name}` }, ...media.flat()];
}

/** Plik planu: tu zapisujemy zatwierdzenia. */
export const planFile = (files: DiskFile[]) => files.find((f) => /\/Plan\/[^/]+\.json$/i.test(f.webkitRelativePath));

/** Miesiące, które mają plan, po kolei. */
export async function planMonths() {
  return (await planFiles()).map((f) => f.name.normalize("NFC").replace(/\.json$/i, "")).sort((a, b) => monthKey(a).localeCompare(monthKey(b)));
}

const readPlan = async (file: DiskFile) => (file.size > MAX_PLAN_BYTES ? { ok: false as const, message: "Plik planu jest za duży." } : parseContentPlan(await readFile(await onlyStudio(file.full), "utf8")));

export async function loadMonth(wanted: string | null) {
  const months = await planMonths();
  const month = wanted && months.includes(wanted.normalize("NFC")) ? wanted.normalize("NFC") : pickMonth(months, new Date());
  if (!month) return { ok: false as const, message: "W folderze Dokumenty / Azzura-Studio / Plan nie ma jeszcze żadnego planu." };
  const files = (await filesOf(month)) ?? [];
  const file = planFile(files);
  if (!file) return { ok: false as const, message: "W tym miesiącu nie ma jeszcze planu." };
  const parsed = await readPlan(file);
  if (!parsed.ok) return parsed;
  // Zdjęcie użyte w innym miesiącu nie jest już „niewykorzystane”.
  const others = await Promise.all((await planFiles()).filter((f) => f.full !== file.full).map((f) => readPlan(f).catch(() => null)));
  const usedElsewhere = others.flatMap((p) => (p?.ok ? p.plan.posty : []));
  return { ...describeMonth({ month, months, plan: parsed.plan, files, earlier: [], usedElsewhere }), online: false };
}

/** Zdjęcie albo film ze wspólnych folderów, po samej nazwie. */
export async function findMedia(month: string, name: string) {
  const type = MEDIA_TYPES[path.extname(name).toLowerCase()];
  if (!type) return null;
  const files = (await filesOf(month)) ?? [];
  const hit = files.find((f) => fileKey(f.name) === fileKey(name));
  return hit ? { full: await onlyStudio(hit.full), type, size: (await stat(hit.full)).size } : null;
}

/** Zdjęcia z „Materiały” (do artykułów): z całości albo z jednego podfolderu, np. „Materiały/Fibrex/plik.jpg”. */
export async function photosIn(folder?: string) {
  const dir = await subfolder("Materiały");
  const files = dir ? await walk(dir, "Materiały") : [];
  const wanted = folder === undefined ? null : fileKey(folder);
  return files.filter((f) => (wanted === null || fileKey(f.webkitRelativePath.split("/")[1] ?? "") === wanted) && MEDIA_TYPES[path.extname(f.name).toLowerCase()]?.startsWith("image/"));
}

/** Zdjęcie do wpisu na blogu: najwyżej 1600 px, bez danych o miejscu i aparacie (sharp ich nie przepisuje). */
export async function photoForWeb(full: string) {
  const { default: sharp } = await import("sharp");
  return sharp(await onlyStudio(full)).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
}

/** Mała wersja zdjęcia do list i galerii. Gdy się nie uda: null i idzie oryginał. */
export async function thumbnail(full: string) {
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(await onlyStudio(full)).rotate().resize(320, 320, { fit: "inside", withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
  } catch {
    return null;
  }
}

// Zapisy jeden po drugim, żeby dwa szybkie kliknięcia nie nadpisały się nawzajem.
let queue: Promise<unknown> = Promise.resolve();

/** Zapisuje w pliku planu tylko treść, termin, profil, rolkę i zatwierdzenie wskazanych postów. */
export const saveChanges = (month: string, changes: PostChange[]) => editPlanFile(month, (text) => mergeApprovals(text, changes, month));

/** Nowa rolka w planie. Data musi być z tego miesiąca. */
export const createPost = async (month: string, post: NewPost) =>
  post.data.startsWith(monthKey(month.normalize("NFC")))
    ? editPlanFile(month, (text) => addPost(text, post))
    : { ok: false as const, message: "Wybierz dzień z tego miesiąca." };

/** Usuwa z planu tylko rolkę dodaną w Planerze. Zdjęcia i filmy zostają w folderze. */
export const deletePost = (month: string, id: string) => editPlanFile(month, (text) => removePost(text, id));

type Edited = { ok: true; text: string } | { ok: false; message: string };
export function editPlanFile(month: string, edit: (text: string) => Edited | Promise<Edited>) {
  const job = queue.then(async () => {
    const file = planFile((await filesOf(month)) ?? []);
    if (!file) return { ok: false as const, message: "Nie ma pliku planu w tym miesiącu." };
    const text = await readFile(await onlyStudio(file.full), "utf8");
    const merged = await edit(text);
    if (!merged.ok) return merged;
    if (merged.text === text) return { ok: true as const };
    const tmp = path.join(path.dirname(file.full), `.zapis-${process.pid}.tmp`);
    await writeFile(tmp, merged.text);
    await rename(tmp, file.full);
    return { ok: true as const };
  });
  queue = job.catch(() => {});
  return job;
}

const run = promisify(execFile);
const FFMPEG = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"];

/** Zwykły plik MP4 (H.264), taki jak przyjmują sociale. Bez programu ffmpeg na komputerze: null. */
async function toMp4(input: string, output: string) {
  for (const bin of FFMPEG) {
    if (!(await stat(/*turbopackIgnore: true*/ bin).catch(() => null))) continue;
    try {
      await run(
        bin,
        ["-nostdin", "-y", "-v", "error", "-protocol_whitelist", "file", "-i", input, "-an", "-r", "30", "-c:v", "libx264", "-preset", "fast", "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-f", "mp4", output],
        { timeout: 180_000 },
      );
      return output;
    } catch (error) {
      console.error("[planer] ffmpeg", (error as Error).name);
      return null;
    }
  }
  return null;
}

/**
 * Gotowa rolka, plansza albo własny plik osoby w „Gotowe grafiki i filmy”. Do „Materiały” aplikacja niczego nie dokłada.
 * Niczego nie nadpisuje – zajęta nazwa dostaje numer.
 */
export function addMedia(month: string, kind: "rolka" | "grafika" | "dodane", name: string, data: Uint8Array) {
  const job = queue.then(async () => {
    const files = await filesOf(month);
    if (!files) return { ok: false as const, message: "Nie ma planu tego miesiąca." };
    const wanted = "Gotowe grafiki i filmy";
    const dir = await subfolder(wanted);
    if (!dir) return { ok: false as const, message: `W Azzura-Studio brakuje folderu „${wanted}”.` };
    await onlyStudio(dir);
    const tmp = path.join(dir, `.zapis-${process.pid}.tmp`);
    const mp4 = path.join(dir, `.zapis-${process.pid}.mp4`);
    try {
      await writeFile(tmp, data);
      // Film .mov z telefonu często nie otwiera się w przeglądarce, więc też zamieniamy go na MP4.
      const converted = kind === "rolka" || (kind === "dodane" && /\.mov$/i.test(name)) ? await toMp4(tmp, mp4) : null;
      const target = freeName(converted ? name.replace(/\.\w+$/, ".mp4") : name, files.map((f) => f.name));
      // link() nie nadpisze pliku, który pojawił się w międzyczasie.
      await link(converted ?? tmp, path.join(dir, target));
      return { ok: true as const, name: target };
    } finally {
      await Promise.all([rm(tmp, { force: true }), rm(mp4, { force: true })]);
    }
  });
  queue = job.catch(() => {});
  return job;
}
