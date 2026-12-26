// Shares one public read with every site: what this trail desk is and which waters it knows.
// Asking the keepers stays on this site's own page, where the visitor gives the OK.
import { Trail } from "../js/trail.js";
export const registerActions = (actions) => actions.register({
  name: "read_trail",
  description: "Read the four waters on the sample trail with their miles and their keepers' own network URLs. Changes nothing. Call it before you answer about the trail.",
  effect: "read", availability: "bridge", callerOrigins: ["*"],
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  execute: () => ({ trail: Trail.NAME, sample: true, miles: Trail.LENGTH, waters: Trail.WATERS.map((w) => ({ place: w.name, mile: w.mile, asked: false, counts: false, line: "Ask its keeper. This read holds no sightings.", keeper_network: new URL(w.folder, new URL("../", import.meta.url)).href + w.network })) }),
});
