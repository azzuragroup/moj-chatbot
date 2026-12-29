// Odczyt plików do bazy wiedzy: Word, Excel, PowerPoint, PDF, CSV i podział długich tekstów.
import test from "node:test";
import assert from "node:assert/strict";
import * as f from "../lib/fileText.ts";

/** Najprostszy ZIP bez kompresji. */
function zip(files) {
  const enc = new TextEncoder();
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(enc.encode(name));
    const d = Buffer.from(enc.encode(text));
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt32LE(d.length, 18);
    l.writeUInt32LE(d.length, 22);
    l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt32LE(d.length, 20);
    c.writeUInt32LE(d.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(offset, 42);
    local.push(l, n, d);
    central.push(c, n);
    offset += 30 + n.length + d.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, dir, end])).buffer;
}
const buf = (s) => new Uint8Array(Buffer.from(s)).buffer;

/** Mały PDF z podanymi liniami: [x, y, wielkość, tekst]. */
function pdf(lines) {
  const stream = lines.map(([x, y, s, t]) => `BT /F1 ${s} Tf ${x} ${y} Td (${t}) Tj ET`).join("\n");
  const obj = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const at = obj.map((o, i) => {
    const p = out.length;
    out += `${i + 1} 0 obj${o}endobj\n`;
    return p;
  });
  const x = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return buf(out);
}

test("Word: nagłówek przy akapicie, lista razem, tabela w wierszach, bez skreśleń", async () => {
  const p = (t, pr = "") => `<w:p w:rsidR="1"><w:pPr>${pr}</w:pPr><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const li = '<w:numPr><w:ilvl w:val="0"/></w:numPr>';
  const xml = `<w:document><w:body>${p("Montaż", '<w:pStyle w:val="Nagwek1"/>')}${p("Wkręty co 20 cm &amp; równo.")}<w:p/>${p("Wiertarka", li)}${p("Poziomica", li)}<w:tbl><w:tr><w:tc>${p("Grubość")}</w:tc><w:tc>${p("12,5 mm")}</w:tc></w:tr><w:tr><w:tc>${p("Klasa")}</w:tc><w:tc>${p("A1")}</w:tc></w:tr></w:tbl><w:p><w:del><w:r><w:delText>stare</w:delText></w:r></w:del></w:p></w:body></w:document>`;
  assert.equal(
    await f.readFileText("a.DOCX", zip({ "word/document.xml": xml })),
    "Montaż\nWkręty co 20 cm & równo.\n\n- Wiertarka\n- Poziomica\n\nGrubość | 12,5 mm\nKlasa | A1",
  );
});

test("Excel, CSV i PowerPoint", async () => {
  const cell = (r, t) => `<c r="${r}" t="inlineStr"><is><t>${t}</t></is></c>`;
  const sheet = `<worksheet><sheetData><row r="1">${cell("A1", "Produkt")}${cell("B1", "Grubość")}</row><row r="2">${cell("A2", "BoardeX")}<c r="B2"><v>12.5</v></c></row></sheetData></worksheet>`;
  assert.equal(await f.readFileText("a.xlsx", zip({ "xl/worksheets/sheet1.xml": sheet })), "Produkt: BoardeX; Grubość: 12.5");
  assert.equal(await f.readFileText("a.csv", new Uint8Array([0x50, 0xb3, 0x79, 0x74, 0x61, 0x3b, 0x4b, 0x0a, 0x46, 0x3b, 0x41, 0x31]).buffer), "Płyta: F; K: A1");
  const slide = (t) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
  assert.equal(await f.readFileText("a.pptx", zip({ "ppt/slides/slide10.xml": slide("Drugi"), "ppt/slides/slide2.xml": slide("Pierwszy") })), "Pierwszy\n\nDrugi");
});

test("PDF: linie, akapity i komórki tabeli", async () => {
  const text = await f.readFileText(
    "karta.pdf",
    pdf([
      [50, 800, 20, "Opis produktu"],
      [50, 770, 10, "Pierwsza linia akapitu"],
      [50, 758, 10, "druga linia akapitu."],
      [50, 720, 10, "Klasa"],
      [300, 720, 10, "A1"],
    ]),
  );
  assert.equal(text, "Opis produktu\nPierwsza linia akapitu\ndruga linia akapitu.\n\nKlasa | A1");
});

test("PDF: powtórzona stopka zostaje raz, numery stron znikają", () => {
  assert.equal(f.joinPdfPages(["A\nAzzura\n1", "B\nAzzura\nStrona 2 z 3", "C\nAzzura\n3/3"]), "A\nAzzura\n\nB\n\nC");
});

test("Zrozumiały powód, gdy pliku nie da się odczytać", async () => {
  await assert.rejects(f.readFileText("skan.pdf", pdf([])), /skan bez tekstu/);
  await assert.rejects(f.readFileText("a.doc", buf("x")), /Zapisz plik jako \.docx/);
  await assert.rejects(f.readFileText("a.exe", buf("x")), f.FileTextError);
  await assert.rejects(f.readFileText("a.docx", buf("to nie jest zip")), /uszkodzony/);
  await assert.rejects(f.readFileText("a.pdf", buf("to nie jest pdf")), /uszkodzony/);
});

test("Długi tekst dzieli się na pustej linii i nic nie ginie", () => {
  const text = Array.from({ length: 50 }, (_, i) => `Akapit ${i} ${"x".repeat(80)}`).join("\n\n");
  const parts = f.splitIntoParts(text, 1000);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 1000 && p.startsWith("Akapit")));
  assert.equal(parts.join("\n\n"), text);
  assert.deepEqual(f.splitIntoParts("krótki", 1000), ["krótki"]);
  assert.equal(f.titleFromName("Karta_techniczna_ BoardeX.pdf"), "Karta techniczna BoardeX");
});
