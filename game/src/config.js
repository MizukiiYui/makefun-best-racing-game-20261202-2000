// Sunset Circuit — configuration: track, cars, physics, race rules.
// Everything is plain data so the world, the renderer and the screenshot
// autopilot all read the same numbers.
export const STEP = 1 / 60;
export const LAPS = 3;
export const TRACK_WIDTH = 150;
export const HALF_W = TRACK_WIDTH / 2;

// Closed-loop control points (world px, y down). A flowing club circuit:
// long start straight, right-hand sweeper, top hairpin, inner S-kink,
// bottom-left sweeper back onto the straight.
export const CONTROL_POINTS = [
  [400, 1300], [900, 1300], [1400, 1300],
  [1800, 1250], [2100, 1050], [2200, 750],
  [2100, 450], [1800, 300],
  [1400, 280], [1000, 300],
  [650, 350], [450, 550], [480, 800],
  [700, 900], [950, 850], [1100, 1000],
  [1000, 1250], [700, 1350],
];

export const WORLD = { width: 2600, height: 1700 };

// Cars: [name, body colour, accent, skill (0..1), lateral offset on the racing line]
export const CARS = [
  { name: 'YOU', color: '#e23b3b', dark: '#8f1d1d', skill: 1.0, offset: 0 },
  { name: 'AZURE', color: '#2f7fe0', dark: '#174a8f', skill: 0.97, offset: -26 },
  { name: 'VOLT', color: '#f2c230', dark: '#9a7410', skill: 0.94, offset: 24 },
  { name: 'JADE', color: '#2fae6e', dark: '#14663c', skill: 0.91, offset: -8 },
];

export const CAR = { length: 46, width: 22, halfDiag: 26 };

export const PHYSICS = {
  accel: 560, // px/s^2 at full throttle
  brake: 980,
  reverseMax: 170,
  drag: 0.32, // quadratic-ish drag coefficient (1/s at speed)
  rolling: 28, // constant drag px/s^2
  steerRate: 3.4, // rad/s at full lock, scaled by speed factor
  steerGrip: 0.86, // how much of the velocity follows the heading
  offTrackMax: 300, // speed cap on grass
  offTrackAccel: 0.35, // throttle multiplier on grass
  topSpeed: 640, // px/s
};

export const KMH = 0.32; // px/s -> km/h for the speedometer

export const COLORS = {
  grassA: '#5d8a3c',
  grassB: '#547e36',
  sand: '#d9c27a',
  water: '#3f7fae',
  asphalt: '#3a3d44',
  asphaltEdge: '#2b2e34',
  curbRed: '#d84040',
  curbWhite: '#f2f0e6',
  line: '#e8e4d2',
  startLine: '#111111',
};
