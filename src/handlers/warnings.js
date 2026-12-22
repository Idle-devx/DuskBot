// Warning system: /mod warn, /mod warnings, /mod clearwarnings.
//
// A warning doesn't take any Discord-level action on its own (no timeout,
// no kick) — it's just a paper trail staff can point to before escalating
// to /mod mute or /mod kick. Access follows the same rule as the rest of moderation
// (see hasModerationAccess in src/lib/accessConfig.js): Administrator,
// Moderate Members, or a configured moderation_role from /setup access.
//
// Registered separately from moderation.js (its own file, its own
// data/warnings.json) rather than folded into it, following this bot's
// "one file per feature" convention — but it still reuses moderation.js's
// DM/channel embeds and the shared mod-log channel (src/lib/modLog.js) so a
// warning shows up next to bans/kicks/etc. in the same log channel.
import { EmbedBuilder, PermissionFlagsBits, MessageFlags } from "discord.js";
import { join } from "node:path";
import { DATA_DIR } from "../lib/constants.js";
import { updateJSON, readJSON } from "../lib/jsonStore.js";
import { requireModerationAccess } from "../lib/accessConfig.js";
import { onCommand } from "../lib/router.js";
import { notifyUserByDM, buildChannelModEmbed } from "../lib/embeds.js";
import { sendModLog } from "../lib/modLog.js";

const WARNINGS_PATH = join(DATA_DIR, "warnings.json");

// Shape: { [guildId]: { [userId]: [{ reason, moderatorId, timestamp }, ...] } }
// Returns the user's new total warning count.
async function addWarning(guildId, userId, warning) {
  return updateJSON(WARNINGS_PATH, (data) => {
    data[guildId] ??= {};
    data[guildId][userId] ??= [];
    data[guildId][userId].push(warning);
    return data[guildId][userId].length;
  });
}

async function getWarnings(guildId, userId) {
  const data = await readJSON(WARNINGS_PATH);
  return data[guildId]?.[userId] ?? [];
}

// Returns how many warnings were removed (0 if the user had none).
async function clearWarnings(guildId, userId) {
  return updateJSON(WARNINGS_PATH, (data) => {
    const count = data[guildId]?.[userId]?.length ?? 0;
    if (data[guildId]) delete data[guildId][userId];
    return count;
  });
}

const canWarn = (interaction) => requireModerationAccess(interaction, PermissionFlagsBits.ModerateMembers);

export function registerWarningHandlers() {
  onCommand("mod warn", async (interaction) => {
    if (!(await canWarn(interaction))) return;

    const targetUser = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason") ?? "No reason specified";
    await interaction.deferReply();

    const count = await addWarning(interaction.guild.id, targetUser.id, {
      reason,
      moderatorId: interaction.user.id,
      timestamp: Date.now(),
    });

    await notifyUserByDM("warn", targetUser, interaction.guild, reason, interaction.user, { count });
    await interaction.editReply({
      embeds: [buildChannelModEmbed("warn", targetUser, interaction.guild, reason, interaction.user, { count })],
    });
    await sendModLog("warn", targetUser, interaction.guild, reason, interaction.user, { count });
  });

  onCommand("mod warnings", async (interaction) => {
    if (!(await canWarn(interaction))) return;

    const targetUser = interaction.options.getUser("user", true);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const userWarnings = await getWarnings(interaction.guild.id, targetUser.id);
    if (!userWarnings.length) {
      await interaction.editReply(`${targetUser.tag} has no warnings.`);
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(0xfaa61a)
      .setTitle(`⚠️ Warnings for ${targetUser.tag}`)
      .setDescription(
        userWarnings
          .map(
            (warning, index) =>
              `**#${index + 1}** — ${warning.reason}\n<t:${Math.floor(warning.timestamp / 1000)}:R> by <@${warning.moderatorId}>`
          )
          .reverse() // newest first, so a long list drops the oldest
          .join("\n\n")
          .slice(0, 4096)
      )
      .setFooter({ text: `${userWarnings.length} total warning${userWarnings.length === 1 ? "" : "s"}` });

    await interaction.editReply({ embeds: [embed] });
  });

  onCommand("mod clearwarnings", async (interaction) => {
    if (!(await canWarn(interaction))) return;

    const targetUser = interaction.options.getUser("user", true);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const removed = await clearWarnings(interaction.guild.id, targetUser.id);
    await interaction.editReply(
      removed
        ? `✅ Cleared ${removed} warning${removed === 1 ? "" : "s"} for ${targetUser.tag}.`
        : `${targetUser.tag} had no warnings to clear.`
    );
  });
}
