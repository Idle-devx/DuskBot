// Checks the slash commands without connecting to Discord: every command has
// a handler and every handler a command, and Discord's size limits hold.
// Run with: npm run check-commands
import { EventEmitter } from "node:events";
import { allCommands } from "../src/commands/definitions.js";
import { registerHandlers } from "../src/handlers/index.js";
import { registeredCommands } from "../src/lib/router.js";

const SUBCOMMAND = 1;
const MAX_COMMAND_SIZE = 8000;

const defined = allCommands.flatMap(({ name, options = [] }) => {
  const subcommands = options.filter((option) => option.type === SUBCOMMAND);
  return subcommands.length ? subcommands.map((sub) => `${name} ${sub.name}`) : [name];
});

// Discord adds up every name, description and choice value in a command.
function commandSize(node) {
  const own = [node.name, node.description, typeof node.value === "string" ? node.value : ""];
  const children = [...(node.options ?? []), ...(node.choices ?? [])];
  return own.join("").length + children.reduce((total, child) => total + commandSize(child), 0);
}

registerHandlers(new EventEmitter().setMaxListeners(50));
const handled = registeredCommands();

const problems = [
  ...defined.filter((name) => !handled.includes(name)).map((name) => `/${name} has no handler`),
  ...handled.filter((name) => !defined.includes(name)).map((name) => `/${name} has a handler but isn't defined`),
  ...allCommands
    .filter((command) => commandSize(command) > MAX_COMMAND_SIZE)
    .map((command) => `/${command.name} is over Discord's ${MAX_COMMAND_SIZE}-character limit`),
];

for (const command of allCommands) console.log(`  /${command.name.padEnd(14)} ${commandSize(command)} characters`);
console.log(`\n${allCommands.length} commands, ${defined.length} including subcommands.`);
for (const problem of problems) console.log(`❌ ${problem}`);
if (!problems.length) console.log("✅ Every command has a handler.");
// The handlers start timers that would keep this script running.
process.exit(problems.length ? 1 : 0);
