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

- **Move** with WASD or arrow keys. **Space** shoots at goal, **X** passes
  to the best-placed teammate, **Shift** sprints (watch the stamina ring).
- **5-a-side:** a keeper, two defenders, a midfielder and a striker per
  team, each holding a formation that shifts with the ball.
- **Real match flow:** kick-off, goals with a celebration banner and
  confetti, the crowd rising when the Foxes score, a full-time screen with
  shots, passes, tackles, saves and possession.
- **Three difficulties:** Friendly, Derby and Legend — the Sharks get
  quicker feet, faster reactions and a braver keeper as you climb.
- **The Sharks think:** their nearest man presses your ball carrier and
  can nick it away, their keeper dives at shots and punts the ball clear,
  and their striker dribbles at your goal and shoots when he is close.
- **Sound, synthesized live:** referee's whistle, boot thumps, crowd
  cheers and groans, a goal horn. M to mute.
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
