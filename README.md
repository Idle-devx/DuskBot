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
│   │   ├── index.js          # Registers every feature below
│   │   ├── ask.js            # /ask (Gemini, with file analysis), /setup ask (per-server personality)
│   │   ├── gif.js            # /gif (video/image -> GIF conversion)
│   │   ├── gifReplies.js     # Automatic GIF replies (GIPHY)
│   │   ├── forum.js          # /forum
│   │   ├── moderation.js     # /mod ban /mod kick /mod softban /mod mute /mod unmute /mod unban /mod purge, /setup modlogs, /setup access
│   │   ├── warnings.js       # /mod warn /mod warnings /mod clearwarnings
│   │   ├── info.js           # /info user /info server /info avatar
│   │   ├── dox.js            # /dox, a prank with made-up data
│   │   ├── codeStorage.js    # /code save /code delete /code get
│   │   ├── tickets.js        # /setup tickets, /close, ticket panel + auto-close
│   │   ├── verify.js         # /setup verify, /setup welcome, auto-kick unverified members
│   │   ├── antiraid.js       # /setup antiraid, mass-join lockdown
│   │   ├── reactionRoles.js  # /reactionrole create, /reactionrole add, /reactionrole remove
│   │   ├── voiceCreate.js    # /setup voice, join-to-create voice channels
│   │   └── modUpdates.js     # /modupdates, announces new versions of watched Nexus mods
│   └── lib/                  # Shared code used by more than one handler
│       ├── constants.js      # DATA_DIR, MAX_INPUT_SIZE
│       ├── router.js         # Sends each command, button and autocomplete to its handler
│       ├── jsonStore.js      # Locked read-modify-write helper for the JSON config/state files
│       ├── discord.js        # fetchOrNull(): tells "deleted" apart from "network error"
│       ├── accessConfig.js   # Per-guild access-config.json + hasModerationAccess() (shared by moderation.js, warnings.js, and codeStorage.js)
│       ├── modLog.js         # Shared /setup modlogs channel sender (used by moderation.js and warnings.js)
│       └── embeds.js         # DM/channel/log embed builders for moderation actions
├── scripts/                  # One-off scripts you run from the command line, not loaded by the bot itself
│   ├── deploy-commands.js
│   ├── deploy-commands-dev.js
│   ├── run-tests.js          # npm test: runs check-commands.js and every test-*.js
│   ├── check-commands.js
│   ├── test-*.js
│   └── clear-guild-commands.js
├── data/                     # Generated at runtime: per-guild config/state JSON files + saved code snippets.
│                              # Gitignored — see .gitignore. Nothing in here is source code.
├── .env.example
├── package.json
└── README.md
```

Every feature module under `src/handlers/` follows the same shape: it owns its own slice of `data/` (through `src/lib/jsonStore.js`) and exports one `register*Handler(s)` function. It attaches its commands with `onCommand("mod ban", ...)` from `src/lib/router.js`, which also catches anything a command throws and tells the user. Adding a feature means one file in `src/handlers/`, one line in `src/handlers/index.js`, and (if it needs a slash command) one entry in `src/commands/definitions.js`.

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

The bot has 11 commands: `/ask`, `/gif`, `/info`, `/dox`, `/mod`, `/code`, `/close`, `/forum`, `/reactionrole`, `/modupdates` and `/setup`. Most of them group several actions, e.g. `/mod ban` or `/setup tickets`. If you used the bot before they were grouped:

| Before | Now |
| --- | --- |
| `/ban` `/unban` `/softban` `/kick` `/mute` `/unmute` `/warn` `/warnings` `/clearwarnings` `/purge` | `/mod ban`, `/mod unban`, ... |
| `/code` `/save-code` `/delete-code` | `/code get` `/code save` `/code delete` |
| `/userinfo` `/serverinfo` `/avatar` | `/info user` `/info server` `/info avatar` |
| `/ticket-setup` `/verify-setup` `/verify-welcome` | `/setup tickets` `/setup verify` `/setup welcome` |
| `/modlogs-setup` `/access-setup` `/antiraid-setup` | `/setup modlogs` `/setup access` `/setup antiraid` |
| `/voicecreate-setup` `/ask-setup` | `/setup voice` `/setup ask` |
| `/reactionrole-setup` `-add` `-remove` | `/reactionrole create` `add` `remove` |
| `/modupdates-setup` `-add` `-remove` `-list` `-check` | `/modupdates setup` `add` `remove` `list` `check` |
| `/modreleases-setup` | `/modupdates releases` |

`/ask`, `/gif`, `/forum` and `/close` didn't change, and neither did any command's options. Server configuration is kept.

### Asking the AI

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
/setup ask personality: A cheerful pirate who loves puns
```

Admin-only. Run `/setup ask` with no options to see the current personality, or `/setup ask reset:true` to go back to the default. Whatever the personality, the bot still knows who made it, which model it's running on, and since when it's been operating, and says so when asked. Saved per-server in `data/ask-config.json`.

### Convert video or image to GIF

```
/gif file: [attach your video or image] duration: 5 width: 320
```

- `file` (required): the video or image you want to convert.
- `duration` (optional, default 5): seconds to take from the start of the video (max 15).
- `width` (optional, default 320): width in pixels of the resulting GIF; height adjusts automatically.

The bot downloads the file, converts it with ffmpeg, and replies with the GIF. Files over 25 MB are not accepted, and it converts at most two at a time.

### Moderation

- `/mod ban user:[user] reason:[optional] delete_days:[0-7, optional]` — permanently bans.
- `/mod kick user:[user] reason:[optional]` — kicks from the server (they can rejoin with an invite).
- `/mod softban user:[user] reason:[optional] delete_days:[optional, default 1]` — bans and immediately unbans. **This already wipes the user's recent messages** (based on the days set in `delete_days`) since it technically bans them for an instant before unbanning; the user can rejoin with a new invite.
- `/mod mute user:[user] minutes:[1-40320] reason:[optional]` — mutes (Discord's native timeout) for the given time.
- `/mod unmute user:[user]` — removes the mute before it expires.
- `/mod unban user_id:[user ID] reason:[optional]` — unbans using the user's ID (since a banned user can't be selected from the member list).
- `/mod warn user:[user] reason:[optional]` — issues a warning; doesn't take any other action on its own, just builds a record you can point to before escalating. See [Warnings](#warnings) below.
- `/mod purge amount:[1-100] user:[optional]` — bulk-deletes recent messages in the current channel. See [Bulk-deleting messages](#bulk-deleting-messages) below.

Ban, kick, softban, mute, unban, and warn try to send the affected user a direct message (styled as a Discord embed card) explaining what happened, the reason, and who took the action. For ban, kick and softban it goes out just before the action, because Discord doesn't let a bot message someone it no longer shares a server with; if the action then fails, the message is deleted. If the user has DMs closed, this silently fails and the moderation action still goes through normally. You can change the titles, colors, or wording in `src/lib/embeds.js`.

Nobody can ban, kick, softban, mute or unmute someone whose highest role is the same as theirs or above it, the server's owner, or themselves, even with a role from `/setup access`.

None of these commands use Discord's native "hide from members without permission" setting — they're visible to everyone in the command list, but blocked in code (`src/lib/accessConfig.js`'s `hasModerationAccess`) unless you have the matching native Discord permission (Ban Members, Kick Members, or Moderate Members, depending on the command), Administrator, or a role configured via [`/setup access`](#per-server-access-roles). For the Bot to actually be able to ban/kick/mute someone, its own role must additionally be **above** that person's role in the server's role list.

Each action also posts an embed card visible to everyone in the channel, mentioning the affected user and whoever ran the command.

### Moderation logs channel

```
/setup modlogs log_channel:[channel]
```

Admin-only command that sets a dedicated channel where every ban, kick, softban, mute, unmute, unban, and warn gets logged as its own styled embed (title like "User Banned", with User, User ID, Staff, and Reason fields — plus Duration for mutes or Warning # for warns). This is separate from the in-channel confirmation message and from the DM sent to the affected user; it's meant as a permanent audit log for staff. Saved per-server in `data/modlogs-config.json`. Run the command again anytime to change the channel. This logic is shared between `src/handlers/moderation.js` and `src/handlers/warnings.js` through `src/lib/modLog.js`.

### Warnings

- `/mod warn user:[user] reason:[optional]` — records a warning against the user, DMs them, posts a channel embed, and logs it to the mod-log channel if one is configured. Uses the same access rule as the rest of moderation (see above).
- `/mod warnings user:[user]` — lists everyone's warning history for that user (ephemeral, staff-only): each entry shows the reason, who issued it, and when.
- `/mod clearwarnings user:[user]` — wipes a user's entire warning record (ephemeral, staff-only). There's no way to remove a single warning from the middle of the list — clear and re-warn if you need to correct one.

Warnings are purely informational: issuing one doesn't mute, kick, or otherwise restrict the user. Stored per-server, per-user in `data/warnings.json`. All of this logic lives in `src/handlers/warnings.js`.

### Bulk-deleting messages

```
/mod purge amount:[1-100] user:[optional]
```

Deletes the given number of recent messages in the channel the command is run in. Pass `user` to only delete messages from that person — this only searches within the channel's most recent 100 messages (a Discord API limit on bulk delete), so with `user` set you may get fewer than `amount` deleted if they haven't posted that many times recently. Messages older than 14 days are silently skipped instead of failing the whole command (another Discord API limit). Requires Manage Messages, Administrator, or a configured `moderation_roles` (see [Per-server access roles](#per-server-access-roles)). All of this logic lives in `src/handlers/moderation.js`.

### Member & server info

- `/info user user:[optional, default yourself]` — shows a member's tag, ID, avatar, account creation date, server join date, and roles.
- `/info server` — shows the server's owner, member/role/channel counts, boost level, and creation date.
- `/info avatar user:[optional, default yourself]` — posts a user's avatar at full size.

No permissions required — anyone can look up anyone else's public info, same as opening their profile in Discord. All of this logic lives in `src/handlers/info.js`.

### Fake dox

`/dox user:[user]` — a prank: "finds" the user's name, address, card number and so on, one message at a time, then deletes those messages and leaves only an embed with everything and their avatar. It's all made up at random from values that can't belong to a real person (555 phone numbers, reserved IPs, invalid card numbers, partly hidden address, email and password), and nothing is looked up. The message doesn't say it's a joke. All of this logic lives in `src/handlers/dox.js`.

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
/setup tickets panel_channel:[channel] category:[optional] log_channel:[optional] support_roles:[optional, mention roles e.g. @Staff @Helper] alert_hours:[optional, default 3] inactivity_hours:[optional, default 24]
```

Admin-only command that posts a persistent embed with an "Open Ticket" button in `panel_channel`. Run it again anytime to move the panel or change any setting — it's saved per-server in `data/tickets-config.json`. `support_roles` accepts multiple roles — just @mention all of them in that one option (e.g. `@Staff @Helper`).

How it works for users:
1. They click **"Open Ticket"** on the panel.
2. They pick a category from a dropdown (edit the `TICKET_CATEGORIES` array at the top of `src/handlers/tickets.js` to customize these).
3. A private text channel is created (visible only to them, any configured support roles, and Admins/Manage Channels), with a welcome message and a **"Close Ticket"** button.
4. Anyone with permission clicks **"Close Ticket"**, or runs **`/close`** inside the ticket channel (does the same thing, no need to scroll to find the button) — the bot generates a plain-text transcript of the whole conversation, sends it to the log channel (if configured), and deletes the ticket channel a few seconds later. If the transcript can't be sent, the channel is left open so the conversation isn't lost.

Only the ticket opener, any of the configured support roles, and members with Administrator/Manage Channels can close a ticket (via button or `/close`).

**Inactivity alert and auto-close:** a background check runs every 5 minutes. If a ticket has been open longer than `alert_hours` (default 3) without being closed, the bot posts a one-time reminder in the channel (pinging the support role, if set). If a ticket goes `inactivity_hours` (default 24) with **zero messages** from anyone, it closes automatically the same way the button does (transcript + log + delete) — the inactivity timer resets on every new message in the channel or its threads, and the bot checks the last message with Discord before closing, so messages sent while it was offline count too. Open-ticket tracking is stored in `data/tickets-state.json`, and it's only cleared once the channel has actually been deleted — so a bot restart mid-close never leaves an orphaned, untracked ticket channel behind.

All of this logic lives in `src/handlers/tickets.js`.

### Welcome message for verified members

`/setup welcome` makes the bot greet every member who presses the Verify button (set up with `/setup verify` first). Admin only.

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
/setup antiraid log_channel:[channel] join_threshold:[optional, default 5] time_window_seconds:[optional, default 10] action:[Kick/Ban, optional, default Kick] lockdown_minutes:[optional, default 10]
```

Admin-only command. If **`join_threshold`+ members join within `time_window_seconds`**, the bot treats it as a raid and automatically:

1. Raises the server's verification level to **High** (blocks unverified/very new accounts from participating).
2. Revokes **every active invite link** so no one new can get in through them.
3. **Kicks or bans** (your choice) everyone who joined during that burst.
4. Logs a full report to your configured channel.
5. After `lockdown_minutes`, even if the bot restarted in between, automatically reverts the verification level back to what it was before (revoked invites stay revoked — create new ones manually if needed).

This is a heuristic, not a guarantee: a slow, spread-out raid that stays under your threshold won't trigger it, and a genuine viral growth spurt could false-positive into a lockdown. Tune `join_threshold` and `time_window_seconds` to what's normal for your server. Bots added via OAuth don't count toward the join burst (only regular accounts do). All of this logic lives in `src/handlers/antiraid.js`.

### Per-server access roles

```
/setup access moderation_roles:[optional, mention roles] save_code_roles:[optional, mention roles] code_roles:[optional, mention roles] clear_moderation_roles:[optional] clear_save_code_roles:[optional] clear_code_roles:[optional]
```

Admin-only command. Moderation commands (including `/mod warn`/`/mod warnings`/`/mod clearwarnings`/`/mod purge`), `/code save`/`/code delete`, and `/code get` are registered without Discord's native permission restrictions — access is fully controlled in `src/handlers/moderation.js`, `src/handlers/warnings.js`, and `src/handlers/codeStorage.js` instead (via the shared `hasModerationAccess()` in `src/lib/accessConfig.js`), so each server can layer its own extra role(s) on top of the usual Discord permissions:

- `moderation_roles`: can use ban/kick/softban/mute/unmute/unban/warn/warnings/clearwarnings/purge, in addition to whoever already has the matching native Discord permission (Ban Members, Kick Members, Moderate Members, or Manage Messages for `/mod purge`) or Administrator.
- `save_code_roles`: can use `/code save` and `/code delete`, in addition to Mods/Admins.
- `code_roles`: required to use `/code get` — if you don't set this, it falls back to anyone with a role literally named **"Scripter"** (change `SCRIPTER_ROLE_NAME` at the top of `src/handlers/codeStorage.js` if you want a different default name).

Each of these accepts **multiple roles** — just @mention all of them in the same option (e.g. `@Mod @Trusted`). Use the matching `clear_*` boolean to remove a configured set of roles and fall back to the defaults above. Saved per-server in `data/access-config.json`.

**Every configuration in this bot — the /ask personality, tickets, verification, moderation logs, warnings, anti-raid, access roles, and code storage — is stored per-server (keyed by the server's ID), under `data/`.** Running the bot on multiple servers never mixes their settings or data together.

### Reaction roles

```
/reactionrole create channel:[channel] title:[optional] description:[optional] color:[optional hex, e.g. #5865F2]
```

Admin-only command that posts a panel embed in `channel`, with the server's icon as a thumbnail and `description` (default text provided) explaining that reacting grants a role. It starts with no roles mapped — add them with:

```
/reactionrole add message_id:[panel message ID] role:[role to grant] emoji:[emoji to react with]
```

`message_id` is the panel message's ID (right-click it in Discord with Developer Mode on > Copy Message ID). The bot reacts to the panel with that emoji and edits the embed to list `emoji — @Role`; from then on, reacting with that emoji grants the role, and removing the reaction removes it again. Run `/reactionrole add` again with the same `message_id` and a new `role`/`emoji` to add another mapping to the same panel — one panel can have several. The role must sit below the bot's own highest role (same requirement as moderation), can't be `@everyone`, and can't be a bot/integration-managed role.

```
/reactionrole remove message_id:[panel message ID] emoji:[emoji to unmap]
```

Removes that emoji's mapping, updates the embed, and removes the bot's own reaction for that emoji. If a panel message is deleted manually, its configuration is cleaned up automatically the next time the bot notices. All of this logic lives in `src/handlers/reactionRoles.js`, saved per-server in `data/reactionroles-config.json`.

### Join-to-create voice channels

```
/setup voice trigger_channel:[voice channel] category:[optional] name_template:[optional, default '🔊 {user}'] user_limit:[optional, default 0 = unlimited] log_channel:[optional]
```

Admin-only command. Whenever someone joins `trigger_channel`, the bot creates a brand-new voice channel (named from `name_template`, which must contain `{user}`) under `category` (defaults to the trigger channel's own category) and moves them straight into it. The channel is deleted automatically the moment everyone leaves it — nothing to clean up manually, and a background sweep on startup catches any channel that was left empty while the bot was offline. Run `/setup voice disable:true` to turn the feature off — joining the old trigger channel no longer creates anything new, though any personal channels still open at that point still get deleted automatically once they empty out. Saved per-server in `data/voicecreate-config.json`; which channels the bot created is tracked in `data/voicecreate-state.json`. All of this logic lives in `src/handlers/voiceCreate.js`.

### Nexus mod update announcements

```
/modupdates setup channel:[text channel] role:[optional role to ping]
/modupdates add url:[the mod's Nexus page]
/modupdates remove mod:[page address, or part of the name]
/modupdates list
/modupdates check
/modupdates releases channel:[text channel]
```

Admin-only commands. Pick a channel with `/modupdates setup`, then add each mod to watch with `/modupdates add` (paste the address of its Nexus page). Every 10 minutes the bot asks Nexus for each watched mod's current version, and when one changes it posts a card in the channel with the mod's name, the old and new version, that version's changelog as written on the Nexus page (or the mod's summary when there is none), and a link to the files. A mod's version at the moment you add it is only recorded, not announced. `/modupdates check` runs the check immediately instead of waiting, and `/modupdates list` shows what is being watched along with the reason for any mod that could not be checked. Run `/modupdates setup disable:true` to stop the announcements without losing the list.

A mod's current version is the version of its newest main file, so a new upload is announced even if the "Version" box on the mod page was not changed; the page version is only used for a mod with no main file.

`/modupdates releases` picks a second channel for brand new mods: when the owner of the API key publishes a mod that was not on Nexus before, the bot posts a card there with `@everyone` (name, game, version, summary, picture and link) and adds the mod to the watched list so its updates are announced too. The mods already out when you set it up are only recorded, never announced. The bot needs the *Mention @everyone* permission in that channel; the command warns if it is missing. `/modupdates releases disable:true` turns it off.

This needs `NEXUS_API_KEY` in `.env`; without it the commands say so and the background check stays off. A personal key allows 20,000 requests a day, and each check makes two per watched mod plus one for the list of new mods, so a server can watch up to 25 mods. Saved per-server in `data/modupdates-config.json`. All of this logic lives in `src/handlers/modUpdates.js`; `npm run test:mod-updates` runs its checker offline against a stand-in for Nexus.

### Code snippet storage

- `/code save project:[name] name:[filename] file:[optional attachment] content:[optional plain text]` — saves a file or plain text snippet into a project folder. Requires Moderate Members or Administrator permission (or a configured `save_code_roles`). You need either `file` or `content` (or both). Attached files are capped at 25 MB, same as `/gif`.
- `/code get project:[name] name:[filename]` — retrieves a previously saved snippet. Open to everyone at the Discord level, but internally requires either the **"Scripter"** role or Admin/Mod permissions (change the role name by editing `SCRIPTER_ROLE_NAME` at the top of `src/handlers/codeStorage.js`).

Both commands have autocomplete for `project` (and `name` on `/code get`) based on what's already saved. Files are stored under `data/codigos/` — already covered by `.gitignore`.

### Random GIF replies

If someone replies directly to a message from the Bot, it automatically responds with a random GIF from one of these categories (chosen at random): tsundere, cats, dogs, or seals. GIFs come from GIPHY's free API, 50 per request, and each batch is reused for an hour, so the free key's 100 requests an hour are never a problem; if GIPHY stops answering, the bot keeps using the GIFs it already knows. Each one is uploaded to Discord as a file, so it doesn't disappear later. No command needed, it's automatic. You can change the categories by editing the `GIF_CATEGORIES` array at the top of `src/handlers/gifReplies.js`.

## Notes

- The model used is `gemini-helium`, falling back to `gemini-4-hydrogen` when Google reports the first one as overloaded or out of quota (both are on Gemini's free tier); change the `MODELS` list in `src/handlers/ask.js` to use others. Google periodically retires models, so if you get a "model not found" error in the future, check the current list at [ai.google.dev/gemini-api/docs/models](https://ai.google.dev/gemini-api/docs/models). Free-tier rate limits are shown in [AI Studio](https://aistudio.google.com/rate-limit). Note that on the free tier, Google uses the prompts and responses to improve its products.
- Discord limits messages to 2000 characters; the bot automatically splits long responses into multiple messages.
- GIF conversion uses `ffmpeg-static`, which bundles the ffmpeg executable itself — you don't need to install anything separately on the system.
- To invite the bot to another server, generate a new link in the Discord portal (OAuth2 > URL Generator) with the `bot` and `applications.commands` scopes.
- `npm test` runs every offline check at once: that each command has a handler, and the tests in `scripts/`. It needs no tokens and no network.
