import * as THREE from 'three';
import { U, setHour, makeNoise, Shadows } from './shading.js';
import { makeFar } from './ground.js';
import { makeSea, makeSky, addWake } from './seasky.js';
import { World } from './world.js';
import { load } from './format.js';
import { Post } from './post.js';
import { Controls } from './controls.js';
import { Trees } from './trees.js';
import { makeLandmarks } from './landmarks.js';
import { makeBoats } from './boats.js';
import { makeStreet } from './street.js';
import { makeVehicles } from './vehicles.js';
import { makePeople } from './people.js';
import { makeGull, makeFlock } from './gull.js';
import { makeGame } from './game.js';
import { makeUI } from './ui.js';
import { makeSound } from './sound.js';
import { makeMusic } from './music.js';
import { outside } from './zone.js';
import { makeRelief } from './facadekit.js';
import { makePhotoWalls } from './photo.js';
import { pump } from './stream.js';
import { makeWarm } from './warm.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true }); renderer.autoClear = false; renderer.info.autoReset = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .15, 90000); scene.matrixWorldAutoUpdate = true;
makeNoise(renderer);
const tex = (u, srgb) => new Promise((ok, no) => { const l = new THREE.ImageBitmapLoader(); l.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); l.load('./data/' + u, b => { const t = new THREE.Texture(b); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = !!srgb; t.minFilter = srgb ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; ok(t); }, undefined, no); });
const [city, over, sea, far] = await Promise.all([load('./data/city.bin'), tex('city.webp', true), tex('sea.png'), tex('far.webp', true)]);
const blank = new THREE.DataTexture(new Uint8Array([200, 200, 255, 0]), 1, 1); blank.needsUpdate = true;
const shadows = new Shadows(renderer), post = new Post(renderer), world = new World(scene, renderer, shadows, city, { city: over, sea, blank });
{ const c = document.createElement('canvas'); c.width = sea.image.width; c.height = sea.image.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(sea.image, 0, 0); world.seaMap = { a: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }; }
const trees = new Trees(scene, world, shadows, city.sec.pa);
const marks = makeLandmarks(scene, shadows, city, world);
const boats = makeBoats(scene, shadows, city.sec.bo, city.sec.pi, world);
const street = makeStreet(scene, world, shadows), vehicles = makeVehicles(scene, world, shadows, city, street);
const seaMesh = makeSea({ value: sea }, { value: over }); scene.add(makeSky(), makeFar(city.sec.fh, far), seaMesh);
const ctl = new Controls(cam, world, canvas); ctl.colliders = street.colliders; window.M = { street, ctl, world, U, setHour, renderer, cam, post, scene, THREE, shadows };
makePhotoWalls(scene, renderer).then(g => { M.photo = g; }, e => console.error('photo walls', e));
ctl.place(-1700, 330, 1250, -1.05, -.28); ctl.enabled = true;
const relief = makeRelief({ scene, shadows, world, street }); const people = makePeople(scene, shadows, world, street), gull = makeGull({ scene, shadows, world, street, ctl, cam, el: canvas }), sound = makeSound(), ui = makeUI({ city, cam, canvas });
gull.surfaces.push(boats.surface); gull.surfaces.push(marks.surface); gull.ceiling = marks.ceiling; gull.addEventListener('splash', () => addWake(gull.pos.x, gull.pos.z, 1)); gull.addEventListener('skim', e => addWake(e.detail.x, e.detail.z, e.detail.strength)); gull.addEventListener('rush', () => sound.whoosh?.()); const flock = makeFlock({ scene, shadows, world, street }); const game = makeGame({ scene, shadows, world, street, vehicles, people, gull, flock, ctl, cam, city, ui, sound }); const music = makeMusic(sound), tune = { mode: null, chaos: 1, timeLeft: 180, rush: 0 }; Object.assign(M, { vehicles, people, gull, flock, sound, music, ui, game }); 
// on-screen buttons to the bird
const was = {}; function touch() { const t = ui.touch, s = gull.stick; if (!t || !s) return; if (!gull.active && ui.mode === 'explore' && ctl.stick) Object.assign(ctl.stick, { x: t.x, y: t.y, up: (t.flap ? 1 : 0) - (t.dive ? 1 : 0) }); s.x = t.x; s.y = t.y; s.flap = t.flap; s.dive = t.dive; if (gull.active) for (const k of ['poop', 'cry']) { if (t[k] && !was[k]) gull[k]?.(); was[k] = t[k]; } }
const q = new URLSearchParams(location.search);
if (q.has('play')) game.start(); else if (!q.has('free') && !q.has('film')) game.title();
ctl.addEventListener('key', e => { if (e.detail.code === 'KeyF' && !gull.active && outside(ctl.pos.x, ctl.pos.z) < 0) ctl.setMode(ctl.mode === 'fly' ? 'walk' : 'fly'); });
let hour = 20.2; setHour(hour); let moved = true; M.hour = h => { hour = h; setHour(h); moved = true; };
function size() { const d = Math.min(devicePixelRatio, 2) * (M.scale || 1); renderer.setPixelRatio(d); renderer.setSize(innerWidth, innerHeight, false); post.size(Math.round(innerWidth * d), Math.round(innerHeight * d)); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); } addEventListener('resize', size); size();
const warm = M.warm = makeWarm(renderer, scene); let last = performance.now(); const dir = new THREE.Vector3();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; requestAnimationFrame(frame); if (!M.hold) tick(dt);
}
function tick(dt) {
  U.uTime.value += dt; ctl.update(dt); people.update(ctl.pos, dt); touch(); game.update(dt); tune.mode = game.mode && ui.state === 'pause' ? 'pause' : game.mode; tune.chaos = 1 + game.S.chaos; tune.timeLeft = game.S.time; tune.rush = gull.active ? gull.rush : 0; music.update(dt, tune); flock.update(ctl.pos, dt); world.update(ctl.pos); trees.update(ctl.pos); boats.update(ctl.pos); street.update(ctl.pos, dt); vehicles.update(ctl.pos, dt); relief.update(ctl.pos); marks.tick(U.uTime.value);
  const h = Math.max(1.5, ctl.pos.y - Math.max(.5, world.ground(ctl.pos.x, ctl.pos.z))); cam.near = Math.min(4, .12 + h * .01); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uEye.value.copy(cam.position); seaMesh.position.x = cam.position.x; seaMesh.position.z = cam.position.z;
  post.rush = gull.active ? gull.rush * (M.rush ?? .38) : 0; cam.getWorldDirection(dir); pump(renderer, gull.active ? 2.2e6 : 4e6); warm.update(); renderer.info.reset(); shadows.update(scene, cam.position, dir, h, moved); moved = false; post.render(scene, cam); M.frames = (M.frames || 0) + 1;
}
requestAnimationFrame(frame);
M.tick = tick;                                       // lets a recording step the scene frame by frame (set M.hold)
