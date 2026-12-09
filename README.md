# Aerial Combat Simulator — 3D Dogfight Game & Flight Physics Core

A playable **3D Aerial Combat Dogfight Game** (WebGL + automatic Software 3D fallback, desktop keyboard/mouse + mobile multi-touch controls, procedural Web Audio) paired with a clean, engine-agnostic **C# Flight Physics Core** (`System.Numerics` Quaternion aerodynamics for Unity, Godot C#, or standalone .NET).

## Play & Download

- **Play Live in Browser (GitHub Pages):** [https://scofather.github.io/aerial-combat-sim/](https://scofather.github.io/aerial-combat-sim/)
- **One-Click Offline Game Zip (`.zip`):** [Download `AerialCombatSim-Game-Bundle.zip`](https://github.com/Scofather/aerial-combat-sim/raw/main/docs/downloads/AerialCombatSim-Game-Bundle.zip) *(includes standalone single-file `AerialCombatSim-Offline.html` — double-click to play offline on Windows, macOS, Linux, Android, or iOS)*
- **Direct Standalone `.html` File:** [`AerialCombatSim-Offline.html`](https://scofather.github.io/aerial-combat-sim/AerialCombatSim-Offline.html) *(Right-click → Save Link As, or click "Download Offline Game" inside the Hangar)*
- **Release `v1.0.0` & Full Source Zip:** [GitHub Releases (`v1.0.0`)](https://github.com/Scofather/aerial-combat-sim/releases/tag/v1.0.0)

---

## Features

### 3D Aerial Combat Game (`docs/`)
- **Three Distinct Airframes (`AircraftSpec`):**
  - **Modern Twin-Engine Fighter:** Twin-afterburner thrust, supersonic climb & energy retention, 22° stall envelope, rotary Vulcan cannon, 6 IR homing missiles.
  - **1944 Prop Interceptor:** High-lift elliptical wings for tight low-speed turn fights, heavy quad-20mm cannons, sharp 16° stall, steeper high-altitude power drop-off.
  - **X-29 Canard Delta:** Lightweight experimental composite delta-wing with instant roll rate and 25° high-AoA post-stall authority.
- **Mission Modes:**
  - **Squadron Dogfight Waves:** Fight escalating AI fighter patrols over a 3D volcanic island archipelago with lead-computing gun sights, proportional-navigation IR missiles, and decoy flares.
  - **Free Flight & Physics Sandbox:** Test climbs, stalls, and energy maneuvers with real-time aerodynamic telemetry (`Wing Lift`, `Total Drag`, `Engine Thrust`, `Air Density ρ`, and `AoA`).
- **Avionics HUD & Synthesized Audio:** Pitch ladder, true velocity Flight Path Vector (prograde marker showing real Angle-of-Attack slip), 360° tactical radar, G-load vignette, and zero-asset Web Audio engine/cannon/seeker synthesis.
- **Universal Controls:** Full keyboard + optional mouse flight stick on desktop, plus responsive multi-touch virtual joystick, throttle slider, and weapon cluster on phones and tablets.

### Engine-Agnostic C# Physics Core (`src/`)
- **Quaternion Orientation (`FlightPhysicsBody`):** Zero gimbal lock during vertical loops, Immelmanns, and Split-S maneuvers.
- **Altitude & Air Density Modeling:** Exponential atmospheric scale-height ($H = 8500\text{ m}$) reduces wing lift and scales engine thrust via `AltitudePowerDrop`.
- **Angle of Attack (AoA) & Smooth Post-Stall Falloff:** Computes real airflow AoA and applies a recoverable exponential stall curve suited for both touch and stick controls.
- **Induced Drag & Energy Management:** Pulling high-G turns increases $C_L^2$ induced drag, trading airspeed for turn rate.

---

## Controls

| Action | Desktop Keyboard / Mouse | Mobile / Tablet Touch |
| :--- | :--- | :--- |
| **Pitch Up / Down** | `S` / `W` or `↓` / `↑` | Left Virtual Stick (Vertical) |
| **Roll Left / Right** | `A` / `D` or `←` / `→` | Left Virtual Stick (Horizontal) |
| **Rudder Yaw** | `Q` / `E` | Auto-coordinated bank-to-turn |
| **Throttle / Afterburner** | `Shift` (Up) / `Ctrl` (Down) or Mouse Wheel | Throttle Bar Slider |
| **Fire Cannons** | `Space` or `Left-Click` | `GUN` Button |
| **Launch IR Missile** | `X` or `Right-Click` | `MSL` Button |
| **Deploy Flares** | `C` | `FLARE` Button |
| **Cycle Target / Camera** | `T` (Target) / `V` (Chase, Cockpit, Wide) | `TARGET` / `CAM` Buttons |
| **Toggle Mouse Stick** | `M` | — |
| **Hangar & Download Menu** | `Esc` or `P` | `MENU` Button |

---

## Project Structure

```text
aerial-combat-sim/
├── AerialCombatSim.csproj          # .NET C# Flight Physics Core project
├── README.md
├── docs/                           # GitHub Pages live web build & assets
│   ├── index.html
│   ├── AerialCombatSim-Offline.html # Single-file 100% offline playable bundle
│   ├── css/styles.css
│   └── js/
│       ├── math3d.js               # Vec3, Quat, Mat4 matching System.Numerics
│       ├── physics.js              # 1:1 port of AircraftSpec & FlightPhysicsBody
│       ├── meshes.js               # Procedural 3D aircraft, islands, clouds
│       ├── renderer.js             # WebGL 3D shaders + Software 3D fallback
│       ├── hud.js                  # Canvas 2D military avionics HUD & radar
│       ├── ai.js                   # Bank-to-turn lead-pursuit AI pilots
│       ├── audio.js                # Procedural Web Audio synthesizer
│       └── game.js                 # Fixed 60 Hz simulation loop & controls
├── scripts/
│   └── bundle-offline.mjs          # Compiles docs/ into AerialCombatSim-Offline.html
└── src/
    ├── AircraftSpec.cs             # Data-driven aircraft presets
    ├── FlightPhysicsBody.cs        # Core 60 Hz quaternion aerodynamics solver
    └── Program.cs                  # CLI climb & energy benchmark runner
```

## Local Development

### Run the 3D Web Game Locally
Serve `docs/` with any static HTTP server (or simply open `docs/AerialCombatSim-Offline.html` directly in any browser):
```bash
python3 -m http.server 8080 --directory docs
```

To rebuild the standalone single-file offline HTML bundle after editing `docs/`:
```bash
node scripts/bundle-offline.mjs
```

### Run the C# Flight Physics Benchmark
Requires the .NET 8+ SDK:
```bash
dotnet run
```
