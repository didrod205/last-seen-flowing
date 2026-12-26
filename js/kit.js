// Fills the keeper template and packs it. The sample pages are made by the same code.
import { Notice } from "./notice.js";
import { zip } from "./zip.js";

export class Kit {
  static networkName(place) {
    const base = place.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
    return /^[a-z]/.test(base) ? base : `water_${base || "notice"}`;
  }

  /** Put the name and network name into one template text file. */
  static fill(path, text, place, net) {
    const forJson = JSON.stringify(place).slice(1, -1);
    const forHtml = place.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    // The name also lands in the agent's instructions, so it may not carry template marks.
    const safe = path.endsWith(".html") ? forHtml : forJson;
    return text.replaceAll("zzkeepernet", net).replaceAll("ZZKEEPERNAME", () => safe);
  }

  static check(raw) {
    const place = Notice.clean(raw.place, 60);
    if (/[{}<>"\\]/.test(place)) return { ok: false, problems: ["Use only letters, numbers and simple marks in the name."] };
    return Notice.parse(raw);
  }

  static guide(place, net) {
    return `# ${place}: put this page online\n\n1. Make a new public repository on GitHub and upload everything in this folder, including .nojekyll and .well-known.\n2. In Settings, Pages, choose "Deploy from a branch", main, / (root).\n3. Open the address GitHub shows you. That is your water's page.\n4. Other agent sites call it at: <that address>${net}\n\nWhen you see the water again, edit water.json: change confirmed_on, state and confirmed_by, and commit. That is the whole job.\n\nCheck the page with the challenge's own script:\n\n    git clone https://github.com/cognizant-ai-labs/agentic-web\n    node agentic-web/conformance/check_site.mjs <that address>\n\nThe chat on your page asks each visitor for their own AI key. You never pay for it. The notice shows without any AI.\n`;
  }

  static async files(notice, read, list) {
    const net = Kit.networkName(notice.place), out = {};
    for (const path of list) {
      const target = path.replaceAll("zzkeepernet", net).replace(/^dot-/, ".");
      const body = await read(path);
      out[target] = /\.(html|json|js|hocon|css|svg|md)$/.test(path) && !path.startsWith("runtime/") ? Kit.fill(path, new TextDecoder().decode(body), notice.place, net) : body;
    }
    const { sample, ...fields } = notice;
    out["water.json"] = JSON.stringify({ version: 1, ...fields }, null, 2) + "\n";
    out[".nojekyll"] = "";
    out["PUBLISH.md"] = Kit.guide(notice.place, net);
    return out;
  }

  static save(blob, name) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  static wire() {
    const form = document.querySelector("#kit-form"), err = document.querySelector("#kit-error"), status = document.querySelector("#kit-status");
    form.elements.confirmed_on.value = Notice.today();
    const get = () => {
      const raw = Object.fromEntries(new FormData(form));
      raw.good_for_days = Number(raw.good_for_days);
      raw.seconds_per_litre = raw.seconds_per_litre ? Number(raw.seconds_per_litre) : null;
      const c = Kit.check(raw); err.textContent = c.ok ? "" : c.problems[0]; return c.ok ? c.notice : null;
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); const n = get(); if (!n) return;
      status.textContent = "Packing your page…";
      try {
        const base = new URL("keeper-template/", document.baseURI);
        const list = await (await fetch(new URL("files.json", base))).json();
        const load = async (p) => { const r = await fetch(new URL(p, base)); if (!r.ok) throw new Error(`${p} answered ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
        const paths = Array.isArray(list) ? list : list.files;
        const ready = new Map(paths.map((p) => [p, load(p)]));
        await Promise.all(ready.values());
        const read = (p) => ready.get(p) || load(p);
        const files = await Kit.files(n, read, list), net = Kit.networkName(n.place);
        const blob = await zip(Object.fromEntries(Object.entries(files).map(([p, b]) => [`${net}/${p}`, b])));
        Kit.save(blob, `${net}.zip`);
        status.textContent = `Saved ${net}.zip with ${Object.keys(files).length} files. PUBLISH.md inside has the four steps.`;
      } catch (error) { status.textContent = `The page could not be packed. ${error.message}`; }
    });
    document.querySelector("#kit-only").onclick = () => {
      if (!form.reportValidity()) return; const n = get(); if (!n) return;
      const { sample, ...fields } = n;
      Kit.save(new Blob([JSON.stringify({ version: 1, ...fields }, null, 2)], { type: "application/json" }), "water.json");
      status.textContent = "Saved water.json. Replace the one on your host with it.";
    };
  }
}
