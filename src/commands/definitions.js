// Slash command definitions, registered globally by scripts/deploy-commands.js.
//
// Related commands are grouped as subcommands (/mod ban, /setup tickets, ...)
// so the bot takes up 10 entries in Discord's command list. Each one is
// answered by the handler registered under the same words, e.g.
// onCommand("mod ban", ...) — see src/lib/router.js.
//
// /mod and /code get have no .setDefaultMemberPermissions() on purpose: access is
// decided in code, so each server can add its own roles with /setup access.
// The trade-off is that everyone sees them in the list, and people without
// access get a "you don't have permission" reply.
import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, InteractionContextType } from "discord.js";

export const allCommands = [
  new SlashCommandBuilder()
    .setName("ask")
    .setDescription("Asks the AI a question")
    .addStringOption((option) => option.setName("message").setDescription("What you want to ask").setRequired(true))
    .addAttachmentOption((option) =>
      option
        .setName("file")
        .setDescription("Optional image, PDF, audio, video, or text/code file for the AI to analyze")
    )
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),
  new SlashCommandBuilder()
    .setName("gif")
    .setDescription("Converts an attached video or image into a GIF")
    .addAttachmentOption((option) =>
      option.setName("file").setDescription("The video or image you want to convert").setRequired(true)
    )
    .addNumberOption((option) =>
      option
        .setName("duration")
        .setDescription("Seconds to convert from the start (default: 5, max: 15)")
        .setMinValue(1)
        .setMaxValue(15)
    )
    .addIntegerOption((option) =>
      option
        .setName("width")
        .setDescription("Width in pixels of the GIF (default: 320)")
        .setMinValue(64)
        .setMaxValue(720)
    )
    .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM),
  new SlashCommandBuilder()
    .setName("dox")
    .setDescription("Finds out everything about someone 👀")
    .addUserOption((option) => option.setName("user").setDescription("Who to look into").setRequired(true))
    .setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder()
    .setName("info")
    .setDescription("Looks up a member, this server, or an avatar")
    .addSubcommand((sub) =>
      sub
        .setName("user")
        .setDescription("Shows information about a server member")
        .addUserOption((option) => option.setName("user").setDescription("User to look up (default: yourself)"))
    )
    .addSubcommand((sub) => sub.setName("server").setDescription("Shows information about this server"))
    .addSubcommand((sub) =>
      sub
        .setName("avatar")
        .setDescription("Shows a user's avatar in full size")
        .addUserOption((option) => option.setName("user").setDescription("User to look up (default: yourself)"))
    )
    .setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder()
    .setName("mod")
    .setDescription("Moderation: bans, mutes, warnings and message cleanup")
    .addSubcommand((sub) =>
      sub
        .setName("ban")
        .setDescription("Bans a user from the server")
        .addUserOption((option) => option.setName("user").setDescription("User to ban").setRequired(true))
        .addStringOption((option) => option.setName("reason").setDescription("Reason for the ban").setMaxLength(500))
        .addIntegerOption((option) =>
          option.setName("delete_days").setDescription("Days of messages to delete (0-7)").setMinValue(0).setMaxValue(7)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("unban")
        .setDescription("Unbans a user using their ID")
        .addStringOption((option) =>
          option.setName("user_id").setDescription("Numeric ID of the user to unban").setRequired(true)
        )
        .addStringOption((option) => option.setName("reason").setDescription("Reason for the unban").setMaxLength(500))
    )
    .addSubcommand((sub) =>
      sub
        .setName("softban")
        .setDescription("Bans and immediately unbans to wipe recent messages")
        .addUserOption((option) => option.setName("user").setDescription("User to softban").setRequired(true))
        .addStringOption((option) =>
          option.setName("reason").setDescription("Reason for the softban").setMaxLength(500)
        )
        .addIntegerOption((option) =>
          option
            .setName("delete_days")
            .setDescription("Days of messages to delete (default 1)")
            .setMinValue(0)
            .setMaxValue(7)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("kick")
        .setDescription("Kicks a user from the server")
        .addUserOption((option) => option.setName("user").setDescription("User to kick").setRequired(true))
        .addStringOption((option) => option.setName("reason").setDescription("Reason for the kick").setMaxLength(500))
    )
    .addSubcommand((sub) =>
      sub
        .setName("mute")
        .setDescription("Times out a user for a set duration")
        .addUserOption((option) => option.setName("user").setDescription("User to mute").setRequired(true))
        .addIntegerOption((option) =>
          option
            .setName("minutes")
            .setDescription("Mute duration in minutes (max 40320 = 28 days)")
            .setMinValue(1)
            .setMaxValue(40320)
            .setRequired(true)
        )
        .addStringOption((option) => option.setName("reason").setDescription("Reason for the mute").setMaxLength(500))
    )
    .addSubcommand((sub) =>
      sub
        .setName("unmute")
        .setDescription("Removes a user's timeout")
        .addUserOption((option) => option.setName("user").setDescription("User to unmute").setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName("warn")
        .setDescription("Issues a warning to a user, logged to their warning history")
        .addUserOption((option) => option.setName("user").setDescription("User to warn").setRequired(true))
        .addStringOption((option) =>
          option.setName("reason").setDescription("Reason for the warning").setMaxLength(500)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("warnings")
        .setDescription("Lists a user's warning history")
        .addUserOption((option) => option.setName("user").setDescription("User to check").setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName("clearwarnings")
        .setDescription("Clears every warning on a user's record")
        .addUserOption((option) =>
          option.setName("user").setDescription("User whose warnings will be cleared").setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("purge")
        .setDescription("Bulk-deletes recent messages in this channel")
        .addIntegerOption((option) =>
          option
            .setName("amount")
            .setDescription("How many messages to delete (1-100)")
            .setMinValue(1)
            .setMaxValue(100)
            .setRequired(true)
        )
        .addUserOption((option) =>
          option.setName("user").setDescription("Only delete messages from this user (searches the last 100 messages)")
        )
    )
    .setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder()
    .setName("code")
    .setDescription("Saved code snippets, organized by project")
    .addSubcommand((sub) =>
      sub
        .setName("get")
        .setDescription("Retrieves a saved code file")
        .addStringOption((option) =>
          option.setName("project").setDescription("Name of the project folder").setRequired(true).setAutocomplete(true)
        )
        .addStringOption((option) =>
          option.setName("name").setDescription("Name of the saved file").setRequired(true).setAutocomplete(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("save")
        .setDescription("Saves a code file into a project folder")
        .addStringOption((option) =>
          option.setName("project").setDescription("Name of the project folder").setRequired(true).setAutocomplete(true)
        )
        .addStringOption((option) =>
          option.setName("name").setDescription("File name (without extension)").setRequired(true)
        )
        .addAttachmentOption((option) => option.setName("file").setDescription("File to save"))
        .addStringOption((option) => option.setName("content").setDescription("Plain text content"))
    )
    .addSubcommand((sub) =>
      sub
        .setName("delete")
        .setDescription("Deletes a saved file, or an entire project folder")
        .addStringOption((option) =>
          option.setName("project").setDescription("Name of the project folder").setRequired(true).setAutocomplete(true)
        )
        .addStringOption((option) =>
          option
            .setName("name")
            .setDescription("Name of the file to delete (omit to delete the WHOLE project)")
            .setAutocomplete(true)
        )
    )
    .setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Closes the current ticket (must be used inside a ticket channel)")
    .setContexts(InteractionContextType.Guild),
  new SlashCommandBuilder()
    .setName("forum")
    .setDescription("Creates a post in a forum channel")
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("Forum channel where the post will be created")
        .addChannelTypes(ChannelType.GuildForum)
        .setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("title").setDescription("Title of the post").setMaxLength(100).setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("content").setDescription("Post text (max 2000 characters)").setMaxLength(2000).setRequired(true)
    )
    .addAttachmentOption((option) => option.setName("image1").setDescription("Optional image for the post"))
    .addAttachmentOption((option) => option.setName("image2").setDescription("Another optional image"))
    .addAttachmentOption((option) => option.setName("image3").setDescription("Another optional image"))
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  new SlashCommandBuilder()
    .setName("reactionrole")
    .setDescription("Panels that hand out roles when members react")
    .addSubcommand((sub) =>
      sub
        .setName("create")
        .setDescription("Posts a new reaction-role panel embed")
        .addChannelOption((option) =>
          option
            .setName("channel")
            .setDescription("Channel where the panel will be posted")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
        .addStringOption((option) =>
          option.setName("title").setDescription("Embed title (default: '🎭 Reaction Roles')").setMaxLength(256)
        )
        .addStringOption((option) =>
          option
            .setName("description")
            .setDescription("Intro text shown above the role list (default text provided)")
            .setMaxLength(1000)
        )
        .addStringOption((option) =>
          option.setName("color").setDescription("Hex color for the embed, e.g. #5865F2 (default: Discord blurple)")
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Adds (or updates) a role/emoji pair on an existing reaction-role panel")
        .addStringOption((option) =>
          option
            .setName("message_id")
            .setDescription("ID of the panel message (right-click it > Copy Message ID)")
            .setRequired(true)
        )
        .addRoleOption((option) =>
          option.setName("role").setDescription("Role to grant when someone reacts with the emoji").setRequired(true)
        )
        .addStringOption((option) =>
          option
            .setName("emoji")
            .setDescription("Emoji to react with (a default emoji, or a custom one from a server I'm in)")
            .setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Removes a role/emoji pair from an existing reaction-role panel")
        .addStringOption((option) =>
          option.setName("message_id").setDescription("ID of the panel message").setRequired(true)
        )
        .addStringOption((option) =>
          option.setName("emoji").setDescription("Emoji whose mapping should be removed").setRequired(true)
        )
    )
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("modupdates")
    .setDescription("Announces new versions of the Nexus mods you watch")
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription("Sets the channel where new versions of watched Nexus mods are announced")
        .addChannelOption((option) =>
          option
            .setName("channel")
            .setDescription("Channel to post the announcements in")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addRoleOption((option) =>
          option.setName("role").setDescription("Optional role to ping with every announcement")
        )
        .addBooleanOption((option) =>
          option.setName("disable").setDescription("Turn the announcements off (the list of mods is kept)")
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Starts watching a Nexus mod for new versions")
        .addStringOption((option) =>
          option
            .setName("url")
            .setDescription("The mod's page, e.g. https://www.nexusmods.com/peak/mods/123")
            .setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Stops watching a Nexus mod")
        .addStringOption((option) =>
          option.setName("mod").setDescription("The mod's page address, or part of its name").setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub.setName("list").setDescription("Shows the watched Nexus mods and where their updates are announced")
    )
    .addSubcommand((sub) =>
      sub.setName("check").setDescription("Checks the watched Nexus mods for new versions right now")
    )
    .addSubcommand((sub) =>
      sub
        .setName("releases")
        .setDescription("Sets the channel where brand new Nexus mods you publish are announced with @everyone")
        .addChannelOption((option) =>
          option
            .setName("channel")
            .setDescription("Channel to post the announcements in")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addBooleanOption((option) => option.setName("disable").setDescription("Turn the new mod announcements off"))
    )
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("setup")
    .setDescription("Configures the bot's features on this server")
    .addSubcommand((sub) =>
      sub
        .setName("tickets")
        .setDescription("Sets up (or updates) the ticket panel")
        .addChannelOption((option) =>
          option
            .setName("panel_channel")
            .setDescription("Channel where the 'Open Ticket' button will be posted")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
        .addChannelOption((option) =>
          option
            .setName("category")
            .setDescription("Category where new ticket channels will be created")
            .addChannelTypes(ChannelType.GuildCategory)
        )
        .addChannelOption((option) =>
          option
            .setName("log_channel")
            .setDescription("Channel where ticket open/close logs and transcripts will be sent")
            .addChannelTypes(ChannelType.GuildText)
        )
        .addStringOption((option) =>
          option
            .setName("support_roles")
            .setDescription("Mention every role that can manage tickets, e.g. @Staff @Helper (leave empty for none)")
        )
        .addIntegerOption((option) =>
          option
            .setName("alert_hours")
            .setDescription("Hours a ticket can stay open before an inactivity alert is posted (default 3)")
            .setMinValue(1)
            .setMaxValue(720)
        )
        .addIntegerOption((option) =>
          option
            .setName("inactivity_hours")
            .setDescription("Hours with zero activity before a ticket auto-closes (default 24)")
            .setMinValue(1)
            .setMaxValue(720)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("verify")
        .setDescription("Sets up (or updates) the member verification panel")
        .addChannelOption((option) =>
          option
            .setName("panel_channel")
            .setDescription("Channel where the 'Verify' button will be posted")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
        .addRoleOption((option) =>
          option.setName("verified_role").setDescription("Role granted to a member when they verify").setRequired(true)
        )
        .addIntegerOption((option) =>
          option
            .setName("kick_hours")
            .setDescription("Hours before an unverified member is automatically kicked (default 24)")
            .setMinValue(1)
            .setMaxValue(720)
        )
        .addChannelOption((option) =>
          option
            .setName("log_channel")
            .setDescription("Channel where join/verify/kick logs will be sent")
            .addChannelTypes(ChannelType.GuildText)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("welcome")
        .setDescription("Welcomes each newly verified member in a channel")
        .addChannelOption((option) =>
          option
            .setName("channel")
            .setDescription("Channel where the welcome messages are posted")
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        )
        .addMentionableOption((option) =>
          option
            .setName("helper")
            .setDescription("Member or role the message tells people to tag ({helper}); shown as a tag, not pinged")
        )
        .addStringOption((option) =>
          option
            .setName("message")
            .setDescription(
              'Your own text. {user} = the new member, {helper} = the helper. "default" restores the built-in one'
            )
            .setMaxLength(1500)
        )
        .addBooleanOption((option) =>
          option.setName("disable").setDescription("Turn the welcome messages off (your settings are kept)")
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("modlogs")
        .setDescription(
          "Sets the channel where moderation action logs (ban/kick/softban/mute/unmute/unban/warn) are sent"
        )
        .addChannelOption((option) =>
          option
            .setName("log_channel")
            .setDescription("Channel where moderation logs will be posted")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("access")
        .setDescription("Configures per-server roles for moderation and code-storage commands")
        .addStringOption((option) =>
          option
            .setName("moderation_roles")
            .setDescription("Mention every role allowed to use ban/kick/softban/mute/unmute/unban, e.g. @Mod @Helper")
        )
        .addStringOption((option) =>
          option
            .setName("save_code_roles")
            .setDescription("Mention every role allowed to use /code save and /code delete, besides Mods/Admins")
        )
        .addStringOption((option) =>
          option
            .setName("code_roles")
            .setDescription("Mention every role allowed to use /code get (overrides the default 'Scripter' role name)")
        )
        .addBooleanOption((option) =>
          option
            .setName("clear_moderation_roles")
            .setDescription("Remove the configured moderation roles (revert to Discord permissions only)")
        )
        .addBooleanOption((option) =>
          option
            .setName("clear_save_code_roles")
            .setDescription("Remove the configured /code save roles (revert to Mods/Admins only)")
        )
        .addBooleanOption((option) =>
          option
            .setName("clear_code_roles")
            .setDescription("Remove the configured code roles (revert to the default 'Scripter' role name)")
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("antiraid")
        .setDescription("Configures automatic lockdown when a burst of members joins")
        .addChannelOption((option) =>
          option
            .setName("log_channel")
            .setDescription("Channel where raid alerts and lockdown logs will be sent")
            .addChannelTypes(ChannelType.GuildText)
            .setRequired(true)
        )
        .addIntegerOption((option) =>
          option
            .setName("join_threshold")
            .setDescription("How many joins within the time window trigger a lockdown (default 5)")
            .setMinValue(2)
            .setMaxValue(100)
        )
        .addIntegerOption((option) =>
          option
            .setName("time_window_seconds")
            .setDescription("Time window in seconds to count joins (default 10)")
            .setMinValue(2)
            .setMaxValue(300)
        )
        .addStringOption((option) =>
          option
            .setName("action")
            .setDescription("What to do to members who joined during the burst (default kick)")
            .addChoices({ name: "Kick", value: "kick" }, { name: "Ban", value: "ban" })
        )
        .addIntegerOption((option) =>
          option
            .setName("lockdown_minutes")
            .setDescription("How long to keep verification raised and invites revoked (default 10)")
            .setMinValue(1)
            .setMaxValue(1440)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("voice")
        .setDescription("Sets up (or disables) join-to-create personal voice channels")
        .addChannelOption((option) =>
          option
            .setName("trigger_channel")
            .setDescription("Voice channel that, when joined, creates a new personal voice channel")
            .addChannelTypes(ChannelType.GuildVoice)
        )
        .addChannelOption((option) =>
          option
            .setName("category")
            .setDescription("Category where new channels are created (default: same as the trigger channel)")
            .addChannelTypes(ChannelType.GuildCategory)
        )
        .addStringOption((option) =>
          option
            .setName("name_template")
            .setDescription("Name for new channels, must include {user} (default: '🔊 {user}')")
            .setMaxLength(100)
        )
        .addIntegerOption((option) =>
          option
            .setName("user_limit")
            .setDescription("Max users per created channel (default: 0 = unlimited)")
            .setMinValue(0)
            .setMaxValue(99)
        )
        .addChannelOption((option) =>
          option
            .setName("log_channel")
            .setDescription("Channel where channel creation/deletion is logged")
            .addChannelTypes(ChannelType.GuildText)
        )
        .addBooleanOption((option) =>
          option.setName("disable").setDescription("Disable join-to-create voice channels for this server")
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName("ask")
        .setDescription("Sets, shows, or resets the personality /ask uses on this server")
        .addStringOption((option) =>
          option
            .setName("personality")
            .setDescription("How the AI should talk and behave here, e.g. 'A cheerful pirate who loves puns'")
            .setMaxLength(1000)
        )
        .addBooleanOption((option) =>
          option.setName("reset").setDescription("Go back to the bot's default personality")
        )
    )
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
].map((command) => command.toJSON());
