// Screenshot scenes behind ?shot=start|play|battle|end&seed=N. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by the same racing-line autopilot that drives the AI, so every
// frame is what a short game really looks like — and the same seed always
// gives the same frame.
import { STEP } from './config.js';
import { World } from './world.js';

const PLAY_SECONDS = 26;
const BATTLE_SECONDS = 54; // seed 300: lap 3, P2, AZURE alongside + VOLT ahead
const END_LIMIT_SECONDS = 420;

/**
 * Stage `world` to the named scene and return the screen to draw.
 * start: title over the grid. play/battle: mid-race after N seconds.
 * end: the results screen (autopilot runs the whole race).
 */
export function stageShot(name, seed) {
  const world = new World(seed);
  if (name !== 'play' && name !== 'battle' && name !== 'end') {
    return { world, screen: 'title' };
  }
  world.startCountdown();
  const limit = name === 'end' ? END_LIMIT_SECONDS : name === 'battle' ? BATTLE_SECONDS : PLAY_SECONDS;
  const steps = Math.round(limit / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, world.autopilot());
    if (world.screen === 'results') break;
  }
  return { world, screen: world.screen === 'results' ? 'results' : 'race' };
}
