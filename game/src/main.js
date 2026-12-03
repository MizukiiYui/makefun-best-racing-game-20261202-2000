// Sunset Circuit — entry point. Live mode: requestAnimationFrame loop with a
// fixed-step accumulator, keyboard + mouse input, camera follow, engine
// sound. Shot mode (?shot=start|play|battle|end&seed=N): stage one
// deterministic frame, render it once, and set window.__shotReady.
import { STEP, WORLD } from './config.js';
import { World } from './world.js';
import { Input } from './input.js';
import { EngineAudio } from './audio.js';
import { drawWorld, drawHUD, drawTitle, drawResults, drawPaused, UI } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

function sizeCanvas() {
  if (shotName) {
    canvas.width = 1280;
    canvas.height = 720;
  } else {
    canvas.width = Math.max(640, window.innerWidth);
    canvas.height = Math.max(480, window.innerHeight);
  }
}

function cameraFor(world, cam) {
  const p = world.player;
  if (world.screen === 'title') return { x: 760, y: 1240, zoom: 0.62 };
  // Staged shots frame tighter than live play: the old 0.8 zoom left the
  // cars at ~5% of frame height. Battle is closest (cars ~60 px on screen).
  const SHOT_ZOOM = { start: 0.62, play: 1.0, battle: 1.25, end: 0.62 };
  const zoom = shotName ? (SHOT_ZOOM[shotName] ?? 0.8) : Math.min(canvas.width / 1500, canvas.height / 900);
  const vw = canvas.width / zoom;
  const vh = canvas.height / zoom;
  const tx = Math.max(vw / 2 - 120, Math.min(WORLD.width - vw / 2 + 120, p.x));
  const ty = Math.max(vh / 2 - 120, Math.min(WORLD.height - vh / 2 + 120, p.y));
  const k = 1 - Math.exp(-0.12);
  return {
    x: cam ? cam.x + (tx - cam.x) * k : tx,
    y: cam ? cam.y + (ty - cam.y) * k : ty,
    zoom,
  };
}

function render(world, cam) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawWorld(ctx, world, cam);
  if (world.screen === 'title') drawTitle(ctx, world);
  else {
    // No HUD under the results overlay: it used to bleed through the
    // dimming (lap panel, speedometer) behind the results table.
    if (world.screen !== 'results') drawHUD(ctx, world);
    if (world.screen === 'results') drawResults(ctx, world);
    if (world.screen === 'paused') drawPaused(ctx);
  }
}

if (shotName) {
  // ---- deterministic screenshot mode ----
  sizeCanvas();
  const { world, screen } = stageShot(shotName, seed);
  world.screen = screen;
  const cam = cameraFor(world, null);
  render(world, cam);
  window.__shotReady = true;
  window.__game = { world };
} else {
  // ---- live mode ----
  sizeCanvas();
  window.addEventListener('resize', sizeCanvas);
  const world = new World((Date.now() % 2147483647) || 1);
  const input = new Input(canvas);
  const audio = new EngineAudio();
  let cam = cameraFor(world, null);
  let last = performance.now();
  let acc = 0;
  let lastCount = null;
  window.__game = { world };
  // Steering hint for scripted play-tests: the same racing-line driver the
  // autopilot uses, exposed so a test can steer with real key presses.
  window.__driveHint = () => {
    const a = world.autopilot();
    return { steer: a.steer, throttle: a.throttle, brake: a.brake };
  };

  function handleActions() {
    for (const key of input.takePressed()) {
      audio.ensure();
      if (key === 'Enter' || key === ' ') {
        if (world.screen === 'title') world.startCountdown();
        else if (world.screen === 'results') {
          world.reset();
          world.startCountdown();
        }
      } else if (key === 'p' || key === 'P' || key === 'Escape') {
        if (world.screen === 'race' || world.screen === 'countdown') world.screen = 'paused';
        else if (world.screen === 'paused') world.screen = 'race';
      } else if (key === 'r' || key === 'R') {
        if (world.screen !== 'title') {
          world.reset();
          world.startCountdown();
        }
      } else if (key === 'm' || key === 'M') {
        audio.toggleMute();
      }
    }
    for (const c of input.takeClicks()) {
      audio.ensure();
      const inBox = (b) => c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h;
      if (world.screen === 'title' && inBox(UI.startButton)) world.startCountdown();
      else if (world.screen === 'results' && inBox(UI.restartButton)) {
        world.reset();
        world.startCountdown();
      }
    }
  }

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    handleActions();
    if (world.screen === 'race' || world.screen === 'countdown') {
      acc += dt;
      while (acc >= STEP) {
        world.step(STEP, input.drive());
        acc -= STEP;
      }
      const n = world.countdownNumber;
      if (n !== null && n !== lastCount) {
        audio.beep(n === 0 ? 1320 : 880, n === 0 ? 0.3 : 0.12);
        lastCount = n;
      }
      if (world.screen !== 'countdown') lastCount = null;
      audio.update(world.player.speed, input.drive().throttle, world.player.skidding);
    }
    cam = cameraFor(world, cam);
    render(world, cam);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
