using System;
using System.Numerics;

namespace AerialCombatSim
{
    internal static class Program
    {
        private static void Main()
        {
            const float fixedDt = 1f / 60f;
            const int totalSteps = 300; // 5 seconds of flight

            var prop = new FlightPhysicsBody(
                AircraftPresets.VintageProp,
                startPos: new Vector3(0f, 3000f, 0f),
                startVelocity: new Vector3(0f, 0f, 140f)
            );

            var jet = new FlightPhysicsBody(
                AircraftPresets.ModernJet,
                startPos: new Vector3(0f, 3000f, 0f),
                startVelocity: new Vector3(0f, 0f, 240f)
            );

            var delta = new FlightPhysicsBody(
                AircraftPresets.DeltaInterceptor,
                startPos: new Vector3(0f, 3000f, 0f),
                startVelocity: new Vector3(0f, 0f, 235f)
            );

            var bush = new FlightPhysicsBody(
                AircraftPresets.BushProp,
                startPos: new Vector3(0f, 1000f, 0f),
                startVelocity: new Vector3(0f, 0f, 82f)
            );

            var glider = new FlightPhysicsBody(
                AircraftPresets.Sailplane,
                startPos: new Vector3(0f, 1500f, 0f),
                startVelocity: new Vector3(0f, 0f, 54f)
            );

            // Pitch up 10 degrees to test climb & energy trade-off
            Quaternion climbPitch = Quaternion.CreateFromAxisAngle(Vector3.UnitX, -10f * (MathF.PI / 180f));

            for (int i = 0; i < totalSteps; i++)
            {
                prop.StepPhysics(fixedDt, throttle01: 1.0f, climbPitch);
                jet.StepPhysics(fixedDt, throttle01: 1.0f, climbPitch);
                delta.StepPhysics(fixedDt, throttle01: 1.0f, climbPitch);
                bush.StepPhysics(fixedDt, throttle01: 1.0f, climbPitch);
                glider.StepPhysics(fixedDt, throttle01: 0.0f, Quaternion.Identity);
            }

            PrintSummary(bush);
            PrintSummary(prop);
            PrintSummary(jet);
            PrintSummary(delta);
            PrintSummary(glider);
        }

        private static void PrintSummary(FlightPhysicsBody body)
        {
            Console.WriteLine(
                $"{body.Spec.Name,-28} | Alt: {body.Position.Y,7:F1} m | Speed: {body.Velocity.Length(),6:F1} m/s"
            );
        }
    }
}
