// Kart physics for Papaya Slipstream GP: a grip model where velocity is
// split into forward and lateral parts. Normal driving kills lateral slide
// fast; holding drift keeps the slide alive, sharpens the turn and charges
// a two-tier mini-turbo that fires when the drift is released.

import { angleWrap } from './track.js';

export const KART_TUNING = {
  maxSpeed: 438, // px/s on asphalt
  boostSpeed: 585,
  accel: 335,
  brake: 520,
  reverseMax: 130,
  turnRate: 2.55, // rad/s at full lock and speed
  driftTurnBonus: 1.38,
  grip: 9.5, // lateral velocity decay per second
  driftGrip: 2.1,
  drag: 0.55,
  offroadCap: 215,
  dirtCap: 330,
};

export function makeKart(id, name, color, accent, isPlayer) {
  return {
    id, name, color, accent, isPlayer,
    x: 0, y: 0, heading: 0, vx: 0, vy: 0,
    speed: 0, // forward speed, px/s (signed)
    prog: 0, progIndex: 0, lap: 1, totalProg: 0,
    surface: 'road', lateral: 0, distToLine: 0,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    boostTimer: 0, boostPower: 0,
    spinTimer: 0, spinDir: 1, invulnTimer: 0,
    shieldTimer: 0, item: null, itemCooldown: 0,
    finished: false, finishTime: 0, place: id + 1,
    skill: 1, laneBias: 0, aggression: 0.5,
    wheelSpin: 0, squash: 0, offroadRumble: 0,
    lastLapTime: 0, bestLap: 0, lapStart: 0,
  };
}

// Advance one kart. `input` is {steer:-1..1, throttle:0..1, brake:0..1,
// drift:boolean}. `env` carries the surface caps and a speed multiplier
// (rubber-banding for AI). Returns event names that fired this step.
export function stepKart(kart, input, dt, env) {
  const events = [];
  const T = KART_TUNING;
  const fx = Math.cos(kart.heading);
  const fy = Math.sin(kart.heading);
  let fwd = kart.vx * fx + kart.vy * fy;
  let lat = kart.vx * -fy + kart.vy * fx;
  const speedAbs = Math.abs(fwd);

  if (kart.spinTimer > 0) {
    // A hit spins the kart exactly once: ~1.1s of rotation, speed bleeding.
    kart.spinTimer -= dt;
    kart.heading += kart.spinDir * 9.5 * dt * Math.min(1, kart.spinTimer + 0.25);
    fwd *= Math.max(0, 1 - 2.6 * dt);
    lat *= Math.max(0, 1 - 3.2 * dt);
    kart.drifting = false;
    kart.driftCharge = 0;
    kart.driftTier = 0;
  } else {
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fwd > 190;
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
      events.push('driftStart');
    }
    if (kart.drifting) {
      if (!input.drift || fwd < 120) {
        // Release: cash the charge in as a mini-turbo.
        if (kart.driftTier >= 2) { kart.boostTimer = Math.max(kart.boostTimer, 1.05); kart.boostPower = 1; events.push('driftBoost2'); }
        else if (kart.driftTier >= 1) { kart.boostTimer = Math.max(kart.boostTimer, 0.62); kart.boostPower = 0.7; events.push('driftBoost1'); }
        kart.drifting = false;
        kart.driftCharge = 0;
        kart.driftTier = 0;
      } else {
        kart.driftCharge += dt * (0.75 + speedAbs / 700);
        const tier = kart.driftCharge > 1.55 ? 2 : kart.driftCharge > 0.72 ? 1 : 0;
        if (tier > kart.driftTier) { kart.driftTier = tier; events.push('driftTier'); }
      }
    }

    const speedFactor = Math.min(1, speedAbs / 150) * (1 - 0.22 * Math.min(1, speedAbs / T.boostSpeed));
    const turn = input.steer * T.turnRate * speedFactor * (kart.drifting ? T.driftTurnBonus : 1);
    kart.heading += turn * dt * (fwd < 0 ? -1 : 1);

    const cap = (env.surfaceCap ?? T.maxSpeed) * (env.speedScale ?? 1);
    const boosting = kart.boostTimer > 0;
    const topSpeed = boosting ? Math.max(cap, T.boostSpeed * (0.82 + 0.18 * kart.boostPower)) : cap;
    if (input.throttle > 0) {
      const headroom = Math.max(0, 1 - fwd / (topSpeed * 1.12));
      fwd += T.accel * input.throttle * (0.35 + 0.65 * headroom) * dt;
      if (boosting) fwd += 260 * kart.boostPower * dt;
    }
    if (input.brake > 0) {
      if (fwd > 12) fwd -= T.brake * input.brake * dt;
      else fwd = Math.max(-T.reverseMax, fwd - 190 * input.brake * dt);
    }
    if (fwd > topSpeed) fwd = Math.max(topSpeed, fwd - 300 * dt);
    fwd -= fwd * T.drag * 0.14 * dt;
    if (input.throttle === 0 && input.brake === 0) fwd -= fwd * 0.5 * dt;
  }

  // Grip: lateral slide decays; drifting keeps it alive.
  const grip = kart.drifting ? T.driftGrip : T.grip;
  lat *= Math.exp(-grip * dt);
  if (kart.drifting) lat += kart.driftDir * 150 * dt; // the slide feeds itself

  const nfx = Math.cos(kart.heading);
  const nfy = Math.sin(kart.heading);
  kart.vx = nfx * fwd + -nfy * lat;
  kart.vy = nfy * fwd + nfx * lat;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = fwd;
  kart.wheelSpin += fwd * dt * 0.09;
  kart.squash = Math.max(0, kart.squash - dt * 3);

  if (kart.boostTimer > 0) kart.boostTimer -= dt;
  if (kart.shieldTimer > 0) kart.shieldTimer -= dt;
  if (kart.invulnTimer > 0) kart.invulnTimer -= dt;
  if (kart.itemCooldown > 0) kart.itemCooldown -= dt;
  kart.offroadRumble = kart.surface === 'offroad' && speedAbs > 90 ? Math.min(1, kart.offroadRumble + dt * 6) : Math.max(0, kart.offroadRumble - dt * 6);
  return events;
}

// Start a spin-out (rocket or banana hit), unless shielded or invulnerable.
// Returns 'spun', 'shielded' or 'ignored'.
export function hitKart(kart, fromX, fromY) {
  if (kart.finished || kart.invulnTimer > 0 || kart.spinTimer > 0) return 'ignored';
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    kart.invulnTimer = 1.2;
    kart.squash = 1;
    return 'shielded';
  }
  kart.spinTimer = 1.15;
  kart.invulnTimer = 1.6;
  kart.spinDir = Math.sign(angleWrap(Math.atan2(kart.y - fromY, kart.x - fromX) - kart.heading)) || 1;
  kart.boostTimer = 0;
  kart.squash = 1;
  return 'spun';
}
