// Shares one read with every site: only what the public page already shows.
import { KeeperPage } from "../js/page.js";
export const registerActions = (actions) => actions.register({
  name: "read_water_notice",
  description: "Read this water's notice: whether it was flowing, slow or dry, the day it was seen, who saw it, whether that sighting still counts, fill time, access and animals. Changes nothing. Call it before every answer.",
  effect: "read",
  availability: "bridge",
  callerOrigins: ["*"],
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: KeeperPage.read,
});
