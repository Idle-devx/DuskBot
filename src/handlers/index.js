import { registerAskHandler } from "./ask.js";
import { registerGifHandler } from "./gif.js";
import { registerGifReplyHandler } from "./gifReplies.js";
import { registerModerationHandlers } from "./moderation.js";
import { registerForumHandler } from "./forum.js";
import { registerCodeStorageHandlers } from "./codeStorage.js";
import { registerTicketHandlers } from "./tickets.js";
import { registerVerifyHandlers } from "./verify.js";
import { registerAntiRaidHandlers } from "./antiraid.js";
import { registerReactionRoleHandlers } from "./reactionRoles.js";
import { registerVoiceCreateHandlers } from "./voiceCreate.js";
import { registerWarningHandlers } from "./warnings.js";
import { registerInfoHandlers } from "./info.js";
import { registerDoxHandler } from "./dox.js";
import { registerModUpdateHandlers } from "./modUpdates.js";

export function registerHandlers(client) {
  registerAskHandler();
  registerGifHandler();
  registerGifReplyHandler(client);
  registerModerationHandlers();
  registerWarningHandlers();
  registerForumHandler();
  registerCodeStorageHandlers();
  registerTicketHandlers(client);
  registerVerifyHandlers(client);
  registerAntiRaidHandlers(client);
  registerReactionRoleHandlers(client);
  registerVoiceCreateHandlers(client);
  registerInfoHandlers();
  registerDoxHandler();
  registerModUpdateHandlers(client);
}
