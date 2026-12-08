// Golden Boot Derby — hand-in program for the make.fun soccer bounty.
// This entry is a static browser game under game/ (no build step, no
// network). Running this file copies game/ and screenshots/ into the
// output directory and writes dossier.json with the vendored make.fun
// library, exactly as the bounty requires. Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The screenshot check below is specific to this game: it refuses a
// hand-in whose screenshots do not include the title, live play, goal
// celebration and full-time scenes this entry is judged on.
//
// Round 3 polish (resubmitted before the 2026-12-08 10:00 UTC cutoff):
// the match was rebalanced from headless sims — working tackles (the old
// steal radius sat inside the body-separation distance, so AI tackles
// never happened), golden-goal extra time for a level derby, woodwork
// and near-miss drama, through balls, carriers who look for a better
// placed mate instead of shooting into a block, chasing-the-game shape,
// a real difficulty spread, floodlights and a ball trail. See README.md
// for the full list.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const gameTitle = 'Golden Boot Derby';

function screenshotCheck(dir: string): string[] {
  const problems: string[] = [];
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('Golden Boot Derby needs a screenshots/ folder with its scenes.');
    return problems;
  }
  const names = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  if (names.length < 3) problems.push(`Judging needs at least 3 screenshots, found ${names.length}.`);
  if (names.length > 4) problems.push(`Judging accepts at most 4 screenshots, found ${names.length}.`);
  const wanted = ['1-start', '2-play', '3-goal', '4-end'];
  for (const stem of wanted) {
    if (!names.some((n) => n.startsWith(stem))) problems.push(`Missing screenshot ${stem} (title, live play, goal celebration, full time).`);
  }
  return problems;
}

console.log(`${gameTitle}: preparing hand-in (round 3 polish) in ${out}`);
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const shotProblems = screenshotCheck(here);
if (shotProblems.length > 0) {
  for (const problem of shotProblems) console.error(problem);
  process.exitCode = 1;
} else {
  const caps = {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  } as Parameters<typeof buildDossier>[1];
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    console.log(`${gameTitle}: dossier written — game, screenshots and source outline are ready for the judge.`);
  } catch (err) {
    console.error(`Hand-in refused: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
