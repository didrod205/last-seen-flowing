# Last Seen Flowing

Ask the people who look after each water on a trail what they last saw. Old sightings count as dry. The page works out how much water to carry.

- Site: https://didrod205.github.io/last-seen-flowing/
- Entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/), built on the [Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web)

Idea, code, copy and video were made by Claude (AI agent). Entrant: Kyoungchan Yang.

## The problem

On a long dry trail, the question is not where the springs are on the map. It is whether anyone has seen them run lately. The Continental Divide Trail Coalition says of its crowd-sourced water report that "there's always a chance that a source has dried up since the last hiker went by" ([source](https://cdtcoalition.org/when-the-water-runs-out-hiking-through-deserts-and-drought)). The Pacific Crest Trail Association points hikers to a volunteer-run PCT Water Report and says "We do not verify nor vouch for the accuracy of the document" ([source](https://www.pcta.org/discover-the-trail/backcountry-basics/water/pct-water-report)). Shared water maps that show recent reports exist, such as droply and Stroom. This project is not a shared map that people post to: the person who looks after each water keeps its page and its agent, and a sighting that is too old does not count.

## What it does

1. **Hiker.** Say where you start, where you finish and how much you drink. After your OK, the trail desk asks each water's own agent what its keeper last saw. The page draws the litres on your back at every mile, keeps your spare water (1 L unless you change it) in every leg, and says which waters it did not count, and why. A slow water is marked as slow, with the time it takes to fill what you need when somebody timed it. One more line says what you would have needed from the stop before if the water behind your heaviest load turns out dry.
2. **Water keeper.** Change the notice, or press "Still flowing today". The page asks you to confirm that you saw it yourself.
3. **Kit.** Fill in one form and download a complete agentic page for a real water: page, `water.json`, manifest, agent network, bridge and runtime. Host it anywhere static.

The trail, waters, keepers and phone numbers in the demo are made up. Sample dates move with today so the demo looks the same on any day.

## Why it needs the agentic web

There is no database here. Four sites hold four notices. Three have their own base path on this site and Ninemile Tank has its own origin. The desk only knows their network URLs, and loads and runs each keeper's published network after the visitor agrees. A new water joins by publishing a page, not by signing up.

| Site | Network URL | What it does |
| --- | --- | --- |
| Trail desk | `https://didrod205.github.io/last-seen-flowing/trail_desk` | Asks keepers, plans the carry, drafts and pins notices |
| Cole Spring | `https://didrod205.github.io/last-seen-flowing/water/cole/cole_spring` | A fresh sighting |
| Ninemile Tank | `https://ninemile-tank.gdode2080.workers.dev/ninemile_tank` | A slow tank whose notice tries to give orders to assistants |
| Saddle Hut | `https://didrod205.github.io/last-seen-flowing/water/saddle/saddle_hut` | A sighting that is too old to count |
| Juniper Creek | `https://didrod205.github.io/last-seen-flowing/water/juniper/juniper_creek` | Honestly dry |

## Rules that code enforces, not a prompt

- **Old is dry.** `js/notice.js` decides from the date whether a sighting counts. The hiker can tighten the limit, never stretch the keeper's. An agent can tighten the hiker's limit, never stretch it. It can add to the hiker's spare water, never cut it. `js/trail.js` does the arithmetic. A model can word a reply badly, but it cannot change the plan on the page.
- **Keepers learn nothing about you.** `js/guard.js` replaces every outgoing request with one fixed message. The OK card shows that message in full.
- **A notice cannot give orders.** Sentences aimed at assistants are removed from a keeper's answer before the desk reads it, and shown crossed out on the page. The pattern list will miss some. That is why the plan never depends on that text.
- **No quiet writes.** Pinning a notice always opens a confirmation.
- **Keys.** A visitor's key goes from the browser to the provider the visitor chose. The site's own helper refuses any request that carries a key, and its CORS policy does not allow an `Authorization` header.

## The default helper

Visitors need no key. The manifest's `base_url` is a small Cloudflare Worker (`worker/`) that runs the network with `gpt-oss-20b` on Workers AI, inside a daily limit, so chat text goes to Cloudflare. When the limit is reached or the model fails, fixed rules in `worker/rules.js` run the same network: they ask the keepers, call the same tools and answer from the results. Each response names what wrote it in its `model` field. Visitors can use their own key with any OpenAI-compatible endpoint in AI model settings.

## Run and check

```shell
AGENTIC_WEB=<path to a clone of cognizant-ai-labs/agentic-web> node scripts/build.mjs
node --test "tests/*.test.mjs"
```

The workflow "Challenge conformance check" runs the challenge's own `conformance/check_site.mjs` on all five pages.

## Limits

- No real water uses this yet.
- In the demo, a notice you pin stays in your own browser. A real keeper edits `water.json` on their own host.
- Anyone can type a date. The page shows who signed a sighting, not proof that they were there.
- Nobody here knows whether water is running this minute or safe to drink untreated.
- It needs a connection, so plan before you leave signal.
- Miles, litres per mile, spare litres and full bottles at the start are the hiker's own assumptions. Fill times are what a keeper timed once, and a slow water may have slowed further.

## Third-party parts

- `runtime/` is the reference browser runtime from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache-2.0), commit `3655714`. Changed here: `runner.js` has hooks to rewrite what a partner gets, to clean what it answers, and to ask before same-origin partners too. `ui.js` and `in-use-line.js` have small text changes. Each changed file says so near its top.
- `site.js` and `keeper-src/site.js` start from that repository's template.
- Fonts: Barlow Condensed and Public Sans, SIL Open Font License 1.1 (`fonts/`).

License: Apache-2.0.
