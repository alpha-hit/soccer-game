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
    this.stats = { shotsHome: 0, shotsAway: 0, passes: 0, tackles: 0, saves: 0 };
    this.possession = { home: 0, away: 0 };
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
    this.stats = { shotsHome: 0, shotsAway: 0, passes: 0, tackles: 0, saves: 0 };
    this.possession = { home: 0, away: 0 };
    this.time = 0;
    this.clock = MATCH.seconds;
    this.particles = [];
    this.events = [];
    this.goalScorer = null;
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
        this.resetPositions(this.goalTeam === 'home' ? 'away' : 'home');
        this.phase = PHASE.KICKOFF;
        this.phaseAt = this.time;
        this.events.push({ type: 'whistle' });
      }
      return;
    }

    // PLAY
    this.time += dt;
    this.clock = Math.max(0, MATCH.seconds - this.time);
    if (this.clock <= 0) {
      this.finishMatch();
      return;
    }
    if (input.wasPressed('pause')) {
      this.phase = PHASE.PAUSED;
      this.events.push({ type: 'pause' });
      return;
    }

    this.pickControlled();
    this.updatePlayerControl(dt, input, sound);
    this.updateAI(dt, sound);
    this.updateBall(dt, sound);
    this.updateCrowd(dt);
    this.updateParticles(dt);
    if (this.ball.owner) {
      this.possession[this.ball.owner.team] += dt;
    }
  }

  finishMatch() {
    this.phase = PHASE.FULLTIME;
    this.phaseAt = this.time;
    this.events.push({ type: 'whistle-long' });
    if (this.score.home > this.score.away) {
      this.say('Full time — the Foxes take the derby!');
      this.events.push({ type: 'cheer' });
    } else if (this.score.home < this.score.away) {
      this.say('Full time — the Sharks steal it. Demand a rematch!');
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
    if (sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
    const speed = PLAYER.maxSpeed * (sprinting ? PLAYER.sprintMul : 1) * (p.hasBall ? 0.92 : 1);
    p.vx += move.x * PLAYER.accel * dt;
    p.vy += move.y * PLAYER.accel * dt;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > speed) { p.vx *= speed / sp; p.vy *= speed / sp; }
    p.vx *= 0.86; p.vy *= 0.86;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (move.active) p.face = Math.atan2(move.y, move.x);
    this.clampToField(p, 4);

    if (p.hasBall) {
      this.carryBall(p);
      if (input.wasPressed('shoot')) this.shoot(p, sound);
      else if (input.wasPressed('pass')) this.pass(p, sound);
    } else if (this.ball.owner === null && dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 2) {
      this.takeBall(p);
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
    // contact the instant they are kicked.
    const speed = Math.hypot(this.ball.vx, this.ball.vy);
    if (speed > 320 && p.role !== 'gk') return;
    this.ball.owner = p;
    p.hasBall = true;
    p.holdAt = this.time;
    this.lastTouch = p.team;
  }

  releaseBall(p) {
    if (this.ball.owner === p) {
      this.ball.owner = null;
      p.hasBall = false;
    }
  }

  shoot(p, sound) {
    const goalX = p.team === 'home' ? this.awayGoalX() : this.homeGoalX();
    const gy = this.goalCenterY();
    const spread = this.rng.range(-48, 48);
    const ang = angleTo(p.x, p.y, goalX, gy + spread);
    const power = BALL.shootPower * this.rng.range(0.9, 1.1);
    this.releaseBall(p);
    this.ball.vx = Math.cos(ang) * power;
    this.ball.vy = Math.sin(ang) * power;
    this.ball.vz = this.rng.range(60, 130);
    p.kickAt = this.time;
    p.shotAt = this.time;
    if (p.team === 'home') this.stats.shotsHome++;
    else this.stats.shotsAway++;
    this.events.push({ type: 'kick', power: 1 });
    if (sound) sound.kick(1);
  }

  pass(p, sound) {
    const mates = this.players.filter((q) => q.team === p.team && q !== p && q.role !== 'gk');
    if (!mates.length) return;
    // Best mate: ahead of the player, in the direction they face, not too far.
    let best = mates[0];
    let bestScore = -Infinity;
    for (const q of mates) {
      const d = dist(p.x, p.y, q.x, q.y);
      const ang = angleTo(p.x, p.y, q.x, q.y);
      const align = Math.cos(ang - p.face);
      const score = align * 2 - d / 400;
      if (score > bestScore) { bestScore = score; best = q; }
    }
    const ang = angleTo(p.x, p.y, best.x, best.y);
    this.releaseBall(p);
    this.ball.vx = Math.cos(ang) * BALL.passPower;
    this.ball.vy = Math.sin(ang) * BALL.passPower;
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
    p.vx *= 0.86; p.vy *= 0.86;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.face = ang;
  }

  driftHome(p, dt, pull = 0.5) {
    this.steer(p, p.homeX + (this.ball.x - p.homeX) * 0.22 * pull, p.homeY + (this.ball.y - p.homeY) * 0.22 * pull, 0.55, dt);
  }

  updateHomeAI(p, dt) {
    // Teammates: support the play — push up when we have the ball, press
    // the Sharks' carrier when they do, and always offer a passing lane.
    const carrier = this.ball.owner;
    if (carrier === p) {
      // A Fox with the ball drives at goal and shoots when in range,
      // just as the Sharks do — teammates are not bystanders. Pressed
      // hard, he lays it off instead of losing it.
      const goalX = this.awayGoalX();
      const gy = this.goalCenterY();
      const gd = dist(p.x, p.y, goalX, gy);
      this.carryBall(p);
      const presser = this.nearestAwayToBall();
      const pressed = presser && dist(p.x, p.y, presser.x, presser.y) < 46;
      if (pressed && this.time - p.kickAt > 1.0 && this.rng.chance(0.7)) {
        this.pass(p, null);
      } else if (gd < 300 && this.time - p.shotAt > 1.4 && this.rng.chance(0.55 * dt * (gd < 230 ? 1.6 : 0.9))) {
        this.shoot(p, null);
      } else if (gd > 60) {
        this.steer(p, goalX - 40, gy + this.rng.range(-70, 70), 0.9, dt);
      }
      return;
    }
    if (carrier && carrier.team === 'away') {
      // Press: the nearest Fox hunts the carrier and can win it back —
      // but only once the Sharks reach our half. Deep in their own half
      // we contain instead, so they can build up and the game breathes.
      const presser = this.nearestHomeToBall();
      if (presser === p) {
        if (this.ball.x > (FIELD.left + FIELD.right) / 2) {
          this.steer(p, carrier.x, carrier.y, 1.0, dt);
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
      this.driftHome(p, dt, 0.8);
      return;
    }
    const weHaveIt = carrier && carrier.team === 'home';
    if (weHaveIt && carrier !== p) {
      const push = p.role === 'fw' ? 90 : p.role === 'mf' ? 50 : 10;
      this.steer(p, p.homeX + push, p.homeY + (this.ball.y - p.homeY) * 0.3, 0.7, dt);
    } else if (!weHaveIt && !carrier) {
      this.steer(p, this.ball.x, this.ball.y, 0.75, dt);
    } else {
      this.driftHome(p, dt);
    }
    if (!this.ball.owner && dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 2) {
      this.takeBall(p);
    }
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

  updateAwayAI(p, dt, sound) {
    const d = this.diff;
    const react = this.rng.chance(d.aiReact * dt * 8 + 0.02);
    if (this.ball.owner === p) {
      // Dribbling shark: drive at the Foxes' goal, shoot when close —
      // but a shot needs a beat to line up, not a machine-gun. Pressured
      // hard, he lays it off to a mate instead of losing it.
      const goalX = this.homeGoalX();
      const gy = this.goalCenterY();
      const gd = dist(p.x, p.y, goalX, gy);
      this.carryBall(p);
      const presser = this.nearestHomeToBall();
      const pressed = presser && dist(p.x, p.y, presser.x, presser.y) < 46;
      if (pressed && this.time - p.kickAt > 1.0 && this.rng.chance(0.7)) {
        this.pass(p, sound);
      } else if (gd < 300 && this.time - p.shotAt > 1.4 && this.rng.chance(d.aiShoot * dt * (gd < 230 ? 1.6 : 0.9))) {
        this.shoot(p, sound);
      } else if (react) {
        this.steer(p, goalX + 40, gy + this.rng.range(-70, 70), 0.92, dt);
      }
      return;
    }
    if (this.ball.owner && this.ball.owner.team === 'home') {
      // Press: the nearest Shark hunts the ball carrier, the rest cover.
      const nearest = this.nearestAwayToBall();
      if (nearest === p) {
        this.steer(p, this.ball.owner.x, this.ball.owner.y, 1.0, dt);
        if (dist(p.x, p.y, this.ball.owner.x, this.ball.owner.y) < BALL.stealRadius
          && this.time - p.tackleAt > PLAYER.tackleCooldown) {
          p.tackleAt = this.time;
          this.stealBall(p);
        }
      } else {
        this.driftHome(p, dt, 0.8);
      }
      return;
    }
    if (!this.ball.owner) {
      this.steer(p, this.ball.x, this.ball.y, 0.9, dt);
      if (dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 2) this.takeBall(p);
      return;
    }
    // Sharks have it elsewhere: make runs into space ahead of the ball
    // so a pressured carrier has somewhere to go — not everyone drops.
    const push = p.role === 'fw' ? 150 : p.role === 'mf' ? 90 : 20;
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

  stealBall(p) {
    const victim = this.ball.owner;
    if (!victim) return;
    // A player who has only just received the ball cannot be tackled
    // yet — the first touch is theirs.
    if (this.time - victim.holdAt < 0.5) return;
    // A tackle is a gamble, not a guarantee: the presser wins it a bit
    // more than half the time, and a failed lunge leaves them beaten.
    if (!this.rng.chance(0.55)) {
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
    // however they came by it — never a permanent dead end.
    if (this.ball.owner === p) {
      if (this.time - p.holdAt > 0.6) {
        const dir = p.team === 'home' ? 1 : -1;
        this.releaseBall(p);
        this.ball.vx = dir * this.rng.range(380, 480);
        this.ball.vy = this.rng.range(-140, 140);
        this.events.push({ type: 'kick', power: 0.7 });
      }
      return;
    }
    const ballComing = this.ball.owner === null
      && Math.sign(this.ball.vx) === Math.sign(ownGoalX - this.ball.x)
      && Math.abs(this.ball.vx) > 200
      && Math.abs(this.ball.x - ownGoalX) < 240;
    let tx = ownGoalX + (p.team === 'home' ? 14 : -14);
    let ty = gy + (this.ball.y - gy) * 0.35;
    let speed = 0.8;
    if (ballComing) {
      // Dive at the ball's line — but a keeper is not a wall: he covers
      // the middle well and the corners less so.
      tx = this.ball.x;
      ty = this.ball.y;
      speed = 1.1;
    }
    ty = clamp(ty, gy - PLAYER.keeperRange, gy + PLAYER.keeperRange);
    this.steer(p, tx, ty, speed, dt);
    // A keeper smothers a slow ball in front of goal.
    if (!this.ball.owner && dist(p.x, p.y, this.ball.x, this.ball.y) < PLAYER.r + BALL.r + 4) {
      const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
      const saveChance = ballSpeed > 420 ? 1 - this.diff.gkSave : 0.95;
      if (this.rng.chance(saveChance)) {
        this.takeBall(p);
        if (ballSpeed > 260) this.stats.saves++;
        this.events.push({ type: 'save', team: p.team });
        this.say(p.team === 'home' ? 'What a save by the Foxes keeper!' : 'The Sharks keeper gathers it.');
      }
    }
  }

  // --- ball -----------------------------------------------------------

  updateBall(dt, sound) {
    const b = this.ball;
    const gy = this.goalCenterY();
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
    // Walls: bounce off touchlines and goal-line outside the mouth.
    if (b.y - BALL.r < FIELD.top) { b.y = FIELD.top + BALL.r; b.vy = Math.abs(b.vy) * 0.6; }
    if (b.y + BALL.r > FIELD.bottom) { b.y = FIELD.bottom - BALL.r; b.vy = -Math.abs(b.vy) * 0.6; }
    if (b.x - BALL.r < FIELD.left) {
      b.x = FIELD.left + BALL.r;
      b.vx = Math.abs(b.vx) * 0.6;
      this.events.push({ type: 'bounce' });
    }
    if (b.x + BALL.r > FIELD.right) {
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
    this.ball.owner = null;
    this.phase = PHASE.GOAL;
    this.phaseAt = this.time;
    this.crowdMood = 1;
    this.spawnConfetti(team);
    this.events.push({ type: 'goal', team });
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

  // --- helpers for the UI ----------------------------------------------

  clockText() {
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
