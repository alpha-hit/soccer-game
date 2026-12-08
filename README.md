# Golden Boot Derby

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/alpha-hit/soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/alpha-hit/soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A fast arcade soccer game in one browser tab. Original game, art, names and
synthesized sound, built for the make.fun "Make the best soccer game"
bounty. Static files only — no build step, no network.

## The derby

The Amber Foxes host the Cobalt Sharks in a two-minute derby under the
lights. You are the Foxes' No. 9 — or whoever is nearest the ball: control
switches automatically to the closest Fox, so you are always in the play.
Beat the Sharks' press, work the ball up the pitch, and beat their keeper
before the final whistle.

## How it plays

- **Move** with WASD or arrow keys. **Space** shoots at goal — hold ↑ or ↓
  as you shoot to pick a corner. **Shift+Space** is a driven shot: 18%
  harder, but it sprays wider. **X** passes to the best-placed teammate,
  or tackles when you are defending. **Shift+X** plays a through ball
  into the space ahead of your most advanced mate, for him to run onto.
  **Shift** sprints (watch the stamina ring) — sprinting now genuinely
  makes you faster.
- **5-a-side:** a keeper, two defenders, a midfielder and a striker per
  team, each holding a formation that shifts with the ball.
- **Real match flow:** kick-off, goals with a celebration banner naming the
  scorer and confetti, the crowd rising when the Foxes score, a final
  minute with the clock burning red, a full-time screen with shots,
  passes, through balls, driven shots, tackles, saves and possession —
  plus a goal log with every scorer and a man of the match. Level at the
  whistle? Golden goal — 30 seconds of extra time, next goal wins the derby.
- **Drama in the margins:** a shot off the woodwork pings back into play
  with a gasp from the crowd; one that whistles inches wide gets a
  "so close" from the bench. Hard-hit balls leave a fading trail, and
  sprinting boots kick up chalk dust under the floodlights.
- **Three difficulties:** Friendly, Derby and Legend — the Sharks get
  quicker feet, faster reactions, braver tackling, more shot blocks and
  a sharper keeper as you climb, so Legend is a genuinely harder derby
  than Friendly, not just a faster one. A team that is behind chases
  the game late on, pushing an extra man up.
- **The Sharks think:** their nearest man presses your ball carrier and
  can nick it away — tackling is real now, a presser in contact wins
  duels instead of bouncing off — a second man joins the press near
  their goal, their defenders step goal-side to block your shooting
  lane and throw themselves at shots, their keeper reads each shot
  once and dives at the corner he picks — long shots are a comfortable
  read for him, so work the ball close — and their striker dribbles at
  your goal, looks for a mate in a better spot instead of shooting
  into a block, and shoots when he is close. Your own keeper punts to
  a teammate's lane — and now he picks the mate with the most space
  instead of hoofing it to the furthest man, so a keeper's distribution
  starts an attack instead of handing the ball straight back.
- **Your Foxes think too:** teammates make runs, meet your passes — a
  through ball is played into the space a sprinting mate is running
  into — and only one of them presses at a time — if you hunt the
  carrier yourself, your mate covers goal-side instead of doubling up.
  Your striker still shoots, but only with a clean look, and lays it
  off when a mate is better placed: you decide the derby, not him.
- **Sound, synthesized live:** referee's whistle, boot thumps, a crowd
  murmur that swells with the mood, cheers, groans and a gasp at a big
  save, a goal horn. M to mute.
- Keys: Enter to kick off or play again, P/Esc to pause, R to restart,
  M to mute.

## Run it

```
node serve.ts            # http://localhost:8090
```

Or open `game/index.html` directly in a browser (ES modules need a server
in some browsers; the command above is the reliable way).

Screenshots are staged through the real game logic (`game/src/shots.js`,
`?shot=start|play|goal|end` with a `?seed=`); the hand-in program is
`main.ts`:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Files

- `game/index.html`, `game/style.css` — the page.
- `game/src/config.js` — every tuning number in one place.
- `game/src/world.js` — match state, ball physics, AI, goals, clock.
- `game/src/render.js` — canvas drawing: pitch, stands, players, HUD.
- `game/src/input.js`, `game/src/audio.js`, `game/src/random.js` — keys,
  synthesized sound, seeded RNG.
- `game/src/shots.js` — staged screenshot states.
- `game/src/main.js` — the frame loop.
- `main.ts` — builds `out/` (game + screenshots + dossier.json).
- `serve.ts` — local dev server. `vendor/makefun-game.ts` — make.fun's
  dossier library.

---

<sub>Entered on [make.fun](https://make.fun/?ref=alpha-hit&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
