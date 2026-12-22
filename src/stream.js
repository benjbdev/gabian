// Pictures reach the graphics card a strip at a time: one big picture handed over at once stops the game for 30 to 130 ms.
const jobs = []; let gl = null;
/** Queues a texture made from an ImageBitmap, or a DataArrayTexture of bytes; resolves with it once all of it is there. Until then it should not be drawn with. */
export const stream = t => new Promise(ok => { jobs.push({ t, ok, y: -1 }); });
/** Once a frame: hands over up to `bytes` of what waits. */
export function pump(r, bytes = 2.2e6) {
  gl ||= r.getContext(); const st = r.state;
  while (jobs.length && bytes > 0) {
    const j = jobs[0], { t } = j, b = t.image, w = b?.width, h = b?.height, deep = t.isDataArrayTexture, T = deep ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D; if (!w) { jobs.shift(); j.ok(t); continue; }
    if (j.y < 0) { t.source.dataReady = false; t.needsUpdate = true; r.initTexture(t); t.source.dataReady = true; j.y = 0; bytes -= w * h * .2; continue; }                    // room for it, still empty
    st.activeTexture(gl.TEXTURE0); st.bindTexture(T, r.properties.get(t).__webglTexture, gl.TEXTURE0);
    st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); st.pixelStorei(gl.UNPACK_ALIGNMENT, 4); let done;
    if (deep) { gl.texSubImage3D(T, 0, 0, 0, j.y, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, b.data, j.y * w * h * 4); bytes -= w * h * 4; done = ++j.y >= b.depth; }
    else { const n = Math.min(h - j.y, Math.max(16, Math.floor(bytes / w / 4))); st.pixelStorei(gl.UNPACK_SKIP_ROWS, j.y); gl.texSubImage2D(T, 0, 0, j.y, w, n, gl.RGBA, gl.UNSIGNED_BYTE, b); st.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); j.y += n; bytes -= w * n * 4; done = j.y >= h; }
    if (done) { if (t.generateMipmaps) gl.generateMipmap(T); st.unbindTexture(); jobs.shift(); j.ok(t); }
  }
}
/** Runs a generator for a few milliseconds each time it is asked; true once it has come to its end. */
export const slices = (gen, ms = 6) => () => { const t = performance.now(); let q; do q = gen.next(); while (!q.done && performance.now() - t < ms); return q.done; };
