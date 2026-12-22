// What a gabian sets out to do. Three at a time, drawn at random; each counts the things that happen in the game.
export const PLACES = {
  ombriere: { x: 627.6, y: 10.5, z: -696.3, label: 'L’Ombrière' }, mairie: { x: 276, y: 31, z: -872, label: 'Hôtel de Ville' }, garde: { x: 411, y: 208, z: 485, label: 'La Bonne Mère' }, sardine: { x: -232, y: 9, z: -632, label: 'A smell of sardine…' },
};
const L = (id, text, goal, pts, secs, on, place) => ({ id, text, goal, pts, secs, on, place });
const when = (f, k = 1) => d => f(d) ? k : 0;
export const MISSIONS = [
  L('frites', 'Steal fries 5 times', 5, 250, 25, { steal: when(d => d.type === 'frites' || d.type === 'chips') }),
  L('voitures', 'Repaint 3 cars', 3, 300, 25, { hit: when(d => d.kind === 'car') }),
  L('pique', 'Hit someone in a dive', 1, 250, 20, { hit: when(d => d.kind === 'person' && d.dive) }),
  L('poubelles', 'Rip open 2 bin bags', 2, 200, 20, { bin: () => 1 }),
  L('table', 'Land on a terrace table', 1, 150, 15, { land: when(d => d.table) }),
  L('sursaut', 'Make 10 people jump', 10, 250, 20, { scare: d => d.n }),
  L('ombriere', 'Fly under the Ombrière', 1, 250, 20, { under: () => 1 }, 'ombriere'),
  L('mat', 'Perch on a mast', 1, 150, 15, { land: when(d => d.mast) }),
  L('rase', 'Skim the water for 5 seconds', 5, 200, 15, { skim: d => d.dt }),
  L('mairie', 'Land on the roof of the Hôtel de Ville', 1, 200, 20, { land: when(d => d.mairie) }, 'mairie'),
  L('garde', 'Pay the Bonne Mère a visit', 1, 350, 45, { garde: () => 1 }, 'garde'),
  L('sardine', 'Find the sardine that blocked the port', 1, 400, 35, { sardine: () => 1 }, 'sardine'),
  L('glaces', 'Pinch 3 ice creams', 3, 250, 25, { steal: when(d => d.type === 'glace' || d.type === 'sorbet') }),
  L('peche', 'Catch 3 fresh fish', 3, 250, 25, { steal: when(d => d.type === 'poisson') }),
  L('nez', 'Steal 3 plates from under a nose', 3, 250, 20, { steal: when(d => d.occupied) }),
  L('bouille', 'Taste a proper bouillabaisse', 1, 300, 25, { steal: when(d => d.type === 'bouillabaisse') }),
  L('combo', 'Raise the chaos to ×5', 1, 300, 20, { combo: when(d => d.n >= 5) }),
  L('eclair', 'Steal a meal at over 60 km/h', 1, 200, 15, { steal: when(d => d.speed > 16.7) }),
  L('altitude', 'Hit a target from over 25 m up', 1, 300, 20, { hit: when(d => (d.kind === 'person' || d.kind === 'car') && d.height > 25) }),
  L('terrasse', 'Decorate 3 terraces', 3, 200, 20, { hit: when(d => d.kind === 'terrace') }),
  L('mains', 'Snatch 2 snacks from people’s hands', 2, 250, 20, { steal: when(d => d.hand) }),
];
export function makeMissions(ui, reward) {
  let live = [], seen = [], t = 0; const api = { done: 0, get live() { return live; }, reset, event, update, force };
  const show = () => ui.missions?.(live.map(m => ({ id: m.id, text: m.text, progress: Math.min(m.goal, Math.floor(m.n + 1e-6)), goal: m.goal, done: m.done })));
  function draw() { const o = MISSIONS.filter(m => !seen.includes(m.id) && !live.some(l => l.id === m.id) && !(m.place && live.some(l => l.place && !l.done))); if (!o.length) { seen = []; return draw(); } return take(o[Math.random() * o.length | 0]); }
  function take(m) { seen.push(m.id); if (m.place) { const p = PLACES[m.place]; ui.marker?.(m.id, p, p.label); } return { ...m, n: 0, done: false, gone: 0 }; }
  function clear() { for (const m of live) if (m.place) ui.unmarker?.(m.id); live = []; }
  function reset(on = true) { clear(); seen = []; api.done = 0; if (on) while (live.length < 3) live.push(draw()); show(); }
  function force(id) { const m = MISSIONS.find(m => m.id === id); if (m && !live.some(l => l.id === id)) { if (live[0]?.place) ui.unmarker?.(live[0].id); live[0] = take(m); show(); } }
  function event(name, d) { let ch = false; for (const m of live) { if (m.done || !m.on[name]) continue; const k = m.on[name](d); if (!k) continue; m.n += k; ch = true; if (m.n >= m.goal - 1e-6) { m.done = true; m.gone = 2.6; api.done++; if (m.place) ui.unmarker?.(m.id); reward(m); } } if (ch) show(); }
  function update(dt) { let ch = false; live = live.map(m => { if (!m.done || (m.gone -= dt) > 0) return m; ch = true; return null; }).filter(Boolean); while (ch && live.length < 3) live.push(draw()); if (ch) show(); }
  return api;
}
