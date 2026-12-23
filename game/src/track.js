// Kala Bay Circuit: the closed-loop track geometry for Papaya Slipstream GP.
// A Catmull-Rom spline through hand-placed control points gives a course with
// a start straight, an S-bend, a hairpin with a risky dirt shortcut across it,
// and a descending left-hand kink. Everything else (physics, AI, rendering)
// reads the sampled centerline built here.

export const WORLD = { w: 2900, h: 2050 };
export const ROAD_HALF = 94; // half the asphalt width, in world pixels
export const KERB_HALF = 108; // outer edge of the red/white kerbs
export const RAIL_DIST = 196; // guardrail: karts are pushed back inside this

// Control points in driving order. The start/finish line sits at index 0,
// on the bottom straight, heading east.
const CONTROL = [
  [560, 1630], [1120, 1670], [1620, 1585], [2060, 1670], // start straight + kink
  [2430, 1490], [2530, 1090], // fast right sweeper climbing north
  [2290, 830], [2470, 565], // the S-bend
  [2290, 335], [1960, 295], // climb to the top straight
  [1710, 525], [1430, 335], // hairpin dip (shortcut cuts across this)
  [1060, 395], [770, 305], // top-left run
  [490, 530], [630, 855], // descent with an eastward kink
  [430, 1160], [490, 1460], // final left onto the start straight
];

const SAMPLES_PER_SEGMENT = 44;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Build the sampled centerline: position, tangent, normal, curvature and
// cumulative length for every sample, plus item-box rows and boost pads.
export function buildTrack() {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      pts.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  const count = pts.length;
  const samples = pts.map(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % count];
    const [px, py] = pts[(i - 1 + count) % count];
    let tx = nx - px;
    let ty = ny - py;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    return { x, y, tx, ty, nx: -ty, ny: tx, angle: Math.atan2(ty, tx), curve: 0, length: 0 };
  });
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    b.length = total;
    const prev = samples[(i - 6 + count) % count];
    const next = samples[(i + 6) % count];
    a.curve = Math.abs(angleWrap(next.angle - prev.angle));
  }

  const at = (fraction) => Math.floor(fraction * count) % count;
  // Item boxes: five rows of four, spread across the road.
  const itemRows = [0.13, 0.35, 0.56, 0.77, 0.94].map((f) => {
    const s = samples[at(f)];
    return [-0.58, -0.2, 0.2, 0.58].map((lane) => ({
      x: s.x + s.nx * lane * ROAD_HALF,
      y: s.y + s.ny * lane * ROAD_HALF,
      index: at(f),
      taken: 0, // respawn timer, seconds remaining
      spin: Math.random() * Math.PI * 2,
    }));
  }).flat();
  // Boost pads: pairs of chevron strips on straights and corner exits.
  const boostPads = [0.05, 0.30, 0.48, 0.69, 0.87].map((f) => {
    const s = samples[at(f)];
    return [-0.38, 0.38].map((lane) => ({
      x: s.x + s.nx * lane * ROAD_HALF,
      y: s.y + s.ny * lane * ROAD_HALF,
      angle: s.angle,
      index: at(f),
    }));
  }).flat();

  // The dirt shortcut: a chord across the hairpin dip, from just before the
  // dip entry to just after its exit. Narrower and slower than asphalt, but
  // it skips the whole hairpin. Progress along it maps between the two
  // centerline indices it connects.
  const shortcut = {
    ax: 2010, ay: 318, bx: 1470, by: 352, // chord endpoints (world)
    fromIndex: at(0.505), toIndex: at(0.625),
    half: 52,
  };

  return { samples, count, totalLength: total, itemRows, boostPads, shortcut };
}

// Interpolated point on the centerline at a fractional sample index
// (wraps around the loop). `lane` offsets along the normal, in pixels.
export function sampleAt(track, prog, lane = 0) {
  const count = track.count;
  const wrapped = ((prog % count) + count) % count;
  const i = Math.floor(wrapped);
  const j = (i + 1) % count;
  const f = wrapped - i;
  const a = track.samples[i];
  const b = track.samples[j];
  const x = a.x + (b.x - a.x) * f;
  const y = a.y + (b.y - a.y) * f;
  let tx = a.tx + (b.tx - a.tx) * f;
  let ty = a.ty + (b.ty - a.ty) * f;
  const len = Math.hypot(tx, ty) || 1;
  tx /= len;
  ty /= len;
  return {
    x: x + -ty * lane,
    y: y + tx * lane,
    tx, ty, nx: -ty, ny: tx,
    angle: Math.atan2(ty, tx),
    curve: a.curve + (b.curve - a.curve) * f,
    index: wrapped,
  };
}

// Where is a world point relative to the course? Searches a window of
// samples around the kart's last known index (plus the shortcut chord) and
// reports distance, lateral offset, surface and fractional progress.
export function locateOnTrack(track, x, y, hintIndex) {
  const count = track.count;
  let best = null;
  const search = (center, radius) => {
    for (let d = -radius; d <= radius; d++) {
      const i = (((Math.round(center) + d) % count) + count) % count;
      const s = track.samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      const dist2 = dx * dx + dy * dy;
      if (!best || dist2 < best.dist2) {
        best = { index: i, dist2, lateral: dx * s.nx + dy * s.ny, along: dx * s.tx + dy * s.ty };
      }
    }
  };
  if (hintIndex === null || hintIndex === undefined) {
    // Cold start: coarse global scan, then refine.
    let coarse = 0;
    let coarseD = Infinity;
    for (let i = 0; i < count; i += 8) {
      const s = track.samples[i];
      const d = (x - s.x) ** 2 + (y - s.y) ** 2;
      if (d < coarseD) { coarseD = d; coarse = i; }
    }
    search(coarse, 12);
  } else {
    search(hintIndex, 46);
  }
  const sample = track.samples[best.index];
  const segLen = track.totalLength / count;
  let prog = best.index + Math.max(-1.5, Math.min(1.5, best.along / segLen));
  let dist = Math.sqrt(best.dist2);
  let surface = dist <= ROAD_HALF ? 'road' : dist <= KERB_HALF ? 'kerb' : 'offroad';

  // Shortcut chord: if the kart is on the dirt strip and that maps to a
  // progress close to where the kart already is, the dirt wins.
  const sc = track.shortcut;
  const abx = sc.bx - sc.ax;
  const aby = sc.by - sc.ay;
  const abLen2 = abx * abx + aby * aby;
  const t = Math.max(0, Math.min(1, ((x - sc.ax) * abx + (y - sc.ay) * aby) / abLen2));
  const cx = sc.ax + abx * t;
  const cy = sc.ay + aby * t;
  const dirtDist = Math.hypot(x - cx, y - cy);
  const dirtProg = sc.fromIndex + (sc.toIndex - sc.fromIndex) * t;
  const hint = hintIndex === null || hintIndex === undefined ? prog : hintIndex;
  if (dirtDist <= sc.half && Math.abs(angleDeltaIndex(dirtProg, hint, count)) < 130 && dirtDist < dist + 30) {
    return {
      prog: dirtProg, index: Math.round(dirtProg) % count, dist: dirtDist,
      lateral: (x - cx) * (-aby / Math.sqrt(abLen2)) + (y - cy) * (abx / Math.sqrt(abLen2)),
      surface: 'dirt', sample,
    };
  }
  return { prog, index: best.index, dist, lateral: best.lateral, surface, sample };
}

// Signed difference between two fractional indices on the loop, in samples.
export function angleDeltaIndex(a, b, count) {
  let d = (a - b) % count;
  if (d > count / 2) d -= count;
  if (d < -count / 2) d += count;
  return d;
}
