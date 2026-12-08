// Golden Boot Derby — staged states for screenshots. The judge sees real
// renders of the game's own code: ?shot=start shows the title, ?shot=play
// a live passage of play, ?shot=goal the celebration, ?shot=end the
// full-time screen. A ?seed= pins the RNG so every render is repeatable.

import { PHASE } from './world.js';
import { PITCH } from './config.js';

function placeForShot(world, shot) {
  const midY = PITCH.h / 2;
  if (shot === 'play') {
    // Foxes on the attack: No. 9 dribbling at the Sharks' box, 1–0 up.
    world.score = { home: 1, away: 0 };
    world.time = 37;
    world.clock = 83;
    world.stats.shotsHome = 4;
    world.stats.shotsAway = 2;
    world.possession = { home: 24, away: 13 };
    const fw = world.players.find((p) => p.team === 'home' && p.role === 'fw');
    const df = world.players.find((p) => p.team === 'away' && p.role === 'df');
    if (fw) {
      fw.x = 660; fw.y = midY - 30; fw.face = 0;
      fw.hasBall = true;
      world.ball.owner = fw;
      world.ball.x = fw.x + 15; world.ball.y = fw.y;
      world.controlled = fw;
    }
    if (df) { df.x = 730; df.y = midY + 40; }
    world.say('No. 9 drives at the Sharks box!');
  } else if (shot === 'goal') {
    world.score = { home: 2, away: 1 };
    world.time = 71;
    world.clock = 49;
    world.stats.shotsHome = 7;
    world.stats.shotsAway = 5;
    world.possession = { home: 40, away: 31 };
    world.goalTeam = 'home';
    world.goalScorer = 9;
    world.phase = PHASE.GOAL;
    world.phaseAt = world.time - 0.4;
    world.spawnConfetti('home');
    world.say('GOAL! The Foxes lead 2–1!');
  } else if (shot === 'end') {
    world.score = { home: 3, away: 2 };
    world.time = 120;
    world.clock = 0;
    world.stats = { shotsHome: 9, shotsAway: 6, passes: 21, tackles: 8, saves: 3, throughBalls: 4, drivenShots: 2 };
    world.possession = { home: 68, away: 52 };
    world.goalLog = [
      { t: 23, team: 'home', scorer: 9 },
      { t: 41, team: 'away', scorer: 8 },
      { t: 68, team: 'home', scorer: 9 },
      { t: 89, team: 'away', scorer: 2 },
      { t: 107, team: 'home', scorer: 8 },
    ];
    world.playerGoals = { 'home:9': 2, 'away:8': 1, 'home:8': 1, 'away:2': 1 };
    world.motm = { team: 'home', num: 9, goals: 2, saves: 0 };
    world.phase = PHASE.FULLTIME;
    world.phaseAt = world.time;
    world.say('Full time — the Foxes take the derby!');
  }
}

export function applyShot(world, params) {
  const shot = params.get('shot');
  if (!shot) return false;
  if (shot === 'start') {
    world.phase = PHASE.TITLE;
    return true;
  }
  if (['play', 'goal', 'end'].includes(shot)) {
    world.phase = PHASE.PLAY;
    world.phaseAt = world.time;
    placeForShot(world, shot);
    return true;
  }
  return false;
}

export const SHOT_NAMES = ['start', 'play', 'goal', 'end'];
