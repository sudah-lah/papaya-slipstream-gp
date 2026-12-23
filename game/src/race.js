// Race orchestration for Papaya Slipstream GP: grid, countdown, laps,
// standings, item pickups and effects, projectiles, hazards, boost pads and
// kart-to-kart bumps. Pure simulation (no DOM), so a headless playtest can
// run a full race in Node and prove every kart finishes.

import { buildTrack, locateOnTrack, sampleAt, angleDeltaIndex, ROAD_HALF, RAIL_DIST } from './track.js';
import { makeKart, stepKart, hitKart, KART_TUNING } from './kart.js';
import { rollItem, makeRocket, stepRocket, makeBanana } from './items.js';
import { aiInput, aiWantsItem } from './ai.js';

export const TOTAL_LAPS = 3;

const ROSTER = [
  ['You', '#ffcf3f', '#e8590c'],
  ['Mango', '#ff6b9d', '#a4133c'],
  ['Basil', '#51cf66', '#1e7a34'],
  ['Coral', '#ff8787', '#c92a2a'],
  ['Lagoon', '#4dabf7', '#1864ab'],
  ['Plum', '#b197fc', '#5f3dc4'],
  ['Sorbet', '#ffa8a8', '#e03131'],
  ['Kelp', '#3bc9db', '#0b7285'],
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRace(seed = 1, playerIsAI = false) {
  const rng = mulberry32(seed);
  const track = buildTrack();
  const karts = ROSTER.map(([name, color, accent], i) => {
    const kart = makeKart(i, name, color, accent, i === 0 && !playerIsAI);
    // Grid: two columns behind the start line, player starts 5th so the
    // first lap has overtaking to do.
    const gridSlot = [4, 0, 1, 2, 3, 5, 6, 7][i];
    const row = Math.floor(gridSlot / 2);
    const col = gridSlot % 2 === 0 ? -34 : 34;
    const prog = -16 - row * 15;
    const spot = sampleAt(track, prog, col);
    kart.x = spot.x;
    kart.y = spot.y;
    kart.heading = spot.angle;
    kart.prog = prog;
    kart.progIndex = ((prog % track.count) + track.count) % track.count;
    kart.totalProg = prog;
    kart.skill = i === 0 ? 1 : 0.965 + rng() * 0.045;
    kart.laneBias = (rng() - 0.5) * 62;
    kart.aggression = 0.35 + rng() * 0.6;
    return kart;
  });
  const race = {
    track, karts, rng, seed,
    phase: 'countdown', // countdown -> racing -> finished
    countdown: 3.6, lastBeep: 4,
    time: 0, raceTime: 0,
    rockets: [], bananas: [], particles: [], events: [],
    standings: [...karts],
    message: '', messageTimer: 0,
    itemsUsed: 0, hits: 0, pickups: 0,
    playerFinishedAt: 0,
  };
  updateStandings(race); // grid order is the opening standings
  return race;
}

function surfaceCap(surface) {
  if (surface === 'offroad') return KART_TUNING.offroadCap;
  if (surface === 'dirt') return KART_TUNING.dirtCap;
  return KART_TUNING.maxSpeed;
}

function spawnParticles(race, x, y, count, color, speed, life, size, type = 'puff') {
  for (let i = 0; i < count; i++) {
    const a = race.rng() * Math.PI * 2;
    const v = speed * (0.3 + race.rng() * 0.7);
    race.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.6 + race.rng() * 0.7), maxLife: life,
      color, size: size * (0.6 + race.rng() * 0.8), type,
    });
  }
  if (race.particles.length > 900) race.particles.splice(0, race.particles.length - 900);
}

export function useItem(race, kart) {
  if (!kart.item || kart.spinTimer > 0 || race.phase !== 'racing') return false;
  const item = kart.item;
  kart.item = null;
  kart.itemCooldown = 0.6;
  race.itemsUsed++;
  if (item === 'nitro') {
    kart.boostTimer = Math.max(kart.boostTimer, 1.7);
    kart.boostPower = 1;
    race.events.push({ type: 'nitro', kartId: kart.id });
  } else if (item === 'shield') {
    kart.shieldTimer = 9;
    race.events.push({ type: 'shieldUp', kartId: kart.id });
  } else if (item === 'banana') {
    race.bananas.push(makeBanana(kart));
    race.events.push({ type: 'bananaDrop', kartId: kart.id });
  } else if (item === 'rocket') {
    const ahead = race.standings[kart.place - 2] ?? null;
    race.rockets.push(makeRocket(kart, ahead));
    race.events.push({ type: 'rocketFire', kartId: kart.id, targetId: ahead ? ahead.id : -1 });
    if (ahead && ahead.isPlayer) setMessage(race, 'Seeker rocket incoming!');
  }
  return true;
}

export function setMessage(race, text, seconds = 2.4) {
  race.message = text;
  race.messageTimer = seconds;
}

// One fixed simulation step. playerInput drives kart 0 unless it is AI.
export function stepRace(race, dt, playerInput) {
  const { track, karts } = race;
  race.time += dt;
  if (race.messageTimer > 0) race.messageTimer -= dt;

  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const beep = Math.ceil(race.countdown);
    if (beep !== race.lastBeep && beep >= 0 && beep <= 3) {
      race.lastBeep = beep;
      race.events.push({ type: beep === 0 ? 'go' : 'beep', n: beep });
    }
    if (race.countdown <= 0) {
      race.phase = 'racing';
      setMessage(race, 'GO! 3 laps — good luck!', 1.6);
      for (const kart of karts) kart.lapStart = 0;
    }
    updateParticles(race, dt);
    return;
  }
  if (race.phase === 'finished') {
    // Victory lap: karts keep cruising under AI so the podium scene lives.
    for (const kart of karts) driveKart(race, kart, aiInput(race, kart, dt), dt);
    updateParticles(race, dt);
    return;
  }

  race.raceTime += dt;
  const player = karts[0];

  for (const kart of karts) {
    let input;
    if (kart.isPlayer) input = playerInput;
    else {
      input = aiInput(race, kart, dt);
      if (aiWantsItem(race, kart)) useItem(race, kart);
    }
    driveKart(race, kart, input, dt);
  }

  // Kart-to-kart bumps: soft separation, faster kart keeps its line.
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 44 * 44 && d2 > 0.01) {
        const d = Math.sqrt(d2);
        const push = (44 - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const rel = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
        if (rel < -60) {
          a.vx += ux * rel * 0.32; a.vy += uy * rel * 0.32;
          b.vx -= ux * rel * 0.32; b.vy -= uy * rel * 0.32;
          a.squash = Math.max(a.squash, 0.5);
          b.squash = Math.max(b.squash, 0.5);
          spawnParticles(race, (a.x + b.x) / 2, (a.y + b.y) / 2, 5, '#ffe8a3', 90, 0.35, 4, 'spark');
          race.events.push({ type: 'bump', kartId: a.id });
        }
      }
    }
  }

  // Item boxes.
  for (const box of track.itemRows) {
    if (box.taken > 0) { box.taken -= dt; continue; }
    box.spin += dt * 2.4;
    for (const kart of karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
        box.taken = 6;
        kart.item = rollItem(race.rng, kart.place);
        race.pickups++;
        spawnParticles(race, box.x, box.y, 12, '#ffd43b', 130, 0.5, 5, 'spark');
        race.events.push({ type: 'pickup', kartId: kart.id, item: kart.item });
        if (kart.isPlayer) setMessage(race, `Got ${kart.item === 'rocket' ? 'a Seeker Rocket' : kart.item === 'nitro' ? 'Nitro' : kart.item === 'banana' ? 'a Banana Peel' : 'a Bubble Shield'}! [Space]`);
        break;
      }
    }
  }

  // Boost pads.
  for (const pad of track.boostPads) {
    for (const kart of karts) {
      if (kart.finished || kart.spinTimer > 0) continue;
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 42 && kart.boostTimer < 0.55) {
        kart.boostTimer = 0.95;
        kart.boostPower = Math.max(kart.boostPower, 0.85);
        spawnParticles(race, kart.x, kart.y, 8, '#ffa94d', 120, 0.4, 5, 'spark');
        race.events.push({ type: 'pad', kartId: kart.id });
      }
    }
  }

  // Rockets.
  race.rockets = race.rockets.filter((rocket) => {
    const target = karts[rocket.targetId] ?? null;
    const alive = stepRocket(rocket, target, dt);
    spawnParticles(race, rocket.x, rocket.y, 1, '#ced4da', 26, 0.45, 6, 'smoke');
    for (const kart of karts) {
      if (kart.id === rocket.ownerId || kart.finished) continue;
      if (Math.hypot(kart.x - rocket.x, kart.y - rocket.y) < 36) {
        const result = hitKart(kart, rocket.x, rocket.y);
        if (result !== 'ignored') {
          race.hits++;
          spawnParticles(race, kart.x, kart.y, 22, result === 'shielded' ? '#66d9e8' : '#ff922b', 210, 0.6, 6, 'spark');
          race.events.push({ type: result === 'shielded' ? 'shieldBlock' : 'hit', kartId: kart.id, by: 'rocket' });
          if (kart.isPlayer) setMessage(race, result === 'shielded' ? 'Shield blocked the rocket!' : 'Rocket hit! You spin out!');
        }
        return false;
      }
    }
    return alive;
  });

  // Bananas.
  race.bananas = race.bananas.filter((banana) => {
    banana.age += dt;
    banana.wobble += dt * 3;
    if (banana.age < 0.7) return true; // grace for the dropper
    for (const kart of karts) {
      if (kart.finished) continue;
      if (Math.hypot(kart.x - banana.x, kart.y - banana.y) < 30) {
        const result = hitKart(kart, banana.x, banana.y);
        if (result !== 'ignored') {
          race.hits++;
          spawnParticles(race, kart.x, kart.y, 14, '#ffe066', 160, 0.5, 5, 'spark');
          race.events.push({ type: result === 'shielded' ? 'shieldBlock' : 'hit', kartId: kart.id, by: 'banana' });
          if (kart.isPlayer) setMessage(race, result === 'shielded' ? 'Shield ate the banana!' : 'Banana peel! You spin out!');
        }
        return result === 'ignored';
      }
    }
    return banana.age < 45;
  });

  updateStandings(race);
  updateParticles(race, dt);

  if (player.finished && race.phase === 'racing') {
    race.phase = 'finished';
    race.playerFinishedAt = race.raceTime;
    race.events.push({ type: 'playerFinish', place: player.place });
  }
}

function driveKart(race, kart, input, dt) {
  const { track } = race;
  const player = race.karts[0];
  // Gentle rubber-banding keeps the pack honest but beatable: rivals far
  // behind the player gain a little pace, rivals far ahead ease off.
  let speedScale = kart.skill;
  if (!kart.isPlayer && race.phase === 'racing') {
    const gap = (player.totalProg - kart.totalProg) / track.count; // laps
    speedScale *= 1 + Math.max(-0.045, Math.min(0.075, gap * 0.55));
  }
  const events = stepKart(kart, input, dt, { surfaceCap: surfaceCap(kart.surface), speedScale });
  for (const type of events) race.events.push({ type, kartId: kart.id });

  const located = locateOnTrack(track, kart.x, kart.y, kart.progIndex);
  // Guardrail: never let a kart leave the island or wedge on a wall; slide
  // it back toward the course and scrub the outward velocity.
  if (located.dist > RAIL_DIST) {
    const s = located.sample;
    const dx = kart.x - s.x;
    const dy = kart.y - s.y;
    const d = Math.hypot(dx, dy) || 1;
    kart.x = s.x + (dx / d) * RAIL_DIST;
    kart.y = s.y + (dy / d) * RAIL_DIST;
    const outward = (kart.vx * dx + kart.vy * dy) / d;
    if (outward > 0) {
      kart.vx -= (dx / d) * outward * 1.25;
      kart.vy -= (dy / d) * outward * 1.25;
      kart.squash = Math.max(kart.squash, 0.6);
      spawnParticles(race, kart.x, kart.y, 6, '#ffe8a3', 110, 0.35, 4, 'spark');
    }
  }
  const delta = angleDeltaIndex(located.prog, kart.prog, track.count);
  kart.prog = located.prog;
  kart.progIndex = located.index;
  kart.totalProg += delta;
  kart.surface = located.surface;
  kart.lateral = located.lateral;
  kart.distToLine = located.dist;

  // Lap counting from total progress past the start line.
  const lap = Math.floor(kart.totalProg / track.count) + 1;
  if (lap > kart.lap && race.phase === 'racing' && !kart.finished) {
    const lapTime = race.raceTime - kart.lapStart;
    kart.lastLapTime = lapTime;
    if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
    kart.lapStart = race.raceTime;
    if (lap > TOTAL_LAPS) {
      kart.finished = true;
      kart.finishTime = race.raceTime;
      kart.lap = TOTAL_LAPS;
      race.events.push({ type: 'finish', kartId: kart.id });
      if (kart.isPlayer) setMessage(race, 'Finish!', 3);
    } else {
      kart.lap = lap;
      race.events.push({ type: 'lap', kartId: kart.id, lap });
      if (kart.isPlayer) setMessage(race, lap === TOTAL_LAPS ? 'Final lap!' : `Lap ${lap} of ${TOTAL_LAPS}`);
    }
  }

  // Drift smoke and boost flames feed the renderer.
  if (kart.drifting && Math.abs(kart.speed) > 160) {
    const bx = kart.x - Math.cos(kart.heading) * 20;
    const by = kart.y - Math.sin(kart.heading) * 20;
    spawnParticles(race, bx, by, 2, kart.driftTier >= 2 ? '#ff922b' : kart.driftTier >= 1 ? '#4dabf7' : '#e9ecef', 46, 0.55, 7, 'smoke');
  }
  if (kart.boostTimer > 0 && Math.abs(kart.speed) > 200) {
    const bx = kart.x - Math.cos(kart.heading) * 26;
    const by = kart.y - Math.sin(kart.heading) * 26;
    spawnParticles(race, bx, by, 2, kart.boostPower > 0.9 ? '#ff6b35' : '#ffa94d', 60, 0.3, 8, 'flame');
  }
  if (kart.surface === 'offroad' && Math.abs(kart.speed) > 120) {
    spawnParticles(race, kart.x, kart.y, 1, '#d9c08a', 70, 0.5, 6, 'smoke');
  }
}

function updateStandings(race) {
  race.standings = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProg - a.totalProg;
  });
  race.standings.forEach((kart, i) => { kart.place = i + 1; });
}

function updateParticles(race, dt) {
  race.particles = race.particles.filter((p) => {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2.2 * dt);
    p.vy *= Math.exp(-2.2 * dt);
    return p.life > 0;
  });
}

export function formatTime(seconds) {
  if (!seconds || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export { ROAD_HALF };
