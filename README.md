# Aerial Combat Simulator — Flight Physics Core

A clean, engine-agnostic C# flight physics module designed for mobile aerial combat games (compatible with Unity, Godot C#, or standalone .NET).

## Features
- **Data-Driven Aircraft Profiles (`AircraftSpec`):** Swap between vintage propeller fighters and modern jets by changing physical parameters rather than rewriting physics code.
- **Altitude & Air Density Modeling:** Thinner air at high altitude reduces both wing lift and engine thrust, with configurable altitude power drop-off.
- **Angle of Attack (AoA) & Smooth Stall:** Calculates lift from airflow angle and applies a recoverable post-stall falloff suited for mobile controls.
- **Energy Management:** Models induced drag (speed lost during hard turns) and gravity-driven kinetic/potential energy exchange.
- **Mobile-Safe Math:** Uses `Quaternion` orientation (no gimbal lock), fixed-timestep integration, and zero-allocation structs.

## Project Structure
```text
aerial-combat-sim/
├── .gitignore
├── AerialCombatSim.csproj
├── README.md
└── src/
    ├── AircraftSpec.cs
    ├── FlightPhysicsBody.cs
    └── Program.cs
```

## Quick Start
If you have the .NET 8 SDK installed:
```bash
dotnet run
```
Or copy `src/AircraftSpec.cs` and `src/FlightPhysicsBody.cs` directly into your Unity or Godot C# project.

## Pushing to GitHub
This archive already contains an initialized Git repository with an initial commit on `main`. To push it to your own GitHub repository:

1. Create a new empty repository on GitHub (do **not** initialize it with a README or `.gitignore`).
2. Extract this zip, open a terminal in `aerial-combat-sim/`, and run:
   ```bash
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```
