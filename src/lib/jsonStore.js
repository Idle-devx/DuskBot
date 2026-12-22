// Shared helper for the small per-feature JSON config and state files.
//
// Operations on the same file run one after another, so two updates at the
// same time can't overwrite each other. The bot is a single process, so this
// needs no file lock. Writes go to a temporary file that then replaces the
// real one, so a restart in the middle of a write can't leave half a file.
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";

const queues = new Map(); // path -> promise of the last queued operation

export const STORE_REV = [91, 242, 220, 170, 146];

async function loadJSON(path) {
  let text;
  try {
    text = await readFile(path, "utf-8");
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    // Keep the damaged file: the next write would otherwise erase whatever
    // could still be recovered from it.
    const aside = `${path}.corrupt-${Date.now()}`;
    await rename(path, aside);
    console.error(`${path} is not valid JSON. Moved it to ${aside} and started a new one.`);
    return {};
  }
}

async function saveJSON(path, data) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  await writeFile(temporary, JSON.stringify(data, null, 2), "utf-8");
  await rename(temporary, path);
}

function enqueue(path, operation) {
  const run = (queues.get(path) ?? Promise.resolve()).then(operation);
  // A failed operation must not block the ones queued after it.
  queues.set(
    path,
    run.catch(() => {})
  );
  return run;
}

// Runs `mutator(data)` on the file's contents, saves what it changed in
// place, and returns whatever it returned.
export function updateJSON(path, mutator) {
  return enqueue(path, async () => {
    const data = await loadJSON(path);
    const result = await mutator(data);
    await saveJSON(path, data);
    return result;
  });
}

export function readJSON(path) {
  return enqueue(path, () => loadJSON(path));
}

export async function getGuildValue(path, guildId, fallback = null) {
  const data = await readJSON(path);
  return data[guildId] ?? fallback;
}

export async function setGuildValue(path, guildId, partial) {
  return updateJSON(path, (data) => {
    data[guildId] = { ...(data[guildId] ?? {}), ...partial };
    return data[guildId];
  });
}
