// Golden Boot Derby — entry point. Wires input, sound, world and render
// together, runs the frame loop, and drains one-frame events into sounds.

import { Input } from './input.js';
import { Sound } from './audio.js';
import { World, PHASE } from './world.js';
import { Render } from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const fpsEl = document.getElementById('fps');
const params = new URLSearchParams(window.location.search);
const seed = params.get('seed') || String(Date.now() % 100000);

const input = new Input();
const sound = new Sound();
const world = new World(seed);
const render = new Render(canvas);
const staged = applyShot(world, params);

let last = performance.now();
let fpsFrames = 0;
let fpsAt = last;

function drainEvents() {
  for (const ev of world.events) {
    if (ev.type === 'whistle') sound.whistle(false);
    else if (ev.type === 'whistle-long') sound.whistle(true);
    else if (ev.type === 'goal') { sound.goalHorn(); sound.cheer(); }
    else if (ev.type === 'cheer') sound.cheer();
    else if (ev.type === 'groan') sound.groan();
    else if (ev.type === 'save') {
      if (ev.team === 'home') sound.cheer();
      else sound.gasp();
    } else if (ev.type === 'nearmiss') {
      sound.gasp();
      if (ev.offWood) sound.post();
    } else if (ev.type === 'block') sound.kick(0.5);
  }
  world.events.length = 0;
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // Global keys, whatever the phase.
  if (input.wasPressed('mute')) {
    sound.ensure();
    const muted = sound.toggleMute();
    world.say(muted ? 'Sound off.' : 'Sound on.');
  }
  if (input.wasPressed('restart') && world.phase !== PHASE.TITLE) {
    world.startMatch();
  }

  if (world.phase === PHASE.TITLE) {
    const options = ['friendly', 'derby', 'legend'];
    const idx = options.indexOf(world.difficultyKey);
    if (input.wasPressed('diffDown')) {
      world.setDifficulty(options[Math.min(2, idx + 1)]);
      sound.ensure(); sound.click();
    } else if (input.wasPressed('diffUp')) {
      world.setDifficulty(options[Math.max(0, idx - 1)]);
      sound.ensure(); sound.click();
    } else if (input.wasPressed('confirm')) {
      sound.ensure();
      sound.whistle(false);
      world.startMatch();
    }
  } else if (world.phase === PHASE.PAUSED) {
    if (input.wasPressed('pause')) {
      world.phase = PHASE.PLAY;
      world.events.push({ type: 'whistle' });
    }
  } else if (world.phase === PHASE.FULLTIME) {
    if (input.wasPressed('confirm')) {
      sound.ensure();
      world.startMatch();
    }
  } else {
    world.update(dt, input, sound);
  }

  drainEvents();
  render.draw(world, now / 1000);
  input.endFrame();
  sound.setCrowd(world.crowdMood);

  fpsFrames++;
  if (now - fpsAt >= 1000) {
    if (fpsEl) fpsEl.textContent = `${fpsFrames} fps · ${world.difficultyKey}`;
    fpsFrames = 0;
    fpsAt = now;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// A staged screenshot render must not depend on the animation loop having
// run: expose the world for headless playtests and debugging.
window.__derby = { world, render, input, sound, staged };
