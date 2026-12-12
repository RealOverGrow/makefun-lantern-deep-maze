# 🏮 Lantern Deep — 8 depths, mazes 15×11 to 29×21, 3 key-doors, 4 wraith kinds, oil-lantern light, fog minimap, 2 endings

![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)
![rank](https://make.fun/badge/best-maze-game-20261212-1200/RealOverGrow/makefun-lantern-deep-maze/rank.svg)
![reward](https://make.fun/badge/best-maze-game-20261212-1200/RealOverGrow/makefun-lantern-deep-maze/reward.svg)

A complete, original maze game that plays offline in a desktop browser from its own
static files — no network requests, no external assets, all art drawn on canvas and
all sound synthesized with WebAudio oscillators.

You are the Lantern Keeper, descending eight seeded maze depths beneath a drowned
lighthouse: **The Flooded Gallery (15×11)**, The Candle Vaults (17×13), The Bell
Shaft (19×13), The Root Cellars (21×15), The Ember Works (23×17), The Mirror Halls
(25×17), The Sunken Choir (27×19) and **The Lantern Heart (29×21)**. Every depth is
a real maze you can see whole, with four named zones (Flooded Gallery, Drowned
Steps, Moss Arcade, The Low Cistern, …), a marked **Exit Gate** that needs the
**Brass Key**, and a **fog minimap that fills in as you explore**. Every run is
**timed and step-counted** in the HUD, alongside score, gems, hearts and lantern oil.

## How it plays

- **Auto-starts into gameplay** — an autopilot keeper demos the maze (attract mode)
  until your first keypress or click hands you the lantern. No title screen, ever.
- **Keyboard + mouse**: WASD / arrow keys walk tile by tile; clicking any tile
  pathfinds there with a dotted route preview. `P` pause, `M` mute, `R` restart depth.
- **3 key-doors**: the Brass Key unlocks the Exit Gate; Silver and Iron keys open
  shortcut doors on loop passages. Keys, doors and the gate are labelled in-world.
- **Oil-lantern light**: oil drains as you walk and the light radius shrinks with
  it; oil flasks (+35) refill it. Run dry and the lantern goes dark — one ending.
- **4 wraith kinds**, each labelled with name + live state (`PALE WRAITH — hunting`):
  Pale (relentless drifter), Bell (hears footsteps, quickens when the deep bell
  tolls), Drowned (guards the oil), Ember (lunges in bursts). A touch costs
  1 heart and 12 oil; lose all 3 hearts and the wraiths win — the other ending.
  Light the Lantern Heart after Depth 8 for the winning ending.
- **Old Marrow**, the retired keeper, waits at every stair with a mood
  (cheerful / watchful / uneasy / solemn) and rotating advice.
- Gems (6–20 per depth), ember hearts, event banners on every key, objective
  checklist, wraith roster, particles, floating score text, synthesized SFX.

## Run it

Open `game/index.html` in desktop Chrome — that is the whole install. It plays
from `file://` with no server and makes no network requests.

Hand-in program (Node 22): `node main.ts` copies `game/` and `screenshots/` to
`$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` using the
kit's `vendor/makefun-game.ts` `buildDossier`, unchanged.

## Source layout

| File | What it holds |
|---|---|
| `game/index.html` | 1280×720 stage, letterbox fit, entry point |
| `game/src/maze.js` | 8-depth table, seeded maze generation, BFS pathfinding, named zones |
| `game/src/entities.js` | 4 wraith kinds, Old Marrow the guide, particles, floating text |
| `game/src/render.js` | Stone maze, lantern light, fog minimap, HUD, labels, banners |
| `game/src/audio.js` | WebAudio-synthesized footsteps, keys, doors, bell, wraiths |
| `game/src/main.js` | Game state, input, wraith AI, attract autopilot, endings |
| `main.ts` | Copies game + screenshots out, writes the dossier |
| `vendor/makefun-game.ts` | Kit library, copied unchanged |

Deterministic screenshot states (`?shot=1..4&seed=20261212`) stage real mid-run
gameplay on Depths 1, 3, 5 and 8; the four renders live in `screenshots/`,
cover first. MIT licensed.
