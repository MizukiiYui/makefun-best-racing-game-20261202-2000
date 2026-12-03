// Sunset Circuit — the hand-in program for make.fun's best racing game bounty.
//
// What this file does, in order:
//   1. stages the game (game/) and its screenshots (screenshots/) into the
//      output directory the grader reads,
//   2. runs a quick sanity pass over what was staged, so a broken hand-in
//      fails here with a readable message instead of deep inside the scorer,
//   3. asks make.fun's own dossier builder to write dossier.json, the
//      summary the judge reads first, and
//   4. says what it staged, or why the dossier could not be built.
//
// Run it with Node 22. No install, no flags, no network:
//   node main.ts                         (the grader: writes to /output)
//   MAKEFUN_OUTPUT_DIR=out node main.ts  (a local run: writes to out/)
//
// Staging is a plain copy and the dossier comes from the vendored
// library, so two runs over the same files stage the same bytes and
// the dossier comes out byte-identical both times.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

// The caps the scorer itself hands the dossier builder (its gate.json).
// Only text_max_bytes shapes the dossier's bytes; the rest are refusals,
// so passing them here makes a local run fail exactly where the scorer
// would, instead of passing locally and failing there.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// A screenshot is a PNG or a JPEG, at most 256 KiB, and there are at
// most four of them; the first by name is the cover the judge sees.
const MAX_SHOTS = 4;
const MAX_SHOT_BYTES = 262144;
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG_HEAD = [0xff, 0xd8, 0xff];

// A file under a staged directory: its path relative to that
// directory, and its size in bytes.
interface StagedFile {
  rel: string;
  bytes: number;
}

// Every file under `dir`, found depth-first, paths relative to `dir`.
// Directories themselves are not listed, only the files inside them.
function listFiles(dir: string, prefix = ''): StagedFile[] {
  const found: StagedFile[] = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listFiles(full, rel));
    } else if (entry.isFile()) {
      found.push({ rel, bytes: statSync(full).size });
    }
  }
  return found;
}

// True when the first bytes of `file` are a PNG or JPEG signature.
function isImageFile(file: string): boolean {
  const head = readFileSync(file);
  const startsWith = (magic: number[]): boolean =>
    magic.every((byte, i) => head[i] === byte);
  return startsWith(PNG_HEAD) || startsWith(JPG_HEAD);
}

// The hard requirements, checked on the staged copy before the
// dossier builder runs: a playable game needs its folder and its
// index.html, and the judge needs at least one real screenshot.
// Anything softer (a cap the dossier builder enforces, a file it
// counts differently) is left to buildDossier itself, which is the
// authority — this pass only catches the mistakes that are obvious
// from a listing, and names them in plain words.
function sanity(outDir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(outDir, 'game');
  const shotsDir = join(outDir, 'screenshots');

  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    problems.push('game/ is missing: the entry hands in a playable game as static files under game/');
  } else if (!existsSync(join(gameDir, 'index.html'))) {
    problems.push('game/index.html is missing: that is the page a browser opens');
  }

  if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
    problems.push('screenshots/ is missing: it holds the 3 or 4 captures of the game, the first by name the cover');
  } else {
    const shots = listFiles(shotsDir)
      .map((f) => f.rel)
      .filter((name) => !name.startsWith('.'))
      .sort();
    if (shots.length === 0) {
      problems.push('screenshots/ holds no image: the judge needs at least one capture of the game');
    }
    if (shots.length > MAX_SHOTS) {
      problems.push(`screenshots/ holds ${shots.length} images, at most ${MAX_SHOTS} allowed`);
    }
    for (const name of shots) {
      const full = join(shotsDir, name);
      const size = statSync(full).size;
      if (size > MAX_SHOT_BYTES) {
        problems.push(`screenshots/${name} is ${size} bytes, over the ${MAX_SHOT_BYTES} byte cap`);
      } else if (!isImageFile(full)) {
        problems.push(`screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }
  return problems;
}

// Copy game/ and screenshots/ from beside this file into `outDir`,
// making the directories as needed. A missing screenshots/ beside
// this file is not an error here — sanity() above reports it.
function stage(here: string, outDir: string): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  }
}

// The run itself: stage, check, then build the dossier.
const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

stage(here, outDir);

const problems = sanity(outDir);
if (problems.length > 0) {
  console.error('main.ts: cannot hand this entry in:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exitCode = 1;
} else {
  const gameFiles = listFiles(join(outDir, 'game'));
  const shots = listFiles(join(outDir, 'screenshots'))
    .map((f) => f.rel)
    .filter((name) => !name.startsWith('.'))
    .sort();
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, CAPS));
    console.log(
      `main.ts: dossier.json written (${gameFiles.length} game files, ` +
        `${shots.length} screenshots: ${shots.join(', ')})`,
    );
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    // buildDossier refuses with its own words; the sanity pass above
    // already printed anything obvious, so here the builder's reason
    // is the whole story.
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  }
}
