// Testy planu treści z folderu: sprawdzenie pliku, kolejność, blokada zatwierdzenia. Bez sieci.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addPost, effectsFor, cloudFileName, cloudKey, formatOf, putDrafts, isFinished, finishedFiles, monthFolder, draftsSchema, mergePlans, reelFiles, suggestFormat, visibleScenes, mixEffects, monthKey, newPostSchema, removePost, applyScenes, changesSchema, freeName, initialReel, joinHashtags, looksLikeMedia, reelLength, safeMediaName, sceneAt, splitHashtags, tidyHashtags, fileKey, findPlanFile, productPhotos, materialFolders, isMonthFolder, mergeApprovals, newMaterials, parseRange, pickMonth, parseContentPlan, postProblems, postStatus } from "../lib/contentPlanCore.ts";

const post = (x = {}) => ({ id: "1", data: "2027-01-05", godzina: "08:00", kanal: "linkedin", konto: "Azzura Group", tytul: "T", tekst: "Tekst", pliki: ["a.jpg"], ...x });
const parse = (...posty) => parseContentPlan(JSON.stringify({ nazwa: "Plan", posty }));

test("poprawny plan: posty po dacie i godzinie, domyślnie niezatwierdzone", () => {
  const r = parse(post({ id: "b", data: "2027-01-06" }), post({ id: "c", godzina: "18:00" }), post({ id: "a" }));
  assert.ok(r.ok);
  assert.deepEqual(r.plan.posty.map((p) => p.id), ["a", "c", "b"]);
  assert.ok(r.plan.posty.every((p) => p.zatwierdzony === false));
});

test("zły plik: komunikat zamiast wyjątku", () => {
  assert.match(parseContentPlan("to nie json").message, /plik planu/);
  assert.match(parse(post(), post({ id: "2", kanal: "myspace" })).message, /Post 2: .*kanal/);
  assert.match(parse(post({ data: "2027-02-30" })).message, /data/);
  assert.match(parse(post(), post()).message, /ten sam numer/);
  assert.equal(parse().ok, false);
});

test("zdjęcia tylko ze strony firmy", () => {
  assert.equal(parse(post({ obraz: "https://azzuragroup.com/a.jpg" })).ok, true);
  for (const obraz of ["https://zly.example/a.jpg", "http://azzuragroup.com/a.jpg", "https://azzuragroup.com.zly.example/a.jpg", "javascript:alert(1)"])
    assert.equal(parse(post({ obraz })).ok, false, obraz);
});

test("blokada zatwierdzenia: brak tekstu, za długi tekst, kwota", () => {
  const p = (x) => parse(post(x)).plan.posty[0];
  assert.deepEqual(postProblems(p()), []);
  assert.match(postProblems(p({ tekst: "" }))[0], /Brak tekstu/);
  assert.deepEqual(postProblems(p({ tekst: "", zernioId: "x" })), ["Brak tekstu."]);
  assert.match(postProblems(p({ kanal: "tiktok", tekst: "a".repeat(2201) }))[0], /za długi/);
  assert.match(postProblems(p({ tekst: "Tylko 99 zł" }))[0], /kwota/);
  assert.deepEqual(postProblems(p({ pliki: undefined })), ["Brak zdjęcia albo filmu."]);
  assert.deepEqual(postProblems(p({ rolka: { napisy: "gora", sceny: [] } })), ["Brak zdjęcia albo filmu."]);
});

test("folder miesiąca: najnowszy plan, inne pliki json pominięte", () => {
  const f = (webkitRelativePath, lastModified) => ({ name: webkitRelativePath.split("/").at(-1), webkitRelativePath, lastModified });
  const files = [f("01/Plan/a.json", 1), f("01/Zatwierdzone/b.json", 5), f("01/Materiały/c.json", 9), f("01/Plan/d.jpg", 8)];
  assert.equal(findPlanFile(files)?.name, "b.json");
  assert.equal(findPlanFile([files[2]]), undefined);
});

test("pliki posta: sama nazwa bez ścieżki, polskie litery z macOS pasują", () => {
  assert.equal(parse(post({ pliki: ["dom.jpg"] })).ok, true);
  assert.equal(parse(post({ pliki: ["../tajne.jpg"] })).ok, false);
  assert.equal(fileKey("Świerk.JPG".normalize("NFD")), fileKey("świerk.jpg"));
});

test("status posta w liście", () => {
  const st = (x) => postStatus(parse(post(x)).plan.posty[0]);
  assert.equal(st(), "sprawdz");
  assert.equal(st({ tekst: "" }), "popraw");
  assert.equal(st({ zatwierdzony: true }), "zatwierdzony");
});

test("nowe materiały: tylko z „Materiały”, bez użytych w postach", () => {
  const f = (webkitRelativePath, lastModified) => ({ name: webkitRelativePath.split("/").at(-1), webkitRelativePath, lastModified });
  const files = [f("01/Materiały/a.jpg", 1), f("01/Materiały/Fibrex/b.MP4".normalize("NFD"), 5), f("01/Materiały/uzyte.jpg", 9), f("01/Plan/c.jpg", 9), f("01/Materiały/opis.txt", 9)];
  const posty = parse(post({ pliki: ["uzyte.jpg"] })).plan.posty;
  assert.deepEqual(newMaterials(files, posty).map((x) => x.name), ["b.MP4", "a.jpg"]);
});

test("folder miesiąca: tylko prawdziwe nazwy, bez wyjścia poza folder", () => {
  assert.ok(isMonthFolder("01 Styczeń 2027") && isMonthFolder("09 Wrzesień 2027".normalize("NFD")));
  for (const x of ["../01 Styczeń 2027", "02 Styczeń 2027", "marka", "", ".."]) assert.equal(isMonthFolder(x), false, x);
});

test("miesiąc na start: bieżący albo najbliższy z planem", () => {
  const m = ["12 Grudzień 2026", "02 Luty 2027", "03 Marzec 2027"];
  assert.equal(pickMonth(m, new Date(2026, 11, 28)), m[0]);
  assert.equal(pickMonth(m, new Date(2027, 0, 5)), m[1]);
  assert.equal(pickMonth(m, new Date(2027, 5, 5)), m[2]);
  assert.equal(pickMonth([], new Date()), undefined);
});

test("zapis zatwierdzeń: zmienia tylko wskazany post, nie przepuszcza posta z ceną", () => {
  const text = JSON.stringify({ nazwa: "Plan", notatka: "zostaje", posty: [post(), post({ id: "2" })] });
  const r = mergeApprovals(text, [{ id: "2", tekst: "Nowy", zatwierdzony: true }]);
  assert.ok(r.ok);
  const out = JSON.parse(r.text);
  assert.equal(out.notatka, "zostaje");
  assert.deepEqual(out.posty[0], post());
  assert.deepEqual([out.posty[1].tekst, out.posty[1].zatwierdzony], ["Nowy", true]);
  assert.equal(mergeApprovals(text, [{ id: "2", tekst: "Tylko 99 zł", zatwierdzony: true }]).ok, false);
  assert.equal(mergeApprovals(text, [{ id: "brak", zatwierdzony: true }]).ok, false);
});

test("film w częściach: nagłówek Range", () => {
  assert.deepEqual(parseRange("bytes=0-1", 100), { start: 0, end: 1 });
  assert.deepEqual(parseRange("bytes=90-", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 });
  for (const x of [null, "bytes=-", "bytes=200-", "x"]) assert.equal(parseRange(x, 100), null);
});

const scena = (plik, sekundy = 3, duzy = "") => ({ plik, sekundy, duzy, maly: "", cale: false });

test("hasztagi: osobno od opisu i z powrotem bez zmian", () => {
  const tekst = "Taras z drewna.\n\n#taras #dragonwood";
  const { opis, hasztagi } = splitHashtags(tekst);
  assert.deepEqual([opis, hasztagi], ["Taras z drewna.", "#taras #dragonwood"]);
  assert.equal(joinHashtags(opis, hasztagi), tekst);
  assert.deepEqual(splitHashtags("Wybieramy #taras na lato"), { opis: "Wybieramy #taras na lato", hasztagi: "" });
  assert.equal(tidyHashtags("drewno, #Elewacja elewacja #płyty!"), "#drewno #elewacja #płyty");
});

test("rolka: start ze zdjęć posta, czas i bieżąca scena", () => {
  const reel = initialReel({ tytul: "Dom: detal", pliki: ["a.jpg", "b.mp4"] });
  assert.deepEqual(reel.sceny.map((s) => [s.plik, s.sekundy, s.duzy]), [["a.jpg", 3, "Dom"], ["b.mp4", 12, ""]]);
  assert.equal(reelLength(reel.sceny), 15);
  assert.deepEqual(sceneAt(reel.sceny, 4), { index: 1, local: 1 });
  assert.deepEqual(sceneAt(reel.sceny, 99), { index: 1, local: 12 });
  assert.deepEqual(sceneAt([], 1), { index: 0, local: 0 });
});

test("układ od modelu: tylko istniejące sceny, czas w granicach, pusta lista zostawia układ", () => {
  const now = [scena("a.jpg"), scena("b.jpg")];
  const x = (nr, sekundy) => ({ nr, sekundy, duzy: " Taras ", maly: "", cale: false });
  assert.deepEqual(applyScenes(now, [x(2, 99), x(7, 3), x(1, 0.2)]).map((s) => [s.plik, s.sekundy, s.duzy]), [["b.jpg", 20, "Taras"], ["a.jpg", 1, "Taras"]]);
  assert.equal(applyScenes(now, []), now);
});

test("zapis rolki: ścieżka zamiast nazwy odrzucona", () => {
  const zmiana = (plik) => changesSchema.safeParse({ miesiac: "01 Styczeń 2027", zmiany: [{ id: "1", zatwierdzony: false, rolka: { napisy: "dol", sceny: [scena(plik)] } }] }).success;
  assert.equal(zmiana("dom.jpg"), true);
  for (const zly of ["../dom.jpg", "/etc/hosts", "a\\b.jpg", ".ukryty.jpg"]) assert.equal(zmiana(zly), false, zly);
});

test("plik z komputera: bezpieczna nazwa, zgodna zawartość, bez nadpisywania", () => {
  assert.equal(safeMediaName("../../Dom nad rzeką.JPG"), "Dom nad rzeką.jpg");
  assert.equal(safeMediaName("..jpg"), "plik.jpg");
  assert.equal(safeMediaName("skrypt.html"), null);
  assert.equal(safeMediaName("obraz.svg"), null);
  assert.equal(looksLikeMedia("a.jpg", Uint8Array.from([0xff, 0xd8, 0xff])), true);
  assert.equal(looksLikeMedia("a.jpg", new TextEncoder().encode("<html>")), false);
  assert.equal(looksLikeMedia("a.mp4", new TextEncoder().encode("0000ftypisom")), true);
  assert.equal(freeName("dom.jpg", ["DOM.jpg", "dom-2.jpg"]), "dom-3.jpg");
});

test("Dragonwood nie trafia na Instagram Azzura Group", () => {
  const post = { kanal: "instagram", konto: "azzuragroup", tytul: "Taras", tekst: "Deski Dragonwood.", pliki: ["a.jpg"] };
  assert.equal(postProblems(post).length, 1);
  assert.equal(postProblems({ ...post, konto: "dragonwood.pl" }).length, 0);
  assert.equal(postProblems({ ...post, kanal: "linkedin", konto: "Azzura Group" }).length, 0);
});

test("nowa rolka: pusta i niezatwierdzona, a usunąć można tylko taką", () => {
  const plan = JSON.stringify({ nazwa: "Plan", posty: [post()], inne: "zostaje" });
  const nowa = { id: "nowa-abc123", data: "2027-01-09", godzina: "18:00", kanal: "instagram", konto: "dragonwood.pl", tytul: "Dom w górach" };
  const added = addPost(plan, nowa);
  assert.ok(added.ok);
  assert.equal(JSON.parse(added.text).inne, "zostaje");
  const p = parseContentPlan(added.text).plan.posty.find((x) => x.id === nowa.id);
  assert.deepEqual([p.wlasny, p.zatwierdzony, p.rolka.sceny.length, postStatus(p)], [true, false, 0, "popraw"]);
  assert.equal(addPost(added.text, nowa).ok, false, "ten sam numer");
  assert.equal(removePost(added.text, "1").ok, false, "post z planu zostaje");
  assert.deepEqual(JSON.parse(removePost(added.text, nowa.id).text), JSON.parse(plan));
  assert.equal(monthKey("01 Styczeń 2027"), "2027-01");
  assert.equal(newPostSchema.safeParse({ miesiac: "01 Styczeń 2027", post: nowa }).success, true);
  assert.equal(newPostSchema.safeParse({ miesiac: "01 Styczeń 2027", post: { ...nowa, zatwierdzony: true } }).success, false);
});

test("efekty scen: sąsiednie różne, wynik powtarzalny, stary plan bez efektu działa", () => {
  const sceny = ["a.jpg", "b.jpg", "c.mp4", "d.jpg", "e.jpg"].map((plik) => ({ ...scena(plik), duzy: "36 płyt" }));
  for (const ziarno of [0, 1, 7, 12345, 4294967295]) {
    const mix = mixEffects(sceny, ziarno);
    mix.forEach((s, i) => assert.ok(effectsFor(s).includes(s.efekt) && s.efekt !== mix[i - 1]?.efekt));
    assert.deepEqual(mixEffects(sceny, ziarno), mix);
    assert.notEqual(mixEffects(sceny, ziarno, mix[0].efekt)[0].efekt, mix[0].efekt);
  }
  assert.ok(!effectsFor({ plik: "a.jpg", duzy: "Długi napis na rolce", cale: false }).includes("litery"));
  assert.ok(!effectsFor({ plik: "a.jpg", duzy: "", cale: false }).includes("plakat"));
  assert.ok(new Set(Array.from({ length: 20 }, (_, i) => mixEffects(sceny, i).map((s) => s.efekt).join())).size > 10);
  const rolka = { napisy: "dol", sceny: [scena("a.jpg")] };
  assert.equal(parse(post({ rolka })).ok, true);
  assert.equal(parse(post({ rolka: { ...rolka, sceny: [{ ...scena("a.jpg"), efekt: "wybuch" }] } })).ok, false);
});

test("formaty: stary plan to rolka, karuzela potrzebuje 2 plansz, post pokazuje pierwszą", () => {
  const scena = { plik: "a.jpg", sekundy: 3, duzy: "", maly: "", cale: false };
  const rolka = { napisy: "dol", sceny: [scena] };
  assert.equal(formatOf(post()), "rolka");
  assert.equal(parse(post({ format: "relacja" })).ok, false);
  assert.match(postProblems(post({ format: "karuzela", rolka })).join(), /co najmniej 2/);
  assert.deepEqual(postProblems(post({ format: "karuzela", rolka: { ...rolka, sceny: [scena, scena] } })), []);
  assert.deepEqual(postProblems(post({ format: "post", rolka })), []);
  assert.equal(visibleScenes("post", [scena, scena]).length, 1);
  assert.equal(visibleScenes("karuzela", [scena, scena]).length, 2);
  assert.deepEqual(reelFiles({ ...rolka, grafiki: ["g1.jpg"] }), ["a.jpg", "g1.jpg"]);
});

test("format zapisuje się w planie, a błędna karuzela nie przejdzie zatwierdzenia", () => {
  const rolka = { napisy: "dol", sceny: [{ plik: "a.jpg", sekundy: 3, duzy: "", maly: "", cale: false }] };
  const plik = JSON.stringify({ nazwa: "Plan", posty: [post({ rolka })] });
  const ok = mergeApprovals(plik, [{ id: "1", zatwierdzony: true, format: "post" }]);
  assert.ok(ok.ok);
  assert.equal(JSON.parse(ok.text).posty[0].format, "post");
  assert.equal(mergeApprovals(plik, [{ id: "1", zatwierdzony: true, format: "karuzela" }]).ok, false);
});

test("harmonogram: nowy post ma inny format niż sąsiednie na tym samym profilu", () => {
  const posty = [post({ id: "a", data: "2027-01-05", format: "rolka" }), post({ id: "b", data: "2027-01-07", format: "karuzela" })];
  const kiedy = (data, x = {}) => ({ kanal: "linkedin", konto: "Azzura Group", godzina: "08:00", data, ...x });
  assert.equal(suggestFormat(posty, kiedy("2027-01-06")), "post");
  assert.notEqual(suggestFormat(posty, kiedy("2027-01-09")), "karuzela");
  assert.notEqual(suggestFormat(posty, kiedy("2027-01-01")), "rolka");
  assert.equal(suggestFormat(posty, kiedy("2027-01-06", { kanal: "tiktok" })), "rolka");
});

test("nazwa pliku w zasobniku: bez polskich liter i z powrotem taka sama", () => {
  const key = cloudKey("materialy", "Świerk opalany (2).jpg", "Płyty HPL");
  assert.match(key, /^wspolne\/materialy\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(cloudFileName(key.split("/").pop()), { name: "Świerk opalany (2).jpg", podfolder: "Płyty HPL" });
  assert.deepEqual(cloudFileName(cloudKey("gotowe", "a.jpg").split("/").pop()), { name: "a.jpg", podfolder: "" });
  assert.equal(cloudFileName(cloudKey("materialy", "../tajne").split("/").pop()), null);
  assert.equal(cloudFileName(cloudKey("materialy", "a.jpg", "../x").split("/").pop()), null);
  assert.equal(cloudFileName(".emptyFolderPlaceholder"), null);
});

test("synchronizacja: zmiany z obu stron się łączą, a konflikt wygrywa komputer", () => {
  const plan = (...posty) => JSON.stringify({ nazwa: "Plan", posty });
  const [a, b, c] = ["a", "b", "c"].map((id) => post({ id, tytul: id }));
  const ids = (r) => JSON.parse(r.text).posty.map((p) => [p.id, p.tekst]);
  const base = plan(a, b);
  // Komputer zmienił a, online zmienił b i dodał c.
  const r = mergePlans(base, plan({ ...a, tekst: "komputer" }, b), plan(a, { ...b, tekst: "online" }, c));
  assert.ok(r.ok);
  assert.deepEqual(ids(r), [["a", "komputer"], ["b", "online"], ["c", c.tekst]]);
  assert.deepEqual(r.conflicts, []);
  // Usunięty online i niezmieniony na komputerze znika.
  assert.deepEqual(ids(mergePlans(base, base, plan(a))), [["a", a.tekst]]);
  const spor = mergePlans(base, plan({ ...a, tekst: "komputer" }, b), plan({ ...a, tekst: "online" }, b));
  assert.deepEqual([ids(spor)[0][1], spor.conflicts], ["komputer", ["a"]]);
});

test("wspólne materiały: podfoldery produktów i zdjęcie do szkicu", () => {
  const at = (p) => ({ name: p.split("/").pop(), webkitRelativePath: `Azzura-Studio/${p}`, lastModified: 1 });
  const folders = materialFolders(["Materiały/BoardeX/tir.jpg", "Materiały/BoardeX/boardex-logo.jpg", "Materiały/BoardeX/film.mp4", "Materiały/Dragonwood/Kolory/teak.png", "Materiały/luzem.jpg", "Materiały/BoardeX/a.heic", "Gotowe grafiki i filmy/x.jpg"].map(at));
  assert.deepEqual(folders, { BoardeX: ["tir.jpg", "boardex-logo.jpg", "film.mp4"], Dragonwood: ["teak.png"] });
  assert.deepEqual(productPhotos(folders, "plyta-boardex"), ["tir.jpg"]);
  assert.deepEqual(productPhotos(folders, "dragonwood"), ["teak.png"]);
  assert.deepEqual(productPhotos(folders, "handymate"), []);
});

test("zmiana terminu i profilu: tylko w tym samym miesiącu", async () => {
  const c = await import("../lib/contentPlanCore.ts");
  const post = { id: "a1", data: "2027-01-05", godzina: "18:00", kanal: "instagram", konto: "azzuragroup", tytul: "T", tekst: "Opis" };
  const text = JSON.stringify({ nazwa: "Styczeń", posty: [post] });
  const change = { id: "a1", zatwierdzony: false, data: "2027-01-20", godzina: "09:30", kanal: "facebook", konto: "Azzura Group" };
  const ok = c.mergeApprovals(text, [change], "01 Styczeń 2027");
  assert.ok(ok.ok);
  const [p] = JSON.parse(ok.text).posty;
  assert.deepEqual([p.data, p.godzina, p.kanal, p.konto, p.tekst], ["2027-01-20", "09:30", "facebook", "Azzura Group", "Opis"]);
  assert.equal(c.mergeApprovals(text, [{ ...change, data: "2027-02-01" }], "01 Styczeń 2027").ok, false);
  assert.equal(c.changesSchema.safeParse({ miesiac: "01 Styczeń 2027", zmiany: [{ ...change, data: "2027-02-30" }] }).success, false);
  assert.equal(c.changesSchema.safeParse({ miesiac: "01 Styczeń 2027", zmiany: [{ ...change, kanal: "inny" }] }).success, false);
});

test("kreator: styl zmienia wygląd, a zdjęcia i napisy zostają", async () => {
  const { STYLES, withStyle, withLength, withTempo, reelLength, changesSchema } = await import("../lib/contentPlanCore.ts");
  const scena = (plik, duzy = "") => ({ plik, sekundy: 3, duzy, maly: "", cale: false });
  const reel = { napisy: "dol", sceny: [scena("a.jpg", "Dom"), scena("b.mp4"), scena("c.png", "Płyta"), scena("d.jpg")] };
  for (const { id, kolor } of STYLES) {
    const next = withStyle(reel, id);
    assert.equal(next.kolor, kolor);
    assert.deepEqual(next.sceny.map((s) => [s.plik, s.duzy]), reel.sceny.map((s) => [s.plik, s.duzy]));
    assert.ok(["ramka", "plakat"].includes(next.sceny[2].efekt), "produkt bez tła dostaje układ z tłem");
    assert.equal(next.sceny[1].sekundy, 3, "film zachowuje długość");
    assert.deepEqual(withStyle(next, id), next, "drugie kliknięcie niczego nie zmienia");
    // Wygląd musi przejść przez zapis planu.
    const saved = changesSchema.parse({ miesiac: "01 Styczeń 2027", zmiany: [{ id: "1", zatwierdzony: false, rolka: next }] });
    assert.deepEqual(saved.zmiany[0].rolka, next);
  }
  assert.ok(reelLength(withTempo(reel.sceny, "spokojne")) > reelLength(withTempo(reel.sceny, "dynamiczne")));
  for (const total of [5, 10, 17, 30, 60]) {
    const sceny = withLength(reel.sceny, total);
    assert.equal(reelLength(sceny), total);
    assert.ok(sceny.every((s) => s.sekundy >= 1 && s.sekundy <= 20));
  }
  assert.equal(reelLength(withLength([scena("a.jpg")], 60)), 20, "jedna scena ma najwyżej 20 s");
});

test("rozpisany miesiąc zapisuje się w planie, a ponowne rozpisanie nie rusza zatwierdzonych", () => {
  assert.equal(monthFolder("2027-03"), "03 Marzec 2027");
  const szkic = (dzien, tekst) => ({ id: `nowa-k202703${dzien}i`, data: `2027-03-${dzien}`, godzina: "18:00", kanal: "instagram", konto: "azzuragroup", format: "karuzela", tytul: "Fibrex", tekst, pliki: ["a.jpg", "b.jpg"] });
  const month = "03 Marzec 2027";
  assert.ok(draftsSchema.safeParse({ miesiac: month, posty: [szkic("01", "x")] }).success);
  assert.equal(draftsSchema.safeParse({ miesiac: "../inny", posty: [szkic("01", "x")] }).success, false);
  assert.equal(draftsSchema.safeParse({ miesiac: month, posty: [{ ...szkic("01", "x"), id: "1" }] }).success, false);
  const first = putDrafts(null, month, [szkic("01", "raz"), szkic("03", "raz")]);
  assert.ok(first.ok);
  const plan = JSON.parse(first.text);
  assert.equal(plan.nazwa, "Marzec 2027");
  assert.deepEqual(plan.posty[0].rolka.sceny.map((s) => s.plik), ["a.jpg", "b.jpg"]);
  assert.equal(postStatus(parseContentPlan(first.text).plan.posty[0]), "sprawdz");
  plan.posty[0].zatwierdzony = true;
  plan.posty.push(post({ id: "reczny", data: "2027-03-05" }));
  const second = putDrafts(JSON.stringify(plan), month, [szkic("01", "dwa"), szkic("03", "dwa"), szkic("08", "dwa")]);
  assert.deepEqual(JSON.parse(second.text).posty.map((p) => [p.id, p.tekst]), [["nowa-k20270301i", "raz"], ["nowa-k20270303i", "dwa"], ["reczny", "Tekst"], ["nowa-k20270308i", "dwa"]]);
  // Post poprawiony, ale niezatwierdzony, też zostaje.
  const poprawiony = mergeApprovals(first.text, [{ id: "nowa-k20270301i", zatwierdzony: false, tekst: "moja poprawka" }], month);
  assert.equal(JSON.parse(putDrafts(poprawiony.text, month, [szkic("01", "trzy")]).text).posty[0].tekst, "moja poprawka");
  assert.equal(putDrafts(null, "04 Kwiecień 2027", [szkic("01", "x")]).ok, false, "dzień z innego miesiąca");
});

test("zakończony miesiąc: z internetu schodzą tylko jego własne pliki", () => {
  assert.equal(isFinished("01 Styczeń 2027", "2027-01-31"), false);
  assert.equal(isFinished("01 Styczeń 2027".normalize("NFD"), "2027-02-01"), true);
  assert.equal(isFinished("12 Grudzień 2026", "2027-01-01"), true);
  assert.equal(isFinished("02 Luty 2027", "2027-01-31"), false);
  const styczen = [post({ pliki: ["Stary.jpg", "Wspolny.jpg"], rolka: { napisy: "dol", sceny: [], film: "rolka-01.mp4" } })];
  assert.deepEqual([...finishedFiles(styczen, [post({ pliki: ["wspolny.JPG"] })])], ["stary.jpg", "rolka-01.mp4"]);
  assert.deepEqual([...finishedFiles([], styczen)], []);
});

test("własne kolory i czcionka zapisują się w planie, a styl z kreatora przywraca kolory zestawu", async () => {
  const { withStyle } = await import("../lib/contentPlanCore.ts");
  const rolka = { napisy: "dol", barwy: { tlo: "#112233", napis: "#FFEE00" }, kroj: "lora", sceny: [] };
  const r = parse(post({ rolka }));
  assert.ok(r.ok);
  assert.deepEqual(r.plan.posty[0].rolka, rolka);
  const next = withStyle(r.plan.posty[0].rolka, "firmowa");
  assert.equal(next.barwy, undefined);
  assert.equal(next.kroj, "lora");
  assert.equal(parse(post({ rolka: { ...rolka, barwy: { tlo: "red" } } })).ok, false);
  assert.equal(parse(post({ rolka: { ...rolka, kroj: "comic" } })).ok, false);
});
