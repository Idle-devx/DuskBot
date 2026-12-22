// Random GIF replies: when someone replies to one of the bot's messages, it
// answers with a random GIF from GIPHY. Unrelated to /gif (gif.js).
import { MessageReferenceType } from "discord.js";
import { isGone } from "../lib/discord.js";

const GIF_CATEGORIES = ["tsundere", "cats", "dogs", "seals"];

// GIPHY's free key allows 100 requests an hour. Asking for one GIF per reply
// ran out of them on a busy day and the replies stopped, so GIFs are fetched
// 50 at a time and each batch is used for an hour.
const BATCH_SIZE = 50;
const BATCH_LIFETIME_MS = 60 * 60 * 1000;
const RETRY_AFTER_MS = 5 * 60 * 1000;
const MAX_OFFSET = 450;
const MAX_UPLOAD_SIZE = 8 * 1024 * 1024;

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function createGifSource({ apiKey, fetchImpl = fetch, now = Date.now }) {
  const batches = new Map(); // category -> { gifs, total, expiresAt }

  async function requestBatch(category, knownTotal) {
    const lastOffset = Math.min(Math.max(knownTotal - BATCH_SIZE, 0), MAX_OFFSET);
    const query = new URLSearchParams({
      api_key: apiKey,
      q: category,
      limit: String(BATCH_SIZE),
      offset: String(Math.floor(Math.random() * (lastOffset + 1))),
      rating: "pg-13",
    });
    const response = await fetchImpl(`https://api.giphy.com/v1/gifs/search?${query}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`GIPHY answered ${response.status}`);
    const { data, pagination } = await response.json();
    const gifs = (data ?? [])
      .map(({ id, images }) => ({
        id,
        url: images?.downsized?.url || images?.downsized_medium?.url || images?.original?.url,
      }))
      .filter((gif) => gif.id && gif.url);
    if (!gifs.length) throw new Error(`GIPHY returned no GIFs for "${category}"`);
    return { gifs, total: pagination?.total_count ?? gifs.length, expiresAt: now() + BATCH_LIFETIME_MS };
  }

  return async function randomGif() {
    const category = pick(GIF_CATEGORIES);
    const current = batches.get(category);
    if (current && now() < current.expiresAt) return pick(current.gifs);

    try {
      const fresh = await requestBatch(category, current?.total ?? 0);
      batches.set(category, fresh);
      return pick(fresh.gifs);
    } catch (error) {
      // GIPHY is down or out of quota: keep using GIFs we already know.
      const known = [...batches.values()].flatMap((batch) => batch.gifs);
      if (!known.length) throw error;
      console.warn(`Reusing earlier GIFs: ${error.message}`);
      if (current) current.expiresAt = now() + RETRY_AFTER_MS;
      return pick(known);
    }
  };
}

// The GIF is uploaded to Discord instead of linked: a link's preview goes
// away when the address behind it stops working, an attachment doesn't.
export async function buildGifMessage(gif, fetchImpl = fetch) {
  try {
    const response = await fetchImpl(gif.url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`GIF download answered ${response.status}`);
    const attachment = Buffer.from(await response.arrayBuffer());
    if (attachment.length > MAX_UPLOAD_SIZE) throw new Error("GIF too large to upload");
    return { files: [{ attachment, name: "reply.gif" }] };
  } catch (error) {
    console.warn(`Linking the GIF instead of uploading it: ${error.message}`);
    return linkMessage(gif);
  }
}

const linkMessage = (gif) => ({ content: `https://giphy.com/gifs/${gif.id}` });

export function registerGifReplyHandler(client) {
  if (!process.env.GIPHY_API_KEY) {
    console.log("GIF replies are off: GIPHY_API_KEY is not set.");
    return;
  }
  const randomGif = createGifSource({ apiKey: process.env.GIPHY_API_KEY });

  client.on("messageCreate", async (message) => {
    if (message.author.bot) return;
    if (!message.reference || message.reference.type === MessageReferenceType.Forward) return;

    try {
      const referenced = await message.fetchReference();
      if (referenced.author.id !== client.user.id) return;

      const gif = await randomGif();
      const payload = await buildGifMessage(gif);
      try {
        await message.reply(payload);
      } catch (error) {
        // Usually a channel where the bot may talk but not attach files.
        if (!payload.files) throw error;
        await message.reply(linkMessage(gif));
      }
    } catch (error) {
      if (!isGone(error)) console.error("Error replying with GIF:", error);
    }
  });
}
