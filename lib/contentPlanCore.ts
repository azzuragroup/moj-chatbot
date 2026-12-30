import { z } from "zod";

/**
 * Plan treści z folderu na komputerze (plik JSON w folderze „plany”): sprawdzenie pliku i kolejność.
 * Czyste funkcje bez sieci i bez importów lokalnych (testowane bezpośrednio w Node).
 * Plik czyta przeglądarka albo aplikacja uruchomiona na tym komputerze (lib/planFolder.ts).
 * Nic nie trafia do modelu ani do sociali.
 */
export const CHANNELS = ["instagram", "linkedin", "tiktok", "facebook"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = {
  instagram: "Instagram",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  facebook: "Facebook",
};

/** Rodzaj posta. Post i karuzela to grafiki 4:5 z tych samych scen, z których powstaje rolka. */
export const FORMATS = ["post", "karuzela", "rolka"] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_LABEL: Record<Format, string> = { post: "Post", karuzela: "Karuzela", rolka: "Rolka" };

/** Limity długości tekstu posta w kanałach. */
export const CHANNEL_LIMIT: Record<Channel, number> = { instagram: 2200, linkedin: 3000, tiktok: 2200, facebook: 5000 };
export const MAX_PLAN_BYTES = 500_000;

/** Zdjęcia tylko ze strony firmy – plik nie może wczytać obrazu z innego adresu. */
function isCompanyImage(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "azzuragroup.com" || u.hostname === "dragonwood.pl");
  } catch {
    return false;
  }
}

function isRealDate(value: string) {
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

const fileName = z.string().min(1).max(200).refine((v) => !/[\\/]/.test(v) && !v.startsWith("."), "sama nazwa pliku, bez folderu");

/** Sposób pokazania sceny. Brak efektu = „przyblizenie” (starsze plany). */
export const EFFECTS = ["przyblizenie", "detal", "przejazd", "deski", "suwak", "plakat", "litery", "ramka"] as const;
export type Effect = (typeof EFFECTS)[number];
export const EFFECT_LABEL: Record<Effect, string> = {
  przyblizenie: "Spokojne przybliżenie",
  detal: "Od detalu do całości",
  przejazd: "Przejazd w bok",
  deski: "Składa się z desek",
  suwak: "Odsłonięcie suwakiem",
  plakat: "Plakat z wielkim napisem",
  litery: "Zdjęcie w literach",
  ramka: "Zdjęcie w ramce",
};

/** Rolka: sceny po kolei. `duzy` i `maly` to napisy na obrazie, `cale` pokazuje całe zdjęcie zamiast kadru. */
const sceneSchema = z.object({
  plik: fileName,
  sekundy: z.number().min(1).max(20),
  duzy: z.string().max(80).default(""),
  maly: z.string().max(120).default(""),
  cale: z.boolean().default(false),
  efekt: z.enum(EFFECTS).optional(),
});
export const MAX_SCENES = 12;
/** Wygląd rolki i plansz. Brak = firmowe kolory, zwykłe tempo i zwykłe napisy (starsze plany). */
export const COLORS = ["firmowe", "lagodne", "glebokie", "stonowane"] as const;
export const TEMPOS = ["spokojne", "zwykle", "dynamiczne"] as const;
export type Color = (typeof COLORS)[number];
export type Tempo = (typeof TEMPOS)[number];
/** Kroje do wyboru w kreatorze. Brak = krój firmowy. */
export const FONTS = ["montserrat", "playfair", "oswald", "lora"] as const;
export type Font = (typeof FONTS)[number];
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, "zły kolor");
/** Kolory wybrane z palety. Czego brakuje, to bierze się z zestawu `kolor`. */
const ownColors = z.object({ tlo: hexColor.optional(), akcent: hexColor.optional(), napis: hexColor.optional() });
export type OwnColors = z.infer<typeof ownColors>;
const reelSchema = z.object({
  kolor: z.enum(COLORS).optional(),
  barwy: ownColors.optional(),
  kroj: z.enum(FONTS).optional(),
  tempo: z.enum(TEMPOS).optional(),
  /** Mniejsze napisy na obrazie. */
  drobne: z.boolean().optional(),
  napisy: z.enum(["gora", "srodek", "dol"]).default("dol"),
  sceny: z.array(sceneSchema).max(MAX_SCENES),
  /** Gotowy film zrobiony z tego układu. Znika po zmianie sceny albo napisu. */
  film: fileName.optional(),
  /** Gotowe plansze posta albo karuzeli, po kolei. Znikają po zmianie układu. */
  grafiki: z.array(fileName).max(MAX_SCENES).optional(),
});
export type Scene = z.infer<typeof sceneSchema>;
export type Reel = z.infer<typeof reelSchema>;

const postSchema = z.object({
  id: z.string().min(1).max(60),
  data: z.string().refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && isRealDate(v), "zła data (RRRR-MM-DD)"),
  godzina: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "zła godzina (GG:MM)"),
  kanal: z.enum(CHANNELS, "nieznany kanał"),
  konto: z.string().min(1).max(80),
  /** Brak = rolka (starsze plany). */
  format: z.enum(FORMATS).optional(),
  tytul: z.string().min(1).max(200),
  tekst: z.string().max(6000).default(""),
  obraz: z.string().refine(isCompanyImage, "zdjęcie musi być ze strony firmy").optional(),
  /** Nazwy zdjęć i filmów z „Materiały” (same nazwy, bez ścieżek). Pokazuje je przeglądarka z wybranego folderu. */
  pliki: z.array(fileName).max(10).optional(),
  /** Rolka ułożona w Planerze: z niej powstaje gotowy film. */
  rolka: reelSchema.optional(),
  uwaga: z.string().max(400).optional(),
  /** Numer wcześniejszego szkicu w serwisie Zernio. Tylko do porównania planów, na stronie go nie pokazujemy. */
  zernioId: z.string().max(60).optional(),
  zatwierdzony: z.boolean().default(false),
  /** Post dodany w Planerze przyciskiem „Nowy post”. Tylko taki można usunąć z planu. */
  wlasny: z.boolean().optional(),
});

/** Profile, na które można zrobić nową rolkę. */
export const PROFILES = [
  { kanal: "instagram", konto: "azzuragroup", nazwa: "Instagram Azzura Group" },
  { kanal: "instagram", konto: "dragonwood.pl", nazwa: "Instagram Dragonwood" },
  { kanal: "tiktok", konto: "konto do podłączenia", nazwa: "TikTok" },
  { kanal: "facebook", konto: "Azzura Group", nazwa: "Facebook" },
  { kanal: "linkedin", konto: "Azzura Group", nazwa: "LinkedIn" },
] as const satisfies readonly { kanal: Channel; konto: string; nazwa: string }[];

const planSchema = z.object({
  nazwa: z.string().min(1).max(120),
  posty: z.array(postSchema).min(1, "plan jest pusty").max(200),
});

export type ContentPost = z.infer<typeof postSchema>;
export type ContentPlan = z.infer<typeof planSchema>;
export type ParsedPlan = { ok: true; plan: ContentPlan } | { ok: false; message: string };

/** Czyta plik planu. Zły plik: jedno zdanie, co poprawić. */
export function parseContentPlan(text: string): ParsedPlan {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, message: "To nie jest plik planu. Wybierz plik .json z folderu „plany”." };
  }
  const parsed = planSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path[0] === "posty" && typeof issue.path[1] === "number" ? `Post ${issue.path[1] + 1}: ` : "";
    const field = String(issue.path.at(-1) ?? "plik");
    return { ok: false, message: `Nie udało się wczytać planu. ${where}sprawdź pole „${field}” (${issue.message}).` };
  }
  const ids = parsed.data.posty.map((p) => p.id);
  if (new Set(ids).size !== ids.length) {
    return { ok: false, message: "Nie udało się wczytać planu. Dwa posty mają ten sam numer (id)." };
  }
  return { ok: true, plan: { ...parsed.data, posty: sortPosts(parsed.data.posty) } };
}

export function sortPosts(posts: ContentPost[]) {
  return [...posts].sort((a, b) => `${a.data} ${a.godzina}`.localeCompare(`${b.data} ${b.godzina}`));
}

export type PostStatus = "zatwierdzony" | "sprawdz" | "popraw";

/** Status w liście: zatwierdzony, do sprawdzenia przez człowieka albo do poprawy (post ma błąd). */
export function postStatus(p: ContentPost): PostStatus {
  if (p.zatwierdzony) return "zatwierdzony";
  return postProblems(p).length ? "popraw" : "sprawdz";
}

/** Wszystkie pliki rolki: sceny i gotowy film. */
export const reelFiles = (reel?: Reel) => [...(reel?.sceny.map((x) => x.plik) ?? []), ...(reel?.film ? [reel.film] : []), ...(reel?.grafiki ?? [])];

export const formatOf = (p: Pick<ContentPost, "format">): Format => p.format ?? "rolka";
/** Sceny, które widać w tym formacie: zwykły post pokazuje tylko pierwszą. Reszta zostaje w planie na później. */
export const visibleScenes = (format: Format, sceny: Scene[]) => (format === "post" ? sceny.slice(0, 1) : sceny);

/**
 * Format nowego posta: inny niż poprzedni i następny na tym samym profilu, a z pozostałych ten, którego jest tam najmniej.
 * TikTok to przede wszystkim filmy.
 */
export function suggestFormat(posts: ContentPost[], x: Pick<ContentPost, "kanal" | "konto" | "data" | "godzina">): Format {
  if (x.kanal === "tiktok") return "rolka";
  const same = sortPosts(posts.filter((p) => p.kanal === x.kanal && p.konto === x.konto));
  const when = `${x.data} ${x.godzina}`;
  const at = same.filter((p) => `${p.data} ${p.godzina}` <= when).length;
  const near = [same[at - 1], same[at]].filter(Boolean).map(formatOf);
  const count = (f: Format) => same.filter((p) => formatOf(p) === f).length;
  return FORMATS.filter((f) => !near.includes(f)).sort((a, b) => count(a) - count(b))[0];
}

type FolderFile = { name: string; webkitRelativePath: string; lastModified: number };

/** Najnowszy plik planu z folderu miesiąca („Plan” albo „Zatwierdzone”). */
export function findPlanFile<T extends FolderFile>(files: T[]): T | undefined {
  return files
    .filter((f) => f.name.toLowerCase().endsWith(".json") && /\/(Plan|Zatwierdzone)\/[^/]+$/.test(f.webkitRelativePath))
    .sort((a, b) => b.lastModified - a.lastModified)[0];
}

/** Zdjęcia i filmy z „Materiały”, których nie ma jeszcze w żadnym poście. Najnowsze pierwsze. */
export function newMaterials<T extends FolderFile>(files: T[], posts: ContentPost[]): T[] {
  const used = new Set(posts.flatMap((p) => [...(p.pliki ?? []), ...reelFiles(p.rolka)]).map(fileKey));
  return files
    .filter(
      (f) =>
        /\/Materiały\//.test(f.webkitRelativePath.normalize("NFC")) &&
        /\.(jpe?g|png|webp|mp4|mov|webm)$/i.test(f.name) &&
        !used.has(fileKey(f.name)),
    )
    .sort((a, b) => b.lastModified - a.lastModified);
}

/** Pliki z „Materiały” według podfolderów, czyli produktów. Pliki luzem i gotowe grafiki pomijamy. */
export function materialFolders(files: FolderFile[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of files) {
    const folder = /\/Materiały\/([^/]+)\//.exec(f.webkitRelativePath.normalize("NFC"))?.[1];
    if (folder && (isImage(f.name) || isVideo(f.name))) (out[folder] ??= []).push(f.name.normalize("NFC"));
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b, "pl")));
}

/** Widok miesiąca dla Planera: taki sam z folderu na komputerze i z wersji online. */
export function describeMonth<T extends FolderFile>({ month, months, plan, files, usedElsewhere = [] }: { month: string; months: string[]; plan: ContentPlan; files: T[]; /** Posty z pozostałych miesięcy, gdy materiały są wspólne. */ usedElsewhere?: ContentPost[] }) {
  const there = new Set(files.map((f) => fileKey(f.name)));
  const extra = newMaterials(files, [...plan.posty, ...usedElsewhere]);
  return {
    ok: true as const,
    month,
    months,
    plan,
    media: [...new Set(plan.posty.flatMap((p) => [...(p.pliki ?? []), ...reelFiles(p.rolka)]))].filter((n) => there.has(fileKey(n))),
    // Wszystkie zdjęcia i filmy miesiąca do wyboru w poście, najnowsze pierwsze.
    library: files.filter((f) => /\.(jpe?g|png|webp|mp4|mov|webm)$/i.test(f.name)).sort((a, b) => b.lastModified - a.lastModified).map((f) => f.name.normalize("NFC")),
    folders: materialFolders(files),
    fresh: { total: extra.length, names: extra.slice(0, 12).map((f) => f.name) },
  };
}

export const MEDIA_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

/** Największy plik w zasobniku online. */
export const MAX_CLOUD_FILE = 50 * 1024 * 1024;

const toCode = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text.normalize("NFC")))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromCode = (code: string) => new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

/**
 * Adres pliku w zasobniku: wspólny dla wszystkich miesięcy, tak jak foldery na komputerze.
 * Zasobnik nie przyjmuje polskich liter, więc podfolder i nazwa są zakodowane i rozdzielone kropką.
 */
export const cloudKey = (folder: string, name: string, podfolder = "") => `wspolne/${folder}/${toCode(podfolder)}.${toCode(name)}`;

/** Podfolder i nazwa pliku z adresu w zasobniku albo null, gdy to nie jest plik z Planera. */
export function cloudFileName(code: string): { name: string; podfolder: string } | null {
  try {
    const [podfolder, name, more] = code.split(".").map(fromCode);
    return more === undefined && fileName.safeParse(name).success && !/[\\/]/.test(podfolder) ? { name, podfolder } : null;
  } catch {
    return null;
  }
}

/**
 * Łączy plan z komputera i z internetu. `base` to plan z ostatniej synchronizacji.
 * Post zmieniony po jednej stronie bierzemy stamtąd. Zmieniony po obu: zostaje wersja z komputera, a tytuł trafia na listę.
 */
export function mergePlans(base: string | undefined, local: string, cloud: string): { ok: true; text: string; conflicts: string[] } | { ok: false; message: string } {
  for (const text of [local, cloud]) {
    const parsed = parseContentPlan(text);
    if (!parsed.ok) return parsed;
  }
  type Raw = { posty: { id: string; tytul: string }[] };
  const [b, l, c] = [base ?? '{"posty":[]}', local, cloud].map((t) => JSON.parse(t) as Raw);
  const by = (r: Raw) => new Map(r.posty.map((p) => [p.id, p]));
  const [bm, lm, cm] = [by(b), by(l), by(c)];
  const conflicts: string[] = [];
  const posty = [...new Set([...lm.keys(), ...cm.keys()])].flatMap((id) => {
    const [x, y, z0] = [lm.get(id), cm.get(id), bm.get(id)];
    const [xs, ys, zs] = [x, y, z0].map((p) => p && JSON.stringify(p));
    if (xs === ys || ys === zs) return x ? [x] : [];
    if (xs === zs) return y ? [y] : [];
    if (x && y) conflicts.push(x.tytul);
    return [(x ?? y)!];
  });
  const text = JSON.stringify({ ...l, posty }, null, 2);
  const after = parseContentPlan(text);
  return after.ok ? { ok: true, text, conflicts } : after;
}

/** Nazwy z macOS mogą mieć polskie litery zapisane inaczej niż w pliku planu. */
export const fileKey = (name: string) => name.normalize("NFC").toLowerCase();

/** Produkt z katalogu → podfolder w „Materiały”. */
const PRODUCT_FOLDERS: [RegExp, string][] = [
  [/boardex/, "BoardeX"],
  [/fibrex/, "Fibrex"],
  [/thermofloor/, "ThermoFloor"],
  [/dragonwood/, "Dragonwood"],
  [/betopan/, "Betopan"],
  [/muxboard/, "Muxboard"],
  [/vinylbond/, "Vinylbond"],
  [/hpl/, "Płyty HPL"],
  [/masaf/, "Poliwęglan"],
  [/sklejka/, "Sklejka"],
];

/** Zdjęcia produktu z „Materiały”. Bez filmów i logo; produkt bez folderu: pusta lista. */
export function productPhotos(folders: Record<string, string[]>, slug: string): string[] {
  const folder = PRODUCT_FOLDERS.find(([re]) => re.test(slug))?.[1];
  return (folder ? (folders[folder] ?? []) : []).filter((n) => isImage(n) && !/logo/i.test(n));
}

/** Czego brakuje, zanim post można zatwierdzić. Pusta lista = gotowy. */
export function postProblems(p: ContentPost) {
  const problems: string[] = [];
  if (!p.tekst.trim()) problems.push("Brak tekstu.");
  if (!p.obraz && !(p.rolka ? reelFiles(p.rolka) : (p.pliki ?? [])).length) problems.push("Brak zdjęcia albo filmu.");
  if (formatOf(p) === "karuzela" && (p.rolka?.sceny ?? p.pliki ?? []).length < 2) problems.push("Karuzela potrzebuje co najmniej 2 plansz.");
  if (p.tekst.length > CHANNEL_LIMIT[p.kanal]) problems.push(`Tekst jest za długi (najwyżej ${CHANNEL_LIMIT[p.kanal]} znaków).`);
  if (/\d[\d\s.,]*\s?(zł|pln|eur|€|euro|usd|\$)/i.test(p.tekst)) problems.push("W tekście jest kwota, a cen nie podajemy.");
  // Dragonwood ma osobny profil na Instagramie.
  if (p.kanal === "instagram" && p.konto === "azzuragroup" && /dragonwood/i.test(`${p.tytul} ${p.tekst}`)) {
    problems.push("Dragonwood ma własny Instagram (dragonwood.pl). Ten post jest na profilu Azzura Group.");
  }
  return problems;
}

const MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];

/** Folder miesiąca, np. „01 Styczeń 2027”. */
export function isMonthFolder(name: string) {
  const m = /^(\d{2}) (\p{L}+) (20\d{2})$/u.exec(name.normalize("NFC"));
  return Boolean(m && MONTHS[Number(m[1]) - 1] === m[2].toLowerCase());
}

/** „2027-01” → „01 Styczeń 2027”. */
export const monthFolder = (key: string) => {
  const name = MONTHS[Number(key.slice(5, 7)) - 1];
  return `${key.slice(5, 7)} ${name[0].toUpperCase()}${name.slice(1)} ${key.slice(0, 4)}`;
};

/** Czy miesiąc już się skończył. `today`: „2027-02-01”. */
export const isFinished = (month: string, today: string) => monthKey(month.normalize("NFC")) < today.slice(0, 7);

/** Pliki użyte tylko w zakończonych miesiącach. Plik potrzebny w bieżącym albo następnym zostaje. */
export function finishedFiles(finished: ContentPost[], active: ContentPost[]): Set<string> {
  const names = (posts: ContentPost[]) => posts.flatMap((p) => [...(p.pliki ?? []), ...reelFiles(p.rolka)]).map(fileKey);
  const needed = new Set(names(active));
  return new Set(names(finished).filter((n) => !needed.has(n)));
}

/** Miesiąc na start: bieżący, a gdy nie ma w nim planu, to najbliższy następny, na końcu ostatni. Lista jest po kolei. */
export function pickMonth(months: string[], now: Date): string | undefined {
  const key = (m: string) => `${m.slice(-4)}-${m.slice(0, 2)}`;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return months.find((m) => key(m) >= today) ?? months.at(-1);
}

export const changesSchema = z.object({
  miesiac: z.string().min(1).max(60),
  zmiany: z
    .array(
      z.object({
        id: z.string().min(1).max(60),
        zatwierdzony: z.boolean(),
        data: postSchema.shape.data.optional(),
        godzina: postSchema.shape.godzina.optional(),
        kanal: postSchema.shape.kanal.optional(),
        konto: postSchema.shape.konto.optional(),
        format: z.enum(FORMATS).optional(),
        tytul: z.string().min(1).max(200).optional(),
        tekst: z.string().max(6000).optional(),
        pliki: z.array(fileName).max(10).optional(),
        rolka: reelSchema.optional(),
      }),
    )
    .min(1)
    .max(200),
});
/** Bezpieczna nazwa pliku z komputera: bez folderów, ukrytych plików i dziwnych znaków. Zły rodzaj pliku: null. */
export function safeMediaName(name: string): string | null {
  const m = /^(.*)\.(jpe?g|png|webp|mp4|mov|webm)$/i.exec(name.normalize("NFC").split(/[\\/]/).pop() ?? "");
  if (!m) return null;
  const stem = m[1].replace(/[^\p{L}\d ()_-]+/gu, "-").replace(/^[-\s]+|[-\s]+$/g, "").slice(0, 80);
  return `${stem || "plik"}.${m[2].toLowerCase()}`;
}

/** Czy początek pliku zgadza się z jego rozszerzeniem. */
export function looksLikeMedia(name: string, head: Uint8Array): boolean {
  const text = String.fromCharCode(...head.slice(0, 12));
  if (/\.jpe?g$/i.test(name)) return head[0] === 0xff && head[1] === 0xd8;
  if (/\.png$/i.test(name)) return text.slice(1, 4) === "PNG";
  if (/\.webp$/i.test(name)) return text.startsWith("RIFF") && text.slice(8, 12) === "WEBP";
  if (/\.webm$/i.test(name)) return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  return /\.(mp4|mov)$/i.test(name) && ["ftyp", "moov", "wide", "mdat"].includes(text.slice(4, 8));
}

/** Pierwsza wolna nazwa: „dom.jpg”, „dom-2.jpg”… Istniejącego pliku nie nadpisujemy. */
export function freeName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map(fileKey));
  const dot = name.lastIndexOf(".");
  let next = name;
  for (let i = 2; used.has(fileKey(next)); i++) next = `${name.slice(0, dot)}-${i}${name.slice(dot)}`;
  return next;
}

/** „01 Styczeń 2027” → „2027-01”. */
export const monthKey = (folder: string) => `${folder.slice(-4)}-${folder.slice(0, 2)}`;

/** Nowy post: pusty, niezatwierdzony post. Resztę uzupełnia się w edytorze. */
export const newPostSchema = z.strictObject({
  miesiac: z.string().min(1).max(60),
  post: postSchema.pick({ data: true, godzina: true, kanal: true, konto: true, format: true, tytul: true }).strict().extend({ id: z.string().regex(/^nowa-[a-z0-9]{4,20}$/) }),
});
export const removePostSchema = z.strictObject({ miesiac: z.string().min(1).max(60), id: z.string().min(1).max(60) });
export type NewPost = z.infer<typeof newPostSchema>["post"];
export const blankPost = (x: NewPost): ContentPost => ({ ...x, tekst: "", rolka: { napisy: "dol", sceny: [] }, zatwierdzony: false, wlasny: true });

type Merged = { ok: true; text: string } | { ok: false; message: string };

/** Szkice rozpisanego miesiąca. Stały numer (id) dnia i kanału, żeby ponowne rozpisanie zastąpiło szkic, a nie dodało drugi. */
export const draftsSchema = z.strictObject({
  miesiac: z.string().min(1).max(60).refine(isMonthFolder),
  posty: z
    .array(postSchema.pick({ data: true, godzina: true, kanal: true, konto: true, format: true, tytul: true, tekst: true, pliki: true }).strict().extend({ id: z.string().regex(/^nowa-k\d{8}[a-z]$/) }))
    .min(1)
    .max(100),
});
export type DraftPost = z.infer<typeof draftsSchema>["posty"][number];

/** Wpisuje szkice do planu miesiąca, a gdy planu nie ma, zakłada go. Posta zatwierdzonego albo poprawionego przez osobę nie rusza. */
export function putDrafts(text: string | null, month: string, drafts: DraftPost[]): Merged {
  if (drafts.some((d) => !d.data.startsWith(monthKey(month.normalize("NFC"))))) return { ok: false, message: "Wybierz dzień z tego miesiąca." };
  if (text !== null) {
    const before = parseContentPlan(text);
    if (!before.ok) return before;
  }
  const raw = (text === null ? { nazwa: month.normalize("NFC").slice(3), posty: [] } : JSON.parse(text)) as { posty: { id: string; zatwierdzony?: boolean; zmieniony?: boolean }[] };
  for (const { pliki, ...d } of drafts) {
    const post = { ...blankPost(d), tekst: d.tekst, rolka: initialReel({ ...d, pliki, zatwierdzony: false }) };
    const at = raw.posty.findIndex((p) => p.id === d.id);
    if (at < 0) raw.posty.push(post);
    else if (!raw.posty[at].zatwierdzony && !raw.posty[at].zmieniony) raw.posty[at] = post;
  }
  const next = JSON.stringify(raw, null, 2);
  const after = parseContentPlan(next);
  return after.ok ? { ok: true, text: next } : after;
}

/** Dopisuje nową rolkę do pliku planu. Reszta pliku zostaje bez zmian. */
export function addPost(text: string, x: NewPost): Merged {
  const before = parseContentPlan(text);
  if (!before.ok) return before;
  const raw = JSON.parse(text) as { posty: unknown[] };
  raw.posty.push(blankPost(x));
  const next = JSON.stringify(raw, null, 2);
  const after = parseContentPlan(next);
  return after.ok ? { ok: true, text: next } : after;
}

/** Usuwa z planu rolkę dodaną w Planerze. Pozostałych postów nie da się tak usunąć. */
export function removePost(text: string, id: string): Merged {
  const before = parseContentPlan(text);
  if (!before.ok) return before;
  if (!before.plan.posty.find((p) => p.id === id)?.wlasny) return { ok: false, message: "Usunąć można tylko post dodany w Planerze." };
  const raw = JSON.parse(text) as { posty: { id: string }[] };
  raw.posty = raw.posty.filter((p) => p.id !== id);
  const next = JSON.stringify(raw, null, 2);
  const after = parseContentPlan(next);
  return after.ok ? { ok: true, text: next } : after;
}

export type PostChange = z.infer<typeof changesSchema>["zmiany"][number];

/** Wpisuje do pliku planu treść, termin, profil i zatwierdzenia postów. Reszta pliku zostaje bez zmian; post z błędem albo dniem z innego miesiąca nie przejdzie. */
export function mergeApprovals(text: string, changes: PostChange[], month?: string): { ok: true; text: string } | { ok: false; message: string } {
  const before = parseContentPlan(text);
  if (!before.ok) return before;
  const raw = JSON.parse(text) as { posty: Record<string, unknown>[] };
  for (const c of changes) {
    const post = raw.posty.find((p) => p.id === c.id);
    if (!post) return { ok: false, message: "Plan w folderze się zmienił. Odśwież stronę." };
    if (month && c.data && !c.data.startsWith(monthKey(month.normalize("NFC")))) return { ok: false, message: "Wybierz dzień z tego miesiąca." };
    for (const key of ["data", "godzina", "kanal", "konto", "format", "tytul", "tekst", "pliki", "rolka"] as const) if (c[key] !== undefined) post[key] = c[key];
    post.zatwierdzony = c.zatwierdzony;
    // Poprawionego posta nie zastąpi ponowne rozpisanie miesiąca.
    if (Object.keys(c).some((k) => k !== "id" && k !== "zatwierdzony")) post.zmieniony = true;
  }
  const next = JSON.stringify(raw, null, 2);
  const after = parseContentPlan(next);
  if (!after.ok) return after;
  const bad = after.plan.posty.find((p) => p.zatwierdzony && changes.some((c) => c.id === p.id) && postProblems(p).length);
  if (bad) return { ok: false, message: `Nie można zatwierdzić „${bad.tytul}”. ${postProblems(bad)[0]}` };
  return { ok: true, text: next };
}

/** Nagłówek Range „bytes=a-b”. Zły albo pusty: null (wysyłamy cały plik). */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

export const isVideo = (name: string) => /\.(mp4|mov|m4v|webm)$/i.test(name);
export const isImage = (name: string) => /\.(jpe?g|png|webp)$/i.test(name);

/** Opis i hasztagi osobno: hasztagi to linie na końcu tekstu, w których są same hasztagi. */
export function splitHashtags(text: string): { opis: string; hasztagi: string } {
  const lines = text.trimEnd().split("\n");
  const tags: string[] = [];
  while (lines.length && /^\s*(#[\p{L}\d_]+[\s,]*)+$/u.test(lines[lines.length - 1])) tags.unshift(lines.pop()!.trim());
  return tags.length ? { opis: lines.join("\n").trimEnd(), hasztagi: tags.join(" ") } : { opis: text, hasztagi: "" };
}

export const joinHashtags = (opis: string, hasztagi: string) => (hasztagi.trim() ? `${opis.trimEnd()}\n\n${hasztagi.trim()}` : opis);

/** Wpisane hasztagi w jednym zapisie: „drewno, #elewacja” → „#drewno #elewacja”, bez powtórek. */
export function tidyHashtags(value: string) {
  const tags = value.split(/[\s,]+/).map((t) => t.replace(/[^\p{L}\d_]/gu, "")).filter(Boolean);
  return [...new Map(tags.map((t) => [t.toLowerCase(), `#${t}`])).values()].join(" ");
}

/** Liczba z tekstu, zawsze taka sama dla tego samego tekstu. */
const seedOf = (text: string) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7);

/** Efekty, które pasują do sceny: wielki napis wymaga napisu, zdjęcie w literach krótkiego słowa. */
export function effectsFor(s: Pick<Scene, "plik" | "duzy" | "cale">): Effect[] {
  const word = s.duzy.trim();
  if (isVideo(s.plik)) return word ? ["przyblizenie", "suwak", "plakat", "ramka"] : ["przyblizenie", "suwak", "ramka"];
  // PNG to zwykle produkt wycięty z tła: potrzebuje układu z tłem.
  if (s.cale || /\.png$/i.test(s.plik)) return word ? ["ramka", "plakat"] : ["ramka"];
  return ["detal", "przejazd", "deski", "suwak", "ramka", ...(word ? (["plakat"] as const) : []), ...(word && word.length <= 9 ? (["litery"] as const) : [])];
}

/** Inny efekt w każdej scenie, bez powtórzenia sceny obok. To samo ziarno daje ten sam układ. */
export function mixEffects(sceny: Scene[], seed: number, start?: Effect): Scene[] {
  let n = seed >>> 0;
  const used = new Map<Effect, number>();
  let last = start;
  return sceny.map((s) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const all = effectsFor(s);
    const other = all.filter((e) => e !== last);
    const pool = other.length ? other : all;
    // Najpierw efekty, których w tej rolce było najmniej.
    const least = Math.min(...pool.map((e) => used.get(e) ?? 0));
    const best = pool.filter((e) => (used.get(e) ?? 0) === least);
    last = best[(n >>> 16) % best.length];
    used.set(last, (used.get(last) ?? 0) + 1);
    return { ...s, efekt: last };
  });
}

/** Długość scen ze zdjęciem w danym tempie. Długi napis dostaje więcej czasu, a filmy zostają bez zmian. */
export function withTempo(sceny: Scene[], tempo: Tempo): Scene[] {
  const base = { spokojne: 4, zwykle: 3, dynamiczne: 2 }[tempo];
  return sceny.map((s) => (isVideo(s.plik) ? s : { ...s, sekundy: base + (s.duzy.length + s.maly.length > 45 ? 1 : 0) }));
}

/** Cała rolka w podanej liczbie sekund: sceny skracają się i wydłużają po równo, każda od 1 do 20 s. */
export function withLength(sceny: Scene[], total: number): Scene[] {
  const k = total / Math.max(1, reelLength(sceny));
  const next = sceny.map((s) => ({ ...s, sekundy: Math.min(20, Math.max(1, Math.round(s.sekundy * k * 2) / 2)) }));
  // Zaokrąglenia do pół sekundy oddajemy scenom, które mają jeszcze miejsce.
  for (let left = Math.round((total - reelLength(next)) * 2); left !== 0; ) {
    const step = Math.sign(left) * 0.5;
    const room = next.filter((s) => s.sekundy + step >= 1 && s.sekundy + step <= 20).sort((a, b) => step * (a.sekundy - b.sekundy))[0];
    if (!room) break;
    room.sekundy += step;
    left -= Math.sign(left);
  }
  return next;
}

/** Gotowe style rolki: kolory, tempo, wielkość napisów i dopasowany ruch zdjęć. */
export const STYLES = [
  { id: "firmowa", nazwa: "Firmowa", kolor: "firmowe", tempo: "zwykle", drobne: false, napisy: "dol", efekty: ["plakat", "detal", "ramka", "przejazd"] },
  { id: "spokojna", nazwa: "Spokojna", kolor: "lagodne", tempo: "spokojne", drobne: true, napisy: "dol", efekty: ["przyblizenie", "przejazd"] },
  { id: "elegancka", nazwa: "Elegancka", kolor: "glebokie", tempo: "spokojne", drobne: true, napisy: "srodek", efekty: ["ramka", "przyblizenie"] },
  { id: "dynamiczna", nazwa: "Dynamiczna", kolor: "firmowe", tempo: "dynamiczne", drobne: false, napisy: "gora", efekty: ["suwak", "deski", "plakat", "detal"] },
] as const satisfies readonly { id: string; nazwa: string; kolor: Color; tempo: Tempo; drobne: boolean; napisy: Reel["napisy"]; efekty: readonly Effect[] }[];
export type StyleId = (typeof STYLES)[number]["id"];

/** Ta sama rolka w innym stylu: zdjęcia, napisy i ich kolejność zostają. */
export function withStyle(reel: Reel, id: StyleId): Reel {
  const style = STYLES.find((x) => x.id === id)!;
  let next = 0;
  const sceny = withTempo(reel.sceny, style.tempo).map((s) => {
    const fits: Effect[] = effectsFor(s);
    // Produkt wycięty z tła potrzebuje układu z tłem, więc tam zostają tylko pasujące efekty.
    if (!s.cale && !/\.png$/i.test(s.plik)) fits.push("przyblizenie");
    const pool: Effect[] = style.efekty.filter((e) => fits.includes(e));
    return { ...s, efekt: pool.length ? pool[next++ % pool.length] : fits[0] };
  });
  return { ...reel, barwy: undefined, kolor: style.kolor, tempo: style.tempo, drobne: style.drobne, napisy: style.napisy, sceny };
}

/** Rolka na start: zapisana w planie albo ze zdjęć i filmów posta, z tytułem na pierwszym zdjęciu. */
export function initialReel(p: ContentPost): Reel {
  if (p.rolka) return p.rolka;
  const files = (p.pliki ?? []).filter((n) => isImage(n) || isVideo(n)).slice(0, MAX_SCENES);
  return {
    napisy: "dol",
    sceny: mixEffects(
      files.map((plik, i) => ({ plik, sekundy: isVideo(plik) ? 12 : 3, duzy: i === 0 && isImage(plik) ? p.tytul.split(/[:,]/)[0].slice(0, 80) : "", maly: "", cale: false })),
      seedOf(p.tytul),
    ),
  };
}

export const reelLength = (sceny: Pick<Scene, "sekundy">[]) => sceny.reduce((sum, x) => sum + x.sekundy, 0);

/** Która scena jest w danej sekundzie i ile sekund w niej minęło. */
export function sceneAt(sceny: Pick<Scene, "sekundy">[], time: number): { index: number; local: number } {
  let start = 0;
  for (const [index, x] of sceny.entries()) {
    if (time < start + x.sekundy || index === sceny.length - 1) return { index, local: Math.min(Math.max(0, time - start), x.sekundy) };
    start += x.sekundy;
  }
  return { index: 0, local: 0 };
}

/** Prośba o nową treść albo o zmianę („krótsze napisy, zacznij od trzeciego zdjęcia”). */
export const rewriteSchema = z.strictObject({
  mode: z.literal("tresc"),
  format: z.enum(FORMATS).default("rolka"),
  kanal: z.enum(CHANNELS),
  konto: z.string().min(1).max(80),
  tytul: z.string().min(1).max(200),
  tekst: z.string().max(6000),
  polecenie: z.string().trim().max(500, "Opis zmiany może mieć najwyżej 500 znaków.").default(""),
  napisy: z.enum(["gora", "srodek", "dol"]),
  sceny: z.array(z.strictObject({ film: z.boolean(), sekundy: z.number().min(1).max(20), duzy: z.string().max(80), maly: z.string().max(120), cale: z.boolean(), efekt: z.enum(EFFECTS).optional() })).max(MAX_SCENES),
});
export type RewriteRequest = z.infer<typeof rewriteSchema>;

export const rewriteOutputSchema = z.object({
  tytul: z.string().min(1).max(200).describe("Krótki tytuł roboczy posta."),
  opis: z.string().min(1).max(3000).describe("Opis pod postem, bez hasztagów."),
  hasztagi: z.array(z.string().max(60)).max(15),
  napisy: z.enum(["gora", "srodek", "dol"]).describe("Miejsce napisów na obrazie."),
  sceny: z
    .array(
      z.object({
        nr: z.number().int().describe("Numer sceny z danych, od 1."),
        sekundy: z.number(),
        duzy: z.string().max(80).describe("Duży napis, 2–5 słów albo pusty."),
        maly: z.string().max(120).describe("Mały napis pod spodem albo pusty."),
        cale: z.boolean().describe("true: całe zdjęcie bez przycinania."),
        efekt: z.enum(EFFECTS).describe("Sposób pokazania sceny."),
      }),
    )
    .max(MAX_SCENES),
  uwaga: z.string().max(300).describe("Czego z prośby nie da się zrobić w tym edytorze. Pusty tekst, gdy wszystko zrobione."),
});

/** Układ scen od modelu → sceny z prawdziwymi plikami. Nieznane numery pomijamy; pusta lista zostawia obecny układ. */
export function applyScenes(current: Scene[], next: z.infer<typeof rewriteOutputSchema>["sceny"]): Scene[] {
  const out = next.flatMap((x) => {
    const base = current[x.nr - 1];
    return base ? [{ ...base, duzy: x.duzy.trim(), maly: x.maly.trim(), cale: x.cale, efekt: x.efekt, sekundy: Math.min(20, Math.max(1, Math.round(x.sekundy * 2) / 2)) }] : [];
  });
  return out.length ? out : current;
}
