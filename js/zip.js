// A small ZIP writer. Deflates with the browser's own CompressionStream when it is there.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const deflate = async (b) => typeof CompressionStream === "undefined" ? null : new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());

export async function zip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], central = [];
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let at = 0;
  for (const [path, body] of Object.entries(files)) {
    const raw = typeof body === "string" ? enc.encode(body) : body, name = enc.encode(path);
    const small = await deflate(raw), use = small && small.length < raw.length, data = use ? small : raw;
    const head = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x0800], [4, use ? 8 : 0], [6, time], [8, date]].forEach(([o, v]) => head.setUint16(o, v, true));
    [[10, crc(raw)], [14, data.length], [18, raw.length]].forEach(([o, v]) => head.setUint32(o, v, true));
    head.setUint16(22, name.length, true);
    const h = new Uint8Array(head.buffer);
    parts.push(Uint8Array.of(80, 75, 3, 4), h, name, data);
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, at, true);
    central.push(Uint8Array.of(80, 75, 1, 2, 20, 0), h, new Uint8Array(tail.buffer), name);
    at += 30 + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0), end = new DataView(new ArrayBuffer(22)), count = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}
