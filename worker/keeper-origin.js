// Gives the Ninemile Tank sample its own web origin, so the demo crosses a real site
// boundary. It serves the files of water/ninemile/ from this repository's Pages site.
const HOME = "https://didrod205.github.io/last-seen-flowing/water/ninemile";
export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Read only.", { status: 405 });
    const r = await fetch(HOME + (pathname === "/" ? "/index.html" : pathname), { cf: { cacheTtl: 60 } });
    const headers = new Headers({ "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" });
    headers.set("Content-Type", r.headers.get("Content-Type") || "application/octet-stream");
    return new Response(r.ok ? r.body : "Not found", { status: r.ok ? 200 : 404, headers });
  },
};
