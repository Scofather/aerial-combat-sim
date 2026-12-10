using System;

namespace AerialCombatSim
{
    /// <summary>
    /// Blueprint for any aircraft.
    /// WHY: Keeping plane stats in a separate data container lets you balance a
    /// nimble vintage prop fighter against a heavy modern jet by changing numbers, not code.
    /// </summary>
    public readonly struct AircraftSpec
    {
        public readonly string Name;
        public readonly float MassKg;
        public readonly float WingAreaM2;          // Bigger wings = more lift, better low-speed turns
        public readonly float MaxThrustNewtons;
        public readonly float BaseDragCoeff;       // Air resistance from the plane's body shape
        public readonly float InducedDragFactor;   // Speed lost when pulling hard turns
        public readonly float LiftSlope;           // How much lift the wing makes per radian of AoA
        public readonly float StallAngleRad;       // Angle where smooth airflow breaks down
        public readonly float AltitudePowerDrop;   // Vintage props (1.2) lose power high up faster than jets (0.7)

        public AircraftSpec(
            string name, float massKg, float wingAreaM2, float maxThrustNewtons,
            float baseDragCoeff, float inducedDragFactor, float liftSlope,
            float stallAngleDeg, float altitudePowerDrop)
        {
            Name = name;
            MassKg = massKg;
            WingAreaM2 = wingAreaM2;
            MaxThrustNewtons = maxThrustNewtons;
            BaseDragCoeff = baseDragCoeff;
            InducedDragFactor = inducedDragFactor;
            LiftSlope = liftSlope;
            StallAngleRad = stallAngleDeg * (MathF.PI / 180f);
            AltitudePowerDrop = altitudePowerDrop;
        }
    }

    /// <summary>
    /// Ready-to-use aircraft presets contrasting vintage and modern flight characteristics.
    /// </summary>
    public static class AircraftPresets
    {
        public static readonly AircraftSpec VintageProp = new(
            name: "1944 Prop Interceptor",
            massKg: 3200f,
            wingAreaM2: 22.5f,
            maxThrustNewtons: 18500f,
            baseDragCoeff: 0.024f,
            inducedDragFactor: 0.045f,
            liftSlope: 4.8f,
            stallAngleDeg: 16f,
            altitudePowerDrop: 1.25f
        );

        public static readonly AircraftSpec ModernJet = new(
            name: "Modern Twin-Engine Fighter",
            massKg: 19700f,
            wingAreaM2: 62.0f,
            maxThrustNewtons: 240000f,
            baseDragCoeff: 0.020f,
            inducedDragFactor: 0.055f,
            liftSlope: 4.2f,
            stallAngleDeg: 22f,
            altitudePowerDrop: 0.70f
        );

        public static readonly AircraftSpec DeltaInterceptor = new(
            name: "X-29 Canard Delta",
            massKg: 11200f,
            wingAreaM2: 46.0f,
            maxThrustNewtons: 158000f,
            baseDragCoeff: 0.019f,
            inducedDragFactor: 0.064f,
            liftSlope: 4.35f,
            stallAngleDeg: 25f,
            altitudePowerDrop: 0.65f
        );

        public static readonly AircraftSpec BushProp = new(
            name: "Backcountry STOL Turboprop",
            massKg: 1450f,
            wingAreaM2: 19.8f,
            maxThrustNewtons: 11800f,
            baseDragCoeff: 0.028f,
            inducedDragFactor: 0.038f,
            liftSlope: 5.3f,
            stallAngleDeg: 19f,
            altitudePowerDrop: 1.05f
        );

        public static readonly AircraftSpec Sailplane = new(
            name: "ASW-28 Touring Sailplane",
            massKg: 540f,
            wingAreaM2: 18.5f,
            maxThrustNewtons: 2600f,
            baseDragCoeff: 0.0095f,
            inducedDragFactor: 0.018f,
            liftSlope: 5.9f,
            stallAngleDeg: 15.5f,
            altitudePowerDrop: 0.90f
        );
    }
}
