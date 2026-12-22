// Utility info commands: /info user, /info server, /info avatar. No permission
// checks — these only ever show public info, same as right-clicking a user
// or the server name in the Discord client itself.
import { EmbedBuilder } from "discord.js";
import { onCommand } from "../lib/router.js";

// An embed field holds 1024 characters, about 40 role mentions.
export function listRoles(roleIds) {
  const mentions = roleIds.map((id) => `<@&${id}>`);
  const shown = mentions.slice(0, 35).join(", ");
  return mentions.length > 35 ? `${shown} and ${mentions.length - 35} more` : shown || "None";
}

export function registerInfoHandlers() {
  onCommand("info user", async (interaction) => {
    const targetUser = interaction.options.getUser("user") ?? interaction.user;
    // Falls back gracefully (no roles/join date fields) if the user left
    // the server between being mentioned and this fetch.
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    const embed = new EmbedBuilder()
      .setColor(member && member.displayHexColor !== "#000000" ? member.displayHexColor : 0x5865f2)
      .setTitle(targetUser.tag)
      .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: "User ID", value: targetUser.id, inline: true },
        { name: "Account created", value: `<t:${Math.floor(targetUser.createdTimestamp / 1000)}:R>`, inline: true }
      );

    if (member) {
      const roles = member.roles.cache.filter((role) => role.id !== interaction.guild.id);
      embed.addFields(
        { name: "Joined server", value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true },
        {
          name: `Roles (${roles.size})`,
          value: listRoles(roles.map((role) => role.id)),
        }
      );
    }

    await interaction.reply({ embeds: [embed] });
  });

  onCommand("info server", async (interaction) => {
    const guild = interaction.guild;
    const owner = await guild.fetchOwner().catch(() => null);

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(guild.name)
      .setThumbnail(guild.iconURL({ size: 256 }))
      .addFields(
        { name: "Owner", value: owner ? `<@${owner.id}>` : "Unknown", inline: true },
        { name: "Members", value: `${guild.memberCount}`, inline: true },
        { name: "Roles", value: `${guild.roles.cache.size}`, inline: true },
        { name: "Channels", value: `${guild.channels.cache.size}`, inline: true },
        {
          name: "Boost level",
          value: `Level ${guild.premiumTier} (${guild.premiumSubscriptionCount ?? 0} boosts)`,
          inline: true,
        },
        { name: "Created", value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:R>`, inline: true }
      )
      .setFooter({ text: `Server ID: ${guild.id}` });

    await interaction.reply({ embeds: [embed] });
  });

  onCommand("info avatar", async (interaction) => {
    const targetUser = interaction.options.getUser("user") ?? interaction.user;
    const avatarUrl = targetUser.displayAvatarURL({ size: 1024 });

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`${targetUser.tag}'s avatar`)
      .setURL(avatarUrl)
      .setImage(avatarUrl);

    await interaction.reply({ embeds: [embed] });
  });
}
