// Reads the packed city files written by tools/build.py.
const K = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, i4: Int32Array, u4: Uint32Array, f4: Float32Array };
export async function load(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  let b = await r.arrayBuffer(); const m = new Uint8Array(b, 0, 2);
  if (m[0] === 0x1f && m[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new Uint32Array(b, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), sec = {};
  for (const k in head.s) { const [t, o, c] = head.s[k]; sec[k] = new K[t](b, 4 + n + o, c); }
  delete head.s; return { ...head, sec };
}
