using System;
using System.Numerics;

namespace AerialCombatSim
{
    public class FlightPhysicsBody
    {
        private const float Gravity = 9.81f;
        private const float SeaLevelAirDensity = 1.225f; // kg/m^3
        private const float ScaleHeightMeters = 8500f;   // Air thins exponentially as you climb

        public Vector3 Position { get; private set; }
        public Vector3 Velocity { get; private set; }

        // WHY Quaternion instead of Euler angles (Pitch/Yaw/Roll)?
        // Euler angles suffer from "gimbal lock"—a math glitch where pointing straight up
        // causes your controls to freeze or spin wildly during dogfights.
        public Quaternion Orientation { get; private set; } = Quaternion.Identity;

        public AircraftSpec Spec { get; }

        public FlightPhysicsBody(AircraftSpec spec, Vector3 startPos, Vector3 startVelocity)
        {
            Spec = spec;
            Position = startPos;
            Velocity = startVelocity;
        }

        /// <summary>
        /// Advances the simulation by one fixed step.
        /// WHY Fixed Timestep: Mobile phones drop frames when they get hot.
        /// Running physics on a steady clock (e.g., 60 times/sec) prevents planes from
        /// teleporting or exploding when the screen stutters.
        /// </summary>
        public void StepPhysics(float fixedDt, float throttle01, Quaternion targetRotation)
        {
            Orientation = Quaternion.Normalize(targetRotation);

            float speed = Velocity.Length();

            // EDGE CASE FIX: If the plane is parked or hovering at 0 speed,
            // dividing by speed to get direction would crash with NaN (Not a Number).
            Vector3 velocityDir = speed > 0.01f
                ? Velocity / speed
                : Vector3.Transform(Vector3.UnitZ, Orientation);

            Vector3 forward = Vector3.Transform(Vector3.UnitZ, Orientation);
            Vector3 up = Vector3.Transform(Vector3.UnitY, Orientation);

            // 1. AIR DENSITY (Altitude Effects)
            float altitude = MathF.Max(0f, Position.Y);
            float airDensity = SeaLevelAirDensity * MathF.Exp(-altitude / ScaleHeightMeters);
            float densityRatio = airDensity / SeaLevelAirDensity;

            // 2. ANGLE OF ATTACK (AoA)
            float forwardDot = Vector3.Dot(velocityDir, forward);
            float upDot = Vector3.Dot(velocityDir, up);
            float aoaRad = MathF.Atan2(-upDot, forwardDot);

            // 3. LIFT & STALL
            float liftCoeff = ComputeLiftCoefficient(aoaRad);
            float dynamicPressure = 0.5f * airDensity * speed * speed;
            float liftMagnitude = dynamicPressure * Spec.WingAreaM2 * liftCoeff;

            Vector3 liftDir = Vector3.Normalize(Vector3.Cross(Vector3.Cross(velocityDir, up), velocityDir));
            if (float.IsNaN(liftDir.X)) liftDir = up;
            Vector3 liftForce = liftDir * liftMagnitude;

            // 4. ENERGY MANAGEMENT (Drag)
            float totalDragCoeff = Spec.BaseDragCoeff + (Spec.InducedDragFactor * liftCoeff * liftCoeff);
            float dragMagnitude = dynamicPressure * Spec.WingAreaM2 * totalDragCoeff;
            Vector3 dragForce = -velocityDir * dragMagnitude;

            // 5. THRUST & GRAVITY
            float altitudeThrustFactor = MathF.Pow(densityRatio, Spec.AltitudePowerDrop);
            float thrustMagnitude = Math.Clamp(throttle01, 0f, 1f) * Spec.MaxThrustNewtons * altitudeThrustFactor;
            Vector3 thrustForce = forward * thrustMagnitude;

            Vector3 gravityForce = new Vector3(0f, -Spec.MassKg * Gravity, 0f);

            // 6. APPLY FORCES (Semi-Implicit Euler Integration)
            Vector3 totalForce = liftForce + dragForce + thrustForce + gravityForce;
            Vector3 acceleration = totalForce / Spec.MassKg;

            Velocity += acceleration * fixedDt;
            Position += Velocity * fixedDt;
        }

        private float ComputeLiftCoefficient(float aoaRad)
        {
            float absAoa = MathF.Abs(aoaRad);
            float sign = MathF.Sign(aoaRad);

            if (absAoa <= Spec.StallAngleRad)
            {
                return Spec.LiftSlope * aoaRad;
            }

            // Smooth post-stall falloff so touch controls remain recoverable
            float peakLift = Spec.LiftSlope * Spec.StallAngleRad;
            float excess = absAoa - Spec.StallAngleRad;
            float falloff = MathF.Exp(-excess * 3.0f);
            return sign * peakLift * falloff;
        }
    }
}
