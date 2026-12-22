// The music of a round: 8-bar blocks at 120 BPM in five layers that start on the same sample, more of them the wilder it gets. Files: public/music, made by game_trap.py (see its CREDITS.txt).
// Each block is 16 s plus a tail that rings over the next one, so nothing has to loop inside a file. Shares the AudioContext, the mute and the pauses of sound.js.
const LEN = 16, SLOT = 18.5, LEAD = .5, TICK = .05, KEY = 'gabian.music', VOL = 'gabian.musicVolume', BASE = .3;
const FILES = { bed: 'AHK', beat: 'AHK', lead: 'ABHIK', voice: 'AHIK', gull: 'HIK', hits: '' }, LAYERS = ['bed', 'beat', 'lead', 'voice', 'gull'], SAME = { B: 'A', I: 'H' };   // a verse shares its bed and beat, so does a hook
const HITS = { steal: [.5, 2], splat: [2.5, 2], mission: [4.5, 2.5], combo: [7, 2], end: [9, 5] }, HL = { steal: .5, splat: .6, mission: .55, combo: .45, end: .8 }, WAIT = { steal: 1.4, splat: 1.4, mission: 1, combo: 2, end: 0 };
const SONG = { title: 'AKHK', explore: 'AKBKHK', play: 'ABHIAKHI', last: 'HI' };   // title and explore hear little more than the bed
const MIX = { title: [2.1, 0, 0, 0, 0], explore: [1.9, 0, .35, 0, 0], play: [[1.3, .6, 0, 0, 0], [1.15, .85, .75, 0, 0], [1, .95, .95, 0, .8], [.9, 1, 1, .85, .9], [.9, 1, 1.05, 1.05, 1]] };
const DUCK = { cry: .5, splat: .5, shout: .6, splash: .65, munch: .6 };

/** sound: what makeSound() returns. Loads nothing until the game runs, starts at the first gesture (sound.js unlocks the audio). */
export function makeMusic(sound, { base = './music/', wait = 90 } = {}) {
  let ctx = null, on = true, volume = 1, N = null, loading = false, frames = 0, playing = false, at = 0, order = '', idx = 0, live = [], bye = null, mode = '', chaos = 1, last = false, paused = false, rush = 0, want = 0, hold = 0, out = -1, silent = 0, endAt = 0; const buf = {}, off = {}, said = {}, data = {}, tgt = [0, 0, 0, 0, 0];
  try { on = localStorage.getItem(KEY) !== '0'; const v = parseFloat(localStorage.getItem(VOL)); if (v >= 0 && v <= 1) volume = v; } catch { /* private window */ }
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

  // ------------------------------------------------------------------ files: fetched one after the other once frames flow, decoded off the main thread
  async function load() {
    loading = true; for (const k in FILES) { try { if (!data[k] && !buf[k]) { const r = await fetch(new URL(`${base}${k}.m4a`, document.baseURI), { priority: 'low' }); if (!r.ok) throw Error(r.status); data[k] = await r.arrayBuffer(); } } catch (e) { console.warn('music', k, e); } } loading = false;
  }
  let decoding = false; async function decode() {
    decoding = true; for (const k in FILES) if (data[k] && !buf[k]) try {
      const b = await ctx.decodeAudioData(data[k]), d = b.getChannelData(0), n = b.sampleRate * .3 | 0; data[k] = null; let m = 0, p = 0; for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > m) { m = v; p = i; } }
      off[k] = m > .2 ? p / b.sampleRate - TICK : 0; buf[k] = b; if (playing) for (const e of live) if (e.on) join(e, LAYERS.indexOf(k));   // the tick tells how much padding this browser's decoder left in
    } catch (e) { data[k] = null; console.warn('music', k, e); } decoding = false;
  }

  // ------------------------------------------------------------------ the desk
  function build() {
    const g = v => { const n = ctx.createGain(); n.gain.value = v; return n; }, f = (t, v) => { const n = ctx.createBiquadFilter(); n.type = t; n.frequency.value = v; n.Q.value = .8; return n; };
    N = { mix: g(1), hp: f('highpass', 20), lp: f('lowpass', 20000), duck: g(1), out: g(0), lay: LAYERS.map(() => g(0)) }; for (const l of N.lay) l.connect(N.mix); N.mix.connect(N.hp).connect(N.lp).connect(N.duck).connect(N.out).connect(ctx.destination);
  }
  const ease = (p, v, t, tc) => p.setTargetAtTime(v, t, tc);

  // ------------------------------------------------------------------ the song: blocks laid end to end on the context's clock
  function join(e, i) { const k = LAYERS[i]; if (i < 0 || !buf[k] || e.has[i]) return; let b = FILES[k].indexOf(e.b); if (b < 0) b = FILES[k].indexOf(SAME[e.b]); if (b < 0) return; if (k !== 'bed' && k !== 'beat' && !FILES[k].includes(e.b)) return;
    const now = ctx.currentTime, late = Math.max(0, now + .02 - e.t); if (late >= SLOT - .1) return; const s = ctx.createBufferSource(); s.buffer = buf[k]; s.connect(e.g[i]); s.start(e.t + late, off[k] + LEAD + b * SLOT + late, SLOT - late); e.has[i] = s; }
  function block(b, t) { const e = { b, t, on: true, g: N.lay.map(l => { const g = ctx.createGain(); g.connect(l); return g; }), has: [] }; for (let i = 0; i < 5; i++) join(e, i); live.push(e); at = t; }
  function cut(t, tc = .04) { for (const e of live) { if (!e.on) continue; e.on = false; for (let i = 0; i < 5; i++) { ease(e.g[i].gain, 0, t, tc); try { e.has[i]?.stop(t + tc * 8); } catch { /* over already */ } } e.t = Math.min(e.t, t + tc * 8 + .1 - SLOT); } }
  const grid = (step, min = .03) => { const now = ctx.currentTime + min; return playing ? at + Math.ceil((now - at) / step) * step : now; };   // the next line of the beat
  function song(name, t) { cut(t); order = SONG[name]; idx = 0; playing = true; block(order[0], t); }
  function stop(tc = .12) { if (!playing) return; cut(ctx.currentTime, tc); playing = false; }
  function one(k, t) { if (!buf.hits) return; const s = ctx.createBufferSource(), g = ctx.createGain(), [a, d] = HITS[k]; s.buffer = buf.hits; g.gain.value = HL[k]; s.connect(g); g.connect(N.mix); s.start(t, off.hits + a, d); return g.gain; }
  function duck(to) { if (!N || !playing) return; const p = N.duck.gain, t = ctx.currentTime; p.cancelScheduledValues(t); ease(p, to, t, .015); ease(p, 1, t + .38, .16); }

  const api = {
    get on() { return on; }, set on(v) { on = !!v; save(KEY, on ? '1' : '0'); },
    get volume() { return volume; }, set volume(v) { volume = Math.min(1, Math.max(0, +v || 0)); save(VOL, volume); },
    get playing() { return playing; },
    /** A short accent on the next half beat (mission and combo: the next beat). kind: steal, splat, mission, combo. */
    hit(kind) { if (!N || !playing || !on || sound.muted || paused || mode !== 'play' || !HITS[kind] || kind === 'end') return; const t = grid(kind === 'mission' || kind === 'combo' ? .5 : .25); if (t < (said[kind] || 0)) return; said[kind] = t + WAIT[kind]; one(kind, t); },
    /** Every frame. s: { mode: 'title'|'play'|'explore'|'pause'|'over'|null, chaos: 1..5, timeLeft, rush: 0..1 } */
    update(dt, s) {
      if (!on || !s.mode) { if (N && out !== 0) { out = 0; ease(N.out.gain, 0, ctx.currentTime, .06); silent = 0; } if (playing && (silent += dt) > .5) stop(.02); if (ctx) sweep(); return; }
      if (frames < wait) { if (++frames === wait) load(); return; }
      if (!ctx) { if (!sound.ctx) return; ctx = sound.ctx; build(); } if (ctx.state !== 'running' && !api.offline) return;
      if (!decoding) for (const k in data) if (data[k]) { decode(); break; }
      if (!buf.bed) { if (!loading && !decoding && !('bed' in data)) load(); return; }
      const now = ctx.currentTime, p = s.mode === 'pause', md = p ? mode || 'play' : s.mode;
      // level and the pause
      const v = !on || !s.mode || sound.muted ? 0 : BASE * volume * (p ? .5 : 1) * (md === 'play' && last ? 1.12 : 1); if (v !== out) { out = v; ease(N.out.gain, v, now, .06); }
      if (p !== paused) { paused = p; ease(N.lp.frequency, p ? 480 : 20000, now, p ? .08 : .12); }
      // where we are in the game
      if (md !== mode) {
        const was = mode; mode = md; last = false; want = 0; hold = 0; said.end = 0;
        if (md === 'over' && playing) { const t = grid(.5); cut(t, .03); bye = one('end', t); playing = false; endAt = t + 4.5; }
        else if (md === 'over') endAt = now;
        else { endAt = 0; if (bye) { ease(bye, 0, now, .1); bye = null; } song(md, playing ? grid(.5) : now + .05); if (md === 'play' && was) one('combo', at); }
      }
      if (!playing) { if (endAt && now < endAt - .3) return; song(SONG[mode] ? mode : 'title', Math.max(endAt, now + .05)); endAt = 0; }
      if (mode === 'play') { const l = s.timeLeft < 30 || last && s.timeLeft < 36; if (l !== last) { last = l; const t = at + Math.ceil((now + .05 - at) / 8) * 8; if (l) { if (t < at + LEN) song('last', t); else { order = SONG.last; idx = -1; } } else { order = SONG.play; idx = 3; } } }
      if (now > at + LEN - 1) { if (now > at + LEN + SLOT) at = now + .05 - LEN; idx = (idx + 1) % order.length; block(order[idx], at + LEN); }   // a second ahead; catches up after a long stall
      // layers: open on the next beat, close late and slowly
      const c = Math.min(5, Math.max(1, s.chaos | 0 || 1)), lv = mode !== 'play' ? 0 : last ? 5 : c; if (lv !== chaos || !want) { if (lv >= chaos || !want) { if (lv > chaos && want && lv > 1 && !last) api.hit('combo'); chaos = lv; hold = 0; apply(); } else if ((hold += dt) > 5) { chaos = Math.max(lv, chaos - 1); hold = 0; apply(); } } else hold = 0;
      const r = paused ? 0 : Math.round(Math.min(1, s.rush || 0) * 8); if (r !== rush) { rush = r; ease(N.hp.frequency, 20 + r * r * 1.6, now, .07); }   // the burst of speed thins the bass out for a moment
      sweep();
    },
  };
  function apply() { const m = MIX[mode] || MIX.title, a = mode === 'play' ? m[chaos - 1] : m, t = want ? grid(.5) : Math.max(ctx.currentTime, endAt ? endAt - 4.4 : at); for (let i = 0; i < 5; i++) if (a[i] !== tgt[i] || !want) { ease(N.lay[i].gain, a[i], t, a[i] > tgt[i] ? .05 : .5); tgt[i] = a[i]; } want = 1; }
  function sweep() { if (live.length && ctx.currentTime > live[0].t + SLOT + .2) { const e = live.shift(); for (const g of e.g) g.disconnect(); } }
  // the game's own calls tell what happens: they duck the music and set the accents
  for (const k in DUCK) { const f = sound[k]; if (f) sound[k] = (...a) => { const d = k === 'shout' ? a[2] ?? 5 : k === 'munch' ? 0 : a[1] || 0; if (d < 40) duck(1 - (1 - DUCK[k]) / (1 + d / 25)); if (k === 'munch') api.hit('steal'); else if (k === 'splat' && d < 40) api.hit('splat'); return f(...a); }; }
  { const f = sound.ui; if (f) sound.ui = n => { if (n === 'mission') api.hit('mission'); return f(n); }; }
  return Object.assign(api, { debug: () => ({ mode, chaos, last, order, idx, block: order[idx], at, live: live.length, rush, paused, off, out, bufs: Object.keys(buf), tgt: [...tgt] }) });
}
