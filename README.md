# Archipelago Flight Sandbox — 3D Flight Physics & Aerobatics Game

An open-world **3D Sandbox Flying Game** (WebGL + automatic Software 3D fallback, desktop keyboard/mouse + mobile multi-touch flight controls, procedural Web Audio) built on top of a clean, engine-agnostic **C# Flight Physics Core** (`System.Numerics` Quaternion aerodynamics for Unity, Godot C#, or standalone .NET).

## Play & Download

- **Play Live in Browser (GitHub Pages):** [https://scofather.github.io/aerial-combat-sim/](https://scofather.github.io/aerial-combat-sim/)
- **One-Click Offline Game Zip (`.zip`):** [Download `AerialCombatSim-Game-Bundle.zip`](https://github.com/Scofather/aerial-combat-sim/raw/main/docs/downloads/AerialCombatSim-Game-Bundle.zip) *(includes standalone single-file `AerialCombatSim-Offline.html` — open in any browser to play 100% offline on Windows, macOS, Linux, Android, or iOS)*
- **Direct Standalone `.html` File:** [`AerialCombatSim-Offline.html`](https://scofather.github.io/aerial-combat-sim/AerialCombatSim-Offline.html) *(or click "Download Offline Game" right inside the Hangar screen)*
- **Install on your phone:** open the live link in Chrome on Android → **⋮** menu → **Install app** (or **Add to Home screen**). It opens fullscreen in landscape and works offline after the first visit. On iPhone: Safari → Share → **Add to Home Screen**.
- **GitHub Releases & C# Packages:** [Latest Release (`v2.0.0`)](https://github.com/Scofather/aerial-combat-sim/releases/latest)

---

## Sandbox Features

### 1. Five Distinct Aircraft (`AircraftSpec`) — Swap Mid-Flight!
- **Backcountry STOL Turboprop (`BushProp`):** High-lift straight wings and oversized bush tires for ultra-short takeoffs, mountain gravel landings, and low-speed airshow aerobatics.
- **1944 Prop Interceptor (`VintageProp`):** Classic piston warbird with elliptical wings and graceful energy loops.
- **Twin-Engine Carrier Jet (`ModernJet`):** Twin afterburners, supersonic Mach climbs, steam-catapult launches, and tailhook arrested landings on the offshore aircraft carrier.
- **X-29 Canard Delta (`DeltaInterceptor`):** Experimental composite demonstrator with 25° post-stall high-AoA authority and extreme roll rate.
- **ASW-28 Touring Sailplane (`Sailplane`):** Ultra-clean high-aspect 26:1 glider wing with foldable electric sustain motor — cut throttle to `0%` and soar silently on mountain ridge thermal updrafts.

### 2. Airports, Bush Strips & Naval Aircraft Carrier
- **Emerald Bay Runway 36:** 1,800 m coastal asphalt runway with hangars, control tower, and dusk/night approach lighting.
- **CVN-78 Offshore Naval Carrier:** Full 3D angled flight deck with steam-catapult launch boost, arresting wires for tailhook landings, and one-click *Carrier Final Approach* practice teleport.
- **North Peak Mountain Bush Strip (920 m):** High-elevation gravel plateau nestled among sunlit mountain thermal columns. One-way: land northbound, the far end runs into the mountain.

### 3. Live In-Flight Sandbox Lab (`Tab`)
Customize the world and physics in real time without pausing your flight:
- **Mid-Air Aircraft Switcher** & **Instant Teleport / +600 m Altitude Boost**
- **Dynamic Time of Day:** `Dawn`, `Noon`, `Sunset`, and `Night` (with illuminated runway edge lights & carrier glideslope lights)
- **Aerobatic Airshow Smoke (`K`):** `White`, `Gold`, `Emerald`, or `Sky Blue` 3D sky ribbons
- **Live Physics & Weather Sliders:** Adjust **Gravity** (`0.2x` Moon to `2.0x`), **Engine Thrust** (`0.5x` to `2.5x`), **Wind & Turbulence**, and **Mountain Ridge Thermals**
- **Optional World Activities:** Toggle the 14-gate **Aerobatic Sky Rings Tour**, spawn **2 or 4 Formation Wingmen** that fly echelon off your wings with synchronized smoke, and explore scenic hot-air balloons.
- **Crashes (`OFF` by default):** turn on to have water and hard ground impacts wreck the aircraft instead of bouncing it. Press `R`, teleport or swap aircraft to fly again.

### 4. Landing Scores & Timed Ring Runs
- **Landing scores:** every touchdown on the main runway, the mountain strip or the carrier deck after real flight gets a 0–100 score card: sink rate, centreline, touchdown zone (150–450 m past the threshold) and speed (1.1–1.5× the aircraft's stall speed). On the carrier the arresting wire counts instead of the touchdown zone. Gear up scores 0. Best scores are kept per landing site; landings flown with gravity or thrust changed in the Lab are scored but not recorded.
- **Timed ring runs (`T`):** lines you up 900 m before gate 1 of the Sky Rings course. The clock starts at gate 1, gates must be flown in order, and each gate shows your split against your best run. Personal bests are saved per aircraft; runs flown with gravity or thrust changed in the Lab are timed but not recorded.
- Records live in the browser's `localStorage`.

### 5. Landing Aids
- **PAPI glideslope lights** beside the touchdown zone of every runway and on the carrier's port side: two white + two red = on the glidepath, more white = high, more red = low. Visible day and night.
- **HUD approach guide** appears when you are lined up with a runway or the carrier within 14 km: glideslope diamond (right of centre; below centre = you are high), course diamond (below centre; diamond right = fly right), distance to the threshold, a PAPI repeater and the target approach speed for your current flaps (1.3× stall).
- Glidepaths: 3.0° to the main runway (both directions), 3.5° to the mountain strip and the carrier.
- **Wind line:** the approach guide also shows the head- or tailwind and the crosswind for that runway in knots (`◀` / `▶` = the way it pushes you); amber at 15 kt of crosswind or 5 kt of tailwind.

### 6. Challenges (Sandbox Lab → Challenges)
Nine set pieces, each with its own aircraft, start and weather, worth up to three stars:

| Challenge | Aircraft | Start | Stars |
| :--- | :--- | :--- | :--- |
| **Greaser** | 1944 Prop | 5 km final to RWY 36 | Landing score 55 / 75 / 90 |
| **Mountain Spot** | STOL Prop | 3 km final to the mountain strip | Landing score 55 / 75 / 90 |
| **Carrier Trap** | Carrier Jet | 4 km final to CVN-78; a bolter scores no stars | Landing score 55 / 75 / 90 |
| **Dead Stick** | STOL Prop | Engine out, 7 km from RWY 36 at 600 m | Landing score 30 / 55 / 75 |
| **Ring Sprint** | X-29 Delta | Lined up at gate 1 | Finish / under 2:15 / under 1:45 |
| **Crosswind 36** | 1944 Prop | 5 km final to RWY 36, gusty 20 kt from 060 | Landing score 50 / 70 / 85 |
| **Gusty Trap** | Carrier Jet | 4 km final to CVN-78, gusty 23 kt from 340 | Landing score 50 / 70 / 85 |
| **Mountain Wave** | STOL Prop | 3 km final to the mountain strip, 17 kt from 290 | Landing score 50 / 70 / 85 |
| **Fog Final** | 1944 Prop | 4 km final to RWY 18 in 1,500 m visibility | Landing score 50 / 70 / 85 |

Landing challenges start trimmed on the glidepath at approach speed (1.3× stall), crabbed into the wind. Each challenge sets its own wind, gusts and visibility (the original five fly in the default 8 kt from the north) and the Lab goes back to your settings afterwards; moving the wind, gravity or thrust slider mid-attempt voids it. Ditching, landing off-airport, at the wrong site or gear up ends the attempt with no stars. Press `C` (or D-pad down) to retry; teleporting or switching aircraft cancels. Your most stars and best score or time are saved per challenge; attempts flown with gravity or thrust changed in the Lab are not recorded.

### 7. Ghost Replays
- Beat your best ring run (per aircraft) or your best challenge result and that attempt is saved as a **ghost**. Next time you fly it, the ghost flies alongside: a see-through aircraft with a `GHOST` distance marker on the HUD.
- Ring-run ghosts start at gate 1 with the clock; challenge ghosts start with the challenge.
- `Ghost Replay: ON/OFF` under the Challenges list hides it. Ghosts are kept in `localStorage` (about 4 KB per 10 s of flight); failed attempts and runs with Lab physics or wind changed are never saved.

### 8. Controls Panel (Sandbox Lab → Controls)
- **Invert Pitch:** swaps nose up / down for keys, gamepad, mouse and touch.
- **Gradual Keys:** on, a held pitch key builds to full rate in 0.6 s; off, keys give full rate at once.
- **Stick Response:** `Linear`, `Default` or `Smooth` (more precision near centre) for gamepad sticks.
- Shows the connected gamepad and its button map. Settings are saved in the browser.
- **On a phone:** **Tilt to Fly** (steer by tilting the phone; **Level Tilt Here** sets how you hold it as straight-and-level), **Stick** side (right or left thumb) and **Haptics** on / off.

### 9. Phone Play
- Installable app (PWA) with a home-screen icon, fullscreen landscape and an offline cache.
- **Floating flight stick:** put your thumb down anywhere on the stick side and it centres under it; pull back for nose up. **Throttle:** drag up or down anywhere on the bar, with a click you can feel at every 25%.
- Big **GEAR / FLAPS / BRAKE / SMOKE** buttons, **CAM**, and a **RETRY** button during challenges. Score cards get a **Retry** or **Go again** button.
- Banners say "tap" instead of naming keys. The HUD and minimap shrink to clear your thumbs, and the Sandbox Lab opens as a side sheet that pauses the flight.
- Holding the phone upright pauses flying with a "turn your phone sideways" prompt.
- Vibration on ring passes, touchdowns (harder landing, bigger thump), stall warnings and challenge stars.

---

## Controls

| Action | Desktop Keyboard / Mouse | Mobile / Tablet Touch |
| :--- | :--- | :--- |
| **Pitch Up / Down** | `S` / `W` or `↓` / `↑` (tap = small nudge, hold builds to full rate in 0.6 s) | Floating stick, up / down (or tilt) |
| **Roll Left / Right** | `A` / `D` or `←` / `→` | Floating stick, left / right (or tilt) |
| **Rudder / Nosewheel** | `Q` / `E` | Auto-coordinated ground steering |
| **Throttle / Afterburner** | `Shift` (Up) / `Ctrl` (Down) or Mouse Wheel | Drag the throttle bar |
| **Landing Gear** | `G` | `GEAR` Button |
| **Flaps (`0% / 50% / 100%`)** | `F` | `FLAPS` Button |
| **Wheel & Air Brakes** | `B` or `Space` | `BRAKE` Button |
| **Airshow Smoke** | `K` | `SMOKE` Button |
| **Timed Ring Run (line up at gate 1)** | `T` | `Ring Run Start` in Sandbox Lab |
| **Retry Challenge** | `C` | `RETRY` button or the score card's Retry |
| **Level Wings / Recover** | `R` | `Level Attitude` in Sandbox Lab |
| **Toggle Live Sandbox Lab** | `Tab` | `LAB` Top Button |
| **Cycle Camera / Hide HUD** | `V` (Chase, Cockpit, Wide, Cinematic) / `H` | `CAM` Button |
| **Toggle Mouse Yoke** | `M` | — |
| **Hangar & Download Menu** | `Esc` or `P` | `MENU` Top Button |

**Gamepad** (Xbox, PlayStation and most USB pads; press any button if it isn't detected):

| Action | Gamepad |
| :--- | :--- |
| Pitch / Roll | Left stick (pull back = nose up; Invert Pitch in the Lab swaps it) |
| Rudder | Right stick left / right |
| Throttle up / down | `RT` / `LT` (analog) |
| Brakes | `A` / Cross (hold) |
| Flaps / Gear | `B` / Circle, `X` / Square |
| Camera / Smoke / Level wings | `Y` / Triangle, `LB` / L1, `RB` / R1 |
| Sandbox Lab / Pause | `Back` / View, `Start` / Menu |
| HUD / Timed ring run / Retry challenge | Left stick click, D-pad up, D-pad down |

---

## Local Development

### Run the 3D Sandbox Web Game Locally
```bash
python3 -m http.server 8080 --directory docs
```

Rebuild the release files: the standalone single-file offline HTML (`docs/AerialCombatSim-Offline.html`), the service worker's cache name (a hash of the app files, so installed phones update) and the game zip (`docs/downloads/AerialCombatSim-Game-Bundle.zip`). Run it after every change to `docs/` or this README; the tests fail if you forget:
```bash
node scripts/bundle-offline.mjs
```

Run the scoring unit tests (Node 18+):
```bash
node --test tests/*.test.mjs
```

### Run the C# Flight Physics Benchmark
Requires the .NET 8+ SDK:
```bash
dotnet run
```
