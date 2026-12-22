import { RESTJSONErrorCodes } from "discord.js";

const GONE = new Set([
  RESTJSONErrorCodes.UnknownChannel,
  RESTJSONErrorCodes.UnknownGuild,
  RESTJSONErrorCodes.UnknownMember,
  RESTJSONErrorCodes.UnknownMessage,
  RESTJSONErrorCodes.UnknownUser,
]);

export const isGone = (error) => GONE.has(error?.code);

// Resolves to null only when Discord says the thing no longer exists. A
// network hiccup still throws, so callers never delete saved state over one.
export async function fetchOrNull(promise) {
  try {
    return await promise;
  } catch (error) {
    if (isGone(error)) return null;
    throw error;
  }
}
