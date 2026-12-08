// Golden Boot Derby — tuning constants. One place for every number the
// match, the players and the ball care about, so a balance pass touches
// this file and nothing else.

export const PITCH = {
  w: 960,
  h: 600,
  margin: 34,          // touchline to canvas edge (stands sit outside)
  goalDepth: 26,
  goalHalf: 62,        // half-height of the goal mouth
  line: '#e8f5e9',
};

export const MATCH = {
  seconds: 120,        // a full match lasts two minutes
  goalCelebrate: 2.6,  // seconds the GOAL banner holds the game
  kickoffPause: 0.9,   // whistle pause before play resumes
  goldenGoalSeconds: 30, // extra time when the derby is level: next goal wins
  maxGoals: 99,
};

export const BALL = {
  r: 9,
  friction: 0.985,     // per-frame velocity retention at 60fps
  stopSpeed: 6,
  maxSpeed: 780,
  shootPower: 620,
  passMin: 320,        // slowest pass (short, to feet)
  passMax: 540,        // longest driven pass — power scales with distance
  passThroughMax: 580, // a through ball is hit harder, into space
  throughLead: 2.2,    // how far ahead of a runner a through ball is played
  drivenPowerMul: 1.18, // Shift+Space: a driven shot flies 18% harder — and sprays wider
  dribbleGap: 15,      // ball sits this far ahead of its owner
  // A tackle only lands inside this radius — it MUST clear the 30px
  // body-separation distance, or no presser can ever get close enough
  // to win the ball and defending becomes decoration (round 3 fix:
  // the old 20px radius sat inside the 30px separation, so AI tackles
  // literally never happened and the ball only changed hands on
  // interceptions and loose balls).
  stealRadius: 34,
};

export const PLAYER = {
  r: 15,
  accel: 1500,
  maxSpeed: 235,
  sprintMul: 1.45,
  staminaMax: 100,
  staminaDrain: 34,    // per second while sprinting
  staminaRegen: 16,    // per second while not sprinting
  tackleCooldown: 1.1,
  // How far a keeper may roam from their own goal line.
  keeperRange: 96,
  // Keeper dive speed multiplier once a shot is read.
  keeperDive: 1.35,
};

// Difficulty presets: what changes is the away side's pace, reaction and
// shooting nerve — the player's team plays the same at every level.
// Round 3: the spread is real now. On Friendly the Sharks press lazily
// and their keeper is beatable; on Legend they are quicker, win more
// duels, block more shots and their keeper reads almost everything —
// and dives for it faster. The Foxes' own keeper is a constant 0.58:
// how hard the derby is should be about the Sharks, not about your
// own keeper turning into a sieve on Friendly.
export const DIFFICULTY = {
  friendly: { label: 'Friendly', aiSpeed: 0.86, aiReact: 0.5, aiShoot: 0.38, gkSave: 0.40, gkDive: 0.85, hint: 'A gentle kickabout. Learn the ropes.' },
  derby:    { label: 'Derby',    aiSpeed: 1.0,  aiReact: 0.8, aiShoot: 0.58, gkSave: 0.56, gkDive: 1.0, hint: 'Even sides. The crowd expects a show.' },
  legend:   { label: 'Legend',   aiSpeed: 1.15, aiReact: 1.0, aiShoot: 0.76, gkSave: 0.76, gkDive: 1.2, hint: 'The Sharks are ruthless. Bring your best boots.' },
};

export const TEAMS = {
  home: {
    name: 'Amber Foxes',
    short: 'FOX',
    shirt: '#f59e0b',
    shirtDark: '#b45309',
    shorts: '#1f2937',
    skin: ['#f1c27d', '#e0ac69', '#8d5524', '#ffdbac'],
  },
  away: {
    name: 'Cobalt Sharks',
    short: 'SHK',
    shirt: '#2563eb',
    shirtDark: '#1e40af',
    shorts: '#f8fafc',
    skin: ['#f1c27d', '#e0ac69', '#8d5524', '#ffdbac'],
  },
};

// Formation: five-a-side. Each entry is a home-spot as a fraction of the
// pitch (x from the home goal, y from the top touchline). The away side
// mirrors it. Roles: gk, df, df, mf, fw. The line sits high — defenders
// start close enough to midfield to get goal-side before a counter
// becomes a shot, instead of chasing it from their own box.
export const FORMATION = [
  { role: 'gk', x: 0.055, y: 0.5, num: 1 },
  { role: 'df', x: 0.30, y: 0.28, num: 2 },
  { role: 'df', x: 0.30, y: 0.72, num: 3 },
  { role: 'mf', x: 0.44, y: 0.5, num: 8 },
  { role: 'fw', x: 0.68, y: 0.5, num: 9 },
];

export const CROWD = {
  rows: 3,
  perRow: 64,
};
