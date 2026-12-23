// Rendering for Papaya Slipstream GP: a pre-rendered island circuit (water,
// sand, grass, kerbs, palms, grandstand), detailed top-down karts with drift
// smoke and boost flames, a full race HUD (position, lap, standings, item
// slot, speedometer, minimap) and title / countdown / podium screens.

import { WORLD, ROAD_HALF, KERB_HALF, sampleAt } from './track.js';
import { formatTime, mulberry32, TOTAL_LAPS } from './race.js';
import { ITEMS } from './items.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.78) {
  ctx.save();
  ctx.fillStyle = `rgba(13, 27, 42, ${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color = '#fff', align = 'left', weight = 800) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.restore();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.trackCanvas = null;
    this.camX = WORLD.w / 2;
    this.camY = WORLD.h / 2;
    this.zoom = 1.02;
    this.shake = 0;
    this.startButton = { x: 70, y: 566, w: 300, h: 64 };
    this.againButton = { x: VIEW_W / 2 - 150, y: 592, w: 300, h: 56 };
  }

  // ---- pre-rendered circuit ---------------------------------------------
  prerenderTrack(track) {
    const c = document.createElement('canvas');
    c.width = WORLD.w;
    c.height = WORLD.h;
    const ctx = c.getContext('2d');
    const rng = mulberry32(20261223);
    const samples = track.samples;

    // Lagoon water with soft wave arcs.
    const water = ctx.createLinearGradient(0, 0, WORLD.w, WORLD.h);
    water.addColorStop(0, '#0e7c86');
    water.addColorStop(0.55, '#0a5e73');
    water.addColorStop(1, '#083f5c');
    ctx.fillStyle = water;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 260; i++) {
      const x = rng() * WORLD.w;
      const y = rng() * WORLD.h;
      ctx.beginPath();
      ctx.arc(x, y, 14 + rng() * 30, rng() * 3, rng() * 3 + 1.6);
      ctx.stroke();
    }

    const strokePath = (width, style) => {
      ctx.save();
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      samples.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };

    // Island: sand shelf, then grass, hugging the course shape.
    strokePath(620, '#e8d29a');
    strokePath(560, '#f2dfae');
    strokePath(470, '#57a773');
    strokePath(430, '#63b57e');
    // Grass texture speckles.
    for (let i = 0; i < 2600; i++) {
      const s = samples[Math.floor(rng() * samples.length)];
      const off = (rng() - 0.5) * 430;
      const x = s.x + s.nx * off;
      const y = s.y + s.ny * off;
      if (Math.abs(off) < ROAD_HALF + 16) continue;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(46,125,72,0.5)' : 'rgba(140,210,150,0.45)';
      ctx.beginPath();
      ctx.arc(x, y, 2 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dirt shortcut across the hairpin, with wheel ruts.
    const sc = track.shortcut;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#b98a56';
    ctx.lineWidth = sc.half * 2 + 14;
    ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
    ctx.strokeStyle = '#c99a63';
    ctx.lineWidth = sc.half * 2;
    ctx.beginPath(); ctx.moveTo(sc.ax, sc.ay); ctx.lineTo(sc.bx, sc.by); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,82,44,0.55)';
    ctx.lineWidth = 9;
    for (const off of [-24, 24]) {
      const dx = sc.bx - sc.ax;
      const dy = sc.by - sc.ay;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len;
      const ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(sc.ax + nx * off, sc.ay + ny * off);
      ctx.lineTo(sc.bx + nx * off, sc.by + ny * off);
      ctx.stroke();
    }
    ctx.restore();

    // Kerbs: white base ring, red segments dashed over it.
    strokePath(KERB_HALF * 2, '#f1f3f5');
    ctx.save();
    ctx.strokeStyle = '#e03131';
    ctx.lineWidth = KERB_HALF * 2;
    ctx.lineJoin = 'round';
    ctx.setLineDash([46, 46]);
    ctx.beginPath();
    samples.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Asphalt with a subtle two-tone wear band.
    strokePath(ROAD_HALF * 2, '#3d4451');
    strokePath(ROAD_HALF * 2 - 26, '#454e5d');
    strokePath(ROAD_HALF * 1.15, 'rgba(255,255,255,0.045)');
    // Edge lines and centre dashes.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      samples.forEach((s, i) => {
        const x = s.x + s.nx * side * (ROAD_HALF - 7);
        const y = s.y + s.ny * side * (ROAD_HALF - 7);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(255,224,130,0.75)';
    ctx.lineWidth = 6;
    ctx.setLineDash([34, 40]);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    samples.forEach((s, i) => (i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Start/finish checker band.
    const start = sampleAt(track, 0);
    ctx.save();
    ctx.translate(start.x, start.y);
    ctx.rotate(start.angle);
    const cell = 15.7;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 12; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#14181f' : '#f8f9fa';
        ctx.fillRect(-cell * 1.5 + row * cell, -ROAD_HALF + col * cell, cell, cell);
      }
    }
    ctx.restore();

    this.decorate(ctx, track, rng);
    this.trackCanvas = c;
  }

  decorate(ctx, track, rng) {
    const samples = track.samples;
    const distToRoad = (x, y) => {
      let best = Infinity;
      for (let i = 0; i < samples.length; i += 4) {
        const d = Math.hypot(x - samples[i].x, y - samples[i].y);
        if (d < best) best = d;
      }
      const sc = track.shortcut;
      const t = Math.max(0, Math.min(1, ((x - sc.ax) * (sc.bx - sc.ax) + (y - sc.ay) * (sc.by - sc.ay)) / ((sc.bx - sc.ax) ** 2 + (sc.by - sc.ay) ** 2)));
      best = Math.min(best, Math.hypot(x - (sc.ax + (sc.bx - sc.ax) * t), y - (sc.ay + (sc.by - sc.ay) * t)));
      return best;
    };

    // Palms and broadleaf trees on the grass, clear of the racing surface.
    let planted = 0;
    for (let tries = 0; tries < 900 && planted < 150; tries++) {
      const s = samples[Math.floor(rng() * samples.length)];
      const off = (rng() > 0.5 ? 1 : -1) * (150 + rng() * 130);
      const x = s.x + s.nx * off + (rng() - 0.5) * 60;
      const y = s.y + s.ny * off + (rng() - 0.5) * 60;
      if (x < 40 || y < 40 || x > WORLD.w - 40 || y > WORLD.h - 40) continue;
      if (distToRoad(x, y) < 148) continue;
      planted++;
      if (rng() > 0.45) this.palm(ctx, x, y, 0.8 + rng() * 0.55, rng);
      else this.tree(ctx, x, y, 0.8 + rng() * 0.6, rng);
    }
    // Rocks and flower drifts.
    for (let i = 0; i < 70; i++) {
      const s = samples[Math.floor(rng() * samples.length)];
      const off = (rng() > 0.5 ? 1 : -1) * (128 + rng() * 120);
      const x = s.x + s.nx * off;
      const y = s.y + s.ny * off;
      if (distToRoad(x, y) < 122) continue;
      ctx.fillStyle = '#9aa5b1';
      ctx.beginPath();
      ctx.ellipse(x, y, 9 + rng() * 13, 7 + rng() * 9, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(x - 3, y - 3, 5 + rng() * 6, 4 + rng() * 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const flowerColors = ['#ff8fab', '#ffd43b', '#ffa8a8', '#e599f7', '#ffffff'];
    for (let i = 0; i < 240; i++) {
      const s = samples[Math.floor(rng() * samples.length)];
      const off = (rng() > 0.5 ? 1 : -1) * (120 + rng() * 105);
      const x = s.x + s.nx * off + (rng() - 0.5) * 30;
      const y = s.y + s.ny * off + (rng() - 0.5) * 30;
      if (distToRoad(x, y) < 116) continue;
      ctx.fillStyle = flowerColors[Math.floor(rng() * flowerColors.length)];
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Grandstand + banners along the start straight (south side).
    const gs = sampleAt(track, 26, 205);
    ctx.save();
    ctx.translate(gs.x, gs.y);
    ctx.rotate(gs.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(ctx, -190, -52, 380, 116, 10); ctx.fill();
    ctx.fillStyle = '#f4f6f8';
    roundRect(ctx, -196, -62, 380, 116, 10); ctx.fill();
    const seatColors = ['#e8590c', '#1971c2', '#2b8a3e', '#e03131', '#7048e8', '#f08c00'];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 34; col++) {
        ctx.fillStyle = seatColors[Math.floor(rng() * seatColors.length)];
        ctx.beginPath();
        ctx.arc(-178 + col * 10.6, -44 + row * 15, 4.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#123a5c';
    roundRect(ctx, -196, 34, 380, 22, 6); ctx.fill();
    ctx.fillStyle = '#ffd43b';
    ctx.font = `900 17px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KALA BAY CIRCUIT', -6, 46);
    ctx.restore();

    // Start gantry over the line.
    const line = sampleAt(track, 0);
    ctx.save();
    ctx.translate(line.x, line.y);
    ctx.rotate(line.angle);
    ctx.fillStyle = '#22303f';
    ctx.fillRect(-9, -ROAD_HALF - 34, 18, 30);
    ctx.fillRect(-9, ROAD_HALF + 4, 18, 30);
    ctx.fillStyle = '#e8590c';
    roundRect(ctx, -14, -ROAD_HALF - 16, 28, ROAD_HALF * 2 + 32, 8);
    ctx.fill();
    ctx.save();
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#fff';
    ctx.font = `900 25px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAPAYA SLIPSTREAM GP', 0, 1);
    ctx.restore();
    ctx.restore();

    // Shortcut signage: cones and a hand-painted arrow board.
    const sc = track.shortcut;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = sc.ax + (sc.bx - sc.ax) * t;
      const y = sc.ay + (sc.by - sc.ay) * t;
      for (const side of [-1, 1]) {
        const dx = sc.bx - sc.ax;
        const dy = sc.by - sc.ay;
        const len = Math.hypot(dx, dy);
        this.cone(ctx, x + (-dy / len) * side * (sc.half + 8), y + (dx / len) * side * (sc.half + 8));
      }
    }
    ctx.save();
    ctx.translate(sc.ax + 26, sc.ay - 96);
    ctx.rotate(-0.06);
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(-5, 12, 10, 44);
    ctx.fillStyle = '#f7e8c3';
    roundRect(ctx, -104, -30, 208, 48, 8); ctx.fill();
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#7a3b12';
    ctx.font = `900 25px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHORTCUT?  ←', 0, -5);
    ctx.restore();

    // Beach umbrellas near the southern shore.
    for (let i = 0; i < 9; i++) {
      const s = samples[Math.floor(rng() * samples.length)];
      const off = (rng() > 0.5 ? 1 : -1) * (245 + rng() * 40);
      const x = s.x + s.nx * off;
      const y = s.y + s.ny * off;
      if (distToRoad(x, y) < 225) continue;
      const colors = ['#ff6b6b', '#4dabf7', '#ffd43b', '#69db7c'];
      for (let seg = 0; seg < 8; seg++) {
        ctx.fillStyle = seg % 2 ? '#ffffff' : colors[i % colors.length];
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, 30, (seg / 8) * Math.PI * 2, ((seg + 1) / 8) * Math.PI * 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#5c4033';
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  palm(ctx, x, y, scale, rng) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(10, 12, 30, 12, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(6, -8, 12, -20); ctx.stroke();
    ctx.strokeStyle = '#2f9e44';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng() * 0.4;
      ctx.beginPath();
      ctx.moveTo(12, -20);
      ctx.quadraticCurveTo(12 + Math.cos(a) * 26, -20 + Math.sin(a) * 26 - 8, 12 + Math.cos(a) * 44, -20 + Math.sin(a) * 44 + 10);
      ctx.stroke();
    }
    ctx.fillStyle = '#a9743f';
    ctx.beginPath(); ctx.arc(8, -16, 5, 0, Math.PI * 2); ctx.arc(17, -14, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  tree(ctx, x, y, scale, rng) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(8, 14, 34, 13, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6d4c2f';
    ctx.beginPath(); ctx.arc(0, 4, 7, 0, Math.PI * 2); ctx.fill();
    const greens = ['#2b8a3e', '#37b24d', '#40c057'];
    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * 18;
      ctx.fillStyle = greens[i % greens.length];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d - 6, 19 + rng() * 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.arc(-10, -18, 14, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  cone(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(2, 4, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f76707';
    ctx.beginPath();
    ctx.moveTo(0, -13); ctx.lineTo(9, 7); ctx.lineTo(-9, 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-5.5, -2, 11, 4.5);
    ctx.restore();
  }

  // ---- frame -------------------------------------------------------------
  draw(race, view) {
    const ctx = this.ctx;
    if (!this.trackCanvas) this.prerenderTrack(race.track);
    const player = race.karts[0];

    // Camera: title pans the grid; racing follows the player with lookahead.
    let targetX;
    let targetY;
    let targetZoom = 1.04;
    if (view.mode === 'title') {
      const s = sampleAt(race.track, -34 + Math.sin(view.time * 0.14) * 16);
      targetX = s.x;
      targetY = s.y - 30;
      targetZoom = 0.92;
    } else {
      const look = 0.32;
      targetX = player.x + player.vx * look;
      targetY = player.y + player.vy * look;
      targetZoom = player.boostTimer > 0 ? 0.97 : 1.05;
    }
    const ease = view.snapCamera ? 1 : 0.09;
    this.camX += (targetX - this.camX) * ease;
    this.camY += (targetY - this.camY) * ease;
    this.zoom += (targetZoom - this.zoom) * 0.05;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.03);
    const shakeX = this.shake ? (Math.random() - 0.5) * this.shake * 16 : 0;
    const shakeY = this.shake ? (Math.random() - 0.5) * this.shake * 16 : 0;

    ctx.fillStyle = '#083f5c';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    ctx.translate(VIEW_W / 2 + shakeX, VIEW_H / 2 + shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);
    const viewW = VIEW_W / this.zoom + 80;
    const viewH = VIEW_H / this.zoom + 80;
    ctx.drawImage(
      this.trackCanvas,
      this.camX - viewW / 2, this.camY - viewH / 2, viewW, viewH,
      this.camX - viewW / 2, this.camY - viewH / 2, viewW, viewH,
    );
    this.drawBoostPads(ctx, race);
    this.drawItemBoxes(ctx, race);
    this.drawBananas(ctx, race);
    this.drawParticles(ctx, race);
    const sorted = [...race.karts].sort((a, b) => a.y - b.y);
    for (const kart of sorted) this.drawKart(ctx, race, kart);
    this.drawRockets(ctx, race);
    ctx.restore();

    // Warm dusk vignette.
    const grad = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
    grad.addColorStop(0, 'rgba(255,170,80,0)');
    grad.addColorStop(1, 'rgba(40,16,48,0.30)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    if (view.mode === 'title') this.drawTitle(ctx, race, view);
    else {
      this.drawHud(ctx, race, view);
      if (race.phase === 'countdown') this.drawCountdown(ctx, race);
      if (view.mode === 'podium') this.drawPodium(ctx, race);
      if (view.mode === 'pause') this.drawPause(ctx);
    }
    if (view.showTouch && view.mode === 'race') this.drawTouch(ctx, view);
  }

  drawBoostPads(ctx, race) {
    const pulse = 0.72 + Math.sin(race.time * 7) * 0.28;
    for (const pad of race.track.boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.fillStyle = 'rgba(20,24,32,0.55)';
      roundRect(ctx, -34, -27, 68, 54, 9);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,169,77,${pulse})`;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const x = -20 + i * 19;
        ctx.beginPath();
        ctx.moveTo(x, -17);
        ctx.lineTo(x + 13, 0);
        ctx.lineTo(x, 17);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawItemBoxes(ctx, race) {
    for (const box of race.track.itemRows) {
      if (box.taken > 0) continue;
      const bob = Math.sin(race.time * 3.4 + box.spin) * 4;
      ctx.save();
      ctx.translate(box.x, box.y + bob);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(0, 20 - bob, 19, 7, 0, 0, Math.PI * 2); ctx.fill();
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 42);
      glow.addColorStop(0, 'rgba(255,212,59,0.55)');
      glow.addColorStop(1, 'rgba(255,212,59,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(Math.sin(box.spin) * 0.22);
      const grad = ctx.createLinearGradient(-19, -19, 19, 19);
      grad.addColorStop(0, '#ffe066');
      grad.addColorStop(0.5, '#fab005');
      grad.addColorStop(1, '#f08c00');
      ctx.fillStyle = grad;
      roundRect(ctx, -19, -19, 38, 38, 9);
      ctx.fill();
      ctx.strokeStyle = '#fff3bf';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#7a4a00';
      ctx.font = `900 27px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 2);
      ctx.restore();
    }
  }

  drawBananas(ctx, race) {
    for (const banana of race.bananas) {
      ctx.save();
      ctx.translate(banana.x, banana.y);
      ctx.rotate(Math.sin(banana.wobble) * 0.25);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(1, 7, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
      drawBananaShape(ctx, 1);
      ctx.restore();
    }
  }

  drawRockets(ctx, race) {
    for (const rocket of race.rockets) {
      ctx.save();
      ctx.translate(rocket.x, rocket.y);
      ctx.rotate(rocket.heading + Math.sin(rocket.wobble) * 0.06);
      // Flame
      const flame = 16 + Math.sin(rocket.wobble * 2.2) * 6;
      ctx.fillStyle = '#ff922b';
      ctx.beginPath();
      ctx.moveTo(-16, -6); ctx.lineTo(-16 - flame, 0); ctx.lineTo(-16, 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffe066';
      ctx.beginPath();
      ctx.moveTo(-16, -3.5); ctx.lineTo(-16 - flame * 0.62, 0); ctx.lineTo(-16, 3.5);
      ctx.closePath(); ctx.fill();
      // Body
      const grad = ctx.createLinearGradient(0, -9, 0, 9);
      grad.addColorStop(0, '#f1f3f5');
      grad.addColorStop(1, '#adb5bd');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.quadraticCurveTo(14, -9, -8, -8);
      ctx.lineTo(-16, -5); ctx.lineTo(-16, 5); ctx.lineTo(-8, 8);
      ctx.quadraticCurveTo(14, 9, 24, 0);
      ctx.fill();
      ctx.fillStyle = '#e03131';
      ctx.beginPath();
      ctx.moveTo(24, 0); ctx.quadraticCurveTo(15, -8, 6, -7.4); ctx.lineTo(6, 7.4); ctx.quadraticCurveTo(15, 8, 24, 0);
      ctx.fill();
      ctx.fillStyle = '#c92a2a';
      ctx.beginPath();
      ctx.moveTo(-12, -6); ctx.lineTo(-22, -15); ctx.lineTo(-18, -4); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-12, 6); ctx.lineTo(-22, 15); ctx.lineTo(-18, 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#343a40';
      ctx.beginPath(); ctx.arc(2, 0, 4.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#74c0fc';
      ctx.beginPath(); ctx.arc(3, -1, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  drawParticles(ctx, race) {
    for (const p of race.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = p.type === 'smoke' ? a * 0.42 : a * 0.9;
      ctx.fillStyle = p.color;
      const size = p.type === 'smoke' ? p.size * (1.7 - a * 0.7) : p.size * a + 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawKart(ctx, race, kart) {
    const rumble = kart.offroadRumble * 2.2;
    const rx = rumble ? (Math.random() - 0.5) * rumble : 0;
    const ry = rumble ? (Math.random() - 0.5) * rumble : 0;
    ctx.save();
    ctx.translate(kart.x + rx, kart.y + ry);

    // Shadow + player marker ring.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.ellipse(3, 7, 27, 15, kart.heading, 0, Math.PI * 2); ctx.fill();
    if (kart.isPlayer) {
      ctx.strokeStyle = `rgba(255,212,59,${0.75 + Math.sin(race.time * 6) * 0.25})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.ellipse(0, 2, 36, 24, kart.heading, 0, Math.PI * 2); ctx.stroke();
    }

    ctx.rotate(kart.heading);
    const squash = 1 + kart.squash * 0.13;
    ctx.scale(squash, 2 - squash > 0 ? 1 / squash : 1);

    // Wheels
    ctx.fillStyle = '#191d24';
    for (const [wx, wy] of [[15, -17], [15, 17], [-15, -18], [-15, 18]]) {
      roundRect(ctx, wx - 8, wy - 5.5, 16, 11, 4);
      ctx.fill();
      ctx.fillStyle = '#495057';
      ctx.beginPath(); ctx.arc(wx, wy, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#191d24';
    }
    // Rear spoiler
    ctx.fillStyle = kart.accent;
    roundRect(ctx, -27, -19, 9, 38, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, -26, -19, 3, 38, 2); ctx.fill();
    // Body: nose, side pods, cockpit tub
    const bodyGrad = ctx.createLinearGradient(0, -18, 0, 18);
    bodyGrad.addColorStop(0, kart.color);
    bodyGrad.addColorStop(1, kart.accent);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.quadraticCurveTo(26, -11, 12, -13);
    ctx.lineTo(-8, -16);
    ctx.quadraticCurveTo(-22, -15, -22, -6);
    ctx.lineTo(-22, 6);
    ctx.quadraticCurveTo(-22, 15, -8, 16);
    ctx.lineTo(12, 13);
    ctx.quadraticCurveTo(26, 11, 30, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Racing stripe + number roundel
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.moveTo(29, -3.4); ctx.lineTo(8, -3.4); ctx.lineTo(8, 3.4); ctx.lineTo(29, 3.4);
    ctx.quadraticCurveTo(31, 0, 29, -3.4);
    ctx.fill();
    ctx.beginPath(); ctx.arc(15, 0, 6.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#212529';
    ctx.font = `900 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.id + 1), 15, 0.5);
    // Exhausts
    ctx.fillStyle = '#868e96';
    ctx.fillRect(-26, -9, 6, 5);
    ctx.fillRect(-26, 4, 6, 5);
    // Seat + driver
    ctx.fillStyle = '#2b3038';
    roundRect(ctx, -14, -10, 17, 20, 6); ctx.fill();
    ctx.fillStyle = kart.accent;
    ctx.beginPath(); ctx.ellipse(-4, 0, 9.5, 10.5, 0, 0, Math.PI * 2); ctx.fill();
    // Arms to the wheel
    ctx.strokeStyle = kart.accent;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(7, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-2, 8); ctx.lineTo(7, 6); ctx.stroke();
    ctx.strokeStyle = '#212529';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(8, 0, 4.6, 7, 0, 0, Math.PI * 2); ctx.stroke();
    // Helmet with visor
    const helmGrad = ctx.createRadialGradient(-7, -4, 2, -4, 0, 11);
    helmGrad.addColorStop(0, '#ffffff');
    helmGrad.addColorStop(0.35, kart.color);
    helmGrad.addColorStop(1, kart.accent);
    ctx.fillStyle = helmGrad;
    ctx.beginPath(); ctx.arc(-4, 0, 9.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16222e';
    ctx.beginPath();
    ctx.ellipse(1.5, 0, 5.4, 7.2, 0, -1.15, 1.15);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(140,220,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(2.6, -2.4, 3.2, 3.6, 0.3, -1.1, 1.1);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    // Shield bubble + name tag (unrotated)
    if (kart.shieldTimer > 0) {
      ctx.save();
      ctx.translate(kart.x, kart.y);
      const pulse = 1 + Math.sin(race.time * 8) * 0.05;
      const grad = ctx.createRadialGradient(-8, -10, 4, 0, 0, 40 * pulse);
      grad.addColorStop(0, 'rgba(160,240,255,0.12)');
      grad.addColorStop(0.8, 'rgba(90,200,240,0.20)');
      grad.addColorStop(1, 'rgba(90,200,240,0.55)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, 40 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(190,245,255,0.85)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.ellipse(-15, -19, 10, 5, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (!kart.isPlayer) {
      ctx.save();
      ctx.font = `800 13px ${FONT}`;
      const w = ctx.measureText(kart.name).width + 16;
      ctx.fillStyle = 'rgba(10,20,32,0.62)';
      roundRect(ctx, kart.x - w / 2, kart.y - 52, w, 19, 9);
      ctx.fill();
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.arc(kart.x - w / 2 + 10, kart.y - 42.5, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(kart.name, kart.x - w / 2 + 19, kart.y - 42);
      ctx.restore();
    } else {
      // Bouncing marker arrow over the player.
      const bob = Math.sin(race.time * 5) * 4;
      ctx.save();
      ctx.translate(kart.x, kart.y - 58 + bob);
      ctx.fillStyle = '#ffd43b';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 13); ctx.lineTo(-11, -4); ctx.lineTo(-4.5, -4); ctx.lineTo(-4.5, -13);
      ctx.lineTo(4.5, -13); ctx.lineTo(4.5, -4); ctx.lineTo(11, -4);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ---- HUD ---------------------------------------------------------------
  drawHud(ctx, race, view) {
    const player = race.karts[0];

    // Position + lap + clock, top-left.
    panel(ctx, 18, 16, 252, player.bestLap ? 126 : 104);
    text(ctx, ordinal(player.place), 36, 54, 52, '#ffd43b');
    text(ctx, `of ${race.karts.length}`, 118, 64, 21, '#cfe3f5');
    text(ctx, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 36, 96, 23, '#ffffff');
    text(ctx, formatTime(race.raceTime), 150, 96, 23, '#9fd8ff');
    if (player.bestLap) text(ctx, `best lap ${formatTime(player.bestLap)}`, 36, 124, 16, 'rgba(255,255,255,0.8)', 'left', 700);

    // Standings, top-right.
    const sx = VIEW_W - 218;
    panel(ctx, sx, 16, 200, 30 + race.karts.length * 27);
    text(ctx, 'STANDINGS', sx + 16, 34, 16, '#ffd43b');
    race.standings.forEach((kart, i) => {
      const y = 60 + i * 27;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,212,59,0.20)';
        roundRect(ctx, sx + 7, y - 12, 186, 24, 7);
        ctx.fill();
      }
      text(ctx, `${i + 1}`, sx + 20, y, 17, '#fff');
      ctx.fillStyle = kart.color;
      roundRect(ctx, sx + 42, y - 8, 16, 16, 4);
      ctx.fill();
      text(ctx, kart.name, sx + 66, y, 17, kart.isPlayer ? '#ffd43b' : '#eaf2fa');
      const gap = kart.finished ? formatTime(kart.finishTime)
        : i === 0 ? '—' : `+${Math.max(0, (race.standings[0].totalProg - kart.totalProg) / 9).toFixed(0)}m`;
      text(ctx, gap, sx + 186, y, 14, 'rgba(255,255,255,0.72)', 'right', 700);
    });

    // Centre message banner.
    if (race.messageTimer > 0 && race.message) {
      ctx.save();
      ctx.font = `900 30px ${FONT}`;
      const w = ctx.measureText(race.message).width + 56;
      ctx.globalAlpha = Math.min(1, race.messageTimer / 0.4);
      panel(ctx, VIEW_W / 2 - w / 2, 26, w, 52, 0.72);
      text(ctx, race.message, VIEW_W / 2, 53, 30, '#ffe066', 'center');
      ctx.restore();
    }

    // Item slot + speedometer, bottom-right.
    const ix = VIEW_W - 150;
    const iy = VIEW_H - 150;
    panel(ctx, ix, iy, 132, 132, 0.82);
    if (player.item) {
      const bob = Math.sin(race.time * 5) * 3;
      drawItemIcon(ctx, player.item, ix + 66, iy + 52 + bob, 34);
      text(ctx, ITEMS[player.item].name, ix + 66, iy + 96, 16, '#ffe066', 'center');
      text(ctx, '[Space] use', ix + 66, iy + 116, 13, 'rgba(255,255,255,0.75)', 'center', 700);
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.30)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 7]);
      roundRect(ctx, ix + 33, iy + 20, 66, 66, 14);
      ctx.stroke();
      ctx.restore();
      text(ctx, 'no item', ix + 66, iy + 102, 15, 'rgba(255,255,255,0.6)', 'center', 700);
    }
    const kmh = Math.round(Math.abs(player.speed) * 0.42);
    text(ctx, `${kmh}`, ix - 24, VIEW_H - 62, 46, player.boostTimer > 0 ? '#ffa94d' : '#ffffff', 'right');
    text(ctx, 'km/h', ix - 24, VIEW_H - 28, 16, 'rgba(255,255,255,0.75)', 'right', 700);

    // Drift charge bar, bottom-centre.
    if (player.drifting || player.driftCharge > 0) {
      const w = 300;
      const x = VIEW_W / 2 - w / 2;
      const y = VIEW_H - 58;
      panel(ctx, x - 12, y - 26, w + 24, 56, 0.7);
      text(ctx, player.driftTier >= 2 ? 'MAX DRIFT BOOST!' : player.driftTier >= 1 ? 'DRIFT BOOST READY' : 'DRIFTING…', VIEW_W / 2, y - 8, 17,
        player.driftTier >= 2 ? '#ffa94d' : player.driftTier >= 1 ? '#74c0fc' : '#e9ecef', 'center');
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      roundRect(ctx, x, y + 6, w, 13, 7);
      ctx.fill();
      const frac = Math.min(1, player.driftCharge / 1.55);
      ctx.fillStyle = player.driftTier >= 2 ? '#ff922b' : player.driftTier >= 1 ? '#4dabf7' : '#ced4da';
      if (frac > 0.02) {
        roundRect(ctx, x, y + 6, w * frac, 13, 7);
        ctx.fill();
      }
    }

    this.drawMinimap(ctx, race);
  }

  drawMinimap(ctx, race) {
    const w = 218;
    const h = 156;
    const x = 18;
    const y = VIEW_H - h - 18;
    panel(ctx, x, y, w, h, 0.72);
    const scale = Math.min((w - 24) / WORLD.w, (h - 24) / WORLD.h);
    const ox = x + (w - WORLD.w * scale) / 2;
    const oy = y + (h - WORLD.h * scale) / 2;
    const samples = race.track.samples;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    samples.forEach((s, i) => {
      const px = ox + s.x * scale;
      const py = oy + s.y * scale;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#3d4451';
    ctx.lineWidth = 4.4;
    ctx.stroke();
    // Shortcut hint on the minimap.
    const sc = race.track.shortcut;
    ctx.strokeStyle = '#e8b06a';
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(ox + sc.ax * scale, oy + sc.ay * scale);
    ctx.lineTo(ox + sc.bx * scale, oy + sc.by * scale);
    ctx.stroke();
    ctx.setLineDash([]);
    // Start tick.
    const s0 = samples[0];
    ctx.fillStyle = '#ffd43b';
    ctx.fillRect(ox + s0.x * scale - 2, oy + s0.y * scale - 7, 4, 14);
    for (const kart of race.karts) {
      ctx.fillStyle = kart.color;
      ctx.strokeStyle = kart.isPlayer ? '#fff' : 'rgba(0,0,0,0.5)';
      ctx.lineWidth = kart.isPlayer ? 2.6 : 1.4;
      ctx.beginPath();
      ctx.arc(ox + kart.x * scale, oy + kart.y * scale, kart.isPlayer ? 6 : 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCountdown(ctx, race) {
    const n = Math.ceil(race.countdown);
    const frac = race.countdown - Math.floor(race.countdown);
    const label = n >= 1 ? String(n) : 'GO!';
    const scale = 1 + (1 - frac) * 0.25;
    ctx.save();
    ctx.translate(VIEW_W / 2, 232);
    ctx.scale(scale, scale);
    // Start lights
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = n <= 3 - i && n >= 1 ? '#e03131' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(-64 + i * 64, -118, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.font = `900 124px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(label, 5, 6);
    ctx.fillStyle = n >= 1 ? '#ffffff' : '#69db7c';
    ctx.fillText(label, 0, 0);
    ctx.restore();
    text(ctx, 'Hold ↑ to launch — drift with Shift, items with Space', VIEW_W / 2, 392, 21, 'rgba(255,255,255,0.92)', 'center', 700);
  }

  drawTitle(ctx, race, view) {
    // Left title card over the live grid scene.
    const grad = ctx.createLinearGradient(0, 0, 640, 0);
    grad.addColorStop(0, 'rgba(8,24,40,0.88)');
    grad.addColorStop(0.78, 'rgba(8,24,40,0.72)');
    grad.addColorStop(1, 'rgba(8,24,40,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 660, VIEW_H);

    text(ctx, 'PAPAYA', 64, 108, 86, '#ffd43b');
    text(ctx, 'SLIPSTREAM GP', 64, 182, 62, '#ffffff');
    text(ctx, '8 karts · 3 laps · Kala Bay Circuit', 66, 232, 24, '#9fd8ff', 'left', 700);
    text(ctx, 'Drift the S-bend, dodge the bananas,', 66, 276, 21, '#eaf2fa', 'left', 600);
    text(ctx, 'and dare the dirt shortcut across the hairpin.', 66, 304, 21, '#eaf2fa', 'left', 600);

    const controls = [
      ['↑ ↓ ← → / WASD', 'drive'],
      ['Shift (hold + steer)', 'drift → release for boost'],
      ['Space / E', 'use item'],
      ['Mouse / touch', 'steer & pedals'],
      ['P pause · M mute', ''],
    ];
    controls.forEach(([key, what], i) => {
      const y = 352 + i * 32;
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      roundRect(ctx, 64, y - 13, 218, 26, 7);
      ctx.fill();
      text(ctx, key, 76, y, 16, '#ffe066', 'left', 800);
      text(ctx, what, 294, y, 16, '#dbe9f5', 'left', 600);
    });

    // Item legend
    const items = ['nitro', 'rocket', 'banana', 'shield'];
    items.forEach((item, i) => {
      const x = 96 + i * 118;
      drawItemIcon(ctx, item, x, 526, 24);
      text(ctx, ITEMS[item].name.replace('Seeker ', '').replace('Bubble ', ''), x, 552, 14, '#dbe9f5', 'center', 700);
    });

    const b = this.startButton;
    const pulse = 1 + Math.sin(view.time * 4) * 0.02;
    ctx.save();
    ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    ctx.scale(pulse, pulse);
    const btnGrad = ctx.createLinearGradient(0, -b.h / 2, 0, b.h / 2);
    btnGrad.addColorStop(0, '#ffa94d');
    btnGrad.addColorStop(1, '#e8590c');
    ctx.fillStyle = btnGrad;
    roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffe8cc';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, '▶  START RACE', 0, 1, 30, '#ffffff', 'center');
    ctx.restore();
    text(ctx, 'or press Enter', b.x + b.w + 18, b.y + b.h / 2, 17, 'rgba(255,255,255,0.8)', 'left', 600);
  }

  drawPodium(ctx, race) {
    const player = race.karts[0];
    ctx.fillStyle = 'rgba(6,18,32,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 620;
    const h = 560;
    const x = VIEW_W / 2 - w / 2;
    const y = 44;
    panel(ctx, x, y, w, h, 0.92);
    // Trophy
    ctx.save();
    ctx.translate(VIEW_W / 2, y + 74);
    const gold = ctx.createLinearGradient(0, -44, 0, 44);
    gold.addColorStop(0, '#ffe066');
    gold.addColorStop(1, '#f08c00');
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(-34, -42); ctx.lineTo(34, -42); ctx.lineTo(28, 6);
    ctx.quadraticCurveTo(24, 30, 0, 32);
    ctx.quadraticCurveTo(-24, 30, -28, 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f08c00';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(-40, -22, 15, Math.PI * 0.5, Math.PI * 1.65); ctx.stroke();
    ctx.beginPath(); ctx.arc(40, -22, 15, -Math.PI * 0.65, Math.PI * 0.5); ctx.stroke();
    ctx.fillRect(-7, 32, 14, 16);
    roundRect(ctx, -26, 48, 52, 11, 4); ctx.fill();
    ctx.fillStyle = '#fff3bf';
    ctx.font = `900 30px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.place), 0, -8);
    ctx.restore();

    const headline = player.place === 1 ? 'You win the Papaya Cup!'
      : player.place <= 3 ? `Podium! You finished ${ordinal(player.place)}`
        : `You finished ${ordinal(player.place)} of ${race.karts.length}`;
    text(ctx, headline, VIEW_W / 2, y + 158, 38, '#ffd43b', 'center');
    text(ctx, `Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, VIEW_W / 2, y + 192, 19, '#cfe3f5', 'center', 700);

    race.standings.forEach((kart, i) => {
      const ry = y + 232 + i * 36;
      if (kart.isPlayer) {
        ctx.fillStyle = 'rgba(255,212,59,0.18)';
        roundRect(ctx, x + 34, ry - 16, w - 68, 32, 9);
        ctx.fill();
      }
      text(ctx, ordinal(i + 1), x + 78, ry, 20, i === 0 ? '#ffd43b' : '#ffffff', 'right');
      ctx.fillStyle = kart.color;
      roundRect(ctx, x + 96, ry - 10, 20, 20, 5);
      ctx.fill();
      text(ctx, kart.name, x + 128, ry, 20, kart.isPlayer ? '#ffd43b' : '#eaf2fa');
      const result = kart.finished ? formatTime(kart.finishTime)
        : `+${Math.max(1, Math.round((race.standings[0].totalProg - kart.totalProg) / 9))}m back`;
      text(ctx, result, x + w - 52, ry, 18, 'rgba(255,255,255,0.8)', 'right', 700);
    });

    const b = this.againButton;
    const btnGrad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    btnGrad.addColorStop(0, '#ffa94d');
    btnGrad.addColorStop(1, '#e8590c');
    ctx.fillStyle = btnGrad;
    roundRect(ctx, b.x, b.y, b.w, b.h, 15);
    ctx.fill();
    ctx.strokeStyle = '#ffe8cc';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, '↻  RACE AGAIN (R)', VIEW_W / 2, b.y + b.h / 2 + 1, 25, '#ffffff', 'center');
  }

  drawPause(ctx) {
    ctx.fillStyle = 'rgba(6,18,32,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(ctx, VIEW_W / 2 - 230, VIEW_H / 2 - 110, 460, 220, 0.92);
    text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 56, 44, '#ffd43b', 'center');
    text(ctx, 'P / Esc to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 2, 20, '#eaf2fa', 'center', 700);
    text(ctx, 'Shift drift · Space item · M mute', VIEW_W / 2, VIEW_H / 2 + 40, 17, 'rgba(255,255,255,0.75)', 'center', 600);
  }

  drawTouch(ctx, view) {
    const buttons = [
      ['◀', 74, VIEW_H - 210, view.touch.left],
      ['▶', 168, VIEW_H - 210, view.touch.right],
      ['GAS', VIEW_W - 84, VIEW_H - 300, view.touch.gas],
      ['DRIFT', VIEW_W - 196, VIEW_H - 300, view.touch.drift],
      ['ITEM', VIEW_W - 84, VIEW_H - 404, view.touch.item],
    ];
    for (const [label, x, y, active] of buttons) {
      ctx.save();
      ctx.globalAlpha = active ? 0.85 : 0.45;
      ctx.fillStyle = active ? '#e8590c' : '#123a5c';
      ctx.beginPath(); ctx.arc(x, y, 42, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      text(ctx, label, x, y, label.length > 1 ? 17 : 30, '#fff', 'center');
      ctx.restore();
    }
  }
}

export function drawBananaShape(ctx, scale = 1) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffd43b';
  ctx.strokeStyle = '#d9a400';
  ctx.lineWidth = 2;
  for (const rot of [-0.7, 0, 0.7]) {
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, -4);
    ctx.quadraticCurveTo(13, 2, 11, 15);
    ctx.quadraticCurveTo(5, 8, -1, 6);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#8a5a33';
  ctx.fillRect(-2.5, -10, 5, 8);
  ctx.restore();
}

export function drawItemIcon(ctx, item, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 30;
  ctx.scale(s, s);
  if (item === 'nitro') {
    const grad = ctx.createLinearGradient(-13, 0, 13, 0);
    grad.addColorStop(0, '#e03131');
    grad.addColorStop(0.5, '#ff6b6b');
    grad.addColorStop(1, '#c92a2a');
    ctx.fillStyle = grad;
    roundRect(ctx, -13, -24, 26, 46, 9); ctx.fill();
    ctx.fillStyle = '#868e96';
    ctx.fillRect(-6, -31, 12, 8);
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(2, -16); ctx.lineTo(-8, 4); ctx.lineTo(-1, 4); ctx.lineTo(-4, 16);
    ctx.lineTo(9, -4); ctx.lineTo(2, -4);
    ctx.closePath(); ctx.fill();
  } else if (item === 'rocket') {
    ctx.rotate(-0.6);
    ctx.fillStyle = '#ff922b';
    ctx.beginPath();
    ctx.moveTo(-18, -6); ctx.lineTo(-34, 0); ctx.lineTo(-18, 6);
    ctx.closePath(); ctx.fill();
    const grad = ctx.createLinearGradient(0, -11, 0, 11);
    grad.addColorStop(0, '#f8f9fa');
    grad.addColorStop(1, '#adb5bd');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.quadraticCurveTo(16, -11, -10, -10);
    ctx.lineTo(-18, -6); ctx.lineTo(-18, 6); ctx.lineTo(-10, 10);
    ctx.quadraticCurveTo(16, 11, 30, 0);
    ctx.fill();
    ctx.fillStyle = '#e03131';
    ctx.beginPath();
    ctx.moveTo(30, 0); ctx.quadraticCurveTo(17, -10, 7, -9.4); ctx.lineTo(7, 9.4);
    ctx.quadraticCurveTo(17, 10, 30, 0);
    ctx.fill();
    ctx.fillStyle = '#c92a2a';
    ctx.beginPath(); ctx.moveTo(-13, -7); ctx.lineTo(-25, -18); ctx.lineTo(-19, -4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-13, 7); ctx.lineTo(-25, 18); ctx.lineTo(-19, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#74c0fc';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  } else if (item === 'banana') {
    ctx.scale(1.55, 1.55);
    drawBananaShape(ctx, 1);
  } else if (item === 'shield') {
    const grad = ctx.createRadialGradient(-9, -11, 4, 0, 0, 30);
    grad.addColorStop(0, 'rgba(200,245,255,0.25)');
    grad.addColorStop(0.8, 'rgba(90,200,240,0.35)');
    grad.addColorStop(1, 'rgba(90,200,240,0.75)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a5e8ff';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(-11, -14, 9, 5, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e7fbff';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, 1); ctx.lineTo(-3, 9); ctx.lineTo(12, -8);
    ctx.stroke();
  }
  ctx.restore();
}
