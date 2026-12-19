---
name: run-aerial-combat-sim
description: Run, play, drive and screenshot the Archipelago Flight Sandbox browser game (docs/), and build or run its C# flight physics core. Use when asked to start the flight game, fly a plane in it, take off, take a screenshot, check a change to docs/js works in the real game, rebuild the offline HTML bundle, or run the .NET physics benchmark.
---

The game is static HTML/JS in `docs/` (served by GitHub Pages). Agents drive it with
`.claude/skills/run-aerial-combat-sim/driver.mjs`. The driver serves `docs/` itself, opens it in
headless Chromium (Playwright) and reads one command per line from stdin: launch a flight, hold
keys, read live flight state as JSON, take screenshots. Paths below are relative to the repo root.

## Prerequisites

Node 18+ and the container's preinstalled Playwright + Chromium; nothing to `npm install` (the repo
has no `package.json`). For the C# core only, the .NET 8 SDK:

```bash
apt-get install -y dotnet-sdk-8.0
```

## Run (agent path)

Pipe a script into the driver. This takes off from the main runway and screenshots the climb:

```bash
node .claude/skills/run-aerial-combat-sim/driver.mjs <<'EOF'
launch ModernJet mainRunway
key Tab
down ShiftLeft
wait 9000
up ShiftLeft
hold KeyS 500
wait 4000
key KeyG
wait 3000
state
ss airborne
errors
EOF
```

Expected `state` after that: `"onGround":false`, about 240 kt, about 530 m, `"gearDown":false`.
Screenshots go to `/tmp/aerial-shots/<name>.png` (override with `SHOTS=/some/dir`). Each command
prints its output, then `ok> <command>`. The first line is `ready> <url>`.

| command | what it does |
|---|---|
| `launch [aircraft] [spawn]` | Picks aircraft/spawn in the hangar, clicks TAKE FLIGHT, prints state. Aircraft: `BushProp VintageProp ModernJet DeltaInterceptor Sailplane`. Spawn: `mainRunway carrier mountainStrip highCruise` |
| `state` | One JSON line: aircraft, `speedKts`, `altitudeM`, `aglM`, throttle, gear, flaps, `onGround`, `stalling`, `aoaDeg`, `gLoad`, `renderer` |
| `hold <Code> <ms>` / `key <Code>` / `down <Code>` / `up <Code>` | Keyboard input by `KeyboardEvent.code` (`KeyW`, `ShiftLeft`, `Space`, `ArrowUp`...) |
| `wait <ms>` | Let the simulation run |
| `click <css>` | Click a DOM element, e.g. `click [data-teleport="carrier"]`, `click #btn-camera` |
| `ss [name]` | Screenshot |
| `eval <js>` | Evaluate in the page; `game` is `window.__flightSandbox` (`game.player.body`, `game.player.throttle`, ...) |
| `errors` | Console errors and warnings plus page errors seen so far |
| `quit` | Close browser and server (also happens at end of stdin) |

Keys the game reads (from `bindInputs` in `docs/js/game.js`): `KeyW`/`KeyS` pitch, `KeyA`/`KeyD`
roll, `KeyQ`/`KeyE` rudder, `ShiftLeft`/`ControlLeft` throttle, `KeyG` gear, `KeyF` flaps,
`KeyB`/`Space` brakes, `KeyK` smoke, `KeyR` level wings, `Tab` Sandbox Lab, `KeyV` camera,
`KeyH` HUD, `KeyT` timed ring run start, `KeyC` retry challenge, `Escape` pause and hangar.

Challenges are defined in `docs/js/challenges.js`. Start one with `eval game.startChallenge('greaser')`
(ids: `greaser`, `mountainSpot`, `carrierTrap`, `deadStick`, `ringSprint`, `crosswind`, `gustyTrap`,
`mountainWind`, `fogFinal`). The result card is `#score-card`; records are in
`game.records.data.challenges`. Control settings are `game.controls`. Challenge weather is applied to
`game.env` (`windSpeed`, `windDirDeg`, `turbulence`, `visibilityM`) and restored afterwards.
Ghosts (`docs/js/ghost.js`): saved ones are in `game.ghosts.data` (keys `ring:<specId>`,
`challenge:<id>`), the attempt being recorded is `game.ghostRun`, the drawn pose is `game.ghost`.
`game.ghostRun.playback` can be replaced with an offset copy to see the ghost beside you.

Landing scores and ring-run times are in `docs/js/scoring.js` (unit tests: `node --test tests/*.test.mjs`);
records persist in `localStorage` (`game.records.data`; `eval localStorage.clear()` resets them).
Landing aids: `game.approachInfo` (null unless lined up on an approach) and `game.papiLights`
(`docs/js/approach.js`). Gamepad input is `docs/js/input.js`; headless Chromium has no pad, so fake one:
`eval navigator.getGamepads=()=>[{index:0,connected:true,axes:[0.6,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))}]`.

For step-by-step work, run it in tmux and poll for the `ok>` marker:

```bash
tmux new-session -d -s fly -x 200 -y 50
tmux send-keys -t fly 'node .claude/skills/run-aerial-combat-sim/driver.mjs' Enter
timeout 30 bash -c 'until tmux capture-pane -t fly -p | grep -q "^ready>"; do sleep 0.3; done'
tmux send-keys -t fly 'launch BushProp highCruise' Enter
timeout 30 bash -c 'until tmux capture-pane -t fly -p | grep -q "^ok> launch"; do sleep 0.3; done'
tmux capture-pane -t fly -p | grep -v '^$' | tail -3
tmux send-keys -t fly 'quit' Enter
```

**Offline single-file build.** `--offline` loads `docs/AerialCombatSim-Offline.html` instead of
`index.html`. Use `--port` when another driver is already running:

```bash
printf 'launch BushProp highCruise\nwait 2000\nstate\nss offline\n' | node .claude/skills/run-aerial-combat-sim/driver.mjs --offline --port 8124
```

## Build

There is no build step for `docs/`. After editing anything in `docs/` or `README.md`, run the
script below. It rewrites the offline single-file game, stamps `CACHE` in `docs/sw.js` with a hash
of the app files (so installed phones pick up the change) and rebuilds the game zip.
`tests/offline-bundle.test.mjs` and `tests/sw-cache.test.mjs` fail until you run it:

```bash
node scripts/bundle-offline.mjs
```

## C# physics core

```bash
dotnet run
```

This prints one line per aircraft (altitude and speed after the benchmark run), e.g.
`Modern Twin-Engine Fighter | Alt: 3164.4 m | Speed: 270.9 m/s`. The browser game does not use
it; its physics is `docs/js/physics.js`.

## Run (human path)

`python3 -m http.server 8080 --directory docs`, then open http://localhost:8080. Headless, this
only serves files; use the driver.

## Gotchas

- **Headless Chromium runs the real WebGL renderer** (SwiftShader, via the driver's launch flags);
  `state` shows `"renderer":"WebGLFlightRenderer"`. If it ever shows `SoftwareFlightRenderer`, the
  WebGL setup threw: `errors` shows the cause as a `[warning] WebGL unavailable, switching to
  Software 3D Renderer: ...` line. The game logs it as a warning, not an error. Strict drivers
  reject shader uniforms whose precision differs between `LIT_VS` and `LIT_FS` in
  `docs/js/renderer.js`, so declare any uniform shared by both as `mediump` in `LIT_VS`.
- **`errors` also shows `GL Driver Message ... GPU stall due to ReadPixels` warnings.** They come
  from taking screenshots, not from the game; ignore them.
- **The Sandbox Lab drawer opens on every launch** and covers the right third of the view. Send
  `key Tab` after `launch` for a clean screenshot.
- **Lab buttons can only be clicked while the drawer is visible.** It is hidden while paused, and
  `key Tab` toggles it, so a `click` on a Lab button can time out after either. Use
  `eval game.toggleLabDrawer(true)` before clicking.
- **The carrier wire only catches below 55% throttle.** A deck landing at higher throttle is a
  bolter, which fails the Carrier Trap challenge.
- **Holding pitch-up during takeoff flips the jet.** `hold KeyS 2500` at 215 kt put the ModernJet
  on its back (AoA −147°) 4 m above the runway. `hold KeyS 500` rotates cleanly.
- **The ModernJet needs about 9 s of full throttle** (`down ShiftLeft` / `wait 9000`) to reach
  rotation speed. `launch` leaves throttle at 0 on runway spawns. `highCruise` spawns airborne at
  2,200 m with throttle at 0.75, which is fastest for screenshots.
- **Key names are `KeyboardEvent.code`, not characters.** `hold s 500` does nothing useful; use `KeyS`.
- **`Escape` pauses and reopens the hangar.** `launch` handles that itself: it presses Escape if the
  hangar is hidden, then clicks TAKE FLIGHT (which resumes a paused flight rather than restarting).

## Troubleshooting

- **`Error: listen EADDRINUSE 127.0.0.1:8123`**: another driver is still running. `quit` it or pass
  `--port 8124`.
- **`renderer: "SoftwareFlightRenderer"` and the screenshot has a flat sky, no clouds**: WebGL setup
  failed. Run `errors` to see the shader compile or link message.
