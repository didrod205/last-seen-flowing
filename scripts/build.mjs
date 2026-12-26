// Builds the networks and the sample keeper pages with the challenge repository's own
// builder. Usage: AGENTIC_WEB=<path to cognizant-ai-labs/agentic-web> node scripts/build.mjs
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Kit } from "../js/kit.js";
import { Notice } from "../js/notice.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tool = join(process.env.AGENTIC_WEB || join(root, "../spec_repo"), "skills/agentify-website/scripts/build_network.mjs");
const build = (dir, net) => { const out = execFileSync(process.execPath, [tool, join(dir, `${net}.hocon`), "--manifest", join(dir, "agent-manifest.json")], { encoding: "utf8" }); console.log(out.split("\n").filter((l) => /error|warn/i.test(l)).join("\n")); };
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const put = (p, body) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };

// 1. The template: keeper sources, the shared rules, styles, fonts and the runtime.
const tpl = join(root, "keeper-template"), tmp = join(root, ".tpl");
for (const d of [tpl, tmp]) rmSync(d, { recursive: true, force: true });
cpSync(join(root, "keeper-src"), tmp, { recursive: true });
for (const f of ["js/notice.js", "js/guard.js", "styles.css", "favicon.svg", "LICENSE"]) { mkdirSync(dirname(join(tmp, f)), { recursive: true }); cpSync(join(root, f), join(tmp, f)); }
for (const d of ["fonts", "runtime"]) cpSync(join(root, d), join(tmp, d), { recursive: true });
build(tmp, "zzkeepernet");
const list = walk(tmp).map((p) => relative(tmp, p)).filter((p) => !p.endsWith(".DS_Store"));
const stored = (p) => p.replace(/^\./, "dot-");
for (const p of list) put(join(tpl, stored(p)), readFileSync(join(tmp, p)));
writeFileSync(join(tpl, "files.json"), JSON.stringify(list.map(stored)));
rmSync(tmp, { recursive: true });

// 2. The sample keepers, made by the same code as the kit's download.
const samples = JSON.parse(readFileSync(join(root, "scripts/samples.json"), "utf8"));
const router = JSON.parse(readFileSync(join(root, "agent-manifest.json"), "utf8")).llm_router;
rmSync(join(root, "water"), { recursive: true, force: true });
for (const [dir, raw] of Object.entries(samples)) {
  const parsed = Notice.parse(raw); if (!parsed.ok) throw new Error(`${dir}: ${parsed.problems}`);
  const files = await Kit.files(parsed.notice, async (p) => readFileSync(join(tpl, p)), list.map(stored));
  delete files[".nojekyll"]; delete files["PUBLISH.md"];
  files["water.json"] = JSON.stringify({ version: 1, ...raw }, null, 2) + "\n";
  // The sample pages use the demo's own free helper. A downloaded page never does.
  const m = JSON.parse(files["agent-manifest.json"]); m.llm_router = router; files["agent-manifest.json"] = JSON.stringify(m, null, 2);
  const at = join(root, "water", dir);
  for (const [p, b] of Object.entries(files)) put(join(at, p), b);
  build(at, Kit.networkName(raw.place));
}

// 3. The trail desk.
build(root, "trail_desk");
console.log("built", Object.keys(samples).length, "keepers,", list.length, "template files");
