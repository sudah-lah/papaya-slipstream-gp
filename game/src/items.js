// Items for Papaya Slipstream GP: nitro, a homing seeker rocket, a dropped
// banana peel and a one-hit shield. Pickups are weighted by race position so
// trailing karts get the comeback tools and the leader mostly gets defence.

export const ITEMS = {
  nitro: { name: 'Nitro', icon: 'nitro', blurb: 'Instant boost' },
  rocket: { name: 'Seeker Rocket', icon: 'rocket', blurb: 'Homes on the kart ahead' },
  banana: { name: 'Banana Peel', icon: 'banana', blurb: 'Drop it behind you' },
  shield: { name: 'Bubble Shield', icon: 'shield', blurb: 'Blocks one hit' },
};

// place is 1..8. Leaders draw defence; the back of the pack draws rockets.
export function rollItem(rng, place) {
  const table = place <= 2
    ? [['banana', 0.38], ['shield', 0.34], ['nitro', 0.28]]
    : place <= 5
      ? [['nitro', 0.34], ['banana', 0.24], ['shield', 0.2], ['rocket', 0.22]]
      : [['rocket', 0.42], ['nitro', 0.34], ['shield', 0.14], ['banana', 0.1]];
  let r = rng();
  for (const [item, weight] of table) {
    if (r < weight) return item;
    r -= weight;
  }
  return 'nitro';
}

export function makeRocket(owner, target) {
  const fx = Math.cos(owner.heading);
  const fy = Math.sin(owner.heading);
  return {
    x: owner.x + fx * 34,
    y: owner.y + fy * 34,
    heading: owner.heading,
    speed: 520,
    ownerId: owner.id,
    targetId: target ? target.id : -1,
    life: 6.5,
    wobble: Math.random() * Math.PI * 2,
  };
}

// Rockets steer toward their target with a limited turn rate, so a sharp
// corner or a well-timed shield can still save the kart ahead.
export function stepRocket(rocket, target, dt) {
  rocket.life -= dt;
  rocket.wobble += dt * 14;
  if (target && !target.finished) {
    const want = Math.atan2(target.y - rocket.y, target.x - rocket.x);
    let diff = want - rocket.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = 2.35 * dt;
    rocket.heading += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }
  rocket.speed = Math.min(690, rocket.speed + 420 * dt);
  rocket.x += Math.cos(rocket.heading) * rocket.speed * dt;
  rocket.y += Math.sin(rocket.heading) * rocket.speed * dt;
  return rocket.life > 0;
}

export function makeBanana(owner) {
  const fx = Math.cos(owner.heading);
  const fy = Math.sin(owner.heading);
  return {
    x: owner.x - fx * 36,
    y: owner.y - fy * 36,
    ownerId: owner.id,
    age: 0,
    wobble: Math.random() * Math.PI * 2,
  };
}
