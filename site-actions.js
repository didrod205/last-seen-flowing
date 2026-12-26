// The operations the trail desk's agents can call. Each wraps the page's own function.
import { App } from "./js/app.js";

const obj = (properties, required = []) => ({ type: "object", additionalProperties: false, properties, required });

export const registerActions = (actions) => {
  actions.register({
    name: "read_trail",
    description: "Read the four waters on the trail, their miles, and for each keeper already asked in this visit whether the last sighting still counts, who saw it, when, phone, fill time, access and animals. Changes nothing. Call it after asking a keeper, before you answer about that water.",
    effect: "read", inputSchema: obj({}), execute: () => App.page.readTrail(),
  });
  actions.register({
    name: "plan_carry",
    description: "Work out how much water to carry between waters that still count, and show it on the page. Call it only when the visitor asks what to carry or for a plan, after the keepers have answered. Leave out anything the visitor did not say: the page keeps its current value. Returns the legs, the heaviest load, and which waters did not count and why.",
    effect: "write",
    inputSchema: obj({
      start_mile: { type: "number", minimum: 0, maximum: 24, description: "Mile where the visitor starts." },
      end_mile: { type: "number", minimum: 0, maximum: 24, description: "Mile where the visitor finishes." },
      litres_per_mile: { type: "number", minimum: 0.1, maximum: 2, description: "Litres the visitor drinks per mile." },
      trust_days: { type: "integer", minimum: 1, maximum: 60, description: "Oldest sighting, in days, the visitor accepts. Leave out unless the visitor said it. It can only be tightened here." },
      spare_litres: { type: "number", minimum: 0, maximum: 10, description: "Litres the visitor wants left over at every stop. Leave out unless the visitor said it. It can only be raised here. To lower it, the visitor changes the number on the page." },
    }),
    execute: (args) => App.page.planCarry(args),
  });
  actions.register({
    name: "draft_sighting",
    description: "Fill in the notice form for a water the person saw themselves. Call it only when the visitor asks to update a notice and gave the state, the day and a name. Pins nothing. Returns a draft number.",
    effect: "write",
    inputSchema: obj({
      water: { type: "string", enum: App.EDITABLE, description: "cole is Cole Spring, saddle is Saddle Hut, juniper is Juniper Creek." },
      state: { type: "string", enum: ["flowing", "slow", "dry"], description: "What it was when they looked." },
      seen_on: { type: "string", format: "date", description: "Day they saw it, YYYY-MM-DD. website_read_trail gives today's date." },
      seen_by: { type: "string", minLength: 1, maxLength: 60, description: "Name to sign with." },
      note: { type: "string", maxLength: 700, description: "Only if they gave a new note. Their own words." },
    }, ["water", "state", "seen_on", "seen_by"]),
    execute: (args) => App.page.draftSighting(args),
  });
  actions.register({
    name: "publish_sighting",
    description: "Pin the current draft up as the water's notice. Call website_draft_sighting first and pass its draft number. The page asks the person to confirm that they saw the water themselves.",
    effect: "irreversible",
    inputSchema: obj({ draft: { type: "integer", minimum: 1, description: "The draft number from website_draft_sighting." } }, ["draft"]),
    execute: (args) => App.page.publishSighting(args),
  });
};
