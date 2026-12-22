// Sends each interaction to the one handler registered for it, and is the
// single place where a handler's unexpected error is caught and reported.
import { Events, MessageFlags } from "discord.js";

const commands = new Map(); // "mod ban" -> handler
const autocompletes = new Map(); // "code get" -> handler
const components = new Map(); // button / select menu customId -> handler

function register(map, keys, handler) {
  for (const key of [keys].flat()) {
    if (map.has(key)) throw new Error(`Two handlers registered for "${key}"`);
    map.set(key, handler);
  }
}

// `keys` is the command as typed, without the slash: "ask", "mod ban".
export const onCommand = (keys, handler) => register(commands, keys, handler);
export const onAutocomplete = (keys, handler) => register(autocompletes, keys, handler);
export const onComponent = (customId, handler) => register(components, customId, handler);

export const registeredCommands = () => [...commands.keys()];

export function commandKey(interaction) {
  const subcommand = interaction.options.getSubcommand(false);
  return subcommand ? `${interaction.commandName} ${subcommand}` : interaction.commandName;
}

async function reportFailure(interaction) {
  const content = "Something went wrong running that. Check the bot's console for the details.";
  if (interaction.deferred && !interaction.replied) await interaction.editReply(content);
  else if (interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function dispatch(interaction) {
  if (interaction.isAutocomplete()) {
    const key = commandKey(interaction);
    try {
      const choices = (await autocompletes.get(key)?.(interaction)) ?? [];
      await interaction.respond(choices);
    } catch (error) {
      console.error(`Error in /${key} autocomplete:`, error);
    }
    return;
  }

  let label;
  let handler;
  if (interaction.isChatInputCommand()) {
    const key = commandKey(interaction);
    label = `/${key}`;
    handler = commands.get(key);
    if (!handler) {
      // Discord can keep showing an old command for a while after a deploy.
      await interaction
        .reply({
          content: "That command was renamed or removed. Restart Discord to refresh the list.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
      return;
    }
  } else if (interaction.isMessageComponent()) {
    label = interaction.customId;
    handler = components.get(interaction.customId);
    if (!handler) return;
  } else {
    return;
  }

  try {
    await handler(interaction);
  } catch (error) {
    console.error(`Error handling ${label}:`, error);
    await reportFailure(interaction).catch(() => {});
  }
}

export function startRouter(client) {
  client.on(Events.InteractionCreate, dispatch);
}
