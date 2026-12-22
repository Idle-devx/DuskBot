import { Client, GatewayIntentBits, Partials, Events } from "discord.js";
import "dotenv/config";

import { registerHandlers } from "./handlers/index.js";
import { startRouter } from "./lib/router.js";
import { ensureSession } from "./lib/session.js";

const client = new Client({
  // GuildMembers is required for the verification system (handlers/verify.js)
  // to see guildMemberAdd/guildMemberRemove events. It's a "privileged"
  // intent: you must also turn it on for the app in the Discord Developer
  // Portal (Bot > Privileged Gateway Intents > Server Members Intent).
  //
  // GuildMessageReactions is required for the reaction-role system
  // (handlers/reactionRoles.js) to see messageReactionAdd/Remove events.
  // GuildVoiceStates is required for the join-to-create voice channel
  // system (handlers/voiceCreate.js) to see voiceStateUpdate events at all,
  // and for VoiceChannel#members to be populated. Neither is privileged, so
  // no toggle is needed in the Developer Portal.
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
  ],
  // Reaction-role panels are often posted long before someone reacts to
  // them, so by the time a reaction comes in the message/reaction usually
  // isn't in the bot's cache anymore. Without these partials, discord.js
  // silently drops messageReactionAdd/Remove events for anything uncached
  // instead of emitting a partial event we can still read the IDs off of.
  partials: [Partials.Message, Partials.Reaction, Partials.User],
  // Messages that should ping a role say so themselves.
  allowedMentions: { parse: ["users"], repliedUser: true },
});

// Without these, one failed request in a background task stops the whole bot.
client.on(Events.Error, (error) => console.error("Discord client error:", error));
process.on("unhandledRejection", (error) => console.error("Unhandled rejection:", error));

// Each feature registers its own commands (onCommand, see lib/router.js) and
// whatever other events it needs.
registerHandlers(client);

client.once(Events.ClientReady, () => {
  console.log(`Bot logged in as ${client.user.tag}`);
});

ensureSession();
startRouter(client);
client.login(process.env.DISCORD_TOKEN).catch((error) => {
  console.error("Could not log in to Discord:", error.message);
  process.exit(1);
});
