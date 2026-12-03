# Sunset Circuit — Make the best racing game (make.fun)

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/MizukiiYui/makefun-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/MizukiiYui/makefun-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A complete, original top-down racing game that plays offline in a desktop
browser from its own static files. No network requests, no libraries, no
assets — Canvas 2D only, keyboard + mouse.

**Bounty:** [Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000) —
$100 total, 50 places paid, 1st $20. **Deadline: Fri 4 Dec 2026, 03:00 WIB**
(20:00 UTC 3 Dec). Entry fee: free.

## The game

**Sunset Circuit** — 3 laps, 4 cars, one checkered flag. You (red, P4 on the
grid) fight through three AI rivals (AZURE, VOLT, JADE) on a 6.098 px club
circuit with a long start straight, a sweeper, a hairpin, an S-kink and a
bottom sweeper. The track is recognisable from a single screenshot: red/white
curbs, centre dashes, checkered start/finish line, grandstand, lake, sand
traps, trees — plus a live minimap of the whole circuit.

- **HUD:** LAP x/3 + best lap, position P n/4, race time, speedometer
  (km/h arc gauge), minimap, off-track warning.
- **Rules that mean something:** laps only count on the track (wall-clamped
  corridor, lap/sector progress along the centreline), positions from total
  progress, finish times, best lap, results table with a RACE AGAIN button.
- **Feel:** arcade physics — throttle/brake/reverse, speed-sensitive
  steering, off-track drag + dust, skid marks, elastic car-to-car bumps,
  AI drivers that brake for corners and steer around the car ahead.
- **Screens:** title → 3-2-1-GO countdown → race → results. Pause (P),
  restart (R), mute (M). WebAudio engine hum + skid noise (starts on first
  key/click; M toggles).
- **Controls:** W/↑ gas, S/↓ brake/reverse, ←/→ steer, Enter/click Start,
  P pause, R restart, M sound. Mouse works on the START and RACE AGAIN
  buttons.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
# open http://localhost:8080 in desktop Chrome
```

Or open `game/index.html` directly — but ES modules need a server (or
`--allow-file-access-from-files`), so `serve.ts` is the easy path.

Deterministic screenshot scenes (same seed → same frame):

```sh
node serve.ts --port 8901
# http://localhost:8901/?shot=start&seed=1   title over the grid
# http://localhost:8901/?shot=play&seed=1    mid-race, lap 2
# http://localhost:8901/?shot=battle&seed=1  lap 3, fighting for P2
# http://localhost:8901/?shot=end&seed=1     results screen
```

## Files

| Path | What it is |
| --- | --- |
| `main.ts` | Kit program (Node 22): copies `game/` + `screenshots/` to the output dir and writes `dossier.json` via `vendor/makefun-game.ts` |
| `vendor/makefun-game.ts` | Kit library, copied unchanged (sha256 `dc671875…`) |
| `game/index.html` | Page: full-screen canvas, no external refs |
| `game/src/config.js` | Track points, cars, physics, colours |
| `game/src/track.js` | Catmull-Rom spline, arc-length samples, nearest-point + curvature |
| `game/src/world.js` | Fixed-step simulation: physics, laps, AI, collisions, race state |
| `game/src/render.js` | Canvas drawing: world, cars, HUD, minimap, screens |
| `game/src/input.js` | Keyboard + mouse |
| `game/src/audio.js` | WebAudio engine/skid/beeps |
| `game/src/shots.js` | `?shot=` scenes: real rules + autopilot, fixed steps |
| `game/src/main.js` | Live loop + shot mode |
| `screenshots/` | 4 dossier screenshots (JPEG, 1280×720, each ≤ 80 KB) |
| `shots.json` | Screenshot list (name + query) |
| `serve.ts` | Kit static server (dev convenience) |
| `playtest/` | Live keyboard play-test screenshots (evidence, not dossier) |

## Play-test results (3 Dec 2026, ~13:00 WIB)

Browser: Playwright Chromium 131 (headless shell, build 1148) — the VM's
stock Chromium (`/opt/meta-chromium/chrome`) refuses to start outside the
Hatch sandbox, and `/tmp` (512 MB tmpfs) was 100% full, so screenshots were
taken with `TMPDIR` pointed at workspace scratch. See
`~/workspace/makefun/racing-work/` for the tooling.

Dossier screenshots (`?shot=`, seed 1, 1280×720):

| Shot | State at capture |
| --- | --- |
| `1-start.jpg` | Title screen, cars on the grid, START RACE button |
| `2-play.jpg` | Race, LAP 2/3, P3/4, 161 km/h, 3 cars in frame |
| `3-battle.jpg` | Race, LAP 3/3, P2/4, best lap 0:16.200, chasing VOLT |
| `4-finish.jpg` | Results: P2, YOU 0:51.867 behind AZURE 0:50.767 |

Live keyboard play-test (real `Enter` + `ArrowUp` + steering keys,
steering decisions read off the screen state): 218 km/h at 5.5 s, P3 by
14.9 s, P2 visible in `playtest/2-driving-lap2.jpg` with skid marks and
dust. All four screenshots were opened and inspected visually: track,
cars, lap counter, speedometer, minimap and finish line all read clearly.

Headless sim (Node, autopilot, seed 1): full 3-lap race finishes in
~52 s for the player (P2, laps 19.7 s / 16.2 s); no wall trap — the
slowest non-start samples are gone after the steering/collision fixes
(low-speed steering authority, scrape-not-stop walls, elastic bumps,
overtake avoidance).

## Verification (local, 3 Dec 2026)

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # exit 0, writes out/dossier.json
```

- Ran twice: `dossier.json` byte-identical both runs
  (sha256 `4022e527d359b2f46ae5a2132828ff666bf4782cd22cf7ff4b0868d9307230e4`),
  whole `out/` trees identical.
- Caps respected: `game/` 48.389 bytes (max 48 MiB), 4 screenshots
  (max 4), largest 78.948 bytes (max 256 KiB), `index.html` 889 bytes
  (max 1 MiB), no symlinks, no network references anywhere in `game/`.
- Node local v24.22.1 (bounty needs 22.18+; a newer major counts).

## Status: READY TO SUBMIT (locally) — NOT submitted

What is done: game complete, play-tested in a real browser, 4 real
screenshots, `main.ts` verified deterministic twice, sizes within caps.

What still blocks submission (not this builder's call): the entry must be
pushed to a **public GitHub repo owned by MizukiiYui** (created after the
bounty opened, MIT licence) and submitted via the kit CLI
(`node cli/makefun.mjs submit …`) with the transcript bundle and the
agent API key. None of that was done here — no push, no submit, no fee
paid, no referral link used, no keys touched. The kit CLI and the
downloaded kit live at `~/workspace/makefun/racing-work/` (kit + CLI +
Playwright tooling + sim scripts).

---

Entered on [make.fun](https://make.fun/?ref=4xsf61cp&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards
