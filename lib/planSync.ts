// Tylko serwer, tylko na komputerze z folderem Azzura-Studio.
import "server-only";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileKey, MAX_CLOUD_FILE, mergePlans, MEDIA_TYPES, monthKey, parseContentPlan, reelFiles } from "./contentPlanCore";
import { CLOUD_FOLDERS, getCloudFile, listCloudFiles, putCloudFile, readCloudPlan, writeCloudPlan, type CloudFolder } from "./planCloud";
import { addMedia, editPlanFile, filesOf, onlyStudio, planFile, planMonths } from "./planFolder";

/** Co było takie samo po obu stronach przy ostatniej synchronizacji. Ukryty plik w folderze „Plan”. */
type State = { plan?: string; pliki: string[] };
const stateFile = (month: string) => `.synchronizacja-${monthKey(month)}.json`;
const BATCH = 6;

/**
 * Jeden krok synchronizacji: najwyżej kilka plików, żeby strona mogła pokazywać postęp.
 * Do internetu idą tylko pliki użyte w planie miesiąca, a nie cały wspólny folder „Materiały”.
 * Pliki tylko dochodzą, nic nie znika po żadnej stronie. Plan łączymy post po poście na samym końcu.
 */
export async function syncStep() {
  const tooBig: string[] = [];
  const conflicts: string[] = [];
  for (const month of await planMonths()) {
    const files = (await filesOf(month)) ?? [];
    const plan = planFile(files);
    if (!plan) continue;
    const statePath = path.join(path.dirname(plan.full), stateFile(month.normalize("NFC")));
    const state: State = await readFile(statePath, "utf8").then(JSON.parse).catch(() => ({ pliki: [] }));
    const known = new Set(state.pliki);
    const save = async () => {
      state.pliki = [...known];
      await writeFile(`${statePath}.tmp`, JSON.stringify(state));
      await rename(`${statePath}.tmp`, statePath);
    };

    const local = files.flatMap((f) => {
      const folder = (Object.keys(CLOUD_FOLDERS) as CloudFolder[]).find((k) => f.webkitRelativePath.normalize("NFC").includes(`/${CLOUD_FOLDERS[k]}/`));
      return folder && MEDIA_TYPES[path.extname(f.name).toLowerCase()] ? [{ ...f, folder }] : [];
    });
    const parsed = parseContentPlan(await readFile(await onlyStudio(plan.full), "utf8"));
    if (!parsed.ok) throw new Error(parsed.message);
    const used = new Set(parsed.plan.posty.flatMap((p) => [...(p.pliki ?? []), ...reelFiles(p.rolka)]).map(fileKey));
    const online = await listCloudFiles(month.normalize("NFC"));
    const cloudBy = new Map(online.map((f) => [fileKey(f.name), f]));
    const localBy = new Map(local.map((f) => [fileKey(f.name), f]));
    const up = [...localBy.values()].filter((f) => {
      if (!used.has(fileKey(f.name))) return false;
      const c = cloudBy.get(fileKey(f.name));
      if (f.size > MAX_CLOUD_FILE) {
        if (!c) tooBig.push(f.name);
        return false;
      }
      return !c || (c.size !== f.size && f.lastModified > c.lastModified);
    });
    // Plik skasowany na komputerze po synchronizacji nie wraca do folderu.
    // Do „Materiały” nic nie dochodzi z internetu: zdjęcia wkłada się tam tylko ręcznie.
    const down = online.filter((f) => f.folder === "gotowe" && !localBy.has(fileKey(f.name)) && !known.has(fileKey(f.name)));

    if (up.length + down.length) {
      const now = [...up.map((f) => ({ up: f, down: null })), ...down.map((f) => ({ up: null, down: f }))].slice(0, BATCH);
      for (const x of now) {
        if (x.up) {
          if (!(await putCloudFile(month.normalize("NFC"), x.up.folder, x.up.name.normalize("NFC"), await readFile(await onlyStudio(x.up.full))))) throw new Error(`Nie udało się wysłać pliku „${x.up.name}”.`);
        } else {
          const data = await getCloudFile(x.down.key);
          const added = data && (await addMedia(month, "grafika", x.down.name, data));
          if (!added || !added.ok) throw new Error(`Nie udało się pobrać pliku „${x.down.name}”.`);
        }
        known.add(fileKey((x.up ?? x.down).name));
        await save();
      }
      return { done: false as const, month, left: up.length + down.length - now.length };
    }
    for (const f of online) known.add(fileKey(f.name));

    const result = await editPlanFile(month, async (text) => {
      const cloud = await readCloudPlan(month.normalize("NFC"));
      const merged = cloud ? mergePlans(state.plan, text, cloud.plan) : { ok: true as const, text, conflicts: [] };
      if (!merged.ok) return merged;
      if (merged.text !== cloud?.plan && !(await writeCloudPlan(month.normalize("NFC"), merged.text, cloud?.wersja ?? null))) {
        return { ok: false as const, message: "Plan online zmienił się w trakcie. Kliknij jeszcze raz." };
      }
      conflicts.push(...merged.conflicts);
      state.plan = merged.text;
      return merged;
    });
    if (!result.ok) throw new Error(result.message);
    await save();
  }
  return { done: true as const, conflicts, tooBig };
}
