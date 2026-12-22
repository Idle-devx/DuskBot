// Per-project code snippet storage, isolated per guild
// (data/codigos/<guildId>/<project>/<name>.txt).
import { AttachmentBuilder, PermissionFlagsBits, MessageFlags } from "discord.js";
import { writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, MAX_INPUT_SIZE } from "../lib/constants.js";
import { getAccessConfig } from "../lib/accessConfig.js";
import { onAutocomplete, onCommand } from "../lib/router.js";

// Default role name used for /code get when a server hasn't set a custom
// code_role via /setup access. Adjust it if you want a different default.
const SCRIPTER_ROLE_NAME = "Scripter";

// Base folder. Each guild gets its own subfolder so files, projects, and
// autocomplete suggestions never cross between servers.
const CODE_DIR = join(DATA_DIR, "codigos");

function guildCodeDir(guildId) {
  return join(CODE_DIR, guildId);
}

async function ensureGuildCodeDir(guildId) {
  const dir = guildCodeDir(guildId);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

// Admins/Mods can always save, plus any extra role a server configured via
// /setup access (save_code_roles). Also gates /code delete.
function canSaveCode(member, accessConfig = {}) {
  if (
    member.permissions.has(PermissionFlagsBits.ModerateMembers) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  ) {
    return true;
  }
  return (accessConfig.saveCodeRoleIds ?? []).some((id) => member.roles.cache.has(id));
}

// Anyone who can save (Admins/Mods/configured save_code_roles) can also
// retrieve. Otherwise: any of the server's configured code_roles, or the
// default "Scripter" role name if none have been set.
function canRetrieveCode(member, accessConfig = {}) {
  if (canSaveCode(member, accessConfig)) return true;

  if (accessConfig.codeRoleIds?.length) {
    return accessConfig.codeRoleIds.some((id) => member.roles.cache.has(id));
  }

  return member.roles.cache.some((role) => role.name === SCRIPTER_ROLE_NAME);
}

// Returns the list of subfolders (projects) that exist for this guild.
async function listProjects(guildId) {
  const dir = guildCodeDir(guildId);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
}

// Returns the list of files (without extension) inside a project for this guild.
async function listFiles(guildId, project) {
  const projectDir = join(guildCodeDir(guildId), project);
  if (!existsSync(projectDir)) return [];
  const entries = await readdir(projectDir, { withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => e.name.replace(/\.txt$/, ""));
}

// Sanitizes project/file names so they can't be used to escape CODE_DIR
// (e.g. "../../etc"), include odd path characters, or (on NTFS) address an
// Alternate Data Stream via a colon (e.g. "x:hidden" silently writing into
// a hidden stream instead of a normal file). Returns null if nothing usable
// is left after stripping — callers must check for that instead of
// silently writing into the guild's root code folder.
export function sanitizeName(name) {
  const cleaned = name
    .replace(/[\\/]/g, "-")
    .replace(/\.\./g, "-")
    .replace(/[:*?"<>|\x00-\x1f]/g, "-")
    .trim();
  // "." is the guild's own folder: deleting that "project" deletes them all.
  return /[^.\s]/.test(cleaned) ? cleaned : null;
}

export function registerCodeStorageHandlers() {
  // --- Autocomplete for /code save, /code delete, and /code get ---
  onAutocomplete(["code get", "code save", "code delete"], async (interaction) => {
    const focused = interaction.options.getFocused(true);
    const guildId = interaction.guild.id;
    const isGet = interaction.options.getSubcommand() === "get";
    const accessConfig = await getAccessConfig(guildId);
    if (!(isGet ? canRetrieveCode : canSaveCode)(interaction.member, accessConfig)) return [];

    let names = [];
    if (focused.name === "project") {
      names = await listProjects(guildId);
    } else if (focused.name === "name") {
      const project = sanitizeName(interaction.options.getString("project") ?? "");
      if (project) names = await listFiles(guildId, project);
    }

    const typed = focused.value.toLowerCase();
    return names
      .filter((name) => name.length <= 100 && name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((name) => ({ name, value: name }));
  });

  // --- /code save ---
  onCommand("code save", async (interaction) => {
    const accessConfig = await getAccessConfig(interaction.guild.id);
    if (!canSaveCode(interaction.member, accessConfig)) {
      await interaction.reply({ content: "You don't have permission to save code.", flags: MessageFlags.Ephemeral });
      return;
    }

    const project = sanitizeName(interaction.options.getString("project", true));
    const name = sanitizeName(interaction.options.getString("name", true));
    const file = interaction.options.getAttachment("file");
    const content = interaction.options.getString("content");

    if (!project || !name) {
      await interaction.reply({
        content: "`project` and `name` need at least one non-slash, non-dot character.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (!file && !content) {
      await interaction.reply({
        content: "You must attach a file or write content in the `content` option.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // Unlike a plain-text `content` option (capped by Discord itself), an
    // attachment's size isn't bounded anywhere else — cap it the same way
    // /gif does, before downloading it into memory.
    if (file && file.size > MAX_INPUT_SIZE) {
      await interaction.reply({
        content: "The file is too large (25 MB max).",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const guildDir = await ensureGuildCodeDir(interaction.guild.id);
      const projectDir = join(guildDir, project);
      await mkdir(projectDir, { recursive: true });

      const filePath = join(projectDir, `${name}.txt`);

      if (file) {
        const response = await fetch(file.url);
        if (!response.ok) throw new Error(`Failed to download attachment: HTTP ${response.status}`);
        const buffer = Buffer.from(await response.arrayBuffer());
        await writeFile(filePath, buffer);
      } else {
        await writeFile(filePath, content, "utf-8");
      }

      await interaction.editReply(`✅ Saved as \`${project}/${name}\`.`);
    } catch (error) {
      console.error("Error saving code:", error);
      await interaction.editReply("An error occurred saving the file.");
    }
  });

  // --- /code delete ---
  onCommand("code delete", async (interaction) => {
    const accessConfig = await getAccessConfig(interaction.guild.id);
    if (!canSaveCode(interaction.member, accessConfig)) {
      await interaction.reply({ content: "You don't have permission to delete code.", flags: MessageFlags.Ephemeral });
      return;
    }

    const project = sanitizeName(interaction.options.getString("project", true));
    const name = interaction.options.getString("name");

    if (!project) {
      await interaction.reply({
        content: "`project` needs at least one non-slash, non-dot character.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const guildDir = guildCodeDir(interaction.guild.id);
    const projectDir = join(guildDir, project);

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      if (!name) {
        // No file name given: delete the whole project folder.
        if (!existsSync(projectDir)) {
          await interaction.editReply(`There's no project called \`${project}\`.`);
          return;
        }
        await rm(projectDir, { recursive: true, force: true });
        await interaction.editReply(`✅ Deleted the whole project \`${project}\`.`);
        return;
      }

      const safeName = sanitizeName(name);
      if (!safeName) {
        await interaction.editReply("`name` needs at least one non-slash, non-dot character.");
        return;
      }

      const filePath = join(projectDir, `${safeName}.txt`);
      if (!existsSync(filePath)) {
        await interaction.editReply(`Couldn't find anything saved as \`${project}/${safeName}\`.`);
        return;
      }
      await rm(filePath, { force: true });
      await interaction.editReply(`✅ Deleted \`${project}/${safeName}\`.`);
    } catch (error) {
      console.error("Error deleting code:", error);
      await interaction.editReply("An error occurred deleting that.");
    }
  });

  // --- /code get ---
  onCommand("code get", async (interaction) => {
    const accessConfig = await getAccessConfig(interaction.guild.id);
    if (!canRetrieveCode(interaction.member, accessConfig)) {
      const roleHint = accessConfig.codeRoleIds?.length
        ? accessConfig.codeRoleIds.map((id) => `<@&${id}>`).join(", ")
        : `the "${SCRIPTER_ROLE_NAME}" role`;
      await interaction.reply({
        content: `You don't have permission to use this command (requires ${roleHint}).`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const project = sanitizeName(interaction.options.getString("project", true));
    const name = sanitizeName(interaction.options.getString("name", true));

    if (!project || !name) {
      await interaction.reply({
        content: "`project` and `name` need at least one non-slash, non-dot character.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const filePath = join(guildCodeDir(interaction.guild.id), project, `${name}.txt`);

    if (!existsSync(filePath)) {
      await interaction.reply({
        content: `Couldn't find anything saved as \`${project}/${name}\`.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.reply({ files: [new AttachmentBuilder(filePath, { name: `${name}.txt` })] });
  });
}
