# Papaya Slipstream GP

![make.fun best kart racer game](badge/best-kart-racer-game-20261222-1600.svg)
![rank: blind rounds](badge/rank.svg)
![reward: $100 / 50 places](badge/reward.svg)

An original top-down kart racer for the make.fun
[best kart racer game](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
bounty. Eight karts, three laps around the island **Kala Bay Circuit**: a
start straight past the grandstand, a fast sweeper, an S-bend, a hairpin with
a risky dirt **shortcut** across it, and a descending kink back to the line.

## Features

- **Drift with intent** — hold Shift while steering to slide; the charge bar
  fills blue, then orange, and releasing fires a two-tier mini-turbo.
- **Items that create comebacks** — Nitro, a homing Seeker Rocket, a dropped
  Banana Peel and a one-hit Bubble Shield, weighted by race position so the
  back of the pack draws the rockets.
- **Boost pads, item boxes, kerbs and off-road slowdown**, plus a guardrail
  that slides you back onto the island instead of wedging you on a wall.
- **Seven AI rivals** (Mango, Basil, Coral, Lagoon, Plum, Sorbet, Kelp) with
  their own pace and lane bias, corner braking, banana dodging, item tactics
  and gentle rubber-banding — competitive, but beatable.
- **Full HUD**: position, lap counter, race clock, live standings, item slot,
  speedometer, drift charge and a minimap with the shortcut dashed in.
- **Procedural WebAudio**: engine hum, drift screech, countdown beeps, item
  jingles and an island music loop. No audio files, no network, no libraries.
- **Keyboard, mouse and touch** controls; title, countdown, pause and podium
  screens with final standings and best lap.

## Controls

| Input | Action |
| --- | --- |
| ↑ ↓ ← → / WASD | drive |
| Shift (hold + steer) | drift, release for boost |
| Space / E / right-click | use item |
| Mouse hold + move | accelerate and steer |
| Touch buttons | steer, gas, drift, item |
| P / Esc | pause |
| M | mute |
| R | restart |

## Run it

Static files, no build step:

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in check (writes `out/dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell; loads `game/src/main.js`
- `game/src/track.js` — Kala Bay Circuit spline, surfaces, shortcut geometry
- `game/src/kart.js` — grip/drift/boost kart physics
- `game/src/ai.js` — rival drivers and item tactics
- `game/src/items.js` — item table, seeker rocket and banana logic
- `game/src/race.js` — grid, countdown, laps, standings, pickups, effects
- `game/src/render.js` — pre-rendered island, karts, HUD, screens
- `game/src/audio.js` — synthesized engine, effects and music
- `main.ts` — copies `game/` + `screenshots/` out and builds the dossier
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

MIT licensed. All art, names, sounds and the circuit are original.
