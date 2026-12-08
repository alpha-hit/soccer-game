// Golden Boot Derby — everything drawn: pitch, stands, players, ball,
// HUD and screens. Canvas 2D only, no images, no network.

import { PITCH, MATCH, BALL, PLAYER, TEAMS, CROWD } from './config.js';
import { PHASE } from './world.js';
import { clamp, lerp } from './random.js';

const FIELD = {
  left: PITCH.margin,
  top: PITCH.margin,
  right: PITCH.w - PITCH.margin,
  bottom: PITCH.h - PITCH.margin,
};

export class Render {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.crowd = this.buildCrowd();
  }

  buildCrowd() {
    // Deterministic crowd: seeded by seat index, so the stands never jump.
    const dots = [];
    const palette = ['#f8fafc', '#fbbf24', '#60a5fa', '#f472b6', '#34d399', '#f87171', '#a78bfa'];
    for (const side of ['top', 'bottom']) {
      for (let row = 0; row < CROWD.rows; row++) {
        for (let i = 0; i < CROWD.perRow; i++) {
          const seed = (side === 'top' ? 7 : 13) * 1000 + row * 97 + i * 13;
          const pseudo = ((seed * 2654435761) % 1000) / 1000;
          dots.push({
            side,
            row,
            x: FIELD.left + 12 + (i + 0.5) * ((FIELD.right - FIELD.left - 24) / CROWD.perRow),
            color: palette[Math.floor(pseudo * palette.length)],
            phase: pseudo * Math.PI * 2,
            jump: pseudo > 0.86,
          });
        }
      }
    }
    return dots;
  }

  draw(world, now) {
    const c = this.ctx;
    c.clearRect(0, 0, PITCH.w, PITCH.h);
    this.drawStands(c, world, now);
    this.drawPitch(c);
    this.drawGoals(c);
    this.drawPlayers(c, world, now);
    this.drawBall(c, world);
    this.drawParticles(c, world);
    this.drawHud(c, world);
    if (world.phase === PHASE.TITLE) this.drawTitle(c, world);
    else if (world.phase === PHASE.GOAL) this.drawGoalBanner(c, world);
    else if (world.phase === PHASE.FULLTIME) this.drawFulltime(c, world);
    else if (world.phase === PHASE.PAUSED) this.drawPaused(c, world);
    else if (world.phase === PHASE.KICKOFF) this.drawKickoff(c, world);
  }

  drawStands(c, world, now) {
    // Dusk over the derby: a deep green gradient darkening toward the
    // top of the stands, with two floodlight glows washing down from
    // the corners — a golden-hour ground under the lights.
    const sky = c.createLinearGradient(0, 0, 0, PITCH.h);
    sky.addColorStop(0, '#0e2f1e');
    sky.addColorStop(0.5, '#123524');
    sky.addColorStop(1, '#0c2a1b');
    c.fillStyle = sky;
    c.fillRect(0, 0, PITCH.w, PITCH.h);
    for (const fx of [70, PITCH.w - 70]) {
      const glow = c.createRadialGradient(fx, 6, 4, fx, 6, 260);
      glow.addColorStop(0, 'rgba(253, 230, 138, 0.20)');
      glow.addColorStop(1, 'rgba(253, 230, 138, 0)');
      c.fillStyle = glow;
      c.fillRect(fx - 260, 0, 520, 260);
      // The floodlight head itself.
      c.fillStyle = '#fde68a';
      c.fillRect(fx - 16, 2, 32, 8);
    }
    // Stands: two tiers of crowd dots above and below the pitch.
    const excited = world.crowdMood > 0.8;
    for (const d of this.crowd) {
      const baseY = d.side === 'top'
        ? 8 + d.row * 8
        : PITCH.h - 8 - d.row * 8;
      const jump = (excited || d.jump) ? Math.abs(Math.sin(now * 6 + d.phase)) * 3 : 0;
      c.fillStyle = d.color;
      c.beginPath();
      c.arc(d.x, baseY - jump, 3.2, 0, Math.PI * 2);
      c.fill();
    }
    // Advertising boards between stands and pitch.
    const boards = ['GOLDEN BOOT', 'DERBY COLA', 'FOXES FC', 'SHARKS FC', 'MAKE.FUN', 'BOOTS & CO'];
    c.font = 'bold 11px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < boards.length; i++) {
      const x = FIELD.left + (i + 0.5) * ((FIELD.right - FIELD.left) / boards.length);
      c.fillStyle = i % 2 ? '#f8fafc' : '#fde68a';
      c.fillRect(x - 62, FIELD.top - 15, 124, 12);
      c.fillRect(x - 62, FIELD.bottom + 3, 124, 12);
      c.fillStyle = '#14532d';
      c.fillText(boards[i], x, FIELD.top - 9);
      c.fillText(boards[i], x, FIELD.bottom + 9);
    }
  }

  drawPitch(c) {
    const fw = FIELD.right - FIELD.left;
    const fh = FIELD.bottom - FIELD.top;
    // Mowing stripes.
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#2f8f3e' : '#2a7d36';
      c.fillRect(FIELD.left + (i * fw) / 12, FIELD.top, fw / 12 + 1, fh);
    }
    c.strokeStyle = PITCH.line;
    c.lineWidth = 2;
    c.fillStyle = 'rgba(255,255,255,0.06)';
    // Touchlines.
    c.strokeRect(FIELD.left, FIELD.top, fw, fh);
    // Halfway line and centre circle.
    c.beginPath();
    c.moveTo(PITCH.w / 2, FIELD.top);
    c.lineTo(PITCH.w / 2, FIELD.bottom);
    c.stroke();
    c.beginPath();
    c.arc(PITCH.w / 2, PITCH.h / 2, 62, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#e8f5e9';
    c.beginPath();
    c.arc(PITCH.w / 2, PITCH.h / 2, 3, 0, Math.PI * 2);
    c.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? FIELD.left : FIELD.right;
      const dir = side < 0 ? 1 : -1;
      c.strokeRect(x0, PITCH.h / 2 - 110, dir * 118, 220);
      c.strokeRect(x0, PITCH.h / 2 - 58, dir * 52, 116);
      // Penalty spot.
      c.beginPath();
      c.arc(x0 + dir * 82, PITCH.h / 2, 3, 0, Math.PI * 2);
      c.fill();
      // Corner arcs.
      const cy = side < 0 ? FIELD.top : FIELD.top;
      c.beginPath();
      c.arc(FIELD.left, FIELD.top, 12, 0, Math.PI / 2);
      c.stroke();
      c.beginPath();
      c.arc(FIELD.right, FIELD.top, 12, Math.PI / 2, Math.PI);
      c.stroke();
      c.beginPath();
      c.arc(FIELD.left, FIELD.bottom, 12, -Math.PI / 2, 0);
      c.stroke();
      c.beginPath();
      c.arc(FIELD.right, FIELD.bottom, 12, Math.PI, Math.PI * 1.5);
      c.stroke();
    }
  }

  drawGoals(c) {
    const gy = PITCH.h / 2;
    for (const side of ['left', 'right']) {
      const x = side === 'left' ? FIELD.left : FIELD.right;
      const dir = side === 'left' ? -1 : 1;
      // Net.
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(x + (dir < 0 ? -PITCH.goalDepth : 0), gy - PITCH.goalHalf, PITCH.goalDepth, PITCH.goalHalf * 2);
      // Posts and crossbar.
      c.strokeStyle = '#f8fafc';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x, gy - PITCH.goalHalf);
      c.lineTo(x + dir * PITCH.goalDepth, gy - PITCH.goalHalf);
      c.lineTo(x + dir * PITCH.goalDepth, gy + PITCH.goalHalf);
      c.lineTo(x, gy + PITCH.goalHalf);
      c.stroke();
      // Net mesh.
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        const ny = gy - PITCH.goalHalf + (i * PITCH.goalHalf * 2) / 5;
        c.beginPath();
        c.moveTo(x, ny);
        c.lineTo(x + dir * PITCH.goalDepth, ny);
        c.stroke();
      }
    }
  }

  drawPlayers(c, world, now) {
    // Shadow first, then players sorted by y so nearer ones overlap.
    const sorted = [...world.players].sort((a, b) => a.y - b.y);
    for (const p of sorted) this.drawPlayer(c, world, p, now);
  }

  drawPlayer(c, world, p, now) {
    const team = TEAMS[p.team];
    const isControlled = world.controlled === p && world.phase === PHASE.PLAY;
    const bob = Math.sin(now * 8 + p.bob) * 1.5;
    const x = p.x;
    const y = p.y + bob * 0.3;
    // Shadow.
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.beginPath();
    c.ellipse(x, p.y + PLAYER.r - 2, PLAYER.r * 0.9, 5, 0, 0, Math.PI * 2);
    c.fill();
    // Control ring.
    if (isControlled) {
      c.strokeStyle = '#fde047';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, y, PLAYER.r + 7, 0, Math.PI * 2);
      c.stroke();
      // Direction tick.
      c.beginPath();
      c.moveTo(x + Math.cos(p.face) * (PLAYER.r + 7), y + Math.sin(p.face) * (PLAYER.r + 7));
      c.lineTo(x + Math.cos(p.face) * (PLAYER.r + 14), y + Math.sin(p.face) * (PLAYER.r + 14));
      c.stroke();
    }
    // Legs (two small dashes that swing as the player runs).
    const speed = Math.hypot(p.vx, p.vy);
    const swing = speed > 40 ? Math.sin(now * 14 + p.bob) * 5 : 0;
    c.strokeStyle = team.shorts;
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - 5, y + 6);
    c.lineTo(x - 5 + swing, y + 15);
    c.moveTo(x + 5, y + 6);
    c.lineTo(x + 5 - swing, y + 15);
    c.stroke();
    // Body: shirt circle with a darker ring.
    c.fillStyle = team.shirt;
    c.beginPath();
    c.arc(x, y, PLAYER.r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = team.shirtDark;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, PLAYER.r, 0, Math.PI * 2);
    c.stroke();
    // Head.
    c.fillStyle = p.skin;
    c.beginPath();
    c.arc(x, y - 4, 6.5, 0, Math.PI * 2);
    c.fill();
    // Hair cap.
    c.fillStyle = p.role === 'gk' ? '#fde047' : '#1f2937';
    c.beginPath();
    c.arc(x, y - 6, 6.5, Math.PI, Math.PI * 2);
    c.fill();
    // Number.
    c.fillStyle = '#ffffff';
    c.font = 'bold 11px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(p.num), x, y + 5);
    // Keeper gloves.
    if (p.role === 'gk') {
      c.fillStyle = '#fde047';
      c.beginPath();
      c.arc(x - 12, y + 2, 3.5, 0, Math.PI * 2);
      c.arc(x + 12, y + 2, 3.5, 0, Math.PI * 2);
      c.fill();
    }
    // Stamina arc for the controlled player.
    if (isControlled && p.stamina < 99) {
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, y, PLAYER.r + 12, -Math.PI / 2, Math.PI * 1.5);
      c.stroke();
      c.strokeStyle = p.stamina > 30 ? '#4ade80' : '#f87171';
      c.beginPath();
      c.arc(x, y, PLAYER.r + 12, -Math.PI / 2, -Math.PI / 2 + (p.stamina / 100) * Math.PI * 2);
      c.stroke();
    }
  }

  drawBall(c, world) {
    const b = world.ball;
    const lift = b.z || 0;
    // Trail of a hard-hit ball: fading ghosts of where it has been.
    const trail = world.ballTrail || [];
    for (let i = 0; i < trail.length; i++) {
      const t = trail[i];
      c.globalAlpha = (i / trail.length) * 0.35;
      c.fillStyle = '#f8fafc';
      c.beginPath();
      c.arc(t.x, t.y, BALL.r * (0.4 + 0.5 * (i / trail.length)), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    // Shadow shrinks as the ball rises.
    const shR = BALL.r * (1 - Math.min(0.4, lift / 300));
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.beginPath();
    c.ellipse(b.x, b.y + BALL.r * 0.8, shR, shR * 0.4, 0, 0, Math.PI * 2);
    c.fill();
    const by = b.y - lift * 0.35;
    c.fillStyle = '#f8fafc';
    c.beginPath();
    c.arc(b.x, by, BALL.r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#1f2937';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(b.x, by, BALL.r, 0, Math.PI * 2);
    c.stroke();
    // Patches rotate with the ball's spin.
    c.fillStyle = '#1f2937';
    for (let i = 0; i < 3; i++) {
      const a = b.spin + (i * Math.PI * 2) / 3;
      c.beginPath();
      c.arc(b.x + Math.cos(a) * 4.5, by + Math.sin(a) * 4.5, 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }

  drawParticles(c, world) {
    for (const pt of world.particles) {
      const alpha = 1 - pt.age / pt.life;
      c.globalAlpha = alpha;
      c.fillStyle = pt.color;
      c.fillRect(pt.x, pt.y, pt.size, pt.size * 0.6);
    }
    c.globalAlpha = 1;
  }

  drawHud(c, world) {
    // Scoreboard pill, top centre. Wide enough for the golden-goal
    // clock ("GG 00:30") as well as the regulation clock.
    const cx = PITCH.w / 2;
    c.fillStyle = 'rgba(10,25,15,0.85)';
    this.roundRect(c, cx - 200, 44, 400, 40, 20);
    c.fill();
    c.font = 'bold 20px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = TEAMS.home.shirt;
    c.fillText('FOX', cx - 140, 65);
    c.fillStyle = '#ffffff';
    c.fillText(`${world.score.home}  –  ${world.score.away}`, cx - 20, 65);
    c.fillStyle = TEAMS.away.shirt;
    c.fillText('SHK', cx + 100, 65);
    // The clock burns red in the final thirty seconds.
    c.fillStyle = world.clock <= 30 && world.phase === PHASE.PLAY ? '#f87171' : '#fde047';
    c.font = 'bold 18px system-ui, sans-serif';
    c.fillText(world.phase === PHASE.TITLE ? '00:00' : world.clockText(), cx + 155, 65);
    // Coach message under the board.
    if (world.message && world.phase !== PHASE.TITLE && world.phase !== PHASE.FULLTIME) {
      const age = world.time - world.messageAt;
      if (age < 4) {
        c.globalAlpha = clamp(1 - (age - 3), 0, 1);
        c.fillStyle = '#ffffff';
        c.font = 'italic 15px system-ui, sans-serif';
        c.fillText(world.message, cx, 108);
        c.globalAlpha = 1;
      }
    }
    // Bottom-left: possession + shots. Meaningless on the title screen,
    // so it stays hidden there instead of colliding with the controls.
    if (world.phase !== PHASE.TITLE) {
      c.textAlign = 'left';
      c.fillStyle = 'rgba(10,25,15,0.7)';
      this.roundRect(c, FIELD.left + 4, FIELD.bottom - 34, 250, 26, 13);
      c.fill();
      c.fillStyle = '#e8f5e9';
      c.font = '12px system-ui, sans-serif';
      c.fillText(`Possession ${world.possessionPct('home')}% – ${world.possessionPct('away')}%   Shots ${world.stats.shotsHome}–${world.stats.shotsAway}`, FIELD.left + 14, FIELD.bottom - 21);
    }
    // Bottom-right: sound state. Hidden on the title screen, where the
    // controls are already listed in full — it used to collide with
    // the second controls line.
    if (world.phase !== PHASE.TITLE) {
      c.textAlign = 'right';
      c.fillStyle = 'rgba(255,255,255,0.6)';
      c.font = '12px system-ui, sans-serif';
      c.fillText('M mute · P pause · R restart', FIELD.right - 10, FIELD.bottom - 21);
    }
  }

  roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  dim(c, alpha) {
    c.fillStyle = `rgba(6,20,12,${alpha})`;
    c.fillRect(0, 0, PITCH.w, PITCH.h);
  }

  drawTitle(c, world) {
    this.dim(c, 0.55);
    const cx = PITCH.w / 2;
    c.textAlign = 'center';
    c.fillStyle = '#fde047';
    c.font = 'bold 54px system-ui, sans-serif';
    c.fillText('GOLDEN BOOT', cx, 190);
    c.fillStyle = '#ffffff';
    c.font = 'bold 54px system-ui, sans-serif';
    c.fillText('DERBY', cx, 248);
    c.fillStyle = '#e8f5e9';
    c.font = '18px system-ui, sans-serif';
    c.fillText('Amber Foxes vs Cobalt Sharks — a two-minute derby under the lights', cx, 292);
    // Difficulty picker.
    const options = ['friendly', 'derby', 'legend'];
    c.font = 'bold 17px system-ui, sans-serif';
    options.forEach((key, i) => {
      const y = 350 + i * 40;
      const selected = world.difficultyKey === key;
      if (selected) {
        c.fillStyle = 'rgba(253,224,71,0.9)';
        this.roundRect(c, cx - 210, y - 17, 420, 32, 16);
        c.fill();
        c.fillStyle = '#14532d';
      } else {
        c.fillStyle = '#e8f5e9';
      }
      const label = key === 'friendly' ? 'Friendly' : key === 'derby' ? 'Derby' : 'Legend';
      c.fillText(`${selected ? '▶ ' : ''}${label} — ${{ friendly: 'A gentle kickabout', derby: 'Even sides, big crowd', legend: 'The Sharks are ruthless' }[key]}`, cx, y);
    });
    c.fillStyle = '#ffffff';
    c.font = 'bold 19px system-ui, sans-serif';
    c.fillText('Press ENTER to kick off  ·  ↑ ↓ to pick a level', cx, 492);
    c.fillStyle = '#fde047';
    c.font = '15px system-ui, sans-serif';
    c.fillText('Level at full time? Golden goal — 30 seconds, next goal wins the derby.', cx, 516);
    c.fillStyle = '#b9d8bd';
    c.font = '14px system-ui, sans-serif';
    c.fillText('Move with WASD or arrows · Space shoots (↑/↓ picks a corner) · X passes, or tackles when defending · Shift sprints', cx, 538);
    c.fillStyle = '#fde047';
    c.font = '14px system-ui, sans-serif';
    c.fillText('Shift+X: through ball into space  ·  Shift+Space: driven shot — harder, wilder', cx, 560);
  }

  drawKickoff(c, world) {
    const cx = PITCH.w / 2;
    c.textAlign = 'center';
    c.fillStyle = 'rgba(6,20,12,0.6)';
    this.roundRect(c, cx - 130, 250, 260, 52, 26);
    c.fill();
    c.fillStyle = '#fde047';
    c.font = 'bold 30px system-ui, sans-serif';
    c.fillText('KICK-OFF', cx, 277);
  }

  drawGoalBanner(c, world) {
    const cx = PITCH.w / 2;
    const t = world.time - world.phaseAt;
    const pop = t < 0.25 ? 0.6 + (t / 0.25) * 0.4 : 1;
    c.save();
    c.translate(cx, 250);
    c.scale(pop, pop);
    // A dark pill behind the banner so the scorer line stays readable
    // over the players milling behind it.
    c.fillStyle = 'rgba(6,20,12,0.55)';
    this.roundRect(c, -240, -58, 480, 150, 24);
    c.fill();
    c.textAlign = 'center';
    c.fillStyle = world.goalTeam === 'home' ? TEAMS.home.shirt : TEAMS.away.shirt;
    c.font = world.goldenGoal ? 'bold 52px system-ui, sans-serif' : 'bold 64px system-ui, sans-serif';
    c.fillText(world.goldenGoal ? 'GOLDEN GOAL!' : 'GOAL!', 0, 0);
    c.fillStyle = '#ffffff';
    c.font = 'bold 22px system-ui, sans-serif';
    c.fillText(`${world.score.home} – ${world.score.away}   ·   ${TEAMS[world.goalTeam].name}`, 0, 42);
    if (typeof world.goalScorer === 'number') {
      c.fillStyle = '#fde047';
      c.font = 'bold 19px system-ui, sans-serif';
      c.fillText(`No. ${world.goalScorer} finds the net!`, 0, 74);
    }
    c.restore();
  }

  drawFulltime(c, world) {
    this.dim(c, 0.6);
    const cx = PITCH.w / 2;
    c.textAlign = 'center';
    c.fillStyle = '#fde047';
    c.font = 'bold 44px system-ui, sans-serif';
    c.fillText('FULL TIME', cx, 170);
    c.fillStyle = '#ffffff';
    c.font = 'bold 40px system-ui, sans-serif';
    c.fillText(`${TEAMS.home.short} ${world.score.home} – ${world.score.away} ${TEAMS.away.short}`, cx, 228);
    c.font = 'bold 24px system-ui, sans-serif';
    c.fillStyle = world.score.home > world.score.away ? '#4ade80'
      : world.score.home < world.score.away ? '#f87171' : '#e8f5e9';
    c.fillText(world.resultText(), cx, 272);
    // Man of the match: the derby's story in one line.
    if (world.motm) {
      c.fillStyle = '#fde047';
      c.font = 'bold 18px system-ui, sans-serif';
      c.fillText(world.motmText(), cx, 298);
    }
    // Two cards: match stats on the left, the goal log on the right —
    // the full-time screen should read like a match report, not just
    // a scoreline. Opaque enough that the players behind it do not
    // show through the numbers.
    const cardY = 312;
    const cardH = 184;
    c.fillStyle = 'rgba(10,25,15,0.72)';
    this.roundRect(c, cx - 330, cardY, 315, cardH, 16);
    c.fill();
    this.roundRect(c, cx + 15, cardY, 315, cardH, 16);
    c.fill();
    c.font = 'bold 14px system-ui, sans-serif';
    c.fillStyle = '#fde047';
    c.textAlign = 'left';
    c.fillText('MATCH STATS', cx - 300, cardY + 22);
    c.fillText('GOALS', cx + 45, cardY + 22);
    c.fillStyle = '#e8f5e9';
    c.font = '16px system-ui, sans-serif';
    const rows = [
      ['Shots', `${world.stats.shotsHome}  –  ${world.stats.shotsAway}`],
      ['Passes', `${world.stats.passes}`],
      ['Through balls', `${world.stats.throughBalls || 0}`],
      ['Driven shots', `${world.stats.drivenShots || 0}`],
      ['Tackles', `${world.stats.tackles}`],
      ['Saves', `${world.stats.saves}`],
      ['Possession', `${world.possessionPct('home')}%  –  ${world.possessionPct('away')}%`],
    ];
    rows.forEach(([label, value], i) => {
      const y = cardY + 48 + i * 22;
      c.textAlign = 'left';
      c.fillText(label, cx - 300, y);
      c.textAlign = 'right';
      c.fillText(value, cx - 45, y);
    });
    const log = world.goalLog || [];
    if (!log.length) {
      c.textAlign = 'left';
      c.fillStyle = '#b9d8bd';
      c.font = '15px system-ui, sans-serif';
      c.fillText('No goals — a derby of defences.', cx + 45, cardY + 48);
    } else {
      // Five rows fit in the card: show the last five goals, and count
      // the earlier ones on the last row when there are more.
      const shown = log.length > 5 ? log.slice(-4) : log.slice(-5);
      shown.forEach((g, i) => {
        const y = cardY + 48 + i * 22;
        c.textAlign = 'left';
        c.fillStyle = '#e8f5e9';
        c.font = '16px system-ui, sans-serif';
        c.fillText(`${world.goalTimeText(g.t)}  No. ${g.scorer}`, cx + 45, y);
        c.textAlign = 'right';
        c.fillStyle = g.team === 'home' ? TEAMS.home.shirt : TEAMS.away.shirt;
        c.fillText(g.team === 'home' ? 'FOX' : 'SHK', cx + 300, y);
      });
      if (log.length > 5) {
        c.textAlign = 'left';
        c.fillStyle = '#b9d8bd';
        c.font = '13px system-ui, sans-serif';
        c.fillText(`…and ${log.length - 5} earlier`, cx + 45, cardY + 48 + 4 * 22);
      }
    }
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.font = 'bold 18px system-ui, sans-serif';
    c.fillText('Press R for a rematch  ·  Enter to play again', cx, 520);
  }

  drawPaused(c, world) {
    this.dim(c, 0.55);
    const cx = PITCH.w / 2;
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.font = 'bold 40px system-ui, sans-serif';
    c.fillText('PAUSED', cx, 280);
    c.font = '16px system-ui, sans-serif';
    c.fillStyle = '#b9d8bd';
    c.fillText('Press P to resume · R to restart the match', cx, 316);
  }
}
