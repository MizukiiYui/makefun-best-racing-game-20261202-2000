// Track: a closed Catmull-Rom spline through the control points, resampled
// to a dense polyline with arc-length data. The world asks it for the nearest
// sample (with a hint index, so each query is a small windowed search), the
// curvature ahead (for braking) and the racing line.
import { CONTROL_POINTS } from './config.js';

const SAMPLE_STEP = 6; // px between samples along the spline

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) raw.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Resample to even spacing so "index" is proportional to distance.
  const samples = [];
  let acc = 0;
  let prev = raw[0];
  for (let i = 1; i <= raw.length; i += 1) {
    const cur = raw[i % raw.length];
    const d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    acc += d;
    if (acc >= SAMPLE_STEP || i === raw.length) {
      samples.push({ x: cur[0], y: cur[1], dist: 0 });
      acc = 0;
    }
    prev = cur;
  }
  const N = samples.length;
  let total = 0;
  for (let i = 0; i < N; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % N];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    total += Math.hypot(b.x - a.x, b.y - a.y);
    a.dist = total;
  }
  // Curvature: angle change per sample, smoothed over a small window.
  for (let i = 0; i < N; i += 1) {
    let sum = 0;
    for (let k = -2; k <= 2; k += 1) {
      const a = samples[(i + k + N) % N].angle;
      const b = samples[(i + k + 1 + N) % N].angle;
      let d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      sum += d;
    }
    samples[i].curv = sum / 5;
  }
  return { samples, length: total };
}

const { samples, length } = buildSamples();
export const TRACK = { samples, length, count: samples.length };

/** Wrap an index into [0, count). */
export function wrap(i) {
  const n = TRACK.count;
  return ((i % n) + n) % n;
}

/** Point on the centreline at sample `i`, optionally offset laterally. */
export function pointAt(i, lateral = 0) {
  const s = TRACK.samples[wrap(i)];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle, curv: s.curv };
}

/**
 * Nearest sample to (x, y). `hint` is the last known index: the search window
 * around it covers any move in one step; a full scan only happens when the
 * car is far from its hint (teleport / first frame). Returns
 * { index, dist2, lateral } where lateral is signed distance from the
 * centreline (positive = left of travel direction).
 */
export function nearest(x, y, hint) {
  const N = TRACK.count;
  const scan = (lo, hi) => {
    let best = -1;
    let bestD = Infinity;
    for (let k = lo; k <= hi; k += 1) {
      const i = wrap(k);
      const s = TRACK.samples[i];
      const dx = s.x - x;
      const dy = s.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, dist2: bestD };
  };
  let r = scan(hint - 60, hint + 60);
  if (r.dist2 > 500 * 500) r = scan(0, N - 1);
  const s = TRACK.samples[r.index];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const lateral = (x - s.x) * nx + (y - s.y) * ny;
  return { index: r.index, dist2: r.dist2, lateral };
}

/** Largest |curvature| over the next `px` of track from sample `i`. */
export function maxCurvAhead(i, px) {
  const steps = Math.max(1, Math.round(px / SAMPLE_STEP));
  let m = 0;
  for (let k = 0; k < steps; k += 1) {
    const c = Math.abs(TRACK.samples[wrap(i + k)].curv);
    if (c > m) m = c;
  }
  return m;
}
