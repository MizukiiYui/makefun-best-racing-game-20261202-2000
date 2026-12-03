// Sunset Circuit — simulation: arcade car physics, lap/sector logic,
// AI drivers, collisions, race state machine. Pure fixed-step logic
// (STEP = 1/60): the renderer and the screenshot autopilot both drive it.
import { CARS, CAR, HALF_W, LAPS, PHYSICS, STEP } from './config.js';
import { TRACK, nearest, pointAt, wrap, maxCurvAhead } from './track.js';
import { mulberry32 } from './random.js';

const SAMPLE_PX = TRACK.length / TRACK.count; // px per sample (~6)
const TWO_PI = Math.PI * 2;

function normAngle(a) {
  while (a > Math.PI) a -= TWO_PI;
  while (a < -Math.PI) a += TWO_PI;
  return a;
}
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Steering + pedals for a driver following the racing line. `others` lets
 * the driver steer around the car directly ahead instead of ramming it. */
function driveLine(car, skill, lookAhead, rng, others) {
  const look = lookAhead + car.speed * 0.16;
  // Sidestep the car directly ahead, if one is on my line.
  let avoid = 0;
  for (const o of others ?? []) {
    if (o === car) continue;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 0 && ahead < 150 && Math.abs(side) < 48) {
      avoid = side > 0 ? -55 : 55; // pass on the clear side
      break;
    }
  }
  const targetIdx = car.index + Math.round(look / SAMPLE_PX);
  const tp = pointAt(targetIdx, car.offset + avoid);
  const desired = Math.atan2(tp.y - car.y, tp.x - car.x);
  const diff = normAngle(desired - car.angle);
  const wobble = (rng() - 0.5) * 0.05;
  const steer = clamp((diff + wobble) * 2.4, -1, 1);
  const curv = maxCurvAhead(car.index, 150 + car.speed * 0.35);
  const cornerFactor = clamp(1 - curv * 11, 0.4, 1);
  const targetSpeed = PHYSICS.topSpeed * cornerFactor * skill;
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed * 1.12 ? 1 : 0;
  return { throttle, brake, steer };
}

function makeCar(def, index, lateral, rng) {
  const p = pointAt(index, lateral);
  return {
    name: def.name,
    color: def.color,
    dark: def.dark,
    skill: def.skill,
    offset: def.offset,
    x: p.x,
    y: p.y,
    angle: p.angle,
    speed: 0,
    index,
    lateral,
    offTrack: false,
    skidding: false,
    progress: -(TRACK.count - index) * SAMPLE_PX, // negative: behind the start line
    prevIndex: index,
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    rng,
  };
}

export class World {
  constructor(seed = 1) {
    this.seed = seed;
    this.reset(seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    this.rng = mulberry32(seed);
    // Grid: AI ahead, player last — a race to fight through.
    const gridIdx = [TRACK.count - 30, TRACK.count - 66, TRACK.count - 102, TRACK.count - 138];
    const gridLat = [-26, 26, -26, 26];
    const order = [1, 2, 3, 0]; // AZURE, VOLT, JADE, YOU
    this.cars = order.map((ci, slot) => makeCar(CARS[ci], gridIdx[slot], gridLat[slot], mulberry32(seed * 31 + ci * 7 + 3)));
    this.player = this.cars[3];
    this.screen = 'title';
    this.countdownT = 0;
    this.raceTime = 0;
    this.message = '';
    this.messageT = 0;
    this.firstFinishT = null;
    this.results = null;
    this.skids = [];
    this.dust = [];
    this.raceOver = false;
  }

  startCountdown() {
    this.screen = 'countdown';
    this.countdownT = 3.2;
    this.raceTime = 0;
    this.message = '';
  }

  get countdownNumber() {
    if (this.screen !== 'countdown') return null;
    const t = this.countdownT;
    if (t > 2.2) return 3;
    if (t > 1.2) return 2;
    if (t > 0.2) return 1;
    return 0; // GO
  }

  /** One fixed step. `input` = { throttle, brake, steer } for the player. */
  step(dt, input) {
    if (this.screen === 'countdown') {
      this.countdownT -= dt;
      if (this.countdownT <= 0) {
        this.screen = 'race';
        this.message = 'GO!';
        this.messageT = 1.0;
        for (const c of this.cars) c.lapStart = 0;
      }
      return;
    }
    if (this.screen !== 'race') return;
    this.raceTime += dt;
    if (this.messageT > 0) {
      this.messageT -= dt;
      if (this.messageT <= 0) this.message = '';
    }

    // Player.
    this.stepCar(this.player, input, dt);
    // AI. Finished cars keep cruising at a cool-down pace.
    for (const car of this.cars) {
      if (car === this.player) continue;
      const skill = car.finished ? car.skill * 0.55 : car.skill;
      this.stepCar(car, driveLine(car, skill, 70, car.rng, this.cars), dt);
    }
    this.collideCars();
    this.updateLaps();
    this.updateMarks(dt);

    // Race end: everyone home, or 20 s after the first finisher.
    if (this.firstFinishT !== null && this.raceTime - this.firstFinishT > 20) this.finishRace();
    else if (this.cars.every((c) => c.finished)) this.finishRace();
  }

  stepCar(car, input, dt) {
    const offTrack = Math.abs(car.lateral) > HALF_W - 14;
    car.offTrack = offTrack;

    // Steering: less lock at high speed, but never zero authority —
    // a car pinned against the wall at low speed must still be able to
    // turn away from it.
    const spd = Math.abs(car.speed);
    const speedFactor = Math.max(0.35, Math.min(1, spd / 140));
    const maxSteer = PHYSICS.steerRate * (1 - 0.35 * Math.min(1, spd / PHYSICS.topSpeed));
    car.angle += input.steer * maxSteer * speedFactor * dt * (car.speed < 0 ? -1 : 1);

    // Longitudinal forces.
    let acc = 0;
    const top = offTrack ? PHYSICS.offTrackMax : PHYSICS.topSpeed;
    if (input.throttle > 0) {
      acc += PHYSICS.accel * input.throttle * (offTrack ? PHYSICS.offTrackAccel : 1);
    }
    if (input.brake > 0) acc -= (car.speed > 5 ? PHYSICS.brake : PHYSICS.accel * 0.55) * input.brake;
    acc -= PHYSICS.rolling * Math.sign(car.speed);
    acc -= (PHYSICS.drag * car.speed * Math.abs(car.speed)) / 400;
    car.speed += acc * dt;
    car.speed = clamp(car.speed, -PHYSICS.reverseMax, top + 40);
    if (offTrack && car.speed > PHYSICS.offTrackMax) car.speed += (PHYSICS.offTrackMax - car.speed) * Math.min(1, dt * 2);

    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;

    // Stay inside the corridor: the track edge is a wall, the grass is a runoff.
    const n = nearest(car.x, car.y, car.index);
    let idxDelta = n.index - car.prevIndex;
    if (idxDelta > TRACK.count / 2) idxDelta -= TRACK.count;
    if (idxDelta < -TRACK.count / 2) idxDelta += TRACK.count;
    car.progress += idxDelta * SAMPLE_PX;
    car.prevIndex = n.index;
    car.index = n.index;
    car.lateral = n.lateral;
    if (Math.abs(n.lateral) > HALF_W + 20) {
      const s = TRACK.samples[n.index];
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const over = Math.abs(n.lateral) - (HALF_W + 20);
      const sign = Math.sign(n.lateral);
      car.x -= nx * over * sign;
      car.y -= ny * over * sign;
      // Scrape, don't stop: gentle drag plus a nudge of the heading back
      // toward the track, so a wall touch costs time without trapping the car.
      car.speed *= 0.985;
      car.angle += normAngle(s.angle - car.angle) * 0.08;
      car.lateral = sign * (HALF_W + 20);
    }

    car.skidding = Math.abs(input.steer) > 0.55 && spd > 320;
  }

  /** Equal-mass elastic bump along the contact normal: momentum is
   * exchanged, not destroyed, so a rear-end shove pushes the car ahead
   * forward instead of dragging both cars to a crawl. Heading changes
   * are capped so a bump never spins a car around. */
  collideCars() {
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) {
        const a = this.cars[i];
        const b = this.cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = 42;
        if (d < 0.01 || d >= min) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = (min - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const vax = Math.cos(a.angle) * a.speed;
        const vay = Math.sin(a.angle) * a.speed;
        const vbx = Math.cos(b.angle) * b.speed;
        const vby = Math.sin(b.angle) * b.speed;
        const rvn = (vbx - vax) * nx + (vby - vay) * ny;
        if (rvn >= 0) continue; // separating already
        const an = vax * nx + vay * ny;
        const bn = vbx * nx + vby * ny;
        const swap = bn - an;
        const nax = vax + nx * swap;
        const nay = vay + ny * swap;
        const nbx = vbx - nx * swap;
        const nby = vby - ny * swap;
        for (const [car, vx, vy] of [[a, nax, nay], [b, nbx, nby]]) {
          const mag = Math.hypot(vx, vy);
          if (mag < 30) {
            car.speed *= 0.9;
            continue;
          }
          const wantAngle = Math.atan2(vy, vx);
          const turn = normAngle(wantAngle - car.angle);
          car.angle += Math.max(-0.5, Math.min(0.5, turn));
          // Speed along the (possibly adjusted) heading, damped a touch.
          car.speed = (vx * Math.cos(car.angle) + vy * Math.sin(car.angle)) * 0.98;
        }
      }
    }
  }

  updateLaps() {
    for (const car of this.cars) {
      if (car.finished) continue;
      const lapsDone = car.progress >= 0 ? Math.floor(car.progress / TRACK.length) : 0;
      const lap = Math.min(LAPS, lapsDone + 1);
      if (lap > car.lap) {
        const t = this.raceTime - car.lapStart;
        car.lapTimes.push(t);
        if (car.bestLap === null || t < car.bestLap) car.bestLap = t;
        car.lapStart = this.raceTime;
        car.lap = lap;
        if (car === this.player && lap === LAPS) {
          this.message = 'FINAL LAP!';
          this.messageT = 2.0;
        }
      }
      if (car.progress >= LAPS * TRACK.length) {
        car.finished = true;
        car.finishTime = this.raceTime;
        if (this.firstFinishT === null) this.firstFinishT = this.raceTime;
        if (car === this.player) {
          this.message = 'FINISH!';
          this.messageT = 2.5;
        }
      }
    }
  }

  updateMarks(dt) {
    for (const car of this.cars) {
      if (car.skidding && Math.abs(car.speed) > 100) {
        const bx = car.x - Math.cos(car.angle) * 16;
        const by = car.y - Math.sin(car.angle) * 16;
        const px = -Math.sin(car.angle);
        const py = Math.cos(car.angle);
        this.skids.push({ x: bx + px * 8, y: by + py * 8, a: car.angle, life: 4 });
        this.skids.push({ x: bx - px * 8, y: by - py * 8, a: car.angle, life: 4 });
      }
      if (car.offTrack && Math.abs(car.speed) > 120 && this.rng() < 0.5) {
        this.dust.push({ x: car.x + (this.rng() - 0.5) * 30, y: car.y + (this.rng() - 0.5) * 30, r: 3 + this.rng() * 5, life: 0.7 });
      }
    }
    if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
    for (let i = this.skids.length - 1; i >= 0; i -= 1) {
      this.skids[i].life -= dt;
      if (this.skids[i].life <= 0) this.skids.splice(i, 1);
    }
    for (let i = this.dust.length - 1; i >= 0; i -= 1) {
      const d = this.dust[i];
      d.life -= dt;
      d.r += dt * 14;
      if (d.life <= 0) this.dust.splice(i, 1);
    }
  }

  /** Rank key: finished cars by finish time, the rest by progress. */
  rankKey(car) {
    return car.finished ? 1e12 - car.finishTime * 1000 : car.progress;
  }

  standings() {
    return [...this.cars].sort((a, b) => this.rankKey(b) - this.rankKey(a));
  }

  playerPosition() {
    return this.standings().indexOf(this.player) + 1;
  }

  finishRace() {
    if (this.raceOver) return;
    this.raceOver = true;
    this.screen = 'results';
    const order = this.standings();
    this.results = order.map((car, i) => ({
      pos: i + 1,
      name: car.name,
      color: car.color,
      time: car.finished ? car.finishTime : null,
      bestLap: car.bestLap,
      laps: car.lapTimes.length,
    }));
  }

  /** Autopilot for the player (screenshot scenes): same racing-line driver. */
  autopilot() {
    return driveLine(this.player, 1.0, 85, this.rng, this.cars);
  }
}

export { STEP };
