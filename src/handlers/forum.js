// /forum: creates a post in a forum channel, with up to 3 optional images.
import { ChannelType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { onCommand } from "../lib/router.js";

export function registerForumHandler() {
  onCommand("forum", async (interaction) => {
    const channel = interaction.options.getChannel("channel", true);
    const title = interaction.options.getString("title", true);
    const content = interaction.options.getString("content", true);
    const images = [
      interaction.options.getAttachment("image1"),
      interaction.options.getAttachment("image2"),
      interaction.options.getAttachment("image3"),
    ].filter(Boolean);

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    if (channel.type !== ChannelType.GuildForum) {
      await interaction.editReply("The selected channel isn't a forum channel.");
      return;
    }

    try {
      const thread = await channel.threads.create({
        name: title,
        message: {
          content: content,
          files: images.map((attachment) => attachment.url),
          // The bot may be able to ping @everyone where this person can't.
          allowedMentions: {
            parse: interaction.memberPermissions.has(PermissionFlagsBits.MentionEveryone)
              ? ["users", "roles", "everyone"]
              : ["users"],
          },
        },
      });

      await interaction.editReply(`✅ Post created: ${thread.url}`);
    } catch (error) {
      console.error("Error creating forum post:", error);
      const message =
        error.code === 50013
          ? "I don't have enough permissions to post there (check that I can create threads and send messages in that forum)."
          : "An error occurred creating the post. If the forum requires mandatory tags, this command doesn't support those yet.";
      await interaction.editReply(message);
    }
  });
}
