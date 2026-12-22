// Where a wall has its floors, bays, windows and shops: numbers only, shared by the wall shader (facade.js), the relief (dress.js) and its worker.
const fr = x => x - Math.floor(x);
export const h1 = n => fr(Math.sin(n * 12.9898) * 43758.5453);
export const WALLS = ['e4d8c0', 'dcc094', 'e0c3aa', 'ebe4d6', 'd2c7b0', 'd6ab8c', 'e6d6ae', 'dcd1c0', 'cbbd9f', 'e5cdb6', 'efe9dc', 'cfa67c'];
export const SHUT = ['6f8794', '5f7560', '8a7a66', 'dcd8cc', '7d5a43', '94a9ae', '4c6272', 'a7a08f'];
export const BAY = [2.45, 3.2, 3.0, 3.0, 6, 9, 4.2], GFH = [3.9, 2.9, 3.1, 3.8, 4, 9, 5.5], FLR = [3.05, 2.9, 2.85, 3.3, 4, 9, 6];
export function layout(st, L, H) {
  let gf = GFH[st]; if (st === 0 && H < 6.6) gf = 3; const n = Math.max(1, Math.floor((L - .5) / BAY[st] + .5)), nf = Math.max(0, Math.floor((H - .45 - gf) / FLR[st] + .5)), fh = nf ? (H - .45 - gf) / nf : 0;
  return { gf, n, cw: L / n, nf, fh };
}
/** A steady chance for each window, the same here and in the shader: small numbers only, so that both round alike. */
export const hw = (c, f, a, b) => fr(fr(c * .618034 + f * .414214 + a * .137 + b * .0719) * 17.31);
export const shopFront = (s1, L, H, fl, st) => fl === 2 && (st === 0 || st === 2) && L > 3 && H > 5 && h1(s1 * 1.7 + 3) < (st === 0 ? .5 : .25);
