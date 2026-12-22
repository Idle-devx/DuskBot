// /gif: downloads an attached video or image and converts it to a GIF
// with ffmpeg.
import { AttachmentBuilder, MessageFlags } from "discord.js";
import ffmpegPath from "ffmpeg-static";
import { execFile } from "node:child_process";
import { writeFile, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { MAX_INPUT_SIZE } from "../lib/constants.js";
import { onCommand } from "../lib/router.js";

const run = promisify(execFile);

const DEFAULT_UPLOAD_LIMIT = 10 * 1024 * 1024;
const CONVERSION_TIMEOUT_MS = 2 * 60 * 1000;

// ffmpeg uses all the CPU it gets, and the bot shares the machine with it.
const MAX_CONVERSIONS = 2;
let conversions = 0;

export async function convertToGif(inputPath, outputPath, { duration, width, isStaticImage }) {
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  // A still image has to be looped or it produces an empty GIF.
  if (isStaticImage) args.push("-loop", "1");
  args.push(
    // Stops a crafted file from making ffmpeg open network addresses.
    "-protocol_whitelist",
    "file",
    // Before -i on purpose: palettegen waits for the input to end, and a
    // looped image never does.
    "-t",
    String(duration),
    "-i",
    inputPath,
    // A palette built from the clip itself, instead of the generic 256 colors.
    "-vf",
    `fps=12,scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`,
    "-f",
    "gif",
    outputPath
  );
  await run(ffmpegPath, args, { timeout: CONVERSION_TIMEOUT_MS });
}

export function registerGifHandler() {
  onCommand("gif", async (interaction) => {
    const attachment = interaction.options.getAttachment("file", true);
    const duration = interaction.options.getNumber("duration") ?? 5;
    const width = interaction.options.getInteger("width") ?? 320;
    const contentType = attachment.contentType ?? "";

    const refuse = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    if (!/^(video|image)\//.test(contentType)) return refuse("That file isn't a video or an image.");
    if (attachment.size > MAX_INPUT_SIZE) return refuse("The file is too large (25 MB max).");
    if (conversions >= MAX_CONVERSIONS) return refuse("I'm already converting other files. Try again in a moment.");

    conversions++;
    let tempDir;
    try {
      await interaction.deferReply();
      tempDir = await mkdtemp(join(tmpdir(), "gifbot-"));
      const extension = extname(attachment.name).replace(/[^.\w]/g, "");
      const inputPath = join(tempDir, `input${extension}`);
      const outputPath = join(tempDir, "output.gif");

      const response = await fetch(attachment.url);
      if (!response.ok) throw new Error(`Failed to download attachment: HTTP ${response.status}`);
      await writeFile(inputPath, Buffer.from(await response.arrayBuffer()));

      const isStaticImage = contentType.startsWith("image/") && !contentType.startsWith("image/gif");
      await convertToGif(inputPath, outputPath, { duration, width, isStaticImage });

      const { size } = await stat(outputPath);
      if (size > (interaction.attachmentSizeLimit ?? DEFAULT_UPLOAD_LIMIT)) {
        await interaction.editReply(
          `The GIF came out at ${(size / 1024 / 1024).toFixed(1)} MB, more than I can upload here. Try a smaller \`width\` or \`duration\`.`
        );
        return;
      }
      await interaction.editReply({ files: [new AttachmentBuilder(outputPath, { name: "result.gif" })] });
    } catch (error) {
      console.error("Error converting to GIF:", error);
      await interaction.editReply("An error occurred converting the file. Make sure it's a valid video or image.");
    } finally {
      conversions--;
      if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  });
}
