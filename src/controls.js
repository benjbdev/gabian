// Moving through the city: free flight and walking.
import * as THREE from 'three';
import { minHeight, keepIn } from './zone.js';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class Controls extends EventTarget {
  constructor(cam, world, el) {
    super(); this.cam = cam; this.w = world; this.el = el; this.keys = new Set(); this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.ty = 0; this.tp = 0; this.mode = 'fly'; this.gear = 1; this.stick = { x: 0, y: 0, up: 0, run: false }; this.enabled = false; this.bob = 0; this.speed = 0; this.trip = null; this.onGround = false; this.colliders = [];
    const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
    addEventListener('keydown', e => { if (typing(e) || e.metaKey || e.ctrlKey && e.code !== 'ControlLeft' || e.altKey) return; if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.dispatchEvent(new CustomEvent('key', { detail: e })); } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    let drag = null; el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: 0 }; el.focus(); });
    addEventListener('pointermove', e => { if (document.pointerLockElement === el) this.look(e.movementX, e.movementY, .0034); else if (drag && e.pointerId === drag.id) { this.look(-(e.clientX - drag.x), -(e.clientY - drag.y), .0055); drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; } });
    addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) { if (drag.moved < 5 && this.enabled && document.pointerLockElement !== el) Promise.resolve(el.requestPointerLock?.()).catch(() => {}); drag = null; } });
    el.addEventListener('wheel', e => { e.preventDefault(); this.gear = clamp(this.gear * Math.exp(-e.deltaY * .0012), .2, 6); this.dispatchEvent(new CustomEvent('gear')); }, { passive: false }); el.addEventListener('contextmenu', e => e.preventDefault());
  }
  look(dx, dy, k) { if (!this.enabled && !this.trip) return; this.ty -= dx * k; this.tp = clamp(this.tp - dy * k, -1.54, 1.54); if (this.trip && Math.abs(dx) + Math.abs(dy) > 2 && this.trip.skippable) this.cancelTrip(); }
  place(x, y, z, yaw, pitch) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = this.ty = yaw; this.pitch = this.tp = pitch; this.sync(); }
  floor(x, z, y) { let g = this.w.ground(x, z); if (this.w.sea(x, z) < 0 && g < 3) g = Math.min(g, -.4); const r = this.w.roof(x, z); return r > -50 && y > r - 1.3 ? Math.max(g, r) : g; }
  setMode(m) { if (m === this.mode) return; this.mode = m; if (m === 'fly') this.vel.y = Math.max(this.vel.y, 5); this.dispatchEvent(new CustomEvent('mode')); }
  /** Glide along a smooth arc to a view. */
  travel(to, secs, done, arc = 0, skippable = true) { this.trip = { a: this.pos.clone(), ya: this.yaw, pa: this.pitch, b: new THREE.Vector3(to.x, to.y, to.z), yb: this.yaw + Math.atan2(Math.sin(to.yaw - this.yaw), Math.cos(to.yaw - this.yaw)), pb: to.pitch, t: 0, secs, done, arc, skippable }; this.vel.set(0, 0, 0); }
  cancelTrip() { const t = this.trip; if (!t) return; this.trip = null; this.ty = this.yaw; this.tp = this.pitch; t.done?.(true); }
  axis() { const k = c => this.keys.has(c) ? 1 : 0; let pad = [0, 0, 0, 0, 0, 0]; const g = navigator.getGamepads?.()[0]; if (g) { const d = v => Math.abs(v) < .14 ? 0 : v; pad = [d(g.axes[0] || 0), -d(g.axes[1] || 0), d(g.axes[2] || 0), d(g.axes[3] || 0), (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0), g.buttons[0]?.pressed ? 1 : 0]; }
    return { x: clamp(k('KeyD') - k('KeyA') + this.stick.x + pad[0], -1, 1), y: clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') + this.stick.y + pad[1], -1, 1), turn: k('ArrowLeft') - k('ArrowRight') - pad[2] * 1.4, tilt: k('PageUp') - k('PageDown') - pad[3], up: clamp(k('Space') + k('KeyE') - k('KeyQ') - k('KeyC') - k('ControlLeft') + this.stick.up + pad[4] + pad[5], -1, 1), run: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.stick.run }; }
  walls(r, y) {                                              // push out of the walls beside the walker
    const p = this.pos; for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = this.w.tile(p.x + i * r * 2, p.z + j * r * 2); if (!t || !t.F || (i || j) && t === this.w.tile(p.x, p.z)) continue; const F = t.F;
      for (let k = 0; k < F.length; k += 9) { const ax = F[k], az = F[k + 1], bx = F[k + 2], bz = F[k + 3]; if (p.x < Math.min(ax, bx) - r || p.x > Math.max(ax, bx) + r || p.z < Math.min(az, bz) - r || p.z > Math.max(az, bz) + r || y > F[k + 5] - .3 || y + 1.7 < F[k + 6]) continue;
        const dx = bx - ax, dz = bz - az, u = clamp(((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz), 0, 1), qx = p.x - ax - dx * u, qz = p.z - az - dz * u, d = Math.hypot(qx, qz); if (d < r) { const l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, s = qx * nx + qz * nz; if (s > -r * .8) { p.x += nx * (r - s); p.z += nz * (r - s); } } } } }
  sync() { this.cam.position.copy(this.pos); this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
  update(dt) {
    if (this.trip) { const t = this.trip; t.t += dt / t.secs; const a = this.axis(); if (t.skippable && (a.x || a.y || a.up)) { this.cancelTrip(); } else { const u = clamp(t.t, 0, 1), e = u * u * u * (u * (u * 6 - 15) + 10), was = this.pos.clone(); this.pos.lerpVectors(t.a, t.b, e); this.pos.y += Math.sin(Math.PI * e) * t.arc; this.yaw = this.ty = t.ya + (t.yb - t.ya) * Math.min(1, e * 1.0); this.pitch = this.tp = t.pa + (t.pb - t.pa) * e - Math.sin(Math.PI * e) * Math.min(.35, t.arc / 1500); const f = this.floor(this.pos.x, this.pos.z, 1e9) + 1.7; if (this.pos.y < f) this.pos.y = f; this.speed = this.pos.distanceTo(was) / Math.max(dt, 1e-3); this.sync(); if (t.t >= 1) { this.trip = null; t.done?.(false); } return; } }
    if (!this.enabled) { this.sync(); return; }
    const a = this.axis(); this.ty += a.turn * dt * 2.4; this.tp = clamp(this.tp + a.tilt * dt * 1.6, -1.54, 1.54); const s = 1 - Math.exp(-dt * 34); this.yaw += (this.ty - this.yaw) * s; this.pitch += (this.tp - this.pitch) * s;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), f = new THREE.Vector3(-sy, 0, -cy), r = new THREE.Vector3(cy, 0, -sy), v = new THREE.Vector3(), was = this.pos.clone(), p = this.pos;
    if (this.mode === 'fly') {
      const g = Math.max(0, p.y - Math.max(this.w.ground(p.x, p.z), .5)), sp = (20 + Math.min(g, 900) * .95) * this.gear * (a.run ? 3.2 : 1);
      f.multiplyScalar(Math.cos(this.pitch)); f.y = Math.sin(this.pitch); v.addScaledVector(f, a.y).addScaledVector(r, a.x); v.y += a.up * .8; if (v.lengthSq() > 1) v.normalize(); v.multiplyScalar(sp);
      this.vel.lerp(v, 1 - Math.exp(-dt * (v.lengthSq() > 1 ? 5.5 : 4.5))); const n = Math.max(1, Math.ceil(this.vel.length() * dt / 1.5));
      for (let i = 0; i < n; i++) { const st = this.vel.clone().multiplyScalar(dt / n), hit = (x, y, z) => this.w.roof(x, z) > y - 1 || this.colliders.some(c => Math.hypot(x - c.x, z - c.z) < c.r && y < c.top); if (!hit(p.x, p.y, p.z)) { if (hit(p.x + st.x, p.y + st.y, p.z)) st.x = 0; if (hit(p.x + st.x, p.y + st.y, p.z + st.z)) st.z = 0; if (hit(p.x + st.x, p.y + st.y, p.z + st.z)) st.y = Math.max(0, st.y); } else if (p.y > this.w.roof(p.x, p.z) - 3) p.y += dt * 6; p.add(st); }
      const lo = Math.max(this.w.ground(p.x, p.z), .5) + 1.4 + minHeight(p.x, p.z); if (p.y < lo) { p.y += (lo - p.y) * Math.min(1, dt * 12); this.vel.y = Math.max(0, this.vel.y); } p.y = Math.min(p.y, 5200); p.x = clamp(p.x, -9000, 9000); p.z = clamp(p.z, -9000, 9000);
    } else {
      const sp = 6.5 * Math.min(3, Math.max(.4, this.gear)) * (a.run ? 2.4 : 1); v.addScaledVector(f, a.y).addScaledVector(r, a.x); if (v.lengthSq() > 1) v.normalize(); v.multiplyScalar(sp); const k = 1 - Math.exp(-dt * (this.onGround ? 11 : 2)); this.vel.x += (v.x - this.vel.x) * k; this.vel.z += (v.z - this.vel.z) * k;
      const eye = 1.68, feet = () => p.y - eye; let fl = this.floor(p.x, p.z, feet()); const h = feet() - fl;
      this.vel.y = h > 30 ? Math.max(this.vel.y - 30 * dt, -Math.max(14, h * 1.3)) : h > 6 ? this.vel.y + (-Math.max(9, h * 1.3) - this.vel.y) * Math.min(1, dt * 5) : this.vel.y - 18 * dt;
      if (this.onGround && a.up > 0) { this.vel.y = 6.2; this.onGround = false; }
      p.x += this.vel.x * dt; p.z += this.vel.z * dt; keepIn(p); this.walls(.42, feet()); for (const c of this.colliders) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < c.r + .4 && p.y < c.top) { p.x = c.x + (p.x - c.x) / d * (c.r + .4); p.z = c.z + (p.z - c.z) / d * (c.r + .4); } }
      fl = this.floor(p.x, p.z, feet()); if (this.w.sea(p.x, p.z) < -1 && fl < 0 && feet() < 1.2) { if (this.w.sea(was.x, was.z) >= -1) { p.x = was.x; p.z = was.z; } fl = Math.max(fl, .1); }
      p.y += this.vel.y * dt; if (feet() <= fl || this.onGround && feet() - fl < .5 && this.vel.y <= 0) { const y = fl + eye; p.y += (y - p.y) * (y > p.y ? Math.min(1, dt * 16) : Math.min(1, dt * 22)); if (p.y < y - .6) p.y = y - .6; this.vel.y = 0; this.onGround = true; } else this.onGround = false;
      const m = Math.hypot(this.vel.x, this.vel.z); if (this.onGround) this.bob += m * dt * 1.55;
    }
    this.speed = p.distanceTo(was) / Math.max(dt, 1e-3); this.sync(); if (this.mode === 'walk' && this.onGround) { const m = Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 4); this.cam.position.y += Math.sin(this.bob * 2) * .028 * m; }
  }
}
