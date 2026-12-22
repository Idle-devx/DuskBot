// The /mod commands that act on a member (ban, kick, softban, mute, unmute,
// unban) or on a channel (purge), plus /setup modlogs and /setup access.
// The warning commands are in warnings.js.
//
// Discord shows /mod to everyone (see src/commands/definitions.js), so
// access is enforced here.
import { PermissionFlagsBits, MessageFlags, RESTJSONErrorCodes } from "discord.js";
import { setAccessConfig, parseRoleMentions, requireModerationAccess } from "../lib/accessConfig.js";
import { notifyUserByDM, buildChannelModEmbed } from "../lib/embeds.js";
import { fetchOrNull } from "../lib/discord.js";
import { setModLogConfig, sendModLog } from "../lib/modLog.js";
import { onCommand } from "../lib/router.js";
import { ensureSession } from "../lib/session.js";

const NO_REASON = "No reason specified";
const DAY_SECONDS = 86400;

// `check` is the discord.js property that says whether the bot itself can do
// it. `dm: "before"` is for actions that remove the member: once they are
// out, the bot shares no server with them and Discord refuses the DM.
const ACTIONS = {
  ban: {
    permission: PermissionFlagsBits.BanMembers,
    check: "bannable",
    dm: "before",
    run: ({ guild, user, reason, options }) =>
      guild.members.ban(user.id, {
        deleteMessageSeconds: (options.getInteger("delete_days") ?? 0) * DAY_SECONDS,
        reason,
      }),
  },
  kick: {
    permission: PermissionFlagsBits.KickMembers,
    check: "kickable",
    dm: "before",
    needsMember: true,
    run: ({ member, reason }) => member.kick(reason),
  },
  softban: {
    permission: PermissionFlagsBits.BanMembers,
    check: "bannable",
    dm: "before",
    extra: () => ({ note: "Recent messages were wiped, they can rejoin." }),
    run: async ({ guild, user, reason, options }) => {
      await guild.members.ban(user.id, {
        deleteMessageSeconds: (options.getInteger("delete_days") ?? 1) * DAY_SECONDS,
        reason: `Softban: ${reason}`.slice(0, 512),
      });
      try {
        await guild.members.unban(user.id, "Softban - automatic unban");
      } catch (error) {
        error.userMessage = `<@${user.id}> was banned, but I couldn't unban them afterwards. Use \`/mod unban user_id:${user.id}\`.`;
        throw error;
      }
    },
  },
  mute: {
    permission: PermissionFlagsBits.ModerateMembers,
    check: "moderatable",
    dm: "after",
    needsMember: true,
    extra: (options) => ({ duration: options.getInteger("minutes", true) }),
    run: ({ member, reason, options }) => member.timeout(options.getInteger("minutes", true) * 60 * 1000, reason),
  },
  unmute: {
    permission: PermissionFlagsBits.ModerateMembers,
    check: "moderatable",
    needsMember: true,
    run: ({ member, reason }) => member.timeout(null, reason),
  },
};

// The bot acts with its own rank, so without this a moderator could use it
// on people Discord wouldn't let them touch. Returns null when it's fine.
export function whyNotAllowed({ executor, member, user, guild, botId, action }) {
  if (user.id === executor.id) return "You can't use this on yourself.";
  if (user.id === botId) return "I can't do that to myself.";
  if (user.id === guild.ownerId) return "I can't do that to the server's owner.";
  if (!member) return action.needsMember ? "That user isn't in this server." : null;
  if (executor.id !== guild.ownerId && executor.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
    return "You can't do that: their highest role is the same as yours or above it.";
  }
  if (!member[action.check]) {
    return "I can't do that to them. Check that I have the permission and that my role is above theirs.";
  }
  return null;
}

async function runAction(interaction, name) {
  const action = ACTIONS[name];
  if (!(await requireModerationAccess(interaction, action.permission))) return;

  const { guild, options } = interaction;
  const user = options.getUser("user", true);
  const reason = options.getString("reason") ?? NO_REASON;
  const member = await fetchOrNull(guild.members.fetch(user.id));

  const problem = whyNotAllowed({
    executor: interaction.member,
    member,
    user,
    guild,
    botId: interaction.client.user.id,
    action,
  });
  if (problem) {
    await interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply();
  const extra = action.extra?.(options) ?? {};
  const notify = () => notifyUserByDM(name, user, guild, reason, interaction.user, extra);

  const earlyDM = action.dm === "before" && member ? await notify() : null;
  try {
    await action.run({ guild, user, member, reason, options });
  } catch (error) {
    // Don't leave someone with a notice of something that didn't happen.
    if (!error.userMessage) await earlyDM?.delete().catch(() => {});
    console.error(`Error running /mod ${name}:`, error);
    await interaction.editReply(
      error.userMessage ??
        (error.code === RESTJSONErrorCodes.MissingPermissions
          ? "I don't have enough permissions to do that (check that my role is above the target user)."
          : "An error occurred running the command.")
    );
    return;
  }
  if (action.dm === "after") await notify();

  await interaction.editReply({ embeds: [buildChannelModEmbed(name, user, guild, reason, interaction.user, extra)] });
  await sendModLog(name, user, guild, reason, interaction.user, extra);
}

// Separate from the rest: a banned user can't be picked from the member
// list, so this one takes an ID.
async function runUnban(interaction) {
  if (!(await requireModerationAccess(interaction, PermissionFlagsBits.BanMembers))) return;

  const userId = interaction.options.getString("user_id", true).trim();
  const reason = interaction.options.getString("reason") ?? NO_REASON;
  if (!/^\d{17,20}$/.test(userId)) {
    await interaction.reply({ content: "`user_id` must be the user's numeric ID.", flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply();
  let user;
  try {
    user = await interaction.client.users.fetch(userId);
    await interaction.guild.members.unban(userId, reason);
  } catch (error) {
    console.error("Error running /mod unban:", error);
    await interaction.editReply("Couldn't unban that user. Check that the ID is correct and that they're banned.");
    return;
  }

  await notifyUserByDM("unban", user, interaction.guild, reason, interaction.user);
  await interaction.editReply({
    embeds: [buildChannelModEmbed("unban", user, interaction.guild, reason, interaction.user)],
  });
  await sendModLog("unban", user, interaction.guild, reason, interaction.user);
}

async function runPurge(interaction) {
  if (!(await requireModerationAccess(interaction, PermissionFlagsBits.ManageMessages))) return;

  const amount = interaction.options.getInteger("amount", true);
  const user = interaction.options.getUser("user");
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    // bulkDelete takes at most 100 messages, so the user filter searches
    // within the last 100 rather than the whole channel.
    const recent = await interaction.channel.messages.fetch({ limit: 100 });
    const toDelete = (user ? recent.filter((message) => message.author.id === user.id) : recent).first(amount);
    if (!toDelete.length) {
      await interaction.editReply("No matching messages found to delete.");
      return;
    }

    // `true` skips messages older than 14 days, which Discord refuses to
    // bulk-delete, instead of failing the whole batch.
    const deleted = await interaction.channel.bulkDelete(toDelete, true);
    await interaction.editReply(
      `🧹 Deleted ${deleted.size} message${deleted.size === 1 ? "" : "s"}${user ? ` from ${user.tag}` : ""}.`
    );
  } catch (error) {
    console.error("Error running /mod purge:", error);
    await interaction.editReply("An error occurred deleting messages. Check my Manage Messages permission here.");
  }
}

async function setupModLogs(interaction) {
  const logChannel = interaction.options.getChannel("log_channel", true);
  await setModLogConfig(interaction.guild.id, { logChannelId: logChannel.id });
  await interaction.reply({
    content: `✅ Moderation logs (ban/kick/softban/mute/unmute/unban/warn) will now be sent to <#${logChannel.id}>.`,
    flags: MessageFlags.Ephemeral,
  });
}

async function setupAccess(interaction) {
  const { options } = interaction;
  const update = {};
  for (const [key, option] of [
    ["moderationRoleIds", "moderation_roles"],
    ["saveCodeRoleIds", "save_code_roles"],
    ["codeRoleIds", "code_roles"],
  ]) {
    const roleIds = parseRoleMentions(options.getString(option));
    if (options.getBoolean(`clear_${option}`)) update[key] = [];
    else if (roleIds.length) update[key] = roleIds;
  }

  const config = await setAccessConfig(interaction.guild.id, update);
  const listOr = (ids, fallback) => (ids?.length ? ids.map((id) => `<@&${id}>`).join(", ") : fallback);
  await interaction.reply({
    content: [
      "✅ Access configuration updated.",
      `**/mod roles:** ${listOr(config.moderationRoleIds, "none (Discord permissions only)")}`,
      `**/code save and /code delete roles:** ${listOr(config.saveCodeRoleIds, "none (Mods/Admins only)")}`,
      `**/code get roles:** ${listOr(config.codeRoleIds, 'none configured (defaults to the "Scripter" role name)')}`,
    ].join("\n"),
    flags: MessageFlags.Ephemeral,
  });
}

export function registerModerationHandlers() {
  ensureSession();
  for (const name of Object.keys(ACTIONS)) onCommand(`mod ${name}`, (interaction) => runAction(interaction, name));
  onCommand("mod unban", runUnban);
  onCommand("mod purge", runPurge);
  onCommand("setup modlogs", setupModLogs);
  onCommand("setup access", setupAccess);
}
