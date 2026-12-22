// Mod update announcements: an admin gives the bot a list of Nexus Mods
// pages to watch and a channel to post in. Every few minutes the bot asks
// Nexus for each mod's current version, and when one changes it posts an
// announcement with that version's changelog.
//
// Needs NEXUS_API_KEY in .env (a personal API key from
// https://www.nexusmods.com/users/myaccount?tab=api+access). Without it the
// commands explain what is missing and the background check stays off.
import { ChannelType, EmbedBuilder, Events, MessageFlags, PermissionFlagsBits } from "discord.js";
import { join } from "node:path";
import { DATA_DIR } from "../lib/constants.js";
import { getGuildValue, setGuildValue, updateJSON, readJSON } from "../lib/jsonStore.js";
import { onCommand } from "../lib/router.js";

const CONFIG_PATH = join(DATA_DIR, "modupdates-config.json");

const API_BASE = "https://api.nexusmods.com/v1";
const GRAPHQL_URL = "https://api.nexusmods.com/v2/graphql";

// A personal Nexus key allows 20,000 requests a day (2,000 an hour). Each
// check asks twice per watched mod (the page and its file list), so even
// the 25-mod limit stays far below that: 25 × 2 × 6 an hour = 300 an hour.
const CHECK_EVERY_MS = 10 * 60 * 1000;
const FIRST_CHECK_AFTER_MS = 30 * 1000;
const MAX_MODS_PER_GUILD = 25;

const SUBCOMMANDS = ["setup", "add", "remove", "list", "check", "releases"];

// Accepts the address as copied from the browser, with or without a tab or
// query on the end:
//   https://www.nexusmods.com/tcgcardshopsimulator/mods/577
//   https://www.nexusmods.com/games/peak/mods/12?tab=files
// Returns null for anything that is not a Nexus mod page.
export function parseModUrl(text) {
  const match = String(text ?? "")
    .trim()
    .match(/nexusmods\.com\/(?:games\/)?([a-z0-9_-]+)\/mods\/(\d+)/i);
  if (!match) return null;
  const domain = match[1].toLowerCase();
  if (domain === "games") return null;
  return { domain, id: Number(match[2]), key: `${domain}/${match[2]}` };
}

export function modPageUrl(mod) {
  return `https://www.nexusmods.com/${mod.domain}/mods/${mod.id}`;
}

// Nexus hands back the changelog as { "1.1.0": ["line", "line"], ... }.
// The lines can carry HTML line breaks and entities from the page editor.
export function pickChangelog(changelogs, version) {
  const lines = changelogs?.[version];
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const text = lines
    .map((line) =>
      String(line)
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .trim()
    )
    .filter(Boolean)
    .map((line) => (/^[-*•]/.test(line) ? line : `- ${line}`))
    .join("\n");
  if (!text) return null;
  // an embed description holds 4096 characters; leave room and cut on a line
  if (text.length <= 3500) return text;
  const cut = text.slice(0, 3500);
  return cut.slice(0, cut.lastIndexOf("\n")) + "\n…";
}

class NexusError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function nexusGet(path, apiKey) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { apikey: apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    let detail = "";
    try {
      detail = (await response.json())?.message ?? "";
    } catch {
      // not JSON; the status code is enough
    }
    throw new NexusError(response.status, detail || `Nexus answered ${response.status}`);
  }
  return response.json();
}

// The v1 API has no "mods by this author" call; the v2 GraphQL API does.
async function nexusGraphQL(query, variables, apiKey) {
  const response = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { apikey: apiKey, accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new NexusError(response.status, `Nexus answered ${response.status}`);
  const body = await response.json();
  if (body?.errors?.length) throw new NexusError(0, body.errors[0]?.message ?? "Nexus could not answer the query");
  return body.data;
}

const AUTHOR_MODS_QUERY = `query AuthorMods($filter: ModsFilter, $count: Int) {
  mods(filter: $filter, count: $count) {
    nodes { modId name version status summary pictureUrl game { domainName name } }
  }
}`;

// Every mod the given Nexus user has uploaded and made public, in the same
// { domain, id, key } shape the rest of this file uses.
export function toPublishedMods(data) {
  return (data?.mods?.nodes ?? [])
    .filter((node) => node?.status === "published" && node.game?.domainName && Number.isFinite(Number(node.modId)))
    .map((node) => {
      const domain = String(node.game.domainName).toLowerCase();
      const id = Number(node.modId);
      return {
        domain,
        id,
        key: `${domain}/${id}`,
        name: node.name ?? `${domain} #${id}`,
        version: String(node.version ?? "").trim() || null,
        summary: node.summary ?? "",
        pictureUrl: node.pictureUrl ?? null,
        gameName: node.game.name ?? domain,
      };
    });
}

// The calls the feature makes, in one place so the checker below can be
// run against stand-ins without touching the network.
export function createNexusClient(apiKey) {
  return {
    // who owns the API key: their brand new mods are the ones announced
    getMe: () => nexusGet("/users/validate.json", apiKey),
    getAuthorMods: async (userId) =>
      toPublishedMods(
        await nexusGraphQL(
          AUTHOR_MODS_QUERY,
          { filter: { uploaderId: [{ value: String(userId), op: "EQUALS" }] }, count: 100 },
          apiKey
        )
      ),
    getMod: (mod) => nexusGet(`/games/${mod.domain}/mods/${mod.id}.json`, apiKey),
    getChangelogs: (mod) => nexusGet(`/games/${mod.domain}/mods/${mod.id}/changelogs.json`, apiKey),
    getFiles: (mod) => nexusGet(`/games/${mod.domain}/mods/${mod.id}/files.json?category=main`, apiKey),
  };
}

// The version a mod is really at. The "Version" box on the mod page is only
// changed when the author edits the page, so it can lag behind: uploading a
// new main file without touching the page leaves it on the old number. The
// newest main file is what people actually download, so that wins; the page
// version is only used when the mod has no main file with a version.
export function latestVersion(info, files) {
  const main = (files?.files ?? [])
    .filter((file) => String(file?.category_name ?? "").toUpperCase() === "MAIN")
    .filter((file) => String(file?.version ?? "").trim())
    .sort((a, b) => (b.uploaded_timestamp ?? 0) - (a.uploaded_timestamp ?? 0));
  if (main.length) return String(main[0].version).trim();
  return String(info?.version ?? "").trim();
}

// Page and file list together, so both calls fail or succeed as one.
async function lookUp(nexus, mod) {
  const [info, files] = await Promise.all([nexus.getMod(mod), nexus.getFiles(mod)]);
  return { info, version: latestVersion(info, files) };
}

export function explainNexusError(error) {
  if (error?.status === 401) return "Nexus rejected the API key (NEXUS_API_KEY in .env is wrong or was revoked).";
  if (error?.status === 403) return "Nexus says that mod is hidden or not available.";
  if (error?.status === 404) return "Nexus has no mod at that address.";
  if (error?.status === 429) return "Nexus is rate-limiting the bot right now. Try again in a while.";
  return `Could not reach Nexus (${error?.message ?? "unknown error"}).`;
}

// Looks at every watched mod of one guild and returns what changed.
//
//   mods      the guild's saved list: { "<domain>/<id>": { domain, id, name, version } }
//   nexus     { getMod, getFiles, getChangelogs }
//   cache     shared between guilds during one round, so a mod watched by
//             several servers is only asked for once
//
// Returns { updates, patches, stop }:
//   updates   announcements to post: { mod, previous, info, changelog }
//   patches   what to write back per mod key (new version, name, last error)
//   stop      true when Nexus said to slow down, so the caller ends the round
export async function findUpdates(mods, nexus, cache = new Map()) {
  const updates = [];
  const patches = {};
  let stop = false;

  for (const [key, mod] of Object.entries(mods ?? {})) {
    let info;
    let version;
    try {
      // If either call fails the mod is skipped this round. Falling back to
      // the page version alone could look like a step back (page 1.1.1 after
      // the file said 1.2.0) and announce an old version.
      if (!cache.has(key)) cache.set(key, await lookUp(nexus, mod));
      ({ info, version } = cache.get(key));
    } catch (error) {
      patches[key] = { lastError: explainNexusError(error) };
      if (error?.status === 429 || error?.status === 401) {
        stop = true;
        break;
      }
      continue;
    }

    const patch = { name: info?.name ?? mod.name, lastError: null };

    if (!version) {
      patches[key] = patch;
      continue;
    }

    // First sight of this mod: remember where it stands, announce nothing.
    if (!mod.version) {
      patches[key] = { ...patch, version };
      continue;
    }

    if (version !== mod.version) {
      let changelog = null;
      try {
        changelog = pickChangelog(await nexus.getChangelogs(mod), version);
      } catch (error) {
        // the announcement still goes out, just without the list of changes
        if (error?.status === 429) stop = true;
      }
      // the card reads info.version, so give it the version that changed
      updates.push({ mod: { ...mod, name: patch.name }, previous: mod.version, info: { ...info, version }, changelog });
      patches[key] = { ...patch, version };
      if (stop) break;
      continue;
    }

    patches[key] = patch;
  }

  return { updates, patches, stop };
}

export function buildUpdateEmbed({ mod, previous, info, changelog }) {
  const summary = String(info?.summary ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();

  const embed = new EmbedBuilder()
    .setColor(0xd98f40)
    .setTitle(`${mod.name ?? "Mod"} ${info.version}`.slice(0, 256))
    .setURL(modPageUrl(mod))
    .setDescription(changelog ?? (summary ? summary.slice(0, 3500) : "A new version is up."))
    .addFields({ name: "Version", value: `${previous} → **${info.version}**`, inline: true })
    .setTimestamp();

  if (changelog) embed.setAuthor({ name: "What's new" });
  if (info?.picture_url) embed.setThumbnail(info.picture_url);
  if (Number.isFinite(info?.mod_downloads)) {
    embed.addFields({ name: "Downloads", value: info.mod_downloads.toLocaleString("en-US"), inline: true });
  }
  embed.addFields({ name: "Get it", value: `[Nexus Mods page](${modPageUrl(mod)}?tab=files)`, inline: true });
  return embed;
}

// ---- New mod releases ------------------------------------------------------
// A second, separate announcement: when the owner of the API key publishes a
// mod that was not on Nexus before, it is announced in its own channel with
// @everyone, and the mod is added to the watched list so its updates are
// announced from then on.
//
// Per guild the config keeps releasesChannelId and releasesKnown (the keys of
// every mod already seen). Setting the channel up fills releasesKnown with the
// mods that are already out, so only later ones are announced.

// Mods in `published` that are not in `known`. A guild that was never set up
// (known is not a list) gets nothing, so nothing old is ever announced.
export function findNewReleases(known, published) {
  if (!Array.isArray(known)) return [];
  const seen = new Set(known);
  return (published ?? []).filter((mod) => !seen.has(mod.key));
}

export function buildReleaseEmbed(mod) {
  const summary = String(mod.summary ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();

  const embed = new EmbedBuilder()
    .setColor(0x3ba55d)
    .setAuthor({ name: "🚀 New mod release" })
    .setTitle(String(mod.name ?? "New mod").slice(0, 256))
    .setURL(modPageUrl(mod))
    .setDescription(summary ? summary.slice(0, 3500) : "A brand new mod is out.")
    .addFields({ name: "Game", value: String(mod.gameName ?? mod.domain).slice(0, 1024), inline: true })
    .setTimestamp();

  if (mod.version) embed.addFields({ name: "Version", value: mod.version.slice(0, 1024), inline: true });
  embed.addFields({ name: "Get it", value: `[Nexus Mods page](${modPageUrl(mod)}?tab=files)`, inline: true });
  if (mod.pictureUrl) embed.setImage(mod.pictureUrl);
  return embed;
}

async function announceRelease(client, guildId, config, mod) {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const channel = guild ? await guild.channels.fetch(config.releasesChannelId).catch(() => null) : null;
  if (!channel?.isTextBased()) return false;

  await channel.send({
    content: `@everyone **${mod.name}** just released on Nexus Mods!`,
    embeds: [buildReleaseEmbed(mod)],
    allowedMentions: { parse: ["everyone"] },
  });
  return true;
}

// The key owner's Nexus user id never changes, so it is asked for once.
let authorId = null;
async function getAuthorId(nexus) {
  if (!authorId) authorId = (await nexus.getMe())?.user_id ?? null;
  if (!authorId) throw new NexusError(0, "Nexus did not say who owns the API key");
  return authorId;
}

export async function getPublishedMods(nexus) {
  return nexus.getAuthorMods(await getAuthorId(nexus));
}

// One round for every guild that has a releases channel. Returns how many
// announcements went out.
async function checkReleases(client, nexus) {
  const all = await readJSON(CONFIG_PATH);
  const guilds = Object.entries(all).filter(
    ([, config]) => config?.releasesChannelId && Array.isArray(config.releasesKnown)
  );
  if (guilds.length === 0) return 0;

  const published = await getPublishedMods(nexus);
  let posted = 0;

  for (const [guildId, config] of guilds) {
    const sent = [];
    for (const mod of findNewReleases(config.releasesKnown, published)) {
      try {
        // Channel gone or no permission: it stays unseen and is tried again
        // next round, once that is fixed.
        if (await announceRelease(client, guildId, config, mod)) sent.push(mod);
      } catch (error) {
        console.error("Error posting a new mod announcement:", error);
      }
    }
    if (sent.length === 0) continue;
    posted += sent.length;

    await updateJSON(CONFIG_PATH, (data) => {
      const current = data[guildId];
      if (!current) return;
      current.releasesKnown = [...new Set([...(current.releasesKnown ?? []), ...sent.map((mod) => mod.key)])];
      current.mods = { ...(current.mods ?? {}) };
      for (const mod of sent) {
        if (current.mods[mod.key] || Object.keys(current.mods).length >= MAX_MODS_PER_GUILD) continue;
        // version null: the update check records it on its first look, so
        // the release is not announced a second time as an update
        current.mods[mod.key] = { domain: mod.domain, id: mod.id, name: mod.name, version: null, lastError: null };
      }
    });
  }

  return posted;
}

async function savePatches(guildId, patches) {
  if (Object.keys(patches).length === 0) return;
  await updateJSON(CONFIG_PATH, (data) => {
    const mods = data[guildId]?.mods;
    if (!mods) return;
    for (const [key, patch] of Object.entries(patches)) {
      // the mod may have been removed while the check was running
      if (mods[key]) mods[key] = { ...mods[key], ...patch };
    }
  });
}

async function announce(client, guildId, config, update) {
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  const channel = guild ? await guild.channels.fetch(config.channelId).catch(() => null) : null;
  if (!channel?.isTextBased()) return false;

  const mention = config.roleId ? `<@&${config.roleId}> ` : "";
  await channel.send({
    content: `${mention}**${update.mod.name}** was updated to **${update.info.version}**.`,
    embeds: [buildUpdateEmbed(update)],
    allowedMentions: config.roleId ? { roles: [config.roleId] } : { parse: [] },
  });
  return true;
}

// One round for one guild. `failed` counts new versions that were found but
// couldn't be posted.
async function checkGuild(client, guildId, config, nexus, cache) {
  if (!config?.channelId || !config.mods || Object.keys(config.mods).length === 0) {
    return { checked: 0, posted: 0, failed: 0, unchecked: 0, stop: false };
  }

  const { updates, patches, stop } = await findUpdates(config.mods, nexus, cache);
  const unchecked = Object.values(patches).filter((patch) => patch.lastError).length;

  let posted = 0;
  for (const update of updates) {
    let sent = false;
    try {
      sent = await announce(client, guildId, config, update);
    } catch (error) {
      console.error("Error posting a mod update announcement:", error);
    }
    if (sent) {
      posted++;
    } else {
      // Channel gone, or the bot may not post there: keep the old version
      // on file so the announcement goes out once that is fixed.
      delete patches[`${update.mod.domain}/${update.mod.id}`];
    }
  }

  await savePatches(guildId, patches);
  return { checked: Object.keys(config.mods).length, posted, failed: updates.length - posted, unchecked, stop };
}

// Set while any check runs: two at once would announce the same version twice.
let roundRunning = false;

async function checkEveryGuild(client) {
  const apiKey = process.env.NEXUS_API_KEY;
  if (!apiKey || roundRunning) return;
  roundRunning = true;
  const nexus = createNexusClient(apiKey);

  // New mods first, so one released this round is already on the watched
  // list when the update check reads it.
  try {
    const released = await checkReleases(client, nexus);
    if (released) console.log(`Mod releases: announced ${released} new mod${released === 1 ? "" : "s"}`);
  } catch (error) {
    console.error(`Mod releases: could not check for new mods. ${explainNexusError(error)}`);
  }

  try {
    const all = await readJSON(CONFIG_PATH);
    const cache = new Map();
    const total = { checked: 0, posted: 0, failed: 0, unchecked: 0 };
    let stopped = false;
    for (const [guildId, config] of Object.entries(all)) {
      const result = await checkGuild(client, guildId, config, nexus, cache);
      for (const key of Object.keys(total)) total[key] += result[key];
      if (result.stop) {
        stopped = true;
        break;
      }
    }
    // One line per round, so `pm2 logs duskbot` shows the checks are running.
    if (total.checked) {
      console.log(
        `Mod updates: checked ${total.checked}, announced ${total.posted}` +
          (total.failed ? `, ${total.failed} could not be posted` : "") +
          (total.unchecked ? `, ${total.unchecked} could not be checked (see /modupdates list)` : "") +
          (stopped ? ", Nexus asked to slow down so the round stopped early" : "")
      );
    }
  } catch (error) {
    console.error("Error checking for mod updates:", error);
  } finally {
    roundRunning = false;
  }
}

function describeMod(mod) {
  const name = mod.name ?? `${mod.domain} #${mod.id}`;
  const version = mod.version ? ` — ${mod.version}` : "";
  const problem = mod.lastError ? `\n  ⚠️ ${mod.lastError}` : "";
  return `• [${name}](${modPageUrl(mod)})${version}${problem}`;
}

// The answer to /modupdates check. When nothing changed it lists the version
// Nexus reports for each mod, so it's clear what the bot is comparing with.
export function describeCheck({ posted, failed, stop, problems, mods, channelId }) {
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const lines = [];
  if (posted) lines.push(`✅ Posted ${plural(posted, "update")} in <#${channelId}>.`);
  if (failed) {
    lines.push(
      `⚠️ Found ${plural(failed, "update")} but couldn't post in <#${channelId}>. Check that the channel exists and that I can send messages and embeds there.`
    );
  }
  if (stop) lines.push("⚠️ Nexus stopped answering partway, so not every mod was checked.");
  if (problems) lines.push(`⚠️ ${plural(problems, "mod")} could not be checked — see \`/modupdates list\`.`);
  if (!posted && !failed) {
    lines.unshift("✅ Checked: nothing new. These are the versions Nexus lists right now:");
    lines.push(...mods.map((mod) => `• ${mod.name} — ${mod.version ?? "no version listed"}`));
    lines.push(
      "If you just uploaded a file, check that it's a main file with a new version number. Nexus can take a few minutes to show it."
    );
  }
  return lines.join("\n").slice(0, 2000);
}

export function registerModUpdateHandlers(client) {
  client.once(Events.ClientReady, () => {
    if (!process.env.NEXUS_API_KEY) {
      console.log("Mod update announcements are off: NEXUS_API_KEY is not set.");
      return;
    }
    setTimeout(() => checkEveryGuild(client), FIRST_CHECK_AFTER_MS);
    setInterval(() => checkEveryGuild(client), CHECK_EVERY_MS);
  });

  onCommand(
    SUBCOMMANDS.map((name) => `modupdates ${name}`),
    async (interaction) => {
      const subcommand = interaction.options.getSubcommand();
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const guildId = interaction.guild.id;
      const apiKey = process.env.NEXUS_API_KEY;
      const noKey =
        "This needs a Nexus Mods API key. Whoever hosts the bot has to put `NEXUS_API_KEY=...` in its `.env` file and restart it. " +
        "The key is at the bottom of <https://www.nexusmods.com/users/myaccount?tab=api+access>.";

      try {
        if (subcommand === "setup") {
          if (interaction.options.getBoolean("disable")) {
            await setGuildValue(CONFIG_PATH, guildId, { channelId: null, roleId: null });
            await interaction.editReply(
              "✅ Mod update announcements are off. The list of mods is kept; set a channel again to turn them back on."
            );
            return;
          }
          const channel = interaction.options.getChannel("channel");
          if (!channel) {
            await interaction.editReply(
              "`channel` is required to set this up (or pass `disable:true` to turn it off)."
            );
            return;
          }
          if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
            await interaction.editReply("Pick a text or announcement channel.");
            return;
          }
          const role = interaction.options.getRole("role");
          await setGuildValue(CONFIG_PATH, guildId, { channelId: channel.id, roleId: role?.id ?? null });
          await interaction.editReply(
            `✅ Mod updates will be posted in <#${channel.id}>` +
              (role ? `, pinging <@&${role.id}>` : "") +
              `. Add the mods to watch with \`/modupdates add\`.` +
              (apiKey ? "" : `\n\n⚠️ ${noKey}`)
          );
          return;
        }

        if (subcommand === "releases") {
          if (interaction.options.getBoolean("disable")) {
            // releasesKnown stays, so turning it back on later does not
            // announce the mods that came out in between as brand new
            await setGuildValue(CONFIG_PATH, guildId, { releasesChannelId: null });
            await interaction.editReply("✅ New mod announcements are off.");
            return;
          }
          const channel = interaction.options.getChannel("channel");
          if (!channel) {
            await interaction.editReply(
              "`channel` is required to set this up (or pass `disable:true` to turn it off)."
            );
            return;
          }
          if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
            await interaction.editReply("Pick a text or announcement channel.");
            return;
          }
          if (!apiKey) {
            await interaction.editReply(noKey);
            return;
          }

          let published;
          try {
            published = await getPublishedMods(createNexusClient(apiKey));
          } catch (error) {
            await interaction.editReply(explainNexusError(error));
            return;
          }

          // everything already out counts as seen; only later mods are announced
          await updateJSON(CONFIG_PATH, (data) => {
            const current = { ...(data[guildId] ?? {}) };
            current.releasesChannelId = channel.id;
            current.releasesKnown = [
              ...new Set([...(current.releasesKnown ?? []), ...published.map((mod) => mod.key)]),
            ];
            data[guildId] = current;
          });

          const needed = [
            [PermissionFlagsBits.ViewChannel, "View Channel"],
            [PermissionFlagsBits.SendMessages, "Send Messages"],
            [PermissionFlagsBits.EmbedLinks, "Embed Links"],
            [PermissionFlagsBits.MentionEveryone, "Mention @everyone"],
          ];
          const allowed = channel.permissionsFor(interaction.guild.members.me);
          const missing = needed.filter(([flag]) => !allowed?.has(flag)).map(([, name]) => name);

          await interaction.editReply({
            content:
              `✅ New mods will be announced in <#${channel.id}> with @everyone. ` +
              `${published.length} mod${published.length === 1 ? " is" : "s are"} already out and won't be announced; the next one you publish on Nexus will be.` +
              (missing.length
                ? `\n\n⚠️ The bot is missing these permissions in that channel: ${missing.join(", ")}.`
                : ""),
            allowedMentions: { parse: [] },
          });
          return;
        }

        if (subcommand === "add") {
          const parsed = parseModUrl(interaction.options.getString("url", true));
          if (!parsed) {
            await interaction.editReply(
              "That doesn't look like a Nexus mod page. It should look like `https://www.nexusmods.com/<game>/mods/<number>`."
            );
            return;
          }
          if (!apiKey) {
            await interaction.editReply(noKey);
            return;
          }
          const config = await getGuildValue(CONFIG_PATH, guildId, {});
          if (config.mods?.[parsed.key]) {
            await interaction.editReply(`Already watching ${describeMod(config.mods[parsed.key]).slice(2)}.`);
            return;
          }
          if (Object.keys(config.mods ?? {}).length >= MAX_MODS_PER_GUILD) {
            await interaction.editReply(
              `This server already watches ${MAX_MODS_PER_GUILD} mods, which is the limit. Remove one first.`
            );
            return;
          }

          let info;
          let version;
          try {
            ({ info, version } = await lookUp(createNexusClient(apiKey), parsed));
          } catch (error) {
            await interaction.editReply(explainNexusError(error));
            return;
          }

          const mod = {
            domain: parsed.domain,
            id: parsed.id,
            name: info.name ?? `${parsed.domain} #${parsed.id}`,
            version: version || null,
            lastError: null,
          };
          await updateJSON(CONFIG_PATH, (data) => {
            data[guildId] = { ...(data[guildId] ?? {}) };
            data[guildId].mods = { ...(data[guildId].mods ?? {}), [parsed.key]: mod };
          });
          await interaction.editReply(
            `✅ Watching **${mod.name}** (currently ${mod.version ?? "no version listed"}). The next version that goes up will be announced` +
              (config.channelId
                ? ` in <#${config.channelId}>.`
                : ` once you pick a channel with \`/modupdates setup\`.`)
          );
          return;
        }

        if (subcommand === "remove") {
          const wanted = interaction.options.getString("mod", true).trim();
          const parsed = parseModUrl(wanted);
          const removed = await updateJSON(CONFIG_PATH, (data) => {
            const mods = data[guildId]?.mods ?? {};
            const key = parsed
              ? parsed.key
              : Object.keys(mods).find((k) => (mods[k].name ?? "").toLowerCase().includes(wanted.toLowerCase()));
            if (!key || !mods[key]) return null;
            const gone = mods[key];
            delete mods[key];
            return gone;
          });
          await interaction.editReply(
            removed
              ? `✅ No longer watching **${removed.name}**.`
              : "No watched mod matches that. Use `/modupdates list` to see the names, or paste the mod's address."
          );
          return;
        }

        if (subcommand === "list") {
          const config = await getGuildValue(CONFIG_PATH, guildId, {});
          const mods = Object.values(config.mods ?? {});
          const where = config.channelId
            ? `Announcements go to <#${config.channelId}>` + (config.roleId ? `, pinging <@&${config.roleId}>.` : ".")
            : "No channel is set yet — use `/modupdates setup`.";
          const releases = config.releasesChannelId
            ? `\nNew mods are announced in <#${config.releasesChannelId}> with @everyone.`
            : "";
          const list = mods.length
            ? mods.map(describeMod).join("\n")
            : "No mods are being watched. Add one with `/modupdates add`.";
          const warning = apiKey ? "" : `⚠️ ${noKey}\n\n`;
          await interaction.editReply({
            // Discord stops a message at 2000 characters
            content: `${warning}${where}${releases}\n\n${list}`.slice(0, 2000),
            allowedMentions: { parse: [] },
          });
          return;
        }

        if (subcommand === "check") {
          if (!apiKey) {
            await interaction.editReply(noKey);
            return;
          }
          const config = await getGuildValue(CONFIG_PATH, guildId, {});
          if (!config.channelId) {
            await interaction.editReply("Pick a channel first with `/modupdates setup`.");
            return;
          }
          if (Object.keys(config.mods ?? {}).length === 0) {
            await interaction.editReply("No mods are being watched. Add one with `/modupdates add`.");
            return;
          }
          if (roundRunning) {
            await interaction.editReply("A check is already running. Try again in a moment.");
            return;
          }
          roundRunning = true;
          let result;
          try {
            result = await checkGuild(client, guildId, config, createNexusClient(apiKey), new Map());
          } finally {
            roundRunning = false;
          }
          const after = await getGuildValue(CONFIG_PATH, guildId, {});
          const problems = Object.values(after.mods ?? {}).filter((m) => m.lastError);
          await interaction.editReply({
            content: describeCheck({
              ...result,
              problems: problems.length,
              mods: Object.values(after.mods ?? {}).filter((m) => !m.lastError),
              channelId: config.channelId,
            }),
            allowedMentions: { parse: [] },
          });
          return;
        }
      } catch (error) {
        console.error(`Error handling /modupdates ${subcommand}:`, error);
        await interaction.editReply("Something went wrong. Check the bot's console for the details.").catch(() => {});
      }
    }
  );
}
