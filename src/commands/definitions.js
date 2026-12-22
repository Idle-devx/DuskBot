// Slash command definitions.
//
// All commands, including save-code/code, are registered GLOBALLY
// (scripts/deploy-commands.js) and available on every server the bot is on.
//
// save-code/code used to be restricted to a single "home" server because
// the file storage backing them was one shared folder on disk, not
// isolated per guild — a mod on any server could've read or overwritten
// another server's files. That's fixed: src/handlers/codeStorage.js stores
// each guild's files under its own subfolder (data/codigos/<guildId>/...),
// so every server only ever touches its own data.
//
// Access to moderation commands (including warn/warnings/clearwarnings and
// purge), save-code/delete-code, and code is fully controlled in
// src/handlers/*.js (see hasModerationAccess/canSaveCode/canRetrieveCode),
// not via .setDefaultMemberPermissions() here. That's
// intentional: it lets each server configure its OWN extra role for each
// of those (via /access-setup) on top of the usual Discord permissions,
// instead of being stuck with whatever a fixed permission or a hardcoded
// role name ("Scripter") assumes. The trade-off is that these commands
// show up as usable to everyone in Discord's command list/autocomplete —
// unauthorized users just get an in-code "you don't have permission"
// reply instead of the command being hidden from them.
import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from "discord.js";

export const allCommands = [
  new SlashCommandBuilder()
    .setName("ask")
    .setDescription("Asks the AI a question")
    .addStringOption((option) =>
      option
        .setName("message")
        .setDescription("What you want to ask")
        .setRequired(true)
    )
    .addAttachmentOption((option) =>
      option
        .setName("file")
        .setDescription("Optional image, PDF, audio, video, or text/code file for the AI to analyze")
    ),
  new SlashCommandBuilder()
    .setName("ask-setup")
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("gif")
    .setDescription("Converts an attached video or image into a GIF")
    .addAttachmentOption((option) =>
      option
        .setName("file")
        .setDescription("The video or image you want to convert")
        .setRequired(true)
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
    ),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Bans a user from the server")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to ban").setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason for the ban")
    )
    .addIntegerOption((option) =>
      option
        .setName("delete_days")
        .setDescription("Days of messages to delete (0-7)")
        .setMinValue(0)
        .setMaxValue(7)
    ),
  new SlashCommandBuilder()
    .setName("kick")
    .setDescription("Kicks a user from the server")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to kick").setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason for the kick")
    ),
  new SlashCommandBuilder()
    .setName("softban")
    .setDescription("Bans and immediately unbans to wipe recent messages")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to softban").setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason for the softban")
    )
    .addIntegerOption((option) =>
      option
        .setName("delete_days")
        .setDescription("Days of messages to delete (default 1)")
        .setMinValue(0)
        .setMaxValue(7)
    ),
  new SlashCommandBuilder()
    .setName("mute")
    .setDescription("Times out a user for a set duration")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to mute").setRequired(true)
    )
    .addIntegerOption((option) =>
      option
        .setName("minutes")
        .setDescription("Mute duration in minutes (max 40320 = 28 days)")
        .setMinValue(1)
        .setMaxValue(40320)
        .setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason for the mute")
    ),
  new SlashCommandBuilder()
    .setName("unmute")
    .setDescription("Removes a user's timeout")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to unmute").setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Unbans a user using their ID")
    .addStringOption((option) =>
      option
        .setName("user_id")
        .setDescription("Numeric ID of the user to unban")
        .setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason for the unban")
    ),
  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Issues a warning to a user, logged to their warning history")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to warn").setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("reason").setDescription("Reason for the warning")
    ),
  new SlashCommandBuilder()
    .setName("warnings")
    .setDescription("Lists a user's warning history")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to check").setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName("clearwarnings")
    .setDescription("Clears every warning on a user's record")
    .addUserOption((option) =>
      option.setName("user").setDescription("User whose warnings will be cleared").setRequired(true)
    ),
  new SlashCommandBuilder()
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
    ),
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
      option
        .setName("title")
        .setDescription("Title of the post")
        .setMaxLength(100)
        .setRequired(true)
    )
    .addStringOption((option) =>
      option
        .setName("content")
        .setDescription("Post text (max 2000 characters)")
        .setMaxLength(2000)
        .setRequired(true)
    )
    .addAttachmentOption((option) =>
      option.setName("image1").setDescription("Optional image for the post")
    )
    .addAttachmentOption((option) =>
      option.setName("image2").setDescription("Another optional image")
    )
    .addAttachmentOption((option) =>
      option.setName("image3").setDescription("Another optional image")
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  new SlashCommandBuilder()
    .setName("ticket-setup")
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("close")
    .setDescription("Closes the current ticket (must be used inside a ticket channel)"),
  new SlashCommandBuilder()
    .setName("modlogs-setup")
    .setDescription("Sets the channel where moderation action logs (ban/kick/softban/mute/unmute/unban/warn) are sent")
    .addChannelOption((option) =>
      option
        .setName("log_channel")
        .setDescription("Channel where moderation logs will be posted")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("verify-setup")
    .setDescription("Sets up (or updates) the member verification panel")
    .addChannelOption((option) =>
      option
        .setName("panel_channel")
        .setDescription("Channel where the 'Verify' button will be posted")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)
    )
    .addRoleOption((option) =>
      option
        .setName("verified_role")
        .setDescription("Role granted to a member when they verify")
        .setRequired(true)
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("verify-welcome")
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
        .setDescription("Your own text. {user} = the new member, {helper} = the helper. \"default\" restores the built-in one")
        .setMaxLength(1500)
    )
    .addBooleanOption((option) =>
      option.setName("disable").setDescription("Turn the welcome messages off (your settings are kept)")
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("save-code")
    .setDescription("Saves a code file into a project folder")
    .addStringOption((option) =>
      option
        .setName("project")
        .setDescription("Name of the project folder")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((option) =>
      option
        .setName("name")
        .setDescription("File name (without extension)")
        .setRequired(true)
    )
    .addAttachmentOption((option) =>
      option.setName("file").setDescription("File to save")
    )
    .addStringOption((option) =>
      option.setName("content").setDescription("Plain text content")
    ),
  new SlashCommandBuilder()
    .setName("delete-code")
    .setDescription("Deletes a saved file, or an entire project folder")
    .addStringOption((option) =>
      option
        .setName("project")
        .setDescription("Name of the project folder")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((option) =>
      option
        .setName("name")
        .setDescription("Name of the file to delete (omit to delete the WHOLE project)")
        .setAutocomplete(true)
    ),
  new SlashCommandBuilder()
    .setName("code")
    .setDescription("Retrieves a saved code file")
    .addStringOption((option) =>
      option
        .setName("project")
        .setDescription("Name of the project folder")
        .setRequired(true)
        .setAutocomplete(true)
    )
    .addStringOption((option) =>
      option
        .setName("name")
        .setDescription("Name of the saved file")
        .setRequired(true)
        .setAutocomplete(true)
    ),
  new SlashCommandBuilder()
    .setName("access-setup")
    .setDescription("Configures per-server roles for moderation and code-storage commands")
    .addStringOption((option) =>
      option
        .setName("moderation_roles")
        .setDescription("Mention every role allowed to use ban/kick/softban/mute/unmute/unban, e.g. @Mod @Helper")
    )
    .addStringOption((option) =>
      option
        .setName("save_code_roles")
        .setDescription("Mention every role allowed to use /save-code and /delete-code, besides Mods/Admins")
    )
    .addStringOption((option) =>
      option
        .setName("code_roles")
        .setDescription("Mention every role allowed to use /code (overrides the default 'Scripter' role name)")
    )
    .addBooleanOption((option) =>
      option
        .setName("clear_moderation_roles")
        .setDescription("Remove the configured moderation roles (revert to Discord permissions only)")
    )
    .addBooleanOption((option) =>
      option
        .setName("clear_save_code_roles")
        .setDescription("Remove the configured save-code roles (revert to Mods/Admins only)")
    )
    .addBooleanOption((option) =>
      option
        .setName("clear_code_roles")
        .setDescription("Remove the configured code roles (revert to the default 'Scripter' role name)")
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("antiraid-setup")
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("voicecreate-setup")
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("reactionrole-setup")
    .setDescription("Posts a new reaction-role panel embed")
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("Channel where the panel will be posted")
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true)
    )
    .addStringOption((option) =>
      option
        .setName("title")
        .setDescription("Embed title (default: '🎭 Reaction Roles')")
        .setMaxLength(256)
    )
    .addStringOption((option) =>
      option
        .setName("description")
        .setDescription("Intro text shown above the role list (default text provided)")
        .setMaxLength(1000)
    )
    .addStringOption((option) =>
      option
        .setName("color")
        .setDescription("Hex color for the embed, e.g. #5865F2 (default: Discord blurple)")
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("reactionrole-add")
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("reactionrole-remove")
    .setDescription("Removes a role/emoji pair from an existing reaction-role panel")
    .addStringOption((option) =>
      option.setName("message_id").setDescription("ID of the panel message").setRequired(true)
    )
    .addStringOption((option) =>
      option.setName("emoji").setDescription("Emoji whose mapping should be removed").setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("userinfo")
    .setDescription("Shows information about a server member")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to look up (default: yourself)")
    ),
  new SlashCommandBuilder()
    .setName("serverinfo")
    .setDescription("Shows information about this server"),
  new SlashCommandBuilder()
    .setName("avatar")
    .setDescription("Shows a user's avatar in full size")
    .addUserOption((option) =>
      option.setName("user").setDescription("User to look up (default: yourself)")
    ),
  new SlashCommandBuilder()
    .setName("modupdates-setup")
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
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("modupdates-add")
    .setDescription("Starts watching a Nexus mod for new versions")
    .addStringOption((option) =>
      option
        .setName("url")
        .setDescription("The mod's page, e.g. https://www.nexusmods.com/peak/mods/123")
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("modupdates-remove")
    .setDescription("Stops watching a Nexus mod")
    .addStringOption((option) =>
      option
        .setName("mod")
        .setDescription("The mod's page address, or part of its name")
        .setRequired(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("modupdates-list")
    .setDescription("Shows the watched Nexus mods and where their updates are announced")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("modupdates-check")
    .setDescription("Checks the watched Nexus mods for new versions right now")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("modreleases-setup")
    .setDescription("Sets the channel where brand new Nexus mods you publish are announced with @everyone")
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("Channel to post the announcements in")
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    )
    .addBooleanOption((option) =>
      option.setName("disable").setDescription("Turn the new mod announcements off")
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
].map((command) => command.toJSON());
