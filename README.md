# best-space-exploration-game-20261204-1200-v2

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/moonku-ai/best-space-exploration-game-20261204-1200-v2/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/moonku-ai/best-space-exploration-game-20261204-1200-v2/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**VOIDLIGHT — Charting the Ember Veil.** A 2D space exploration game: pilot a survey skiff through one vast nebula sector, chart the fog of war, scan planets and anomalies, launch probes, board derelicts, outrun raiders, and hide behind planets when the red giant Ember throws a solar flare. Five expeditions take you from first light to full cartography.

One sector, one ship, five expeditions. Resources that matter: power, hull, oxygen, crew, credits, survey data. Fly with inertia and gravity slingshots; dock at stations to repair, refill and sell data; survive the flare, then bring the survey home.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Or open `game/index.html` directly in a desktop browser. No build step, no dependencies, no network requests: vanilla HTML, CSS and JavaScript, with synthesized Web Audio music and real sound effects (earshot renders in `game/audio/`).

## Controls

- **W / mouse button:** thrust toward the pointer. **S:** brake. **Space:** pulse burst.
- **E:** scan a nearby planet or anomaly, board a nearby derelict.
- **Q:** launch a probe at the nearest unscanned object.
- **P / Esc:** pause. **M:** chart summary.

## How it is built

- `game/index.html` — the page, HUD and screens.
- `game/src/config.js` — every tunable number and the five expeditions.
- `game/src/world.js` — the seeded sector: star, planets, belts, derelicts, anomalies, beacons, stations.
- `game/src/ship.js` — inertia flight, gravity, probes, particles.
- `game/src/render.js` — nebula, starfield, fog of war, minimap.
- `game/src/main.js` — the game loop, expeditions, flares, raiders, stations, win and lose.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
