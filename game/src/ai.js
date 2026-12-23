// AI drivers for Papaya Slipstream GP. Each rival chases a lookahead point
// on the racing line with its own lane bias, brakes for curvature it can see
// coming, drifts the tight corners, dodges bananas it notices, and uses
// items with intent: rockets at the kart ahead, bananas when chased.

import { angleWrap, sampleAt } from './track.js';

// Returns a driving input for one AI kart this step.
export function aiInput(race, kart, dt) {
  const track = race.track;
  const lookahead = 26 + Math.abs(kart.speed) * 0.085;
  // Racing line: hug the inside of the bend ahead, plus a personal offset.
  const ahead = sampleAt(track, kart.prog + lookahead + 30);
  const inside = -Math.sign(angleWrap(ahead.angle - sampleAt(track, kart.prog).angle)) * 34;
  const lane = Math.max(-58, Math.min(58, kart.laneBias + inside * 0.7 + Math.sin(race.time * 0.35 + kart.id * 1.7) * 9));
  const target = sampleAt(track, kart.prog + lookahead, lane);

  let tx = target.x;
  let ty = target.y;
  // Banana dodge: swerve around a peel just ahead.
  for (const banana of race.bananas) {
    const dx = banana.x - kart.x;
    const dy = banana.y - kart.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 150 * 150) {
      const aheadDot = dx * Math.cos(kart.heading) + dy * Math.sin(kart.heading);
      if (aheadDot > 20) {
        const side = Math.sign(dx * -Math.sin(kart.heading) + dy * Math.cos(kart.heading)) || 1;
        tx += -Math.sin(kart.heading) * -side * 74;
        ty += Math.cos(kart.heading) * -side * 74;
      }
    }
  }

  const want = Math.atan2(ty - kart.y, tx - kart.x);
  const diff = angleWrap(want - kart.heading);
  const steer = Math.max(-1, Math.min(1, diff * 2.6));

  // Corner speed from the sharpest curvature in the next stretch.
  let worstCurve = 0;
  for (let d = 14; d < 74; d += 10) {
    worstCurve = Math.max(worstCurve, sampleAt(track, kart.prog + d).curve);
  }
  const cornerSpeed = 470 - worstCurve * 330;
  const skillCap = 438 * kart.skill;
  const targetSpeed = Math.min(skillCap, Math.max(215, cornerSpeed));
  let throttle = 1;
  let brake = 0;
  if (kart.speed > targetSpeed + 26) { throttle = 0.15; brake = Math.min(1, (kart.speed - targetSpeed) / 130); }
  else if (kart.speed > targetSpeed) throttle = 0.45;
  if (Math.abs(diff) > 1.15 && kart.speed > 170) { throttle = 0; brake = 0.8; }

  // Drift the tight ones when carrying speed, like a player would.
  const drift = worstCurve > 0.62 && kart.speed > 285 && Math.abs(steer) > 0.55;
  return { steer, throttle, brake, drift };
}

// Decide whether an AI kart fires its held item now.
export function aiWantsItem(race, kart) {
  if (!kart.item || kart.itemCooldown > 0 || kart.spinTimer > 0) return false;
  const sorted = race.standings;
  const myPlace = kart.place;
  const ahead = sorted[myPlace - 2]; // kart one place ahead
  const behind = sorted[myPlace]; // kart one place behind
  const gapAhead = ahead ? ahead.totalProg - kart.totalProg : 9999;
  const gapBehind = behind ? kart.totalProg - behind.totalProg : 9999;
  switch (kart.item) {
    case 'rocket': return !!ahead && gapAhead < 95 && gapAhead > 6;
    case 'nitro': return sampleAt(race.track, kart.prog + 40).curve < 0.34 && kart.speed > 240;
    case 'banana': return gapBehind < 70;
    case 'shield': return race.rockets.some((r) => r.targetId === kart.id) || gapBehind < 46;
    default: return false;
  }
}
