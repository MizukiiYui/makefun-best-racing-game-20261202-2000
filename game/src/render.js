// Sunset Circuit — all drawing: the world (grass, track, scenery, cars)
// and the HUD (lap, position, time, speedometer, minimap), plus the
// title / countdown / results screens. Canvas 2D only, no assets.
import { CAR, COLORS, HALF_W, KMH, LAPS, PHYSICS, TRACK_WIDTH, WORLD } from './config.js';
import { TRACK, pointAt, wrap } from './track.js';
import { mulberry32 } from './random.js';

/** Button bounds the input layer hit-tests (updated every frame). */
export const UI = {
  startButton: { x: 0, y: 0, w: 0, h: 0 },
  restartButton: { x: 0, y: 0, w: 0, h: 0 },
};

// ---- scenery, placed once with a fixed seed (same every run) ----
function distToTrack(x, y) {
  let best = Infinity;
  for (let i = 0; i < TRACK.count; i += 8) {
    const s = TRACK.samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

const scenery = (() => {
  const rng = mulberry32(20261202);
  const trees = [];
  let guard = 0;
  while (trees.length < 90 && guard < 3000) {
    guard += 1;
    const x = 80 + rng() * (WORLD.width - 160);
    const y = 80 + rng() * (WORLD.height - 160);
    if (distToTrack(x, y) < HALF_W + 55) continue;
    // Keep the lake and the grandstand clear.
    if (Math.hypot(x - 1520, y - 950) < 190) continue;
    if (x > 480 && x < 1350 && y > 1400 && y < 1500) continue;
    trees.push({ x, y, r: 13 + rng() * 12, shade: rng() });
  }
  const crowd = [];
  for (let i = 0; i < 160; i += 1) {
    crowd.push({ x: 520 + rng() * 760, y: 1428 + rng() * 34, c: ['#e23b3b', '#f2c230', '#2f7fe0', '#f2f0e6', '#2fae6e'][Math.floor(rng() * 5)] });
  }
  return { trees, crowd };
})();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(t) {
  if (t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function drawWorld(ctx, world, cam) {
  const { x: cx, y: cy, zoom } = cam;
  ctx.save();
  ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);

  // Grass + mowed stripes.
  ctx.fillStyle = COLORS.grassA;
  ctx.fillRect(cx - ctx.canvas.width / zoom, cy - ctx.canvas.height / zoom, (ctx.canvas.width / zoom) * 2, (ctx.canvas.height / zoom) * 2);
  ctx.fillStyle = COLORS.grassB;
  for (let y = 0; y < WORLD.height; y += 160) ctx.fillRect(0, y, WORLD.width, 80);

  // Lake + sand traps (infield).
  ctx.fillStyle = COLORS.water;
  ctx.beginPath();
  ctx.ellipse(1520, 950, 150, 95, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(1480, 920, 90, 45, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.sand;
  for (const [sx, sy, sr] of [[1985, 1180, 46], [585, 480, 40], [1240, 700, 34]]) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr, sr * 0.7, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTrack(ctx);
  drawGrandstand(ctx, cam);
  drawTrees(ctx);

  // Skid marks.
  ctx.strokeStyle = 'rgba(20,20,22,0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const s of world.skids) {
    ctx.globalAlpha = Math.min(1, s.life / 4);
    ctx.beginPath();
    ctx.moveTo(s.x - Math.cos(s.a) * 7, s.y - Math.sin(s.a) * 7);
    ctx.lineTo(s.x + Math.cos(s.a) * 7, s.y + Math.sin(s.a) * 7);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Dust puffs.
  for (const d of world.dust) {
    ctx.fillStyle = `rgba(214,196,150,${Math.min(0.55, d.life)})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cars: backmarkers first so the leader draws on top.
  const order = world.standings().slice().reverse();
  for (const car of order) drawCar(ctx, car, car === world.player, world.raceTime, cam.zoom);

  ctx.restore();
}

function drawTrack(ctx) {
  const N = TRACK.count;
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i <= N; i += 1) {
      const s = TRACK.samples[i % N];
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    }
    ctx.closePath();
  };
  // Asphalt edge + fill.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path();
  ctx.strokeStyle = COLORS.asphaltEdge;
  ctx.lineWidth = TRACK_WIDTH + 14;
  ctx.stroke();
  path();
  ctx.strokeStyle = COLORS.asphalt;
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  // Centre dashes.
  path();
  ctx.setLineDash([26, 36]);
  ctx.strokeStyle = COLORS.line;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Red/white curbs on the corners (both edges).
  for (const side of [-1, 1]) {
    let run = 0;
    for (let i = 0; i < N; i += 3) {
      const s = TRACK.samples[i];
      if (Math.abs(s.curv) > 0.006) {
        const a = pointAt(i, side * (HALF_W + 2));
        const b = pointAt(i + 3, side * (HALF_W + 2));
        ctx.strokeStyle = run % 2 === 0 ? COLORS.curbRed : COLORS.curbWhite;
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        run += 1;
      }
    }
  }

  // Checkered start/finish line at sample 0.
  const s0 = TRACK.samples[0];
  const nx = -Math.sin(s0.angle);
  const ny = Math.cos(s0.angle);
  const fx = Math.cos(s0.angle);
  const fy = Math.sin(s0.angle);
  const cell = 13;
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 12; c += 1) {
      const lat = -HALF_W + c * (TRACK_WIDTH / 12);
      const along = r * cell - cell;
      const x = s0.x + nx * lat + fx * along;
      const y = s0.y + ny * lat + fy * along;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f5f5' : '#151515';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s0.angle);
      ctx.fillRect(0, 0, cell, TRACK_WIDTH / 12 + 1);
      ctx.restore();
    }
  }
  // Start gantry.
  ctx.strokeStyle = '#f2c230';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(s0.x + nx * -HALF_W - fx * 4, s0.y + ny * -HALF_W - fy * 4);
  ctx.lineTo(s0.x + nx * HALF_W - fx * 4, s0.y + ny * HALF_W - fy * 4);
  ctx.stroke();
}

function drawGrandstand(ctx, cam) {
  ctx.fillStyle = '#3d3a4d';
  roundRect(ctx, 500, 1418, 800, 46, 6);
  ctx.fill();
  ctx.fillStyle = '#57536e';
  roundRect(ctx, 500, 1418, 800, 14, 6);
  ctx.fill();
  for (const p of scenery.crowd) {
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x, p.y, 4, 4);
  }
  // Label: clamp it inside the visible viewport (and over the stand) so
  // it can never be cut by the frame edge — it was clipped in the old
  // play shot whenever the camera sat right of the stand.
  ctx.fillStyle = '#f2f0e6';
  ctx.font = '700 15px Arial';
  ctx.textAlign = 'center';
  const label = 'SUNSET CIRCUIT  •  GRANDSTAND';
  const tw = ctx.measureText(label).width;
  const vw = ctx.canvas.width / cam.zoom;
  const vh = ctx.canvas.height / cam.zoom;
  const viewL = cam.x - vw / 2;
  const viewR = cam.x + vw / 2;
  const viewT = cam.y - vh / 2;
  const viewB = cam.y + vh / 2;
  if (viewR > 500 && viewL < 1300 && viewB > 1400 && viewT < 1470) {
    const lo = Math.max(viewL + 10, 500) + tw / 2;
    const hi = Math.min(viewR - 10, 1300) - tw / 2;
    if (lo <= hi) ctx.fillText(label, Math.max(lo, Math.min(hi, 900)), 1412);
  }
}

function drawTrees(ctx) {
  for (const t of scenery.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(t.x + 5, t.y + 6, t.r, t.r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.shade > 0.5 ? '#2f6b2a' : '#3a7d33';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCar(ctx, car, isPlayer, simT, zoom) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 26, 14, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  // Body.
  ctx.fillStyle = car.dark;
  roundRect(ctx, -24, -12, 48, 24, 7);
  ctx.fill();
  ctx.fillStyle = car.color;
  roundRect(ctx, -23, -11, 46, 22, 6);
  ctx.fill();
  // Nose stripe + roof.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(8, -3, 14, 6);
  ctx.fillStyle = car.dark;
  roundRect(ctx, -8, -8, 16, 16, 4);
  ctx.fill();
  // Windshield + rear wing.
  ctx.fillStyle = '#bfe3f5';
  ctx.fillRect(8, -8, 4, 16);
  ctx.fillStyle = car.dark;
  ctx.fillRect(-24, -13, 5, 26);
  // Wheels.
  ctx.fillStyle = '#151515';
  for (const [wx, wy] of [[14, -12], [14, 8], [-14, -12], [-14, 8]]) ctx.fillRect(wx, wy, 9, 5);
  // Headlights.
  ctx.fillStyle = '#fff8c0';
  ctx.fillRect(22, -8, 2, 4);
  ctx.fillRect(22, 4, 2, 4);
  ctx.restore();

  if (isPlayer) {
    // Floating marker so the player's car is obvious in a screenshot.
    // Bob follows SIM time, not performance.now(): the old wall-clock
    // bob made the same staged frame render differently per run.
    const bob = Math.sin(simT * 2.2) * 3;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - 34 + bob);
    ctx.lineTo(car.x - 8, car.y - 46 + bob);
    ctx.lineTo(car.x + 8, car.y - 46 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (zoom >= 0.9) {
    // Rival name tag: turns a coloured box into a named opponent.
    // Skipped at title zoom (0.62), where 15 px world text is unreadable.
    ctx.font = '700 15px Arial';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(car.name, car.x, car.y - 34);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.name, car.x, car.y - 34);
  }
}

// ---- HUD ----
function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(12,14,20,${alpha})`;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawHUD(ctx, world) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const p = world.player;
  const pos = world.playerPosition();
  ctx.textBaseline = 'alphabetic';

  // Lap panel (top-left).
  panel(ctx, 16, 14, 190, 76);
  ctx.fillStyle = '#f2c230';
  ctx.font = '800 30px Arial';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(p.lap, LAPS)}/${LAPS}`, 30, 46);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '600 15px Arial';
  ctx.fillText(`BEST  ${fmtTime(p.bestLap)}`, 30, 72);

  // Position + time (top-centre).
  panel(ctx, W / 2 - 105, 14, 210, 76);
  ctx.fillStyle = pos === 1 ? '#f2c230' : '#ffffff';
  ctx.font = '800 34px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(`P${pos} / 4`, W / 2, 50);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '600 15px Arial';
  ctx.fillText(fmtTime(world.raceTime), W / 2, 74);

  // Hints (top-right): words, not arrow glyphs (headless Chromium
  // renders some arrows as tofu boxes), inside an opaque panel so they
  // never sit bare on the track or clip at the frame edge.
  panel(ctx, W - 318, 14, 302, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 14px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('W gas      S rem      A / D belok', W - 304, 36);
  ctx.fillText('P jeda      R ulang      M suara', W - 304, 55);

  // Speedometer (bottom-right).
  const cx = W - 118;
  const cy = H - 108;
  const R = 82;
  panel(ctx, W - 226, H - 196, 210, 180);
  const frac = Math.min(1, Math.abs(p.speed) / PHYSICS.topSpeed);
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  ctx.strokeStyle = frac > 0.85 ? '#e23b3b' : '#f2c230';
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 0.75 + frac * Math.PI * 1.5);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(Math.abs(p.speed) * KMH)), cx, cy + 8);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '700 14px Arial';
  ctx.fillText('km/h', cx, cy + 30);
  if (p.offTrack) {
    ctx.fillStyle = '#ffb020';
    ctx.font = '800 14px Arial';
    ctx.fillText('OFF TRACK!', cx, cy + 52);
  }

  drawMinimap(ctx, world, 16, H - 166);

  // Centre message.
  if (world.message) {
    ctx.font = '800 44px Arial';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(world.message, W / 2 + 2, 152);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(world.message, W / 2, 150);
  }

  // Countdown.
  if (world.screen === 'countdown') {
    const n = world.countdownNumber;
    const label = n === 0 ? 'GO!' : String(n);
    const pop = 1 + (world.countdownT % 1) * 0.15;
    ctx.save();
    ctx.translate(W / 2, H / 2 - 40);
    ctx.scale(pop, pop);
    ctx.font = '800 120px Arial';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(label, 4, 6);
    ctx.fillStyle = n === 0 ? '#7ee787' : '#f2c230';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
}

function drawMinimap(ctx, world, x, y) {
  const w = 230;
  const h = 150;
  panel(ctx, x, y, w, h, 0.72);
  const sx = (w - 16) / WORLD.width;
  const sy = (h - 16) / WORLD.height;
  const s = Math.min(sx, sy);
  const ox = x + 8;
  const oy = y + 8;
  ctx.strokeStyle = '#8b93a7';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= TRACK.count; i += 4) {
    const sm = TRACK.samples[i % TRACK.count];
    const px = ox + sm.x * s;
    const py = oy + sm.y * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  const s0 = TRACK.samples[0];
  ctx.fillStyle = '#f2c230';
  ctx.fillRect(ox + s0.x * s - 3, oy + s0.y * s - 3, 6, 6);
  // Cars.
  for (const car of world.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * s, oy + car.y * s, car === world.player ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === world.player) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '700 12px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('SUNSET CIRCUIT', x + 10, y + h - 8);
}

// ---- screens ----
export function drawTitle(ctx, world) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(10,10,24,0.82)');
  g.addColorStop(0.55, 'rgba(10,10,24,0.45)');
  g.addColorStop(1, 'rgba(10,10,24,0.88)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2c230';
  ctx.font = '800 84px Arial';
  ctx.fillText('SUNSET CIRCUIT', W / 2, 168);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px Arial';
  ctx.fillText('3 LAPS  •  4 CARS  •  ONE CHECKERED FLAG', W / 2, 210);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '600 18px Arial';
  ctx.fillText('Balapan top-down offline: salip tiga rival, jaga kecepatan di tikungan,', W / 2, 262);
  ctx.fillText('dan jadi yang pertama melewati garis finish.', W / 2, 288);

  // Controls.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '600 18px Arial';
  ctx.fillText('W — gas      S — rem / mundur      A / D — belok', W / 2, 350);
  ctx.fillText('P — jeda      R — ulang      M — suara      Klik tombol juga bisa', W / 2, 378);

  // Start button.
  const bw = 300;
  const bh = 64;
  const bx = W / 2 - bw / 2;
  const by = 420;
  UI.startButton = { x: bx, y: by, w: bw, h: bh };
  ctx.fillStyle = '#e23b3b';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 28px Arial';
  ctx.fillText('START RACE', W / 2, by + 41);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '600 15px Arial';
  ctx.fillText('atau tekan ENTER', W / 2, by + 92);
}

export function drawResults(ctx, world) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = 'rgba(8,10,18,0.72)';
  ctx.fillRect(0, 0, W, H);
  const pw = 560;
  const ph = 380;
  const px = W / 2 - pw / 2;
  const py = H / 2 - ph / 2 - 10;
  panel(ctx, px, py, pw, ph, 0.94);
  ctx.textAlign = 'center';
  const p = world.player;
  const pos = world.results ? world.results.findIndex((r) => r.name === 'YOU') + 1 : 4;
  ctx.fillStyle = pos === 1 ? '#f2c230' : '#ffffff';
  ctx.font = '800 44px Arial';
  ctx.fillText(pos === 1 ? 'YOU WIN!' : 'RACE COMPLETE', W / 2, py + 62);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '600 17px Arial';
  ctx.fillText(`Kamu finis P${pos} — Best lap ${fmtTime(p.bestLap)}`, W / 2, py + 94);

  // Table.
  const rows = world.results ?? [];
  const ty = py + 128;
  ctx.textAlign = 'left';
  rows.forEach((r, i) => {
    const y = ty + i * 40;
    if (r.name === 'YOU') {
      ctx.fillStyle = 'rgba(242,194,48,0.16)';
      roundRect(ctx, px + 18, y - 24, pw - 36, 34, 8);
      ctx.fill();
    }
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(px + 44, y - 10, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 19px Arial';
    ctx.fillText(`P${r.pos}`, px + 66, y);
    ctx.fillText(r.name, px + 130, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cfd6e4';
    ctx.font = '600 18px Arial';
    ctx.fillText(r.time === null ? 'DNF' : fmtTime(r.time), px + pw - 30, y);
    ctx.textAlign = 'left';
  });

  // Restart button.
  const bw = 280;
  const bh = 56;
  const bx = W / 2 - bw / 2;
  const by = py + ph - 76;
  UI.restartButton = { x: bx, y: by, w: bw, h: bh };
  ctx.fillStyle = '#2fae6e';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('RACE AGAIN', W / 2, by + 36);
}

export function drawPaused(ctx) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = 'rgba(8,10,18,0.6)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px Arial';
  ctx.fillText('PAUSED', W / 2, H / 2 - 10);
  ctx.fillStyle = '#cfd6e4';
  ctx.font = '600 19px Arial';
  ctx.fillText('Tekan P untuk lanjut  •  R untuk ulang', W / 2, H / 2 + 30);
}

export { fmtTime };
