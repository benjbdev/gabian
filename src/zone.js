// The part of the city finished to street level. Outside it one may only fly high.
export const ZONE = { x: 215, z: -650, hx: 500, hz: 340, r: 60 };
/** Metres outside the zone; negative inside. */
export function outside(x, z) { const { r } = ZONE, a = Math.abs(x - ZONE.x) - ZONE.hx + r, b = Math.abs(z - ZONE.z) - ZONE.hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; }
/** How far above the ground one must stay: nothing in the zone, rising to 75 m past its edge. */
export function minHeight(x, z) { const t = Math.min(1, Math.max(0, outside(x, z) / 110)), k = Math.min(1, Math.max(0, (Math.hypot(x - 424, z - 495) - 60) / 120)); return 75 * t * t * (3 - 2 * t) * (.1 + .9 * k * k * (3 - 2 * k)); }   // lower round the Bonne Mère, where one may perch
/** Pushes a walker back inside. */
export function keepIn(p) { const d = outside(p.x, p.z); if (d <= -1 || p.y > 150 && Math.hypot(p.x - 424, p.z - 495) < 60) return false; const e = .5, gx = outside(p.x + e, p.z) - outside(p.x - e, p.z), gz = outside(p.x, p.z + e) - outside(p.x, p.z - e), l = Math.hypot(gx, gz) || 1; p.x -= gx / l * (d + 1); p.z -= gz / l * (d + 1); return true; }
