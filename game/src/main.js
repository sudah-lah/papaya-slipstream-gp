// Papaya Slipstream GP — entry point. Wires keyboard, mouse and touch input
// to the race simulation, runs a fixed-step loop, routes race events to the
// procedural audio, and stages deterministic scenes for screenshots when the
// page is opened with ?shot=race|grid|drift|podium.

import { createRace, stepRace, useItem, setMessage } from './race.js';
import { sampleAt } from './track.js';
import { Renderer, VIEW_W, VIEW_H } from './render.js';
import { KartAudio } from './audio.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

const renderer = new Renderer(canvas);
const audio = new KartAudio();
let race = createRace(seed);
let mode = 'title'; // title -> race -> podium, plus pause
let paused = false;
let viewTime = 0;

const keys = new Set();
const touch = { left: false, right: false, gas: false, drift: false, item: false };
let showTouch = false;
let mouseSteer = 0;
let mouseGas = false;

function announce(message) {
  if (status) status.textContent = message;
}

function startRace(newSeed) {
  race = createRace(newSeed ?? (Math.floor(Math.random() * 1e9) + 1));
  mode = 'race';
  paused = false;
  renderer.snapCamera = true;
  audio.ensure();
  announce('Race started. Three laps against seven rival karts.');
}

function playerInput() {
  let steer = 0;
  if (keys.has('arrowleft') || keys.has('a') || touch.left) steer -= 1;
  if (keys.has('arrowright') || keys.has('d') || touch.right) steer += 1;
  if (steer === 0) steer = mouseSteer;
  const throttle = keys.has('arrowup') || keys.has('w') || touch.gas || mouseGas ? 1 : 0;
  const brake = keys.has('arrowdown') || keys.has('s') ? 1 : 0;
  const drift = keys.has('shift') || touch.drift;
  return { steer, throttle, brake, drift };
}

function handleEvents() {
  for (const event of race.events) {
    const isPlayer = event.kartId === 0;
    switch (event.type) {
      case 'beep': audio.beep(false); break;
      case 'go': audio.beep(true); announce('Go!'); break;
      case 'pickup': if (isPlayer) audio.pickup(); break;
      case 'driftBoost1': if (isPlayer) audio.boost(false); break;
      case 'driftBoost2': if (isPlayer) audio.boost(true); break;
      case 'nitro': if (isPlayer) audio.boost(true); break;
      case 'pad': if (isPlayer) audio.boost(false); break;
      case 'rocketFire': audio.rocket(); break;
      case 'hit':
        audio.hit();
        if (isPlayer) { renderer.shake = 1; announce('You were hit and spun out.'); }
        break;
      case 'shieldBlock': audio.shieldBlock(); break;
      case 'bump': if (isPlayer) { audio.bump(); renderer.shake = Math.max(renderer.shake, 0.35); } break;
      case 'lap': if (isPlayer) { audio.lap(event.lap >= 3); announce(`Lap ${event.lap} of 3.`); } break;
      case 'playerFinish':
        audio.finish();
        mode = 'podium';
        announce(`Finished ${event.place} of 8.`);
        break;
      default: break;
    }
  }
  race.events.length = 0;
}

// Fixed-step simulation (120 Hz substeps keep kart bumps stable).
let accumulator = 0;
let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  viewTime += dt;

  if (!shotMode && mode !== 'title' && !paused) {
    accumulator += dt;
    const step = 1 / 120;
    let guard = 0;
    while (accumulator >= step && guard < 24) {
      stepRace(race, step, playerInput());
      accumulator -= step;
      guard++;
    }
    handleEvents();
  } else if (mode === 'title') {
    race.time += dt; // idle animation for item boxes behind the title
  }

  const player = race.karts[0];
  audio.update(dt, player.speed / 585, player.drifting, mode === 'race' && !paused);
  renderer.draw(race, {
    mode: paused ? 'pause' : mode,
    time: viewTime,
    touch,
    showTouch,
    snapCamera: renderer.snapCamera,
  });
  renderer.snapCamera = false;
}

// ---- input ---------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  audio.ensure();
  if (key === 'enter' && mode === 'title') { startRace(); return; }
  if ((key === ' ' || key === 'e') && mode === 'race' && !paused) {
    if (!event.repeat) useItem(race, race.karts[0]);
    return;
  }
  if (key === 'p' || key === 'escape') {
    if (mode === 'race') paused = !paused;
    return;
  }
  if (key === 'm') { announce(audio.toggleMute() ? 'Sound muted.' : 'Sound on.'); return; }
  if (key === 'r' && (mode === 'podium' || paused || mode === 'race')) { startRace(); return; }
  keys.add(key === 'shift' ? 'shift' : key);
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});
window.addEventListener('blur', () => {
  keys.clear();
  mouseGas = false;
  mouseSteer = 0;
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}
function inButton(point, button) {
  return point.x >= button.x && point.x <= button.x + button.w
    && point.y >= button.y && point.y <= button.y + button.h;
}

canvas.addEventListener('pointerdown', (event) => {
  audio.ensure();
  const point = canvasPoint(event);
  if (event.pointerType === 'touch') showTouch = true;
  if (mode === 'title' && inButton(point, renderer.startButton)) { startRace(); return; }
  if (mode === 'podium' && inButton(point, renderer.againButton)) { startRace(); return; }
  if (mode !== 'race' || paused) return;
  if (event.pointerType === 'touch') {
    updateTouch(point, true);
  } else if (event.button === 2) {
    useItem(race, race.karts[0]);
  } else {
    mouseGas = true;
    mouseSteer = Math.max(-1, Math.min(1, (point.x - VIEW_W / 2) / 260));
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (mode !== 'race' || paused) return;
  const point = canvasPoint(event);
  if (event.pointerType === 'touch') updateTouch(point, true);
  else if (mouseGas) mouseSteer = Math.max(-1, Math.min(1, (point.x - VIEW_W / 2) / 260));
});
function releasePointer(event) {
  if (event.pointerType === 'touch') {
    touch.left = touch.right = touch.gas = touch.drift = touch.item = false;
  } else {
    mouseGas = false;
    mouseSteer = 0;
  }
}
canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

function updateTouch(point, down) {
  const zones = [
    ['left', 74, VIEW_H - 210], ['right', 168, VIEW_H - 210],
    ['gas', VIEW_W - 84, VIEW_H - 300], ['drift', VIEW_W - 196, VIEW_H - 300],
    ['item', VIEW_W - 84, VIEW_H - 404],
  ];
  for (const [name, x, y] of zones) {
    if (Math.hypot(point.x - x, point.y - y) < 52) {
      if (name === 'item' && down && !touch.item) useItem(race, race.karts[0]);
      touch[name] = down;
    }
  }
}

// ---- screenshot staging ----------------------------------------------------
// Deterministic scenes rendered by the game's own code, so the dossier
// screenshots show real gameplay: the grid, mid-race items, a max drift and
// the podium.
function placeKart(kart, prog, lane, speed) {
  const spot = sampleAt(race.track, prog, lane);
  kart.x = spot.x;
  kart.y = spot.y;
  kart.heading = spot.angle;
  kart.vx = Math.cos(spot.angle) * speed;
  kart.vy = Math.sin(spot.angle) * speed;
  kart.speed = speed;
  kart.prog = prog;
  kart.progIndex = ((Math.round(prog) % race.track.count) + race.track.count) % race.track.count;
  kart.totalProg = prog;
}

function stageShot(name) {
  race = createRace(seed);
  mode = 'race';
  renderer.snapCamera = true;
  const [player, ...rivals] = race.karts;
  const count = race.track.count;

  if (name === 'grid') {
    race.phase = 'countdown';
    race.countdown = 2.4;
    setMessage(race, 'Kala Bay Circuit — 3 laps, 8 karts', 99);
    return;
  }

  race.phase = 'racing';
  if (name === 'race') {
    // Lap 2 on the S-bend exit: player chasing with a rocket ready, a rival
    // shielded ahead, a banana on the racing line, item boxes in view.
    const base = count + count * 0.315;
    placeKart(player, base, -18, 415);
    player.lap = 2;
    player.item = 'rocket';
    player.boostTimer = 0.8;
    player.boostPower = 0.85;
    rivals.forEach((kart, i) => {
      const offsets = [46, 30, 14, -20, -38, -58, -82];
      const lanes = [26, -34, 12, 40, -44, 18, -8];
      placeKart(kart, base + offsets[i], lanes[i], 390 - i * 6);
      kart.lap = 2;
    });
    rivals[0].shieldTimer = 6;
    rivals[2].item = 'banana';
    const bananaSpot = sampleAt(race.track, base + 58, -6);
    race.bananas.push({ x: bananaSpot.x, y: bananaSpot.y, ownerId: 3, age: 2, wobble: 1 });
    const rocketSpot = sampleAt(race.track, base + 24, 20);
    race.rockets.push({
      x: rocketSpot.x, y: rocketSpot.y, heading: rocketSpot.angle,
      speed: 620, ownerId: 2, targetId: 1, life: 5, wobble: 2,
    });
    race.raceTime = 26.4;
    player.bestLap = 19.2;
    setMessage(race, 'Lap 2 of 3 — Seeker Rocket ready!', 99);
  } else if (name === 'drift') {
    // Max-charge drift through the hairpin approach, flames lit, rivals near.
    const base = count * 2 + count * 0.485;
    placeKart(player, base, 30, 398);
    player.lap = 3;
    player.heading -= 0.42;
    player.drifting = true;
    player.driftDir = -1;
    player.driftCharge = 1.7;
    player.driftTier = 2;
    player.item = 'nitro';
    rivals.forEach((kart, i) => {
      const offsets = [22, 8, -16, -34, -55, -78, -104];
      const lanes = [-30, 34, -12, 44, -40, 8, 26];
      placeKart(kart, base + offsets[i], lanes[i], 380 - i * 7);
      kart.lap = 3;
    });
    rivals[1].drifting = true;
    rivals[1].driftTier = 1;
    rivals[1].driftCharge = 0.9;
    race.raceTime = 47.2;
    player.bestLap = 18.7;
    setMessage(race, 'Final lap — max drift boost!', 99);
  } else if (name === 'podium') {
    const base = count * 3 + 30;
    const order = [1, 0, 4, 2, 6, 3, 7, 5]; // kart ids by finishing place
    const times = [57.9, 59.3, 60.6, 61.8, 63.1, 64.5, 66.2, 68.0];
    order.forEach((kartId, place) => {
      const kart = race.karts[kartId];
      placeKart(kart, base - place * 13, (place % 2 ? 30 : -30), 300);
      kart.lap = 3;
      kart.finished = true;
      kart.finishTime = times[place];
      kart.place = place + 1;
    });
    player.bestLap = 18.7;
    race.standings = order.map((id) => race.karts[id]);
    race.raceTime = 59.3;
    race.phase = 'finished';
    mode = 'podium';
    // Confetti over the finish straight.
    const colors = ['#ffd43b', '#ff6b9d', '#4dabf7', '#69db7c', '#ffa94d'];
    for (let i = 0; i < 130; i++) {
      race.particles.push({
        x: player.x + (race.rng() - 0.5) * 700,
        y: player.y + (race.rng() - 0.5) * 420,
        vx: (race.rng() - 0.5) * 60, vy: 30 + race.rng() * 70,
        life: 2.4, maxLife: 2.4,
        color: colors[i % colors.length], size: 5 + race.rng() * 4, type: 'spark',
      });
    }
    return;
  }

  // Settle particles/standings with a few simulated steps, then freeze the
  // staged state for the screenshot (positions restored afterwards).
  const snapshot = race.karts.map((k) => ({ x: k.x, y: k.y, heading: k.heading, vx: k.vx, vy: k.vy }));
  for (let i = 0; i < 26; i++) {
    stepRace(race, 1 / 60, { steer: name === 'drift' ? -0.9 : 0.1, throttle: 1, brake: 0, drift: name === 'drift' });
  }
  race.karts.forEach((kart, i) => Object.assign(kart, snapshot[i]));
  if (name === 'drift') {
    player.drifting = true;
    player.driftTier = 2;
    player.driftCharge = 1.7;
    player.item = 'nitro';
  }
  if (name === 'race') {
    player.item = 'rocket';
    player.boostTimer = 0.8;
  }
  race.events.length = 0;
}

if (shotMode) stageShot(shotMode);
announce('Papaya Slipstream GP. Press Enter or click Start Race.');
requestAnimationFrame(frame);
