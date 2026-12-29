// Tylko serwer, tylko na komputerze z folderem Azzura-Studio.
import "server-only";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileKey, finishedFiles, isFinished, isImage, looksLikeMedia, MAX_CLOUD_FILE, mergePlans, MEDIA_TYPES, monthKey, parseContentPlan, reelFiles, type ContentPost } from "./contentPlanCore";
import { CLOUD_FOLDERS, cloudPlans, getCloudFile, listCloudFiles, putCloudFile, readCloudPlan, removeCloudFiles, removeCloudPlan, writeCloudPlan, type CloudFolder } from "./planCloud";
import { addMedia, createPlanFile, editPlanFile, filesOf, onlyStudio, photoForCloud, planFile, planMonths, thumbnail } from "./planFolder";

/** Co było takie samo po obu stronach przy ostatniej synchronizacji. Ukryte pliki w folderze „Plan”. */
type FilesState = { pliki: string[]; /** Za duże na wersję online: nazwa i data zmiany, żeby nie próbować co kilka minut. */ zaDuze: Record<string, number> };
type PlanState = { plan?: string };
const readState = <T,>(statePath: string, empty: T): Promise<T> => readFile(statePath, "utf8").then(JSON.parse).catch(() => empty);
async function saveState(statePath: string, state: object) {
  await writeFile(`${statePath}.tmp`, JSON.stringify(state));
  await rename(`${statePath}.tmp`, statePath);
}
const BATCH = 8;
/** Najwyżej tyle bajtów naraz: na wolnym łączu duży film razem z innymi plikami nie zdąży się wysłać. */
const BATCH_BYTES = 3 * 1024 * 1024;

/**
 * Jeden krok synchronizacji: najwyżej kilka plików, żeby strona mogła pokazywać postęp.
 * Etap „plany”: pliki użyte w postach i same plany, żeby inni szybko zobaczyli zmiany.
 * Etap „wszystko”: cała reszta zdjęć i filmów z folderu. Zdjęcia z „Materiały” idą pomniejszone.
 * W folderze na komputerze nic nie znika. Z internetu znika tylko zakończony miesiąc: jego plan
 * oraz gotowe filmy i grafiki, których nie używa inny miesiąc i które na pewno są na komputerze.
 */
export async function syncStep(etap: "plany" | "wszystko") {
  const months = await planMonths();
  if (!months.length) return { done: true as const, conflicts: [], tooBig: [], changed: false };
  const files = (await filesOf(months[0])) ?? [];
  const dir = path.dirname(planFile(files)!.full);
  const statePath = path.join(dir, ".synchronizacja-pliki.json");
  const state = await readState<FilesState>(statePath, { pliki: [], zaDuze: {} });
  const known = new Set(state.pliki);

  const local = files.flatMap((f) => {
    const [, top, sub, ...rest] = f.webkitRelativePath.normalize("NFC").split("/");
    const folder = (Object.keys(CLOUD_FOLDERS) as CloudFolder[]).find((k) => CLOUD_FOLDERS[k] === top);
    return folder && MEDIA_TYPES[path.extname(f.name).toLowerCase()] ? [{ ...f, name: f.name.normalize("NFC"), folder, podfolder: rest.length ? sub : "" }] : [];
  });
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
  const [finished, active]: [ContentPost[], ContentPost[]] = [[], []];
  for (const month of months) {
    const parsed = parseContentPlan(await readFile(await onlyStudio(planFile((await filesOf(month)) ?? [])!.full), "utf8"));
    if (!parsed.ok) throw new Error(`${month.slice(3)}: ${parsed.message}`);
    (isFinished(month, today) ? finished : active).push(...parsed.plan.posty);
  }
  const used = new Set(active.flatMap((p) => [...(p.pliki ?? []), ...reelFiles(p.rolka)]).map(fileKey));
  const old = finishedFiles(finished, active);
  const online = await listCloudFiles();
  const cloudBy = new Map(online.map((f) => [fileKey(f.name), f]));
  const localBy = new Map(local.map((f) => [fileKey(f.name), f]));
  const up = [...localBy].flatMap(([key, f]) => {
    if ((etap === "plany" && !used.has(key)) || state.zaDuze[key] === f.lastModified) return [];
    if (f.folder === "gotowe" && old.has(key)) return [];
    const c = cloudBy.get(key);
    return !c || (c.size !== f.size && f.lastModified > c.lastModified) ? [f] : [];
  });
  // Plik skasowany na komputerze po synchronizacji nie wraca do folderu.
  // Do „Materiały” nic nie dochodzi z internetu: zdjęcia wkłada się tam tylko ręcznie.
  const down = online.filter((f) => f.folder === "gotowe" && !localBy.has(fileKey(f.name)) && !known.has(fileKey(f.name)));

  if (up.length + down.length) {
    // Kilka plików równolegle, ale nowe bierzemy tylko do limitu bajtów. Liczy się rozmiar po pomniejszeniu.
    let bytes = 0;
    const upNow: typeof up = [];
    const downNow = up.length ? [] : down.slice(0, BATCH);
    const sendOne = async (f: (typeof up)[number]) => {
      const image = isImage(f.name);
      const data = f.folder === "materialy" && image ? await photoForCloud(f.full) : f.size > MAX_CLOUD_FILE ? null : await readFile(await onlyStudio(f.full));
      if (!data || data.length > MAX_CLOUD_FILE) {
        state.zaDuze[fileKey(f.name)] = f.lastModified;
        return "";
      }
      bytes += data.length;
      const mini = image ? await thumbnail(f.full) : null;
      // Mała wersja najpierw: gdy przerwie się w połowie, plik pójdzie jeszcze raz razem z nią.
      if (mini && !(await putCloudFile("mini", f.name, mini))) return `Nie udało się wysłać pliku „${f.name}”.`;
      if (!(await putCloudFile(f.folder, f.name, data, f.podfolder))) return `Nie udało się wysłać pliku „${f.name}”.`;
      known.add(fileKey(f.name));
      return "";
    };
    const worker = async () => {
      while (upNow.length < Math.min(BATCH, up.length) && bytes < BATCH_BYTES) {
        const f = up[upNow.length];
        upNow.push(f);
        const problem = await sendOne(f);
        if (problem) return problem;
      }
      return "";
    };
    const errors = await Promise.all([
      ...Array.from({ length: 4 }, worker),
      ...downNow.map(async (f) => {
        const data = await getCloudFile(f.key);
        if (!data) return `Nie udało się pobrać pliku „${f.name}”.`;
        // Plik wgrany online nie przeszedł jeszcze kontroli zawartości. Podejrzanego nie zapisujemy w folderze.
        if (looksLikeMedia(f.name, data) && !(await addMedia(months[0], "grafika", f.name, data)).ok) return `Nie udało się zapisać pliku „${f.name}”.`;
        known.add(fileKey(f.name));
        return "";
      }),
    ]);
    state.pliki = [...known];
    await saveState(statePath, state);
    // Jeden nieudany plik nie zatrzymuje reszty: spróbujemy go w następnym kroku. Gdy nie przeszedł żaden, pokazujemy błąd.
    const failed = errors.filter(Boolean);
    const passed = upNow.length + downNow.length - failed.length;
    if (!passed) throw new Error(failed[0]);
    return { done: false as const, left: up.length + down.length - passed };
  }

  const tooBig = local.filter((f) => state.zaDuze[fileKey(f.name)] === f.lastModified).map((f) => f.name);
  if (etap === "wszystko") {
    for (const f of online) known.add(fileKey(f.name));
    if (known.size !== state.pliki.length) await saveState(statePath, { ...state, pliki: [...known] });
    return { done: true as const, conflicts: [], tooBig, changed: false };
  }
  const plans = await syncPlans(months, dir, today);
  // Zmiana z internetu mogła dopisać plik do planu, więc sprzątamy dopiero, gdy plany są po obu stronach takie same.
  if (!plans.changed) await removeCloudFiles(online.filter((f) => f.folder === "gotowe" && old.has(fileKey(f.name)) && localBy.get(fileKey(f.name))?.folder === "gotowe"));
  return { done: true as const, tooBig, ...plans };
}

/** Plany łączymy post po poście. Miesiąc założony online dochodzi do folderu, a zakończony zostaje tylko w folderze. */
async function syncPlans(months: string[], dir: string, today: string) {
  const conflicts: string[] = [];
  let changed = false;
  const planState = (month: string) => path.join(dir, `.synchronizacja-${monthKey(month.normalize("NFC"))}.json`);
  for (const month of months) {
    const state = await readState<PlanState>(planState(month), {});
    const ended = isFinished(month, today);
    let seen: number | null = null;
    const result = await editPlanFile(month, async (text) => {
      const cloud = await readCloudPlan(month.normalize("NFC"));
      // Zakończony miesiąc, którego nie ma już online: zostaje w folderze bez zmian.
      if (ended && !cloud) return { ok: true as const, text };
      seen = cloud?.wersja ?? null;
      const merged = cloud ? mergePlans(state.plan, text, cloud.plan) : { ok: true as const, text, conflicts: [] };
      if (!merged.ok) return merged;
      if (!ended && merged.text !== cloud?.plan && !(await writeCloudPlan(month.normalize("NFC"), merged.text, cloud?.wersja ?? null))) {
        return { ok: false as const, message: "Plan online zmienił się w trakcie. Kliknij jeszcze raz." };
      }
      conflicts.push(...merged.conflicts);
      changed ||= merged.text !== text;
      state.plan = merged.text;
      return merged;
    });
    if (!result.ok) throw new Error(result.message);
    if (ended && seen === null) continue;
    await saveState(planState(month), state);
    // Plan jest już zapisany w folderze, więc można go zdjąć z internetu.
    if (ended && !(await removeCloudPlan(month, seen!))) throw new Error("Plan online zmienił się w trakcie. Kliknij jeszcze raz.");
  }
  const here = new Set(months.map((m) => monthKey(m.normalize("NFC"))));
  for (const p of (await cloudPlans()) ?? []) {
    // Miesiąc, który już tu był, został skasowany na komputerze i nie wraca.
    if (here.has(p.miesiac) || (await readState<PlanState>(planState(p.nazwa), {})).plan) continue;
    const parsed = parseContentPlan(p.plan);
    if (!parsed.ok) continue;
    const added = await createPlanFile(p.nazwa, p.plan);
    if (!added.ok) throw new Error(added.message);
    await saveState(planState(p.nazwa), { plan: p.plan });
    changed = true;
  }
  return { conflicts, changed };
}
