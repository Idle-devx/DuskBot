# Discord Bot with AI (Gemini)

Discord bot that responds to the `/ask` command using Google's Gemini API (free tier), plus moderation (including warnings and bulk-delete), GIF conversion, forum posting, tickets, member verification, anti-raid protection, reaction roles, join-to-create voice channels, member/server lookup commands, Nexus Mods update announcements, and a small code snippet storage system.

## Project structure

```
discord-bot/
├── src/
│   ├── index.js              # Entry point: creates the client, wires up every handler
│   ├── commands/
│   │   └── definitions.js    # All slash command definitions (registered by scripts/deploy-*.js)
│   ├── handlers/             # One file per feature — each exports a register*Handler(s)(client) function
│   │   ├── ask.js            # /ask (Gemini, with file analysis), /ask-setup (per-server personality)
│   │   ├── gif.js            # /gif (video/image -> GIF conversion)
│   │   ├── gifReplies.js     # Automatic GIF replies (GIPHY)
│   │   ├── forum.js          # /forum
│   │   ├── moderation.js     # /ban /kick /softban /mute /unmute /unban /purge, /modlogs-setup, /access-setup
│   │   ├── warnings.js       # /warn /warnings /clearwarnings
│   │   ├── info.js           # /userinfo /serverinfo /avatar
│   │   ├── codeStorage.js    # /save-code /delete-code /code
│   │   ├── tickets.js        # /ticket-setup, /close, ticket panel + auto-close
│   │   ├── verify.js         # /verify-setup, /verify-welcome, auto-kick unverified members
│   │   ├── antiraid.js       # /antiraid-setup, mass-join lockdown
│   │   ├── reactionRoles.js  # /reactionrole-setup, /reactionrole-add, /reactionrole-remove
│   │   ├── voiceCreate.js    # /voicecreate-setup, join-to-create voice channels
│   │   └── modUpdates.js     # /modupdates-*, announces new versions of watched Nexus mods
│   └── lib/                  # Shared code used by more than one handler
│       ├── constants.js      # DATA_DIR, MAX_INPUT_SIZE
│       ├── jsonStore.js      # Locked read-modify-write helper for the JSON config/state files
│       ├── accessConfig.js   # Per-guild access-config.json + hasModerationAccess() (shared by moderation.js, warnings.js, and codeStorage.js)
│       ├── modLog.js         # Shared /modlogs-setup channel sender (used by moderation.js and warnings.js)
│       └── embeds.js         # DM/channel/log embed builders for moderation actions
├── scripts/                  # One-off scripts you run from the command line, not loaded by the bot itself
│   ├── deploy-commands.js
│   ├── deploy-commands-dev.js
│   ├── deploy-foro-local-test.js
│   ├── check-commands.js
│   ├── test-mod-updates.js
│   └── clear-guild-commands.js
├── data/                     # Generated at runtime: per-guild config/state JSON files + saved code snippets.
│                              # Gitignored — see .gitignore. Nothing in here is source code.
├── .env.example
├── package.json
└── README.md
```

Every feature module under `src/handlers/` follows the same shape: it owns its own slice of `data/` (through `src/lib/jsonStore.js`) and exports one `register*Handler(s)(client)` function that `src/index.js` calls once at startup. Adding a new feature means adding one file to `src/handlers/`, one call in `src/index.js`, and (if it needs a slash command) one entry in `src/commands/definitions.js`.

## Requirements

- [Node.js](https://nodejs.org) version 18 or higher.
- An application/bot created in the [Discord Developer Portal](https://discord.com/developers/applications).
- A free Gemini API key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
- A free API key from [developers.giphy.com](https://developers.giphy.com) (for random GIF replies).

## Installation

1. Install the dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in the values:

   ```bash
   cp .env.example .env
   ```

   - `DISCORD_TOKEN`: your bot's token (Discord portal > your app > Bot > Reset Token).
   - `DISCORD_CLIENT_ID`: Application ID (Discord portal > your app > General Information).
   - `DISCORD_GUILD_ID`: your server's ID (right-click your server icon > Copy Server ID, requires Developer Mode enabled in Discord). Only used by `deploy:dev` and `clear-guild-commands`, not by the bot itself.
   - `GEMINI_API_KEY`: your free Gemini API key.
   - `GIPHY_API_KEY`: your free GIPHY API key.
   - `NEXUS_API_KEY`: optional. Your personal Nexus Mods API key (bottom of <https://www.nexusmods.com/users/myaccount?tab=api+access>). Only needed for the mod update announcements.

3. Register the slash commands globally, so they work on any server the bot joins (only needed once, or whenever you change a command — can take up to 1 hour to propagate the first time):

   ```bash
   npm run deploy
   ```

   For instant testing on a single server instead of waiting for the global rollout, use your test server's ID (`DISCORD_GUILD_ID` in `.env`) with:

   ```bash
   npm run deploy:dev
   ```

   This updates commands almost immediately, but only on that one server. Useful while developing — switch back to `npm run deploy` when you're ready to publish a change everywhere.

4. Start the bot:

   ```bash
   npm start
   ```

## Usage

In any channel where the bot is present, type:

```
/ask message: What is the capital of France?
```

The bot will respond using an AI model. Each user keeps their own recent conversation history per channel (in memory, lost if the bot restarts) to keep responses contextual — one person's questions never leak into another person's answers, even in the same channel.

You can also attach a file for the AI to analyze, using the optional `file` option:

```
/ask message: What does this error mean? file: [attach a screenshot]
```

Supported files: images (PNG, JPEG, WebP, HEIC — not GIF), PDF, audio, and video up to 10 MB, plus text and source-code files up to 1 MB. The file is only sent with that one question; follow-up questions rely on what the AI already said about it, so re-attach it if you need it looked at again.

#### Personality

By default the AI answers as DuskBot with a tsundere personality (set in `DEFAULT_PERSONALITY` in `src/handlers/ask.js`). Each server can replace it with its own:

```
/ask-setup personality: A cheerful pirate who loves puns
```

Admin-only. Run `/ask-setup` with no options to see the current personality, or `/ask-setup reset:true` to go back to the default. Whatever the personality, the bot still knows who made it, which model it's running on, and since when it's been operating, and says so when asked. Saved per-server in `data/ask-config.json`.

### Convert video or image to GIF

```
/gif file: [attach your video or image] duration: 5 width: 320
```

- `file` (required): the video or image you want to convert.
- `duration` (optional, default 5): seconds to take from the start of the video (max 15).
- `width` (optional, default 320): width in pixels of the resulting GIF; height adjusts automatically.

The bot downloads the file, converts it with ffmpeg, and replies with the GIF. Files over 25 MB are not accepted.

### Moderation

- `/ban user:[user] reason:[optional] delete_days:[0-7, optional]` — permanently bans.
- `/kick user:[user] reason:[optional]` — kicks from the server (they can rejoin with an invite).
- `/softban user:[user] reason:[optional] delete_days:[optional, default 1]` — bans and immediately unbans. **This already wipes the user's recent messages** (based on the days set in `delete_days`) since it technically bans them for an instant before unbanning; the user can rejoin with a new invite.
- `/mute user:[user] minutes:[1-40320] reason:[optional]` — mutes (Discord's native timeout) for the given time.
- `/unmute user:[user]` — removes the mute before it expires.
- `/unban user_id:[user ID] reason:[optional]` — unbans using the user's ID (since a banned user can't be selected from the member list).
- `/warn user:[user] reason:[optional]` — issues a warning; doesn't take any other action on its own, just builds a record you can point to before escalating. See [Warnings](#warnings) below.
- `/purge amount:[1-100] user:[optional]` — bulk-deletes recent messages in the current channel. See [Bulk-deleting messages](#bulk-deleting-messages) below.

Ban, kick, softban, unban, and warn try to send the affected user a direct message (styled as a Discord embed card) explaining what happened, the reason, and who took the action — **sent only after the action itself has succeeded**, so you never get a "you were banned" DM for a ban that actually failed (e.g. because the bot's role sits below yours). If the user has DMs closed or doesn't share a server with the bot, this silently fails and the moderation action still goes through normally. You can change the titles, colors, or wording in `src/lib/embeds.js`.

None of these commands use Discord's native "hide from members without permission" setting — they're visible to everyone in the command list, but blocked in code (`src/lib/accessConfig.js`'s `hasModerationAccess`) unless you have the matching native Discord permission (Ban Members, Kick Members, or Moderate Members, depending on the command), Administrator, or a role configured via [`/access-setup`](#per-server-access-roles). For the Bot to actually be able to ban/kick/mute someone, its own role must additionally be **above** that person's role in the server's role list.

Each action also posts an embed card visible to everyone in the channel, mentioning the affected user and whoever ran the command.

### Moderation logs channel

```
/modlogs-setup log_channel:[channel]
```

Admin-only command that sets a dedicated channel where every ban, kick, softban, mute, unmute, unban, and warn gets logged as its own styled embed (title like "User Banned", with User, User ID, Staff, and Reason fields — plus Duration for mutes or Warning # for warns). This is separate from the in-channel confirmation message and from the DM sent to the affected user; it's meant as a permanent audit log for staff. Saved per-server in `data/modlogs-config.json`. Run the command again anytime to change the channel. This logic is shared between `src/handlers/moderation.js` and `src/handlers/warnings.js` through `src/lib/modLog.js`.

### Warnings

- `/warn user:[user] reason:[optional]` — records a warning against the user, DMs them, posts a channel embed, and logs it to the mod-log channel if one is configured. Uses the same access rule as the rest of moderation (see above).
- `/warnings user:[user]` — lists everyone's warning history for that user (ephemeral, staff-only): each entry shows the reason, who issued it, and when.
- `/clearwarnings user:[user]` — wipes a user's entire warning record (ephemeral, staff-only). There's no way to remove a single warning from the middle of the list — clear and re-warn if you need to correct one.

Warnings are purely informational: issuing one doesn't mute, kick, or otherwise restrict the user. Stored per-server, per-user in `data/warnings.json`. All of this logic lives in `src/handlers/warnings.js`.

### Bulk-deleting messages

```
/purge amount:[1-100] user:[optional]
```

Deletes the given number of recent messages in the channel the command is run in. Pass `user` to only delete messages from that person — this only searches within the channel's most recent 100 messages (a Discord API limit on bulk delete), so with `user` set you may get fewer than `amount` deleted if they haven't posted that many times recently. Messages older than 14 days are silently skipped instead of failing the whole command (another Discord API limit). Requires Manage Messages, Administrator, or a configured `moderation_roles` (see [Per-server access roles](#per-server-access-roles)). All of this logic lives in `src/handlers/moderation.js`.

### Member & server info

- `/userinfo user:[optional, default yourself]` — shows a member's tag, ID, avatar, account creation date, server join date, and roles.
- `/serverinfo` — shows the server's owner, member/role/channel counts, boost level, and creation date.
- `/avatar user:[optional, default yourself]` — posts a user's avatar at full size.

No permissions required — anyone can look up anyone else's public info, same as opening their profile in Discord. All of this logic lives in `src/handlers/info.js`.

### Forum posts

```
/forum channel: [pick a forum channel] title: My post content: Post text here image1: [optional]
```

- `channel` (required): must be a forum-type channel (the picker only shows forum channels).
- `title` (required, max 100 characters).
- `content` (required, max 2000 characters).
- `image1`, `image2`, `image3` (optional): up to 3 images attached to the post.

Note: this command doesn't support forums that require mandatory tags yet.

### Ticket system

```
/ticket-setup panel_channel:[channel] category:[optional] log_channel:[optional] support_roles:[optional, mention roles e.g. @Staff @Helper] alert_hours:[optional, default 3] inactivity_hours:[optional, default 24]
```

Admin-only command that posts a persistent embed with an "Open Ticket" button in `panel_channel`. Run it again anytime to move the panel or change any setting — it's saved per-server in `data/tickets-config.json`. `support_roles` accepts multiple roles — just @mention all of them in that one option (e.g. `@Staff @Helper`).

How it works for users:
1. They click **"Open Ticket"** on the panel.
2. They pick a category from a dropdown (edit the `TICKET_CATEGORIES` array at the top of `src/handlers/tickets.js` to customize these).
3. A private text channel is created (visible only to them, any configured support roles, and Admins/Manage Channels), with a welcome message and a **"Close Ticket"** button.
4. Anyone with permission clicks **"Close Ticket"**, or runs **`/close`** inside the ticket channel (does the same thing, no need to scroll to find the button) — the bot generates a plain-text transcript of the whole conversation, sends it to the log channel (if configured), and deletes the ticket channel a few seconds later.

Only the ticket opener, any of the configured support roles, and members with Administrator/Manage Channels can close a ticket (via button or `/close`).

**Inactivity alert and auto-close:** a background check runs every 5 minutes. If a ticket has been open longer than `alert_hours` (default 3) without being closed, the bot posts a one-time reminder in the channel (pinging the support role, if set). If a ticket goes `inactivity_hours` (default 24) with **zero messages** from anyone, it closes automatically the same way the button does (transcript + log + delete) — the inactivity timer resets on every new message in the channel. Open-ticket tracking is stored in `data/tickets-state.json`, and it's only cleared once the channel has actually been deleted — so a bot restart mid-close never leaves an orphaned, untracked ticket channel behind.

All of this logic lives in `src/handlers/tickets.js`.

### Welcome message for verified members

`/verify-welcome` makes the bot greet every member who presses the Verify button (set up with `/verify-setup` first). Admin only.

| Option | What it does |
| --- | --- |
| `channel` | Where the welcome is posted. Required the first time. |
| `helper` | A member or role the message tells people to tag. Fills `{helper}`. |
| `message` | Your own text. `{user}` is the new member, `{helper}` the helper. `default` goes back to the built-in text. |
| `disable` | Turns the welcome off; the channel is forgotten, the message and helper are kept. |

Built-in text: *"Welcome {user}, feel free to tag {helper} if you have any issue or error, or if you want a cheat menu for any offline game or slop game."*

Only the new member is pinged. The helper shows up as a clickable tag but gets no notification, so they are not pinged once per new member. The welcome is sent once, when the role is granted; a member who already has the role and presses the button again gets nothing. Stored per server in `data/verify-config.json`; `npm run test:verify-welcome` checks the message building offline.

### Anti-raid lockdown

```
/antiraid-setup log_channel:[channel] join_threshold:[optional, default 5] time_window_seconds:[optional, default 10] action:[Kick/Ban, optional, default Kick] lockdown_minutes:[optional, default 10]
```

Admin-only command. If **`join_threshold`+ members join within `time_window_seconds`**, the bot treats it as a raid and automatically:

1. Raises the server's verification level to **High** (blocks unverified/very new accounts from participating).
2. Revokes **every active invite link** so no one new can get in through them.
3. **Kicks or bans** (your choice) everyone who joined during that burst.
4. Logs a full report to your configured channel.
5. After `lockdown_minutes`, automatically reverts the verification level back to what it was before (revoked invites stay revoked — create new ones manually if needed).

This is a heuristic, not a guarantee: a slow, spread-out raid that stays under your threshold won't trigger it, and a genuine viral growth spurt could false-positive into a lockdown. Tune `join_threshold` and `time_window_seconds` to what's normal for your server. Bots added via OAuth don't count toward the join burst (only regular accounts do). All of this logic lives in `src/handlers/antiraid.js`.

### Per-server access roles

```
/access-setup moderation_roles:[optional, mention roles] save_code_roles:[optional, mention roles] code_roles:[optional, mention roles] clear_moderation_roles:[optional] clear_save_code_roles:[optional] clear_code_roles:[optional]
```

Admin-only command. Moderation commands (including `/warn`/`/warnings`/`/clearwarnings`/`/purge`), `/save-code`/`/delete-code`, and `/code` are registered without Discord's native permission restrictions — access is fully controlled in `src/handlers/moderation.js`, `src/handlers/warnings.js`, and `src/handlers/codeStorage.js` instead (via the shared `hasModerationAccess()` in `src/lib/accessConfig.js`), so each server can layer its own extra role(s) on top of the usual Discord permissions:

- `moderation_roles`: can use ban/kick/softban/mute/unmute/unban/warn/warnings/clearwarnings/purge, in addition to whoever already has the matching native Discord permission (Ban Members, Kick Members, Moderate Members, or Manage Messages for `/purge`) or Administrator.
- `save_code_roles`: can use `/save-code` and `/delete-code`, in addition to Mods/Admins.
- `code_roles`: required to use `/code` — if you don't set this, it falls back to anyone with a role literally named **"Scripter"** (change `SCRIPTER_ROLE_NAME` at the top of `src/handlers/codeStorage.js` if you want a different default name).

Each of these accepts **multiple roles** — just @mention all of them in the same option (e.g. `@Mod @Trusted`). Use the matching `clear_*` boolean to remove a configured set of roles and fall back to the defaults above. Saved per-server in `data/access-config.json`.

**Every configuration in this bot — the /ask personality, tickets, verification, moderation logs, warnings, anti-raid, access roles, and code storage — is stored per-server (keyed by the server's ID), under `data/`.** Running the bot on multiple servers never mixes their settings or data together.

### Reaction roles

```
/reactionrole-setup channel:[channel] title:[optional] description:[optional] color:[optional hex, e.g. #5865F2]
```

Admin-only command that posts a panel embed in `channel`, with the server's icon as a thumbnail and `description` (default text provided) explaining that reacting grants a role. It starts with no roles mapped — add them with:

```
/reactionrole-add message_id:[panel message ID] role:[role to grant] emoji:[emoji to react with]
```

`message_id` is the panel message's ID (right-click it in Discord with Developer Mode on > Copy Message ID). The bot reacts to the panel with that emoji and edits the embed to list `emoji — @Role`; from then on, reacting with that emoji grants the role, and removing the reaction removes it again. Run `/reactionrole-add` again with the same `message_id` and a new `role`/`emoji` to add another mapping to the same panel — one panel can have several. The role must sit below the bot's own highest role (same requirement as moderation), can't be `@everyone`, and can't be a bot/integration-managed role.

```
/reactionrole-remove message_id:[panel message ID] emoji:[emoji to unmap]
```

Removes that emoji's mapping, updates the embed, and removes the bot's own reaction for that emoji. If a panel message is deleted manually, its configuration is cleaned up automatically the next time the bot notices. All of this logic lives in `src/handlers/reactionRoles.js`, saved per-server in `data/reactionroles-config.json`.

### Join-to-create voice channels

```
/voicecreate-setup trigger_channel:[voice channel] category:[optional] name_template:[optional, default '🔊 {user}'] user_limit:[optional, default 0 = unlimited] log_channel:[optional]
```

Admin-only command. Whenever someone joins `trigger_channel`, the bot creates a brand-new voice channel (named from `name_template`, which must contain `{user}`) under `category` (defaults to the trigger channel's own category) and moves them straight into it. The channel is deleted automatically the moment everyone leaves it — nothing to clean up manually, and a background sweep on startup catches any channel that was left empty while the bot was offline. Run `/voicecreate-setup disable:true` to turn the feature off — joining the old trigger channel no longer creates anything new, though any personal channels still open at that point still get deleted automatically once they empty out. Saved per-server in `data/voicecreate-config.json`; which channels the bot created is tracked in `data/voicecreate-state.json`. All of this logic lives in `src/handlers/voiceCreate.js`.

### Nexus mod update announcements

```
/modupdates-setup channel:[text channel] role:[optional role to ping]
/modupdates-add url:[the mod's Nexus page]
/modupdates-remove mod:[page address, or part of the name]
/modupdates-list
/modupdates-check
/modreleases-setup channel:[text channel]
```

Admin-only commands. Pick a channel with `/modupdates-setup`, then add each mod to watch with `/modupdates-add` (paste the address of its Nexus page). Every 10 minutes the bot asks Nexus for each watched mod's current version, and when one changes it posts a card in the channel with the mod's name, the old and new version, that version's changelog as written on the Nexus page (or the mod's summary when there is none), and a link to the files. A mod's version at the moment you add it is only recorded, not announced. `/modupdates-check` runs the check immediately instead of waiting, and `/modupdates-list` shows what is being watched along with the reason for any mod that could not be checked. Run `/modupdates-setup disable:true` to stop the announcements without losing the list.

A mod's current version is the version of its newest main file, so a new upload is announced even if the "Version" box on the mod page was not changed; the page version is only used for a mod with no main file.

`/modreleases-setup` picks a second channel for brand new mods: when the owner of the API key publishes a mod that was not on Nexus before, the bot posts a card there with `@everyone` (name, game, version, summary, picture and link) and adds the mod to the watched list so its updates are announced too. The mods already out when you set it up are only recorded, never announced. The bot needs the *Mention @everyone* permission in that channel; the command warns if it is missing. `/modreleases-setup disable:true` turns it off.

This needs `NEXUS_API_KEY` in `.env`; without it the commands say so and the background check stays off. A personal key allows 20,000 requests a day, and each check makes two per watched mod plus one for the list of new mods, so a server can watch up to 25 mods. Saved per-server in `data/modupdates-config.json`. All of this logic lives in `src/handlers/modUpdates.js`; `npm run test:mod-updates` runs its checker offline against a stand-in for Nexus.

### Code snippet storage

- `/save-code project:[name] name:[filename] file:[optional attachment] content:[optional plain text]` — saves a file or plain text snippet into a project folder. Requires Moderate Members or Administrator permission (or a configured `save_code_roles`). You need either `file` or `content` (or both). Attached files are capped at 25 MB, same as `/gif`.
- `/code project:[name] name:[filename]` — retrieves a previously saved snippet. Open to everyone at the Discord level, but internally requires either the **"Scripter"** role or Admin/Mod permissions (change the role name by editing `SCRIPTER_ROLE_NAME` at the top of `src/handlers/codeStorage.js`).

Both commands have autocomplete for `project` (and `name` on `/code`) based on what's already saved. Files are stored under `data/codigos/` — already covered by `.gitignore`.

### Random GIF replies

If someone replies directly to a message from the Bot, it automatically responds with a random GIF from one of these categories (chosen at random): tsundere, cats, dogs, or seals. It uses GIPHY's free API (100 requests/hour on a beta key, plenty for personal use). No command needed, it's automatic. You can change the categories by editing the `GIF_CATEGORIES` array at the top of `src/handlers/gifReplies.js`.

## Notes

- The model used is `gemini-3.8-flash`, falling back to `gemini-3.7-flash` when Google reports the first one as overloaded or out of quota (both are on Gemini's free tier); change the `MODELS` list in `src/handlers/ask.js` to use others. Google periodically retires models, so if you get a "model not found" error in the future, check the current list at [ai.google.dev/gemini-api/docs/models](https://ai.google.dev/gemini-api/docs/models). Free-tier rate limits are shown in [AI Studio](https://aistudio.google.com/rate-limit). Note that on the free tier, Google uses the prompts and responses to improve its products.
- Discord limits messages to 2000 characters; the bot automatically splits long responses into multiple messages.
- GIF conversion uses `ffmpeg-static`, which bundles the ffmpeg executable itself — you don't need to install anything separately on the system. Note that `fluent-ffmpeg` itself is no longer maintained upstream; it still works fine today, but it's worth keeping an eye on for a future replacement.
- To invite the bot to another server, generate a new link in the Discord portal (OAuth2 > URL Generator) with the `bot` and `applications.commands` scopes.
- `node scripts/check-commands.js` does a quick static check that every command in `src/commands/definitions.js` has a matching handler under `src/handlers/` — useful after adding or renaming a command.
