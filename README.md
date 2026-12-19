# Aurora Flightlines

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/lhj289902417-glitch/aurora-flightlines/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/lhj289902417-glitch/aurora-flightlines/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A small-plane charter game. You fly the *Aurora Lark*, a red-and-cream prop
plane, on six paid routes: take off, thread the glowing rings in order,
scoop up mail stars, mind the fuel, the wind, the birds and the weather —
then grease the landing on the far runway. Everything is drawn with
Canvas 2D at run time: no image files, no fonts, no network requests,
just code.

![Threading a ring over the dawn meadows](screenshots/01-flight.jpg)

## The routes

| # | Route | Sky | The catch |
|---|-------|-----|-----------|
| 1 | Dawn Meadows | sunrise | Learn the Lark over gentle hills |
| 2 | Coastline Courier | midday | Sea breeze, mail stars over the bay |
| 3 | Canyon Slalom | dusk | Low rings between canyon walls |
| 4 | Storm Front | overcast | Storm cells, gusts, hull damage |
| 5 | Night Mail | night | Only rings, runway lights and instruments |
| 6 | Aurora Summit | aurora | Thermals over a snowy summit ridge |

Each charter pays coins. Spend them in the hangar on engine, fuel tank,
hull plating and long wings (three levels each). Routes unlock in order;
stars and best scores are saved in `localStorage`.

![Night mail run, instruments lit](screenshots/02-night.jpg)

## How to fly

- **Take off** — throttle up, rotate at about 55 kt, climb to the gold ring.
- **Rings** must be threaded in order; dead-centre passes and combos pay
  extra. A missed ring pays nothing but the flight goes on.
- **Mail stars** are worth 120 points and a coin bonus — if the detour is
  worth the fuel.
- **Fuel** burns with throttle. **Hull** suffers from bird strikes and
  storm cells. **Thermals** (pale rising rings) give free lift.
- **Stall** — too slow and the nose drops; lower it and add power.
- **Landing** is graded on centreline, sink rate, touchdown speed,
  alignment and zone, up to 2,000 points. PAPI lights beside the strip
  show your glide slope: two white, two red is perfect.

### Controls

| Input | Action |
|-------|--------|
| `W` / `S` or `↑` / `↓` | Pitch (climb / descend) |
| `A` / `D` or `←` / `→` | Bank and turn |
| `Shift` / `Ctrl` (or `R` / `F`) | Throttle up / down |
| `Space` | Brake |
| Mouse / touch drag | Steer |
| Mouse wheel | Throttle |
| `C` | Chase / cockpit camera |
| `P` or `Esc` | Pause |
| `M` | Mute |
| `1`–`6` (hangar) | Route briefing |

The HUD carries a compass tape with heading, airspeed and altitude tapes,
an attitude ball, throttle / fuel / hull bars and a route minimap.
Sound is fully synthesized with WebAudio: a puttering prop engine that
follows the throttle, wind that rises with airspeed, ring chimes, bird
thuds, thunder and a landing fanfare. No audio files.

![The hangar: route cards and upgrades](screenshots/03-hangar.jpg)

## Running it

The game is static. Either open `game/index.html` directly in a browser,
or serve the folder:

```sh
cd game
python3 -m http.server 8000
# then visit http://localhost:8000
```

For the make.fun bundle, `main.ts` copies `game/` and `screenshots/`
into the output directory (`$MAKEFUN_OUTPUT_DIR`, else `/output`) and
writes `dossier.json` there with `buildDossier` from the vendored
make.fun library, with normalised permissions and timestamps:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

### Demo / screenshot staging

URL parameters stage deterministic states (used for the screenshots
above; the game is fully playable without them):

- `?shot=flight` — dawn route, threading the third ring
- `?shot=night` — night mail run, instruments lit
- `?shot=hangar` — route cards and the upgrade shop
- `?shot=landing` — final approach to Gullhaven
- `?shot=title`, `?route=N` — title screen, hangar on route N
- `&freeze=1` — hold the staged state still for a screenshot

## Project layout

```
main.ts                  make.fun program/v1 bundler (Node standard library)
vendor/makefun-game.ts   make.fun kit library, unchanged (builds dossier.json)
game/index.html          entry page
game/src/config.js       routes, upgrades, sky palettes, saved progress
game/src/world.js        terrain heightfield, rings, stars, birds, storms
game/src/physics.js      flight model: thrust, stall, wind, landing grade
game/src/render.js       chase camera, terrain, plane, instruments, HUD
game/src/audio.js        synthesized WebAudio engine, wind and chimes
game/src/game.js         screens, input, scoring, main loop
screenshots/             1280x720 renders of the real game
```

![Final approach over the bay](screenshots/04-landing.jpg)

## License

MIT — see [LICENSE](LICENSE).
