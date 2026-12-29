/**
 * Plik z komputera (PDF, Word, Excel, PowerPoint, CSV, tekst) → tekst do bazy wiedzy.
 * Działa w przeglądarce: plik nie idzie na serwer, wysyłamy sam odczytany tekst.
 */
import { readXlsx, rowsFromText, unzip, xmlText } from "./articlesCore.ts";

export const FILE_TYPES = [".pdf", ".docx", ".xlsx", ".pptx", ".csv", ".txt", ".md"] as const;
export const MAX_FILE_MB = 25;
/** Najwyżej tyle części robimy z jednego długiego pliku. */
export const MAX_PARTS = 10;

const extension = (name: string) => /\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? "";

/** Jedna postać tekstu: bez znaków sterujących, najwyżej jedna pusta linia z rzędu. */
export function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u00ad\ufeff]/g, "")
    .replace(/[\t\u00a0 ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Tytuł z nazwy pliku: bez rozszerzenia i podkreśleń. */
export function titleFromName(name: string): string {
  return name.normalize("NFC").replace(/\.[^.]+$/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
}

/** Tabela → jeden akapit na wiersz, z nazwami kolumn. Dzięki temu fragment jest zrozumiały bez reszty tabeli. */
export function rowsToText(rows: string[][]): string {
  const clean = rows.map((r) => r.map((c) => c.replace(/\s+/g, " ").trim()));
  const at = clean.findIndex((r) => r.filter(Boolean).length > 1);
  if (at < 0) return clean.map((r) => r.find(Boolean) ?? "").filter(Boolean).join("\n\n");
  const head = clean[at];
  const out = clean.slice(0, at).map((r) => r.find(Boolean) ?? "");
  const body = clean.slice(at + 1);
  if (!body.some((r) => r.some(Boolean))) out.push(head.filter(Boolean).join("; "));
  for (const r of body) out.push(r.map((c, i) => (c && head[i] ? `${head[i]}: ${c}` : c)).filter(Boolean).join("; "));
  return out.filter(Boolean).join("\n\n");
}

const paragraphText = (xml: string, tag: "w" | "a") =>
  [...xml.matchAll(new RegExp(`<${tag}:t(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}:t>|<${tag}:(tab|br|cr)\\b[^>]*/?>`, "g"))]
    .map((m) => (m[2] ? (m[2] === "tab" ? " " : "\n") : xmlText(m[1])))
    .join("")
    .trim();

/** Treść dokumentu Worda. Nagłówek i lista zostają razem ze swoim akapitem, wiersz tabeli jest w jednej linii. */
export function wordText(xml: string): string {
  const body = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "");
  let out = "";
  let glue = false; // poprzedni akapit był nagłówkiem
  let list = false;
  // Tabela (bez zagnieżdżonych) albo zwykły akapit.
  for (const [part] of body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*?(?<!\/)>[\s\S]*?<\/w:p>/g)) {
    const table = part.startsWith("<w:tbl>");
    const text = table
      ? [...part.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)]
          .map(([, row]) =>
            [...row.matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)]
              .map(([, cell]) => [...cell.matchAll(/<w:p\b[^>]*?(?<!\/)>[\s\S]*?<\/w:p>/g)].map(([p]) => paragraphText(p, "w")).filter(Boolean).join(" ").replace(/\s+/g, " "))
              .filter(Boolean)
              .join(" | "),
          )
          .filter(Boolean)
          .join("\n")
      : paragraphText(part, "w");
    if (!text) continue;
    const item = !table && /<w:numPr>/.test(part);
    out += (out ? (glue || (item && list) ? "\n" : "\n\n") : "") + (item ? `- ${text}` : text);
    glue = !table && /<w:pStyle w:val="(?:Heading|Nag\w*wek|Title|Tytu)/i.test(part);
    list = item;
  }
  return out;
}

type Unzipped = Map<string, () => Promise<string>>;

async function slidesText(files: Unzipped): Promise<string> {
  const nr = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1]);
  const names = [...files.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => nr(a) - nr(b));
  const slides = await Promise.all(names.map((n) => files.get(n)!()));
  return slides
    .map((xml) => [...xml.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)].map(([p]) => paragraphText(p, "a")).filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n\n");
}

/** Kawałek tekstu ze strony PDF (tak podaje go biblioteka pdf.js). */
export type PdfItem = { str: string; transform: number[]; width: number; height: number };

/**
 * Kawałki tekstu z jednej strony PDF → linie i akapity.
 * Odstęp między liniami większy niż zwykle albo większa czcionka zaczyna nowy akapit, a nagłówek zostaje przy swoim tekście.
 */
export function pdfPageText(items: PdfItem[]): string {
  type Line = { text: string; y: number; h: number; end: number };
  const lines: Line[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const [x, y] = [it.transform[4], it.transform[5]];
    const h = it.height || Math.abs(it.transform[3]) || 10;
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < 0.5 * Math.max(h, last.h) && x >= last.end - h) {
      const gap = x - last.end;
      last.text += (gap > 2 * h ? " | " : gap > 0.15 * h || /\s$/.test(last.text) ? " " : "") + it.str.trim();
      last.end = x + it.width;
      last.h = Math.max(last.h, h);
    } else lines.push({ text: it.str.trim(), y, h, end: x + it.width });
  }
  let out = "";
  lines.forEach((l, i) => {
    const p = lines[i - 1];
    if (!p) return void (out = l.text);
    const gap = p.y - l.y;
    const heading = p.h > l.h * 1.15; // poprzednia linia była nagłówkiem
    const fresh = gap < 0 || l.h > p.h * 1.15 || gap > (heading ? 4 : 1.8) * Math.max(p.h, l.h);
    if (!fresh && /\p{Ll}-$/u.test(p.text) && /^\p{Ll}/u.test(l.text)) out = out.slice(0, -1) + l.text;
    else out += (fresh ? "\n\n" : "\n") + l.text;
  });
  return out;
}

/** Strony PDF → jeden tekst. Stopka albo nagłówek powtórzony na większości stron zostaje tylko raz, numery stron znikają. */
export function joinPdfPages(pages: string[]): string {
  const count = new Map<string, number>();
  for (const p of pages) for (const l of new Set(p.split("\n"))) count.set(l, (count.get(l) ?? 0) + 1);
  const seen = new Set<string>();
  return pages
    .map((p) =>
      p
        .split("\n")
        .filter((l) => {
          if (/^(?:(?:strona|str\.|page)\s*)?\d{1,4}(?:\s*(?:\/|z|of)\s*\d{1,4})?$/i.test(l.trim())) return false;
          if (!l.trim() || pages.length < 3 || count.get(l)! <= pages.length * 0.6) return true;
          return seen.has(l) ? false : !!seen.add(l);
        })
        .join("\n"),
    )
    .join("\n\n");
}

async function pdfText(data: ArrayBuffer): Promise<string> {
  // Biblioteka jest duża, więc pobiera się dopiero przy pierwszym pliku PDF.
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(data));
  try {
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      pages.push(pdfPageText(items.filter((i): i is typeof i & PdfItem => "str" in i)));
      page.cleanup();
    }
    return joinPdfPages(pages);
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** Błąd z gotowym zdaniem dla osoby. */
export class FileTextError extends Error {}

/** Cały plik → tekst. Rzuca FileTextError ze zrozumiałym powodem. */
export async function readFileText(name: string, data: ArrayBuffer): Promise<string> {
  const ext = extension(name);
  if (ext === ".doc" || ext === ".xls" || ext === ".ppt") throw new FileTextError(`to stary format Office. Zapisz plik jako ${ext}x`);
  if (!(FILE_TYPES as readonly string[]).includes(ext)) throw new FileTextError("tego rodzaju pliku nie odczytamy");
  if (data.byteLength > MAX_FILE_MB * 1024 * 1024) throw new FileTextError(`plik jest większy niż ${MAX_FILE_MB} MB`);
  let text: string;
  try {
    if (ext === ".pdf") text = await pdfText(data);
    else if (ext === ".docx") text = wordText((await (await unzip(data)).get("word/document.xml")?.()) ?? "");
    else if (ext === ".pptx") text = await slidesText(await unzip(data));
    else if (ext === ".xlsx") text = (await readXlsx(data)).map(rowsToText).filter(Boolean).join("\n\n");
    else {
      const plain = decodeText(data);
      text = ext === ".csv" ? rowsToText(rowsFromText(plain)) : plain;
    }
  } catch (err) {
    if (err instanceof Error && err.name === "PasswordException") throw new FileTextError("plik jest chroniony hasłem");
    throw new FileTextError("nie udało się go odczytać, plik może być uszkodzony");
  }
  const clean = tidy(text);
  // Skan to same zdjęcia stron: tekstu nie ma albo są pojedyncze znaki.
  if (clean.replace(/\s/g, "").length < (ext === ".pdf" ? 20 : 1))
    throw new FileTextError(ext === ".pdf" ? "to skan bez tekstu. Potrzebny jest PDF, w którym da się zaznaczyć tekst" : "plik nie ma tekstu");
  return clean;
}

/** UTF-8, a gdy się nie zgadza, polskie kodowanie Windows (tak zapisuje CSV starszy Excel). */
function decodeText(data: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1250").decode(data);
  }
}

/** Długi tekst → części do `max` znaków, cięte na pustej linii (awaryjnie na końcu linii albo odstępie). */
export function splitIntoParts(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const cut = ["\n\n", "\n", " "].map((s) => rest.lastIndexOf(s, max)).find((i) => i > max / 2) ?? max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
