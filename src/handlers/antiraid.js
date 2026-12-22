// Anti-raid lockdown: watches for a burst of joins within a short window.
// If the threshold is hit, it locks the server down (raises verification
// level + revokes all active invites), punishes whoever joined in that
// burst, logs everything, and automatically reverts the verification level
// after a configurable cooldown.
//
// Caveats worth knowing: this is a heuristic, not a guarantee. A "slow
// drip" raid that stays under your threshold won't trigger it, and a
// genuine viral growth spurt (e.g. your server gets shared somewhere) could
// false-positive into a lockdown. Tune join_threshold/time_window_seconds
// to your server's normal traffic.
import { EmbedBuilder, Events, GuildVerificationLevel, MessageFlags } from "discord.js";
import { join } from "node:path";
import { DATA_DIR } from "../lib/constants.js";
import { getGuildValue, setGuildValue, readJSON, updateJSON } from "../lib/jsonStore.js";
import { fetchOrNull } from "../lib/discord.js";
import { onCommand } from "../lib/router.js";

const CONFIG_PATH = join(DATA_DIR, "antiraid-config.json");
const STATE_PATH = join(DATA_DIR, "antiraid-state.json");

const DEFAULT_JOIN_THRESHOLD = 5;
const DEFAULT_TIME_WINDOW_SECONDS = 10;
const DEFAULT_ACTION = "kick";
const DEFAULT_LOCKDOWN_MINUTES = 10;

async function getConfig(guildId) {
  return getGuildValue(CONFIG_PATH, guildId, null);
}

async function setConfig(guildId, partial) {
  return setGuildValue(CONFIG_PATH, guildId, partial);
}

// Recent joins per guild. In memory only: a raid that spans a restart may be
// missed, same as if the bot were offline.
const recentJoins = new Map(); // guildId -> [{ id, tag, ts }, ...]

// Guilds locked down right now. The part needed to undo a lockdown is also
// saved to antiraid-state.json as { [guildId]: { previousVerificationLevel,
// until } }, so a restart can't leave a server locked for good.
const lockedDown = new Set();

async function liftLockdown(guild, previousVerificationLevel) {
  // Someone changed it by hand in the meantime: leave their choice alone.
  if (guild.verificationLevel === GuildVerificationLevel.High) {
    await guild.setVerificationLevel(previousVerificationLevel, "Anti-raid: lockdown expired");
  }

  lockedDown.delete(guild.id);
  recentJoins.delete(guild.id);
  await updateJSON(STATE_PATH, (state) => {
    delete state[guild.id];
  });

  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle("🔓 Lockdown lifted")
    .setDescription(
      "Verification level was reverted. Note: revoked invite links are gone for good — create new ones if needed."
    )
    .setTimestamp();
  await sendLog(guild, await getConfig(guild.id), embed);
}

const LIFT_RETRY_MS = 5 * 60 * 1000;

function scheduleLift(guild, { previousVerificationLevel, until }) {
  lockedDown.add(guild.id);
  setTimeout(
    () => {
      liftLockdown(guild, previousVerificationLevel).catch((error) => {
        console.error("Error lifting the lockdown, will retry:", error);
        scheduleLift(guild, { previousVerificationLevel, until: Date.now() + LIFT_RETRY_MS });
      });
    },
    Math.max(until - Date.now(), 0)
  );
}

async function resumeLockdowns(client) {
  for (const [guildId, lockdown] of Object.entries(await readJSON(STATE_PATH))) {
    try {
      const guild = await fetchOrNull(client.guilds.fetch(guildId));
      if (guild) scheduleLift(guild, lockdown);
    } catch (error) {
      console.error(`Error resuming the lockdown of guild ${guildId}:`, error);
    }
  }
}

async function sendLog(guild, config, embed) {
  if (!config?.logChannelId) return;
  const logChannel = await guild.channels.fetch(config.logChannelId).catch(() => null);
  if (!logChannel) return;
  await logChannel.send({ embeds: [embed] }).catch((error) => {
    console.error("Error sending anti-raid log:", error);
  });
}

async function triggerLockdown(guild, config, raiders) {
  lockedDown.add(guild.id);

  const lockdownMinutes = config.lockdownMinutes ?? DEFAULT_LOCKDOWN_MINUTES;
  const action = config.action ?? DEFAULT_ACTION;

  // Raise the verification level (accounts must be on the server for a while
  // before they can talk) and revoke every active invite. A server already at
  // High or above keeps its level: "raising" it would lower the highest one.
  const previousVerificationLevel = guild.verificationLevel;
  const until = Date.now() + lockdownMinutes * 60 * 1000;
  if (previousVerificationLevel < GuildVerificationLevel.High) {
    try {
      await updateJSON(STATE_PATH, (state) => {
        state[guild.id] = { previousVerificationLevel, until };
      });
      await guild.setVerificationLevel(GuildVerificationLevel.High, "Anti-raid: automatic lockdown triggered");
    } catch (error) {
      console.error("Error raising verification level:", error);
    }
  }

  try {
    const invites = await guild.invites.fetch();
    await Promise.all(invites.map((invite) => invite.delete("Anti-raid: automatic lockdown").catch(() => {})));
  } catch (error) {
    console.error("Error revoking invites:", error);
  }

  // Punish everyone who joined during the burst that triggered this.
  const results = [];
  for (const raider of raiders) {
    try {
      const member = await guild.members.fetch(raider.id).catch(() => null);
      if (!member) continue;
      if (action === "ban") {
        await member.ban({ reason: "Anti-raid: mass-join detected" });
      } else {
        await member.kick("Anti-raid: mass-join detected");
      }
      results.push(`✅ ${raider.tag}`);
    } catch (error) {
      results.push(`⚠️ ${raider.tag} (couldn't ${action})`);
    }
  }

  const alertEmbed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle("🚨 Raid detected — lockdown engaged")
    .addFields(
      { name: "Joins detected", value: `${raiders.length}`, inline: true },
      { name: "Action taken", value: action === "ban" ? "Banned" : "Kicked", inline: true },
      { name: "Lockdown duration", value: `${lockdownMinutes} minute(s)`, inline: true },
      { name: "Members actioned", value: results.join("\n").slice(0, 1024) || "None" }
    )
    .setDescription(
      "Verification level raised to **High** and all active invites were revoked. This reverts automatically."
    )
    .setTimestamp();

  await sendLog(guild, config, alertEmbed);

  scheduleLift(guild, { previousVerificationLevel, until });
}

export function registerAntiRaidHandlers(client) {
  client.once(Events.ClientReady, () =>
    resumeLockdowns(client).catch((error) => console.error("Error resuming lockdowns:", error))
  );

  onCommand("setup antiraid", async (interaction) => {
    const logChannel = interaction.options.getChannel("log_channel", true);
    const joinThreshold = interaction.options.getInteger("join_threshold") ?? DEFAULT_JOIN_THRESHOLD;
    const timeWindowSeconds = interaction.options.getInteger("time_window_seconds") ?? DEFAULT_TIME_WINDOW_SECONDS;
    const action = interaction.options.getString("action") ?? DEFAULT_ACTION;
    const lockdownMinutes = interaction.options.getInteger("lockdown_minutes") ?? DEFAULT_LOCKDOWN_MINUTES;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      await setConfig(interaction.guild.id, {
        logChannelId: logChannel.id,
        joinThreshold,
        timeWindowSeconds,
        action,
        lockdownMinutes,
      });

      await interaction.editReply(
        `✅ Anti-raid armed. If **${joinThreshold}+ members join within ${timeWindowSeconds}s**, I'll ${
          action === "ban" ? "ban" : "kick"
        } them, raise verification to High, revoke all invites for **${lockdownMinutes} minute(s)**, and log it to <#${logChannel.id}>.`
      );
    } catch (error) {
      console.error("Error setting up anti-raid:", error);
      await interaction.editReply("An error occurred saving the anti-raid configuration.");
    }
  });

  client.on("guildMemberAdd", async (member) => {
    // Bots are added deliberately by someone with Manage Server permission
    // (via OAuth), not by a raid script — don't count them toward the burst.
    if (member.user.bot) return;

    try {
      const config = await getConfig(member.guild.id);
      if (!config) return; // anti-raid not set up on this server
      if (lockedDown.has(member.guild.id)) return; // already locked down, don't re-trigger

      const now = Date.now();
      const windowMs = (config.timeWindowSeconds ?? DEFAULT_TIME_WINDOW_SECONDS) * 1000;

      const joins = recentJoins.get(member.guild.id) ?? [];
      joins.push({ id: member.id, tag: member.user.tag, ts: now });
      const withinWindow = joins.filter((j) => now - j.ts <= windowMs);
      recentJoins.set(member.guild.id, withinWindow);

      const threshold = config.joinThreshold ?? DEFAULT_JOIN_THRESHOLD;
      if (withinWindow.length >= threshold) {
        await triggerLockdown(member.guild, config, withinWindow);
      }
    } catch (error) {
      console.error("Error in anti-raid join check:", error);
    }
  });
}
