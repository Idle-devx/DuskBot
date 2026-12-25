// Offline tests for the shared pieces and for bugs that have bitten before.
// Run with: npm test
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SnowflakeUtil } from "discord.js";
import ffmpegPath from "ffmpeg-static";
import { splitMessage } from "../src/handlers/ask.js";
import { sanitizeName } from "../src/handlers/codeStorage.js";
import { buildDoxEmbed, buildFakeProfile, buildProgress, fakeCardNumber, passesLuhn } from "../src/handlers/dox.js";
import { convertToGif } from "../src/handlers/gif.js";
import { buildGifMessage, createGifSource } from "../src/handlers/gifReplies.js";
import { listRoles } from "../src/handlers/info.js";
import { whyNotAllowed } from "../src/handlers/moderation.js";
import { describeCheck } from "../src/handlers/modUpdates.js";
import { lastMessageAt } from "../src/handlers/tickets.js";
import { fetchOrNull } from "../src/lib/discord.js";
import { readJSON, updateJSON } from "../src/lib/jsonStore.js";
import { dispatch, onAutocomplete, onCommand, onComponent } from "../src/lib/router.js";

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✅ ${name}`);
  } catch (error) {
    console.log(`  ❌ ${name}\n     ${error.stack}`);
    process.exitCode = 1;
  }
}

async function quietly(fn) {
  const { warn, error } = console;
  console.warn = console.error = () => {};
  try {
    return await fn();
  } finally {
    Object.assign(console, { warn, error });
  }
}

const dir = await mkdtemp(join(tmpdir(), "duskbot-test-"));

// --- /ask
await check("splitMessage: a long paragraph after a line break doesn't loop forever", () => {
  const chunks = splitMessage(`${"a".repeat(1500)}\n${"b".repeat(5000)}`);
  assert.ok(chunks.every((chunk) => chunk.length > 0 && chunk.length <= 1900));
  assert.equal(chunks.join(""), "a".repeat(1500) + "b".repeat(5000));
});

// --- code storage
await check("sanitizeName: refuses names that point at a folder itself", () => {
  for (const name of [".", " . ", "", "   "]) assert.equal(sanitizeName(name), null, JSON.stringify(name));
  assert.equal(sanitizeName("../../etc"), "----etc");
  assert.equal(sanitizeName("main.v2"), "main.v2");
});

// --- storage
await check("jsonStore: simultaneous updates all survive", async () => {
  const path = join(dir, "counter.json");
  await Promise.all(Array.from({ length: 50 }, () => updateJSON(path, (data) => void (data.n = (data.n ?? 0) + 1))));
  assert.equal((await readJSON(path)).n, 50);
});

await check("jsonStore: reading doesn't write", async () => {
  await readJSON(join(dir, "missing.json"));
  await assert.rejects(stat(join(dir, "missing.json")));
});

await check("jsonStore: a damaged file is kept aside, not erased", async () => {
  const path = join(dir, "damaged.json");
  await writeFile(path, '{"guild": {"chan');
  await quietly(() => updateJSON(path, (data) => void (data.ok = true)));
  assert.deepEqual(await readJSON(path), { ok: true });
  const aside = (await readdir(dir)).find((name) => name.startsWith("damaged.json.corrupt-"));
  assert.equal(await readFile(join(dir, aside), "utf-8"), '{"guild": {"chan');
});

await check("jsonStore: a failed update doesn't block the next one", async () => {
  const path = join(dir, "failing.json");
  await assert.rejects(
    updateJSON(path, () => {
      throw new Error("boom");
    })
  );
  await updateJSON(path, (data) => void (data.ok = true));
  assert.equal((await readJSON(path)).ok, true);
});

await check("fetchOrNull: null when deleted, throws on a network error", async () => {
  assert.equal(await fetchOrNull(Promise.reject(Object.assign(new Error(), { code: 10003 }))), null);
  await assert.rejects(fetchOrNull(Promise.reject(Object.assign(new Error(), { code: "ECONNRESET" }))));
});

// --- GIF replies
const giphy = (ids) => ({
  ok: true,
  json: async () => ({
    data: ids.map((id) => ({ id, images: { downsized: { url: `https://media/${id}.gif` } } })),
    pagination: { total_count: ids.length },
  }),
});

await check("GIF replies: 200 replies need at most one request per category", async () => {
  let requests = 0;
  const randomGif = createGifSource({ apiKey: "k", fetchImpl: async () => (requests++, giphy(["a", "b", "c"])) });
  for (let i = 0; i < 200; i++) assert.ok((await randomGif()).url);
  assert.ok(requests <= 4, `${requests} requests`);
});

await check("GIF replies: keep working when GIPHY's quota runs out", async () => {
  let time = 0;
  let healthy = true;
  const randomGif = createGifSource({
    apiKey: "k",
    now: () => time,
    fetchImpl: async () => (healthy ? giphy(["a"]) : { ok: false, status: 429 }),
  });
  await randomGif();
  healthy = false;
  time = 24 * 60 * 60 * 1000;
  await quietly(async () => {
    for (let i = 0; i < 50; i++) assert.equal((await randomGif()).id, "a");
  });
});

await check("GIF replies: the GIF is uploaded, or linked if it can't be downloaded", async () => {
  const gif = { id: "abc", url: "https://media/abc.gif" };
  const uploaded = await buildGifMessage(gif, async () => new Response("GIF89a"));
  assert.equal(uploaded.files[0].attachment.toString(), "GIF89a");
  const linked = await quietly(() => buildGifMessage(gif, async () => new Response("", { status: 404 })));
  assert.deepEqual(linked, { content: "https://giphy.com/gifs/abc" });
});

// --- /gif
await check("/gif: converts a real video and a real image", async () => {
  const video = join(dir, "in.mp4");
  const image = join(dir, "in.png");
  const make = (...args) => execFileSync(ffmpegPath, ["-loglevel", "error", "-y", "-f", "lavfi", ...args]);
  make("-i", "testsrc=size=320x240:rate=24:duration=3", video);
  make("-i", "testsrc=size=321x241", "-frames:v", "1", image);
  for (const [input, isStaticImage] of [
    [video, false],
    [image, true],
  ]) {
    const output = join(dir, "out.gif");
    await convertToGif(input, output, { duration: 1.5, width: 200, isStaticImage });
    const gif = await readFile(output);
    assert.equal(gif.subarray(0, 6).toString(), "GIF89a");
    assert.equal(gif.readUInt16LE(6), 200);
  }
});

// --- /mod
await check("/mod: rank rules", () => {
  const person = (id, rank) => ({
    id,
    bannable: rank < 90,
    roles: { highest: { rank, comparePositionTo: (other) => rank - other.rank } },
  });
  const ask = (executor, member, extra = {}) =>
    whyNotAllowed({
      executor,
      member,
      user: { id: member?.id ?? "gone" },
      guild: { ownerId: "owner" },
      botId: "bot",
      action: { check: "bannable" },
      ...extra,
    });
  const mod = person("mod", 50);
  assert.equal(ask(mod, person("member", 1)), null);
  assert.match(ask(mod, person("mod2", 50)), /same as yours or above/);
  assert.match(ask(mod, person("admin", 80)), /same as yours or above/);
  assert.match(ask(mod, mod), /yourself/);
  assert.match(ask(mod, person("owner", 1)), /owner/);
  assert.match(ask(mod, person("bot", 1)), /myself/);
  assert.match(ask(person("owner", 0), person("boss", 95)), /my role is above/);
  assert.equal(ask(mod, null), null, "someone who already left can still be banned");
  assert.match(ask(mod, null, { action: { check: "kickable", needsMember: true } }), /isn't in this server/);
});

await check("/info user: a very long role list fits in an embed field", () => {
  assert.ok(listRoles(Array.from({ length: 250 }, () => "1".repeat(20))).length <= 1024);
  assert.equal(listRoles([]), "None");
});

// --- /modupdates check
await check("/modupdates check: an update that couldn't be posted isn't 'nothing new'", () => {
  const base = {
    posted: 0,
    failed: 0,
    stop: false,
    problems: 0,
    channelId: "9",
    mods: [{ name: "Summit", version: "1.0" }],
  };
  assert.doesNotMatch(describeCheck({ ...base, failed: 1 }), /nothing new/);
  assert.match(describeCheck({ ...base, failed: 1 }), /couldn't post in <#9>/);
  assert.match(describeCheck(base), /nothing new[\s\S]*Summit — 1\.0/);
  assert.match(describeCheck({ ...base, posted: 2 }), /Posted 2 updates/);
});

// --- /dox
await check("/dox: the data can't belong to anyone, and all of it is shown", () => {
  assert.ok(passesLuhn("4111111111111111"));
  for (let i = 0; i < 500; i++) {
    assert.ok(!passesLuhn(fakeCardNumber().replaceAll(" ", "")));
    const profile = buildFakeProfile();
    const data = Object.fromEntries(profile);
    assert.match(data.IP, /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/);
    assert.match(data.Phone, /555-01\d\d$/);
    assert.match(data.Email, /^..\*{7}\d\d@/);
    assert.match(data.Address, /^\d\d\*\* /);
    assert.match(data.Password, /\*{6}/);
    const progress = buildProgress(profile).join("\n");
    for (const [label, value] of profile) assert.ok(progress.includes(`\`${value}\``), label);
  }
  const avatarUrl = "https://cdn.discordapp.com/embed/avatars/0.png";
  const embed = buildDoxEmbed(buildFakeProfile(), { userId: "1", name: "Someone", avatarUrl }).toJSON();
  assert.equal(embed.thumbnail.url, avatarUrl);
  assert.equal(embed.fields.length, 10);
});

// --- tickets
await check("tickets: activity comes from Discord, threads included", async () => {
  const idAt = (time) => SnowflakeUtil.generate({ timestamp: time }).toString();
  const channel = (own, ...threads) => ({
    lastMessageId: own && idAt(own),
    threads: { fetchActive: async () => ({ threads: threads.map((time) => ({ lastMessageId: time && idAt(time) })) }) },
  });
  const [old, recent] = [1_790_000_000_000, 1_790_000_900_000];
  assert.equal(await lastMessageAt(channel(recent)), recent);
  assert.equal(await lastMessageAt(channel(old, null, recent)), recent);
  assert.equal(await lastMessageAt(channel(null)), 0);
});

// --- router
function fakeInteraction(kind, { name, sub, customId } = {}) {
  const log = [];
  const interaction = {
    commandName: name,
    customId,
    replied: false,
    deferred: false,
    options: { getSubcommand: () => sub ?? null },
    isAutocomplete: () => kind === "autocomplete",
    isChatInputCommand: () => kind === "command",
    isMessageComponent: () => kind === "component",
    reply: async (payload) => {
      interaction.replied = true;
      log.push(["reply", payload.content ?? payload]);
    },
    deferReply: async () => {
      interaction.deferred = true;
    },
    editReply: async (payload) => {
      log.push(["editReply", payload.content ?? payload]);
    },
    followUp: async (payload) => {
      log.push(["followUp", payload.content ?? payload]);
    },
    respond: async (choices) => {
      log.push(["respond", choices]);
    },
  };
  return { interaction, log };
}

await check("router: subcommands, buttons and autocomplete reach their handler", async () => {
  onCommand("t one", (interaction) => interaction.reply("one"));
  onComponent("t_button", (interaction) => interaction.reply("button"));
  onAutocomplete("t one", () => [{ name: "x", value: "x" }]);
  for (const [kind, options, expected] of [
    ["command", { name: "t", sub: "one" }, ["reply", "one"]],
    ["component", { customId: "t_button" }, ["reply", "button"]],
    ["autocomplete", { name: "t", sub: "one" }, ["respond", [{ name: "x", value: "x" }]]],
  ]) {
    const { interaction, log } = fakeInteraction(kind, options);
    await dispatch(interaction);
    assert.deepEqual(log, [expected]);
  }
});

await check("router: a handler that throws still answers, before or after deferring", async () => {
  onCommand("t throws", () => {
    throw new Error("boom");
  });
  onCommand("t defers", async (interaction) => {
    await interaction.deferReply();
    throw new Error("boom");
  });
  for (const [sub, method] of [
    ["throws", "reply"],
    ["defers", "editReply"],
  ]) {
    const { interaction, log } = fakeInteraction("command", { name: "t", sub });
    await quietly(() => dispatch(interaction));
    assert.equal(log[0][0], method);
    assert.match(log[0][1], /Something went wrong/);
  }
});

await check("router: an old command name gets an explanation", async () => {
  const { interaction, log } = fakeInteraction("command", { name: "ban" });
  await dispatch(interaction);
  assert.match(log[0][1], /renamed or removed/);
});

await rm(dir, { recursive: true, force: true });
console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ", 0 failed"}`);
