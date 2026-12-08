// Golden Boot Derby — the match itself: players, ball, AI, goals, clock.
// A match is a small state machine: title -> kickoff -> play -> goal ->
// kickoff ... -> fulltime. The player always controls the home outfielder
// nearest the ball; everyone else is driven by simple, readable AI.

import { PITCH, MATCH, BALL, PLAYER, FORMATION, TEAMS, DIFFICULTY } from './config.js';
import { clamp, dist, angleTo, makeRng } from './random.js';

export const PHASE = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  GOAL: 'goal',
  FULLTIME: 'fulltime',
  PAUSED: 'paused',
};

const FIELD = {
  left: PITCH.margin,
  top: PITCH.margin,
  right: PITCH.w - PITCH.margin,
  bottom: PITCH.h - PITCH.margin,
};

function makePlayer(team, spot, rng) {
  const home = team === 'home';
  const fx = home ? spot.x : 1 - spot.x;
  const fy = spot.y;
  const x = FIELD.left + fx * (FIELD.right - FIELD.left);
  const y = FIELD.top + fy * (FIELD.bottom - FIELD.top);
  return {
    team, role: spot.role, num: spot.num,
    x, y, homeX: x, homeY: y,
    vx: 0, vy: 0, face: home ? 0 : Math.PI,
    stamina: PLAYER.staminaMax,
    tackleAt: -9, kickAt: -9, shotAt: -9, holdAt: -9, hasBall: false,
    skin: rng.pick(TEAMS[team].skin),
    bob: rng.range(0, Math.PI * 2),
  };
}

export class World {
  constructor(seedText = 'derby') {
    this.rng = makeRng(seedText);
    this.seedText = seedText;
    this.difficultyKey = 'derby';
    this.diff = DIFFICULTY.derby;
    this.phase = PHASE.TITLE;
    this.phaseAt = 0;
    this.time = 0;                 // seconds elapsed in the match
    this.clock = MATCH.seconds;    // seconds left
    this.score = { home: 0, away: 0 };
    this.stats = { shotsHome: 0, shotsAway: 0, passes: 0, tackles: 0, saves: 0, throughBalls: 0, drivenShots: 0 };
    this.possession = { home: 0, away: 0 };
    this.goalLog = [];             // every goal: { t (seconds), team, scorer }
    this.playerGoals = {};         // 'home:9' -> goals, for man of the match
    this.keeperSaves = { home: 0, away: 0 };
    this.motm = null;              // computed at full time
    this.lastTouch = 'home';
    this.goalScorer = null;
    this.goalTeam = null;
    this.message = '';
    this.messageAt = 0;
    this.ball = { x: 0, y: 0, vx: 0, vy: 0, owner: null, spin: 0, z: 0, vz: 0 };
    this.players = [];
    this.controlled = null;
    this.particles = [];
    this.crowdMood = 0.5;
    this.events = [];              // one-frame event flags for sound/render
    this.finalMinuteSaid = false;
    this.shotSeq = 0;              // id of the latest shot, for the keeper's one-roll save
    this.keeperDive = { home: null, away: null }; // per-keeper save decision for the current shot
    // Golden goal: a level derby goes to extra time instead of a flat
    // draw — 30 seconds, next goal wins. A draw that just ends is an
    // anticlimax; a derby deserves a winner.
    this.extraTime = false;
    this.extraLeft = 0;
    this.goldenGoal = false;
    this.ballTrail = [];           // fading positions of a hard-hit ball
    this.resetPositions('home');
  }

  setDifficulty(key) {
    if (!DIFFICULTY[key]) return;
    this.difficultyKey = key;
    this.diff = DIFFICULTY[key];
  }

  resetPositions(kickoffTeam) {
    this.players = [];
    for (const spot of FORMATION) {
      this.players.push(makePlayer('home', spot, this.rng));
      this.players.push(makePlayer('away', spot, this.rng));
    }
    this.ball.x = (FIELD.left + FIELD.right) / 2;
    this.ball.y = (FIELD.top + FIELD.bottom) / 2;
    this.ball.vx = 0; this.ball.vy = 0; this.ball.owner = null;
    this.ball.z = 0; this.ball.vz = 0;
    this.ball.lastPassTeam = null;
    this.ball.shotId = 0;
    this.keeperDive = { home: null, away: null };
    const taker = this.players.find((p) => p.team === kickoffTeam && p.role === 'fw');
    if (taker) {
      taker.x = this.ball.x - (kickoffTeam === 'home' ? 22 : -22);
      taker.y = this.ball.y;
      this.ball.owner = taker;
      taker.hasBall = true;
    }
    this.pickControlled();
  }

  startMatch() {
    this.score = { home: 0, away: 0 };
    this.stats = { shotsHome: 0, shotsAway: 0, passes: 0, tackles: 0, saves: 0, throughBalls: 0, drivenShots: 0 };
    this.possession = { home: 0, away: 0 };
    this.goalLog = [];
    this.playerGoals = {};
    this.keeperSaves = { home: 0, away: 0 };
    this.motm = null;
    this.time = 0;
    this.clock = MATCH.seconds;
    this.particles = [];
    this.events = [];
    this.goalScorer = null;
    this.finalMinuteSaid = false;
    this.keeperDive = { home: null, away: null };
    this.extraTime = false;
    this.extraLeft = 0;
    this.goldenGoal = false;
    this.ballTrail = [];
    this.resetPositions('home');
    this.phase = PHASE.KICKOFF;
    this.phaseAt = this.time;
    this.events.push({ type: 'whistle' });
    this.say('Kick-off! Foxes to get us going.');
  }

  say(text) {
    this.message = text;
    this.messageAt = this.time;
  }

  pickControlled() {
    const outfield = this.players.filter((p) => p.team === 'home' && p.role !== 'gk');
    let best = outfield[0];
    let bestD = Infinity;
    for (const p of outfield) {
      const d = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (this.controlled !== best) {
      this.controlled = best;
    }
  }

  homeGoalX() { return FIELD.left; }
  awayGoalX() { return FIELD.right; }
  goalCenterY() { return (FIELD.top + FIELD.bottom) / 2; }

  update(dt, input, sound) {
    if (this.phase === PHASE.TITLE || this.phase === PHASE.FULLTIME) {
      this.updateCrowd(dt);
      this.updateParticles(dt);
      return;
    }
    if (this.phase === PHASE.PAUSED) return;

    if (this.phase === PHASE.KICKOFF) {
      this.time += dt;
      this.idlePlayers(dt);
      if (this.time - this.phaseAt >= MATCH.kickoffPause) {
        this.phase = PHASE.PLAY;
        this.phaseAt = this.time;
      }
      this.updateParticles(dt);
      return;
    }

    if (this.phase === PHASE.GOAL) {
      this.time += dt;
      this.updateParticles(dt);
      this.updateCrowd(dt);
      if (this.time - this.phaseAt >= MATCH.goalCelebrate) {
        // A golden goal ends the match — there is no kick-off after it.
        if (this.goldenGoal) {
          this.finishMatch();
          return;
        }
        this.resetPositions(this.goalTeam === 'home' ? 'away' : 'home');
        this.phase = PHASE.KICKOFF;
        this.phaseAt = this.time;
        this.events.push({ type: 'whistle' });
      }
      return;
    }

    // PLAY
    this.time += dt;
    if (this.extraTime) {
      this.extraLeft = Math.max(0, this.extraLeft - dt);
      this.clock = this.extraLeft;
      if (this.extraLeft <= 0) {
        this.finishMatch();
        return;
      }
    } else {
      this.clock = Math.max(0, MATCH.seconds - this.time);
      if (this.clock <= 0) {
        // Level at the whistle? Golden goal: 30 seconds, next goal wins.
        if (this.score.home === this.score.away) {
          this.startExtraTime();
        } else {
          this.finishMatch();
        }
        return;
      }
    }
    if (this.clock <= 30 && !this.finalMinuteSaid) {
      this.finalMinuteSaid = true;
      this.say('Final minute — the derby is on the line!');
      this.crowdMood = Math.max(this.crowdMood, 0.85);
    }
    if (input.wasPressed('pause')) {
      this.phase = PHASE.PAUSED;
      this.events.push({ type: 'pause' });
      return;
    }

    this.pickControlled();
    this.updatePlayerControl(dt, input, sound);
    this.updateAI(dt, sound);
    this.separatePlayers();
    this.updateBall(dt, sound);
    this.updateCrowd(dt);
    this.updateParticles(dt);
    if (this.ball.owner) {
      this.possession[this.ball.owner.team] += dt;
    }
  }

  startExtraTime() {
    this.extraTime = true;
    this.extraLeft = MATCH.goldenGoalSeconds;
    this.clock = this.extraLeft;
    this.crowdMood = 1;
    // The Sharks kick off extra time — the Foxes had the opening whistle.
    this.resetPositions('away');
    this.phase = PHASE.KICKOFF;
    this.phaseAt = this.time;
    this.events.push({ type: 'whistle' });
    this.say('Level at full time — GOLDEN GOAL! Next goal wins the derby!');
  }

  finishMatch() {
    this.phase = PHASE.FULLTIME;
    this.phaseAt = this.time;
    this.events.push({ type: 'whistle-long' });
    // Man of the match: the derby's top scorer; a tie goes to the
    // scorer of the latest goal; a goalless derby goes to the keeper
    // who kept it that way.
    let motm = null;
    let bestGoals = 0;
    for (const entry of this.goalLog) {
      const key = `${entry.team}:${entry.scorer}`;
      const goals = this.playerGoals[key] || 0;
      if (goals > bestGoals || (goals === bestGoals && goals > 0)) {
        bestGoals = goals;
        motm = { team: entry.team, num: entry.scorer, goals, saves: 0 };
      }
    }
    if (!motm) {
      const home = this.keeperSaves.home >= this.keeperSaves.away ? 'home' : 'away';
      motm = { team: home, num: 1, goals: 0, saves: this.keeperSaves[home] };
    }
    this.motm = motm;
    const gg = this.goldenGoal ? 'Golden goal! ' : '';
    if (this.score.home > this.score.away) {
      this.say(`${gg}Full time — the Foxes take the derby!`);
      this.events.push({ type: 'cheer' });
    } else if (this.score.home < this.score.away) {
      this.say(`${gg}Full time — the Sharks steal it. Demand a rematch!`);
      this.events.push({ type: 'groan' });
    } else {
      this.say('Full time — honours even. A derby draw!');
      this.events.push({ type: 'cheer' });
    }
  }

  // --- player control -------------------------------------------------

  updatePlayerControl(dt, input, sound) {
    const p = this.controlled;
    if (!p) return;
    const move = input.axis();
    const sprinting = input.is('sprint') && move.active && p.stamina > 1;
    if (sprinting) {
      p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
      // Sprinting boots kick up chalk dust — a little puff behind the run.
      if (this.time - (p.dustAt || -9) > 0.12) {
        p.dustAt = this.time;
        this.particles.push({
          x: p.x - Math.cos(p.face) * 12, y: p.y + 12,
          vx: this.rng.range(-12, 12), vy: this.rng.range(-26, -8),
          life: 0.45, age: 0, color: '#d9c9a8', size: this.rng.range(2, 4),
        });
      }
    }
    else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
    const speed = PLAYER.maxSpeed * (sprinting ? PLAYER.sprintMul : 1) * (p.hasBall ? 0.92 : 1);
    p.vx += move.x * PLAYER.accel * dt;
    p.vy += move.y * PLAYER.accel * dt;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > speed) { p.vx *= speed / sp; p.vy *= speed / sp; }
    p.vx *= 0.93; p.vy *= 0.93;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (move.active) p.face = Math.atan2(move.y, move.x);
    this.clampToField(p, 4);

    if (p.hasBall) {
      this.carryBall(p);
      // Shift is the power modifier: Shift+Space is a driven shot
      // (harder, wilder), Shift+X is a through ball played into the
      // space ahead of your most advanced mate instead of to feet.
      // A driven shot is a choice, not a free upgrade: it flies
      // faster but sprays wider, so it is for when you mean it.
      if (input.wasPressed('shoot')) this.shoot(p, sound, input.axis().y, input.is('sprint'));
      else if (input.wasPressed('pass')) this.pass(p, sound, input.is('sprint'));
    } else if (this.ball.owner === null && dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 2) {
      this.takeBall(p);
    } else if (input.wasPressed('pass') && this.ball.owner && this.ball.owner.team === 'away'
      && dist(p.x, p.y, this.ball.owner.x, this.ball.owner.y) < BALL.stealRadius + 6
      && this.time - p.tackleAt > PLAYER.tackleCooldown) {
      // X is the tackle when you do not have the ball — the classic
      // arcade convention: the pass button becomes a lunge. Defending
      // is a deliberate, timed action, not a win for merely running
      // into the carrier: an automatic tackle on contact made winning
      // the ball back trivial for whoever chased straight at the man.
      p.tackleAt = this.time;
      this.stealBall(p);
    }
  }

  carryBall(p) {
    const bx = p.x + Math.cos(p.face) * BALL.dribbleGap;
    const by = p.y + Math.sin(p.face) * BALL.dribbleGap;
    this.ball.x = bx;
    this.ball.y = by;
    this.ball.vx = p.vx;
    this.ball.vy = p.vy;
  }

  takeBall(p) {
    if (this.ball.owner) return;
    // A ball flying faster than this cannot be trapped — it must be
    // smothered by a keeper (whose own save roll decides) or slow down
    // first. Without this gate, shots and passes get vacuumed up on
    // contact the instant they are kicked. Two exceptions keep the game
    // flowing: a pass from a teammate is meant for you, so it is
    // trappable at pass speed; and the player you control can cushion a
    // fast ball if they are already moving to meet it.
    const speed = Math.hypot(this.ball.vx, this.ball.vy);
    let limit = 320;
    if (this.ball.lastPassTeam === p.team) limit = 390;
    if (p === this.controlled && speed < 440) {
      const closing = (p.vx * this.ball.vx + p.vy * this.ball.vy) < 0
        || Math.hypot(p.vx, p.vy) > 60;
      if (closing) limit = 440;
    }
    if (speed > limit && p.role !== 'gk') return;
    this.ball.owner = p;
    p.hasBall = true;
    p.holdAt = this.time;
    this.ball.shotId = 0;
    this.ball.blockSet = null;
    this.ball.nearMissShown = false;
    this.lastTouch = p.team;
  }

  releaseBall(p) {
    if (this.ball.owner === p) {
      this.ball.owner = null;
      p.hasBall = false;
    }
  }

  // aimY: -1 aims at the top corner, +1 at the bottom corner, 0 splits
  // the difference. The player steers it with up/down as they shoot;
  // AI shooters pick a corner. Placement matters: the keeper reads one
  // corner, so a well-placed shot beats him where a central one would not.
  // driven: a Shift+Space shot — 18% more power, but a wider spray.
  shoot(p, sound, aimY = 0, driven = false) {
    const goalX = p.team === 'home' ? this.awayGoalX() : this.homeGoalX();
    const gy = this.goalCenterY();
    const corner = aimY === 0 ? this.rng.pick([-1, 1]) : Math.sign(aimY);
    const targetY = gy + corner * this.rng.range(36, 54);
    // A rushed shot — a defender breathing down the shooter's neck —
    // is wilder and weaker than a clean one. Shooting under pressure
    // is still an option, just a worse one.
    const harried = this.players.some((q) => q.team !== p.team && q.role !== 'gk'
      && dist(q.x, q.y, p.x, p.y) < 55);
    const spread = harried ? this.rng.range(-34, 34)
      : driven ? this.rng.range(-24, 24) : this.rng.range(-14, 14);
    const ang = angleTo(p.x, p.y, goalX, targetY + spread);
    const power = BALL.shootPower * this.rng.range(0.9, 1.1) * (harried ? 0.92 : 1)
      * (driven ? BALL.drivenPowerMul : 1);
    if (driven) this.stats.drivenShots++;
    this.releaseBall(p);
    this.ball.vx = Math.cos(ang) * power;
    this.ball.vy = Math.sin(ang) * power;
    this.ball.vz = this.rng.range(60, 130);
    this.ball.shotId = ++this.shotSeq;
    this.ball.shotDist = dist(p.x, p.y, goalX, gy);
    this.ball.blockSet = new Set();
    this.ball.nearMissShown = false;
    this.ball.lastPassTeam = null;
    p.kickAt = this.time;
    p.shotAt = this.time;
    if (p.team === 'home') this.stats.shotsHome++;
    else this.stats.shotsAway++;
    this.events.push({ type: 'kick', power: 1 });
    if (sound) sound.kick(1);
  }

  // through: a Shift+X ball — played into the space ahead of the
  // most advanced mate, not to his feet, so he runs onto it at pace.
  // The AI's own through balls (a mate sprinting into space) count
  // the same way; the stat is how often the derby is split open.
  pass(p, sound, through = false) {
    const mates = this.players.filter((q) => q.team === p.team && q !== p && q.role !== 'gk');
    if (!mates.length) return;
    // Best mate: ahead of the player, in the direction they face, not too far,
    // and with space — a pass to a marked man is a turnover waiting to happen.
    // A through ball ignores the safe choice and takes the furthest man
    // upfield instead: the run is the point, and the ball is played
    // further ahead of him, into the gap he is running into.
    const foes = this.players.filter((q) => q.team !== p.team && q.role !== 'gk');
    let best = mates[0];
    let bestScore = -Infinity;
    for (const q of mates) {
      const d = dist(p.x, p.y, q.x, q.y);
      const ang = angleTo(p.x, p.y, q.x, q.y);
      const align = Math.cos(ang - p.face);
      const nearestFoe = foes.reduce((m, f) => Math.min(m, dist(f.x, f.y, q.x, q.y)), Infinity);
      const score = align * 2 - d / 400 + Math.min(nearestFoe, 200) / 200;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    if (through) {
      const up = p.team === 'home' ? 1 : -1;
      best = mates.reduce((a, b) => (up * b.x > up * a.x ? b : a));
    }
    // Lead the receiver: pass to where they will be, not where they are,
    // and drive it harder the further it has to travel, so a long ball
    // still arrives at feet instead of dying halfway or overshooting.
    // A through ball: a mate sprinting into space upfield gets the ball
    // played further ahead of him, into the gap he is running into —
    // a pass to his feet would kill the run.
    const d = dist(p.x, p.y, best.x, best.y);
    const power = through
      ? clamp(320 + d * 0.6, BALL.passMin, BALL.passThroughMax)
      : clamp(300 + d * 0.55, BALL.passMin, BALL.passMax);
    const eta = d / power;
    const upfield = p.team === 'home' ? best.vx : -best.vx;
    const mateSpeed = Math.hypot(best.vx, best.vy);
    const nearestFoeToMate = foes.reduce((m, f) => Math.min(m, dist(f.x, f.y, best.x, best.y)), Infinity);
    const throughBall = through || (upfield > 90 && mateSpeed > 90 && nearestFoeToMate > 60);
    const lead = through ? BALL.throughLead : throughBall ? 1.7 : 0.8;
    if (throughBall) this.stats.throughBalls++;
    const tx = best.x + best.vx * eta * lead;
    const ty = best.y + best.vy * eta * lead;
    const ang = angleTo(p.x, p.y, tx, ty);
    this.releaseBall(p);
    this.ball.vx = Math.cos(ang) * power;
    this.ball.vy = Math.sin(ang) * power;
    this.ball.shotId = 0;
    this.ball.blockSet = null;
    this.ball.nearMissShown = false;
    this.ball.lastPassTeam = p.team;
    p.kickAt = this.time;
    this.stats.passes++;
    this.events.push({ type: 'kick', power: 0.6 });
    if (sound) sound.kick(0.6);
  }

  // --- AI -------------------------------------------------------------

  updateAI(dt, sound) {
    const d = this.diff;
    for (const p of this.players) {
      if (p === this.controlled) continue;
      if (p.role === 'gk') this.updateKeeper(p, dt);
      else if (p.team === 'home') this.updateHomeAI(p, dt);
      else this.updateAwayAI(p, dt, sound);
      this.clampToField(p, 4);
    }
  }

  steer(p, tx, ty, speedMul, dt) {
    const ang = angleTo(p.x, p.y, tx, ty);
    const d = dist(p.x, p.y, tx, ty);
    if (d < 4) return;
    const speed = PLAYER.maxSpeed * speedMul * (p.team === 'away' ? this.diff.aiSpeed : 1);
    p.vx += Math.cos(ang) * PLAYER.accel * dt;
    p.vy += Math.sin(ang) * PLAYER.accel * dt;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > speed) { p.vx *= speed / sp; p.vy *= speed / sp; }
    p.vx *= 0.93; p.vy *= 0.93;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.face = ang;
  }

  driftHome(p, dt, pull = 0.5) {
    this.steer(p, p.homeX + (this.ball.x - p.homeX) * 0.22 * pull, p.homeY + (this.ball.y - p.homeY) * 0.22 * pull, 0.55, dt);
  }

  // Is a defender standing in the shooter's lane? A shot into a crowd
  // is a blocked shot; a carrier who sees a man in front of him should
  // lay it off or work a yard of space instead of blazing away.
  laneBlocked(p, goalX) {
    return this.players.some((q) => q.team !== p.team && q.role !== 'gk'
      && dist(q.x, q.y, p.x, p.y) < 55
      && ((goalX > p.x && q.x > p.x) || (goalX < p.x && q.x < p.x)));
  }

  // A mate in a better shooting spot than the carrier: closer to goal
  // and with no defender on him. Passing to him beats shooting into a
  // block — the old carrier AI never looked up, so attacks died on the
  // first defender's boot.
  betterPlacedMate(p, goalX) {
    const gy = this.goalCenterY();
    const myD = dist(p.x, p.y, goalX, gy);
    let best = null;
    for (const q of this.players) {
      if (q.team !== p.team || q === p || q.role === 'gk') continue;
      const d = dist(q.x, q.y, goalX, gy);
      if (d > myD - 60) continue;
      const marked = this.players.some((f) => f.team !== p.team && f.role !== 'gk'
        && dist(f.x, f.y, q.x, q.y) < 50);
      if (!marked && (!best || d < dist(best.x, best.y, goalX, gy))) best = q;
    }
    return best;
  }

  // A team that is behind chases the game: an extra man joins the press
  // and the shape pushes up, instead of sitting in its shape while the
  // clock dies. Only late on — early doors, shape still matters.
  chasing(team) {
    if (this.extraTime) return this.score[team] < this.score[team === 'home' ? 'away' : 'home'];
    return this.clock <= 30
      && this.score[team] < this.score[team === 'home' ? 'away' : 'home'];
  }

  updateHomeAI(p, dt) {
    // Teammates: support the play — push up when we have the ball, press
    // the Sharks' carrier when they do, and always offer a passing lane.
    const carrier = this.ball.owner;
    if (carrier === p) {
      // A Fox with the ball drives at goal and shoots when in range —
      // but he is a teammate, not the star: he shoots half as often as
      // he used to, only with a clean look, and lays it off to a mate
      // in a better spot instead of blazing into a block. The player
      // should be the one deciding the derby, not watching their own
      // striker take every shot.
      const goalX = this.awayGoalX();
      const gy = this.goalCenterY();
      const gd = dist(p.x, p.y, goalX, gy);
      this.carryBall(p);
      const presser = this.nearestAwayToBall();
      const pressed = presser && dist(p.x, p.y, presser.x, presser.y) < 36;
      const blocked = this.laneBlocked(p, goalX);
      const openMate = this.betterPlacedMate(p, goalX);
      if (pressed && openMate && this.time - p.kickAt > 1.0 && this.rng.chance(0.9 * dt)) {
        this.pass(p, null);
      } else if (pressed && this.time - p.kickAt > 1.0 && this.rng.chance(0.8 * dt)) {
        this.pass(p, null);
      } else if (gd < 320 && this.time - p.shotAt > 1.0
        && this.rng.chance(0.32 * dt * (gd < 230 ? 3.6 : 2.4) * (blocked ? 0.3 : 1))) {
        this.shoot(p, null);
      } else if (gd > 60) {
        // Sidestep away from the presser while driving at goal.
        const dodge = pressed ? (presser.y < p.y ? 80 : -80) : this.rng.range(-70, 70);
        this.steer(p, goalX - 40, gy + dodge, 0.9, dt);
      }
      return;
    }
    if (carrier && carrier.team === 'away') {
      // Press: the nearest Fox hunts the carrier and can win it back —
      // but only once the Sharks reach our half. Deep in their own half
      // we contain instead, so they can build up and the game breathes.
      // Near our own goal a second man joins the press; the defenders
      // take goal-side marks so the lane to the keeper is occupied.
      const presser = this.nearestHomeToBall();
      const second = this.secondHomeToBall();
      // One presser at a time: if the player you control is already
      // hunting the carrier, your teammate covers goal-side instead of
      // doubling up — two men on the ball leaves the Sharks nowhere to
      // go but also leaves your own shape in ruins, and it made the
      // Sharks lose the ball within seconds of every kick-off.
      const ctrlNear = this.controlled
        && dist(this.controlled.x, this.controlled.y, carrier.x, carrier.y) < 130;
      if (presser === p) {
        if (ctrlNear) {
          this.goalSideMark(p, carrier, this.homeGoalX(), dt, p.num === 2 ? -26 : 26);
          return;
        }
        if (this.ball.x > (FIELD.left + FIELD.right) / 2) {
          // Cut off the carrier's path: run at where he is going, not
          // where he is — a chase from behind never catches a dribbler.
          const lead = 0.28;
          this.steer(p, carrier.x + carrier.vx * lead, carrier.y + carrier.vy * lead, 1.1, dt);
          if (dist(p.x, p.y, carrier.x, carrier.y) < BALL.stealRadius
            && this.time - p.tackleAt > PLAYER.tackleCooldown) {
            p.tackleAt = this.time;
            this.stealBall(p);
          }
        } else {
          // Contain: sit goal-side of the carrier, halfway home.
          this.steer(p, (carrier.x + this.homeGoalX()) / 2, carrier.y, 0.7, dt);
        }
        return;
      }
      if (second === p && (this.ball.x < FIELD.left + 350 || this.chasing('home'))) {
        this.steer(p, carrier.x, carrier.y, 0.95, dt);
        return;
      }
      if (p.role === 'df') {
        this.goalSideMark(p, carrier, this.homeGoalX(), dt, p.num === 2 ? -26 : 26);
        return;
      }
      this.driftHome(p, dt, 0.8);
      return;
    }
    const weHaveIt = carrier && carrier.team === 'home';
    if (weHaveIt && carrier !== p) {
      const chase = this.chasing('home') ? 50 : 0;
      const push = (p.role === 'fw' ? 90 : p.role === 'mf' ? 50 : 10) + chase;
      this.steer(p, p.homeX + push, p.homeY + (this.ball.y - p.homeY) * 0.3, 0.7, dt);
    } else if (!weHaveIt && !carrier) {
      // Loose ball: the pass receiver runs onto where it is going,
      // everyone else just chases it down.
      if (this.passReceiver('home') === p) {
        const ip = this.ballIntercept();
        this.steer(p, ip.x, ip.y, 1.05, dt);
      } else {
        this.steer(p, this.ball.x, this.ball.y, 0.75, dt);
      }
    } else {
      this.driftHome(p, dt);
    }
    if (!this.ball.owner && dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 2) {
      this.takeBall(p);
    }
  }

  // Goal-side mark: stand between the carrier and our goal, a step off
  // his shoulder, so the shooting lane is occupied and he has to beat a
  // man or pass — attacks cannot run straight at the keeper any more.
  goalSideMark(p, carrier, goalX, dt, offsetY = 0) {
    const d = dist(carrier.x, carrier.y, goalX, this.goalCenterY()) || 1;
    const ux = (goalX - carrier.x) / d;
    const uy = (this.goalCenterY() - carrier.y) / d;
    const tx = carrier.x + ux * 55;
    const ty = carrier.y + uy * 55 + offsetY;
    this.steer(p, tx, ty, 1.05, dt);
  }

  nearestHomeToBall() {
    let best = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== 'home' || p.role === 'gk' || p === this.controlled) continue;
      const dd = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (dd < bestD) { bestD = dd; best = p; }
    }
    return best;
  }

  secondHomeToBall() {
    let best = null;
    let bestD = Infinity;
    const first = this.nearestHomeToBall();
    for (const p of this.players) {
      if (p.team !== 'home' || p.role === 'gk' || p === this.controlled || p === first) continue;
      const dd = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (dd < bestD) { bestD = dd; best = p; }
    }
    return best;
  }

  updateAwayAI(p, dt, sound) {
    const d = this.diff;
    if (this.ball.owner === p) {
      // Dribbling shark: drive at the Foxes' goal, shoot when close —
      // but a shot needs a beat to line up, not a machine-gun, and a
      // lane full of Foxes is not a shooting chance: he looks for a
      // mate in a better spot first. Pressured hard, he tries a
      // sidestep past his man and only lays it off to a mate if he is
      // truly cornered.
      const goalX = this.homeGoalX();
      const gy = this.goalCenterY();
      const gd = dist(p.x, p.y, goalX, gy);
      this.carryBall(p);
      const presser = this.nearestHomeToBall();
      const pressed = presser && dist(p.x, p.y, presser.x, presser.y) < 36;
      const blocked = this.laneBlocked(p, goalX);
      const openMate = this.betterPlacedMate(p, goalX);
      if (pressed && openMate && this.time - p.kickAt > 1.0 && this.rng.chance(0.9 * dt)) {
        this.pass(p, sound);
      } else if (pressed && this.time - p.kickAt > 1.0 && this.rng.chance(0.55 * dt)) {
        this.pass(p, sound);
      } else if (gd < 320 && this.time - p.shotAt > 1.0
        && this.rng.chance(d.aiShoot * dt * (gd < 230 ? 3.6 : 2.4) * (blocked ? 0.35 : 1))) {
        this.shoot(p, sound);
      } else {
        const dodge = pressed ? (presser.y < p.y ? 80 : -80) : this.rng.range(-70, 70);
        this.steer(p, goalX + 40, gy + dodge, 0.92, dt);
      }
      return;
    }
    if (this.ball.owner && this.ball.owner.team === 'home') {
      // Press: the nearest Shark hunts the ball carrier, the rest cover.
      // He cuts off the carrier's path instead of chasing his heels.
      // Near their own goal a second Shark joins the press and the
      // defenders take goal-side marks, so the lane is occupied.
      const nearest = this.nearestAwayToBall();
      const second = this.secondAwayToBall();
      if (nearest === p) {
        const c = this.ball.owner;
        const lead = 0.28;
        this.steer(p, c.x + c.vx * lead, c.y + c.vy * lead, 1.1, dt);
        if (dist(p.x, p.y, this.ball.owner.x, this.ball.owner.y) < BALL.stealRadius
          && this.time - p.tackleAt > PLAYER.tackleCooldown) {
          p.tackleAt = this.time;
          this.stealBall(p);
        }
      } else if (second === p && (this.ball.x > FIELD.right - 350 || this.chasing('away'))) {
        this.steer(p, this.ball.owner.x, this.ball.owner.y, 0.95, dt);
      } else if (p.role === 'df') {
        this.goalSideMark(p, this.ball.owner, this.awayGoalX(), dt, p.num === 2 ? -26 : 26);
      } else {
        this.driftHome(p, dt, 0.8);
      }
      return;
    }
    if (!this.ball.owner) {
      // Loose ball: the pass receiver runs onto where it is going,
      // everyone else chases it down.
      if (this.passReceiver('away') === p) {
        const ip = this.ballIntercept();
        this.steer(p, ip.x, ip.y, 1.05, dt);
      } else {
        this.steer(p, this.ball.x, this.ball.y, 0.9, dt);
      }
      if (dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 2) this.takeBall(p);
      return;
    }
    // Sharks have it elsewhere: make runs into space ahead of the ball
    // so a pressured carrier has somewhere to go — not everyone drops.
    // Chasing the game, the runs go further up the pitch.
    const chase = this.chasing('away') ? 60 : 0;
    const push = (p.role === 'fw' ? 150 : p.role === 'mf' ? 90 : 20) + chase;
    this.steer(p, p.homeX + push, p.homeY + (this.ball.y - p.homeY) * 0.35, 0.8, dt);
  }

  nearestAwayToBall() {
    let best = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== 'away' || p.role === 'gk') continue;
      const dd = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (dd < bestD) { bestD = dd; best = p; }
    }
    return best;
  }

  secondAwayToBall() {
    let best = null;
    let bestD = Infinity;
    const first = this.nearestAwayToBall();
    for (const p of this.players) {
      if (p.team !== 'away' || p.role === 'gk' || p === first) continue;
      const dd = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (dd < bestD) { bestD = dd; best = p; }
    }
    return best;
  }

  // The teammate a pass is meant for: the nearest mate to where the ball
  // is going, so one player commits to meeting it instead of everyone
  // drifting while the ball rolls loose.
  passReceiver(team) {
    if (!this.ball.lastPassTeam || this.ball.lastPassTeam !== team || this.ball.owner) return null;
    const ip = this.ballIntercept();
    let best = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== team || p.role === 'gk') continue;
      const dd = dist(p.x, p.y, ip.x, ip.y);
      if (dd < bestD) { bestD = dd; best = p; }
    }
    return best;
  }

  // Where a loose ball is heading, for a receiver to run onto.
  ballIntercept() {
    return {
      x: this.ball.x + this.ball.vx * 0.3,
      y: this.ball.y + this.ball.vy * 0.3,
    };
  }

  stealBall(p) {
    const victim = this.ball.owner;
    if (!victim) return;
    // A player who has only just received the ball cannot be tackled
    // yet — the first touch is theirs.
    if (this.time - victim.holdAt < 0.5) return;
    // A carrier shields the ball from a chaser: a tackle from directly
    // behind, while the carrier is driving forward, cannot win it — the
    // presser has to get goal-side or alongside first. Chasing heels
    // forever is not defending, and it made winning the ball back
    // automatic for whoever ran straight at the carrier.
    const vSpeed = Math.hypot(victim.vx, victim.vy);
    if (vSpeed > 40) {
      const behind = ((p.x - victim.x) * victim.vx + (p.y - victim.y) * victim.vy)
        / (vSpeed * dist(p.x, p.y, victim.x, victim.y));
      if (behind < -0.2) return;
    }
    // A tackle is a gamble, not a guarantee: the presser wins it a bit
    // more than half the time, and a failed lunge leaves them beaten.
    // The Sharks' nerve grows with the difficulty — on Legend they win
    // more of their duels. (Round 3: the old 20px steal radius sat
    // inside the 30px body separation, so this roll could never even
    // be reached; the radius is 34px now and tackles happen.)
    const winChance = p.team === 'away' ? 0.38 + 0.34 * this.diff.aiReact : 0.55;
    if (!this.rng.chance(winChance)) {
      const ang = angleTo(victim.x, victim.y, p.x, p.y);
      p.vx += Math.cos(ang) * 160;
      p.vy += Math.sin(ang) * 160;
      return;
    }
    this.releaseBall(victim);
    this.takeBall(p);
    this.stats.tackles++;
    this.events.push({ type: 'kick', power: 0.4 });
    this.say(p.team === 'home' ? 'Foxes win it back!' : 'Sharks nick it away!');
  }

  updateKeeper(p, dt) {
    const ownGoalX = p.team === 'home' ? this.homeGoalX() : this.awayGoalX();
    const gy = this.goalCenterY();
    // A keeper who has the ball punts it upfield after a short hold,
    // however they came by it — never a permanent dead end. He picks
    // the mate with the most SPACE, not the furthest upfield: the old
    // punt went to the furthest man every time, straight into the
    // press, and more than half of all keeper distributions were lost
    // within three seconds. A punt is a pass, so it is marked as one —
    // the nearest mate runs onto where it is going instead of everyone
    // standing off while the ball rolls loose.
    if (this.ball.owner === p) {
      if (this.time - p.holdAt > 0.6) {
        const dir = p.team === 'home' ? 1 : -1;
        const mates = this.players.filter((q) => q.team === p.team && q.role !== 'gk');
        const foes = this.players.filter((q) => q.team !== p.team && q.role !== 'gk');
        let target = null;
        let bestSpace = -Infinity;
        for (const q of mates) {
          const nearestFoe = foes.reduce((m, f) => Math.min(m, dist(f.x, f.y, q.x, q.y)), Infinity);
          const space = nearestFoe + dir * q.x * 0.15;
          if (space > bestSpace) { bestSpace = space; target = q; }
        }
        this.releaseBall(p);
        this.ball.vx = dir * this.rng.range(360, 430);
        this.ball.vy = target
          ? clamp((target.y - this.ball.y) * 1.4, -200, 200) + this.rng.range(-40, 40)
          : this.rng.range(-140, 140);
        this.ball.shotId = 0;
        this.ball.blockSet = null;
        this.ball.lastPassTeam = p.team;
        this.events.push({ type: 'kick', power: 0.7 });
      }
      return;
    }
    const b = this.ball;
    const ballSpeed = Math.hypot(b.vx, b.vy);
    const shotIn = b.owner === null
      && Math.sign(b.vx) === Math.sign(ownGoalX - b.x)
      && ballSpeed > 300
      && Math.abs(b.x - ownGoalX) < 260;
    // One save decision per shot, made the moment the shot is read — not
    // a fresh coin flip every frame, which made keepers near-unsaveable
    // walls: a ball passing through their reach was swallowed almost
    // every time. Now the keeper commits: if the roll says save, he
    // dives at the ball's line; if it says beaten, he guesses the wrong
    // corner and the shot goes past him.
    let dive = this.keeperDive[p.team];
    if (shotIn && b.shotId && (!dive || dive.shotId !== b.shotId)) {
      const t = (ownGoalX - b.x) / b.vx;
      const yAtLine = clamp(b.y + b.vy * t, gy - PITCH.goalHalf + 6, gy + PITCH.goalHalf - 6);
      // A long shot is a comfortable read for a keeper; a shot from
      // point-blank range is not. The save roll bends with distance so
      // working the ball close is rewarded and shooting from range
      // on every attack is not a plan. The Sharks' keeper scales with
      // the difficulty; the Foxes' own keeper is a constant 0.58 — the
      // difficulty of the derby is about the Sharks, not about your
      // own keeper turning into a sieve on Friendly.
      const shotDist = b.shotDist || 250;
      const keeperSave = p.team === 'away' ? this.diff.gkSave : 0.58;
      const saveChance = clamp(keeperSave
        + (shotDist > 230 ? 0.25 : shotDist < 150 ? -0.08 : 0), 0.05, 0.9);
      const saved = this.rng.chance(saveChance);
      dive = {
        shotId: b.shotId,
        saved,
        targetY: saved ? yAtLine : gy + (b.y > gy ? -1 : 1) * this.rng.range(45, 62),
      };
      this.keeperDive[p.team] = dive;
    } else if (!shotIn) {
      this.keeperDive[p.team] = null;
      dive = null;
    }
    const ballComing = shotIn;
    let tx = ownGoalX + (p.team === 'home' ? 14 : -14);
    let ty = gy + (this.ball.y - gy) * 0.35;
    let speed = 0.8;
    if (ballComing && dive) {
      // Dive at the committed line — a read shot, or the wrong corner.
      // The Sharks' keeper gets to the line faster as the difficulty
      // climbs; the Foxes' keeper dives at the derby rate always.
      tx = this.ball.x;
      ty = dive.targetY;
      speed = PLAYER.keeperDive * (p.team === 'away' ? this.diff.gkDive : 1.0);
    }
    ty = clamp(ty, gy - PLAYER.keeperRange, gy + PLAYER.keeperRange);
    this.steer(p, tx, ty, speed, dt);
    // A keeper smothers a slow ball in front of goal, and a shot only
    // when his one-roll decision said he read it — a beaten keeper
    // watches it go past even if it brushes him.
    if (!this.ball.owner && dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 4) {
      const isShot = b.shotId && dive && dive.shotId === b.shotId && ballSpeed > 300;
      const keeperSave = p.team === 'away' ? this.diff.gkSave : 0.58;
      const saveChance = isShot ? (dive.saved ? 1 : 0) : (ballSpeed > 420 ? 1 - keeperSave : 0.95);
      if (this.rng.chance(saveChance)) {
        this.takeBall(p);
        if (ballSpeed > 260) {
          this.stats.saves++;
          this.keeperSaves[p.team]++;
        }
        this.events.push({ type: 'save', team: p.team });
        this.say(p.team === 'home' ? 'What a save by the Foxes keeper!' : 'The Sharks keeper gathers it.');
      }
    }
  }

  // --- ball -----------------------------------------------------------

  updateBall(dt, sound) {
    const b = this.ball;
    const gy = this.goalCenterY();
    // A hard-hit ball leaves a fading trail — a shot should look fast.
    const ballSpeed = Math.hypot(b.vx, b.vy);
    if (!b.owner && ballSpeed > 480) {
      this.ballTrail.push({ x: b.x, y: b.y });
      if (this.ballTrail.length > 9) this.ballTrail.shift();
    } else if (!b.owner && ballSpeed < 120) {
      this.ballTrail.length = 0;
    }
    if (b.owner) {
      b.spin += dt * 6;
      // Dribbling the ball over the goal line inside the mouth is a goal.
      if (b.x - BALL.r <= FIELD.left && Math.abs(b.y - gy) < PITCH.goalHalf) {
        this.goal('away');
        return;
      }
      if (b.x + BALL.r >= FIELD.right && Math.abs(b.y - gy) < PITCH.goalHalf) {
        this.goal('home');
        return;
      }
      return;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vx *= Math.pow(BALL.friction, dt * 60);
    b.vy *= Math.pow(BALL.friction, dt * 60);
    if (Math.hypot(b.vx, b.vy) < BALL.stopSpeed) { b.vx = 0; b.vy = 0; }
    b.spin += Math.hypot(b.vx, b.vy) * dt * 0.02;
    // Hop (visual only) decays.
    if (b.z > 0 || b.vz > 0) {
      b.vz -= 420 * dt;
      b.z = Math.max(0, b.z + b.vz * dt);
    }
    // Goal?
    if (b.x - BALL.r <= FIELD.left && Math.abs(b.y - gy) < PITCH.goalHalf) {
      this.goal('away');
      return;
    }
    if (b.x + BALL.r >= FIELD.right && Math.abs(b.y - gy) < PITCH.goalHalf) {
      this.goal('home');
      return;
    }
    // Shot block: a defender standing in the lane throws himself at the
    // ball. Each defender gets one roll per shot, so a shot through a
    // crowd is usually stopped but a clean lane stays dangerous. The
    // Sharks get braver at blocking as the difficulty climbs; the
    // Foxes block at a flat rate.
    if (b.shotId && Math.hypot(b.vx, b.vy) > 300) {
      const defending = b.vx > 0 ? 'away' : 'home';
      const blockChance = defending === 'away' ? 0.42 + 0.22 * this.diff.aiReact : 0.55;
      for (const p of this.players) {
        if (p.team !== defending || p.role === 'gk') continue;
        if (b.blockSet && b.blockSet.has(p)) continue;
        if (dist(p.x, p.y, b.x, b.y) < PLAYER.r + BALL.r + 8) {
          if (!b.blockSet) b.blockSet = new Set();
          b.blockSet.add(p);
          if (this.rng.chance(blockChance)) {
            b.vx *= -0.35;
            b.vy += this.rng.range(-170, 170);
            b.vz = 50;
            b.shotId = 0;
            this.keeperDive[defending] = null;
            this.events.push({ type: 'block', team: defending });
            this.say(defending === 'home'
              ? 'Foxes throw themselves in front of it!'
              : 'Blocked by the Sharks defence!');
            break;
          }
        }
      }
    }
    // Walls: bounce off touchlines and goal-line outside the mouth.
    // A shot that rattles the woodwork or whistles inches wide is a
    // moment, not a nothing: the crowd gasps, the board says so, and a
    // ball off the post pings back into play instead of dying on the
    // line. One gasp per shot.
    const wasShot = !!b.shotId;
    const shotSpeed = Math.hypot(b.vx, b.vy);
    if (b.y - BALL.r < FIELD.top) { b.y = FIELD.top + BALL.r; b.vy = Math.abs(b.vy) * 0.6; }
    if (b.y + BALL.r > FIELD.bottom) { b.y = FIELD.bottom - BALL.r; b.vy = -Math.abs(b.vy) * 0.6; }
    if (b.x - BALL.r < FIELD.left) {
      if (wasShot && shotSpeed > 300 && !b.nearMissShown
        && Math.abs(b.y - gy) < PITCH.goalHalf + 26) {
        b.nearMissShown = true;
        const offWood = Math.abs(b.y - gy) < PITCH.goalHalf + 8;
        this.events.push({ type: 'nearmiss', offWood });
        this.say(offWood ? 'OFF THE WOODWORK! The Foxes are denied!'
          : 'Inches wide! The crowd holds its breath.');
      }
      b.x = FIELD.left + BALL.r;
      b.vx = Math.abs(b.vx) * 0.6;
      this.events.push({ type: 'bounce' });
    }
    if (b.x + BALL.r > FIELD.right) {
      if (wasShot && shotSpeed > 300 && !b.nearMissShown
        && Math.abs(b.y - gy) < PITCH.goalHalf + 26) {
        b.nearMissShown = true;
        const offWood = Math.abs(b.y - gy) < PITCH.goalHalf + 8;
        this.events.push({ type: 'nearmiss', offWood });
        this.say(offWood ? 'OFF THE WOODWORK! The Sharks survive!'
          : 'Inches wide! So close for the Foxes.');
      }
      b.x = FIELD.right - BALL.r;
      b.vx = -Math.abs(b.vx) * 0.6;
      this.events.push({ type: 'bounce' });
    }
    // A loose ball can be picked up by anyone close and slow enough.
    if (Math.hypot(b.vx, b.vy) < 260) {
      for (const p of this.players) {
        if (dist(p.x, p.y, b.x, b.y) < PLAYER.r + BALL.r) {
          this.takeBall(p);
          break;
        }
      }
    }
  }

  goal(team) {
    this.score[team]++;
    this.goalTeam = team;
    this.goalScorer = this.ball.owner ? this.ball.owner.num : this.lastTouch;
    // The match report: every goal is logged with its time, and every
    // scorer is counted, so the full-time screen can name the derby's
    // story instead of just the scoreline.
    this.goalLog.push({ t: this.time, team, scorer: this.goalScorer });
    const key = `${team}:${this.goalScorer}`;
    this.playerGoals[key] = (this.playerGoals[key] || 0) + 1;
    this.ball.owner = null;
    this.phase = PHASE.GOAL;
    this.phaseAt = this.time;
    this.crowdMood = 1;
    this.spawnConfetti(team);
    this.events.push({ type: 'goal', team });
    if (this.extraTime) {
      this.goldenGoal = true;
      this.say(team === 'home'
        ? `GOLDEN GOAL! No. ${this.goalScorer} wins the derby for the Foxes!`
        : `GOLDEN GOAL to the Sharks. No. ${this.goalScorer} breaks Foxes hearts.`);
      return;
    }
    this.say(team === 'home'
      ? `GOAL! The Foxes lead ${this.score.home}–${this.score.away}!`
      : `Goal to the Sharks. ${this.score.home}–${this.score.away}.`);
  }

  spawnConfetti(team) {
    const color = team === 'home' ? TEAMS.home.shirt : TEAMS.away.shirt;
    for (let i = 0; i < 90; i++) {
      this.particles.push({
        x: PITCH.w / 2 + this.rng.range(-260, 260),
        y: this.rng.range(40, 200),
        vx: this.rng.range(-60, 60),
        vy: this.rng.range(40, 160),
        life: this.rng.range(1.2, 2.4),
        age: 0,
        color: this.rng.pick([color, '#ffffff', '#ffd54f', '#e8f5e9']),
        size: this.rng.range(3, 7),
      });
    }
  }

  // --- crowd & particles ----------------------------------------------

  updateCrowd(dt) {
    this.crowdMood = clamp(this.crowdMood + (0.5 - this.crowdMood) * dt * 0.2, 0, 1);
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 30 * dt;
    }
    this.particles = this.particles.filter((pt) => pt.age < pt.life);
  }

  idlePlayers(dt) {
    for (const p of this.players) {
      p.bob += dt * 2;
    }
  }

  clampToField(p, pad) {
    p.x = clamp(p.x, FIELD.left + pad, FIELD.right - pad);
    p.y = clamp(p.y, FIELD.top + pad, FIELD.bottom - pad);
  }

  // Bodies block: players cannot run through each other. Without this,
  // a defender standing in the lane was decoration — the carrier ran
  // straight through him and shot, because the only way to stop a run
  // was a tackle in a 0.2-second window. Now a goal-side defender is a
  // real obstacle: the carrier has to go around him, and that buys the
  // press the time to arrive.
  separatePlayers() {
    const minD = PLAYER.r * 2;
    for (let iter = 0; iter < 2; iter++) {
      for (let i = 0; i < this.players.length; i++) {
        for (let j = i + 1; j < this.players.length; j++) {
          const a = this.players[i];
          const b = this.players[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d >= minD || d === 0) continue;
          const push = (minD - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
        }
      }
    }
    for (const p of this.players) this.clampToField(p, 4);
  }

  // --- helpers for the UI ----------------------------------------------

  // Elapsed match time as MM:SS, for the goal log on the full-time screen.
  goalTimeText(t) {
    const s = Math.floor(t);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  // Man of the match, in words, for the full-time screen.
  motmText() {
    const m = this.motm;
    if (!m) return '';
    const team = m.team === 'home' ? 'Amber Foxes' : 'Cobalt Sharks';
    if (m.goals > 0) {
      return `Man of the match: No. ${m.num}, ${team} — ${m.goals} goal${m.goals > 1 ? 's' : ''}`;
    }
    return `Man of the match: No. 1, ${team} — ${m.saves} save${m.saves === 1 ? '' : 's'} kept it level`;
  }

  clockText() {
    if (this.extraTime) {
      const s = Math.ceil(this.extraLeft);
      return `GG ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }
    const s = Math.ceil(this.clock);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  resultText() {
    if (this.score.home > this.score.away) return 'FOXES WIN';
    if (this.score.home < this.score.away) return 'SHARKS WIN';
    return 'DRAW';
  }

  possessionPct(team) {
    const total = this.possession.home + this.possession.away;
    if (total <= 0) return 50;
    return Math.round((this.possession[team] / total) * 100);
  }
}
