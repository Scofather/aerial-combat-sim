// Archipelago Flight Sandbox — Main 60 Hz Simulation Loop, Sandbox Flight Lab, Landings, Sky Rings & Controls
import { Vec3, Quat } from './math3d.js';
import {
  AircraftPresets,
  FlightPhysicsBody,
  SANDBOX_LOCATIONS,
  createDefaultSandboxEnv,
  sampleTerrainHeight,
  sampleAtmosphereWind
} from './physics.js';
import { createFlightRenderer } from './renderer.js';
import { FlightAudio } from './audio.js';
import { updateFormationWingman } from './ai.js';
import { AvionicsHUD } from './hud.js';
import { scoreLanding, stallSpeed, RingRun, Records, formatRunTime, formatDelta } from './scoring.js';
import { APPROACHES, findApproach, approachSpeed, papiUnits, papiColors, windComponents } from './approach.js';
import { readGamepad, rampKeyAxis, loadControls, saveControls, STICK_RESPONSES } from './input.js';
import { CHALLENGES, challengeById, starString, evaluateLanding, evaluateRun, isBetter, weatherFor, windDirFromBearing } from './challenges.js';
import { GhostRecorder, GhostStore, sampleGhost } from './ghost.js';
import { TouchFlightControls, isPhoneDevice, defaultTouchUI, touchText, haptic } from './touch.js';

const FIXED_DT = 1.0 / 60.0;

const SMOKE_PALETTES = {
  white: [0.95, 0.97, 1.0],
  gold: [1.0, 0.76, 0.22],
  emerald: [0.24, 0.95, 0.56],
  sky: [0.25, 0.76, 1.0]
};

export class FlightSandboxGame {
  constructor() {
    this.glCanvas = document.getElementById('gl-canvas');
    this.hudCanvas = document.getElementById('hud-canvas');

    this.renderer = createFlightRenderer(this.glCanvas);
    this.glCanvas = this.renderer.canvas;
    this.hud = new AvionicsHUD(this.hudCanvas);
    this.audio = new FlightAudio();

    this.selectedSpecId = 'BushProp';
    this.selectedSpawnId = 'mainRunway';
    this.cameraMode = 'chase'; // 'chase' | 'cockpit' | 'tactical' | 'orbit'
    this.timeOfDay = 'noon';
    this.smokeColor = 'off';

    this.inFlight = false;
    this.paused = false;
    this.hudVisible = true;
    this.waypointsVisible = true;
    this.labOpen = window.innerWidth >= 900;

    this.env = createDefaultSandboxEnv();
    this.wrecked = false;        // true from a crash until clearWreck(); only with Crashes: ON
    this.wreckInfo = null;

    this.player = this.createActor(AircraftPresets.BushProp, { x: 0, y: 850, z: -2200 }, 0);
    this.wingmen = [];
    this.wingmenTargetCount = 0;
    this.particles = [];
    this.bullets = [];

    this.ringsEnabled = true;
    this.rings = this.buildAerobaticRingsCourse();
    this.nextRingIndex = 0;
    this.ringsCleared = 0;
    this.ringRun = new RingRun(this.rings.length);

    // Landing aids: PAPI boxes for every approach (fixed), approach guidance (per frame)
    this.papiSites = APPROACHES.map((a) => ({ approach: a, units: papiUnits(a, sampleTerrainHeight) }));
    this.papiLights = [];
    this.approachInfo = null;

    // Gamepad (standard mapping); polled every frame
    this.gamepadIndex = null;
    this.gamepadPressed = new Set();
    this.padInput = null;
    let storage = null;
    try { storage = window.localStorage; } catch (_) { /* storage blocked: records last this visit only */ }
    this.records = new Records(storage);
    // Ghost replays: best path per ring run / challenge; ghostRun records the current attempt.
    this.ghosts = new GhostStore(storage);
    this.ghostRun = null;
    this.ghost = null;           // pose drawn by the renderers, or null
    this.physicsChangedAt = -Infinity; // elapsedTime of the last gravity/thrust change in the Lab
    this.savedWeather = null;    // Lab weather to restore after a challenge's own weather
    this.storage = storage;
    this.controls = loadControls(storage);
    this.challenge = null;          // { def } while a challenge is being flown
    this.lastChallengeId = null;    // for retry (C / d-pad down)
    this.scoreCardTimeout = null;

    this.balloons = this.buildScenicBalloons();

    this.camera = {
      pos: { x: 0, y: 860, z: -2225 },
      forward: { x: 0, y: 0, z: 1 },
      up: { x: 0, y: 1, z: 0 },
      smoothOrientation: Quat.identity()
    };
    this.fovDeg = 64;

    // Input state
    this.keys = new Set();
    this.mouseControlEnabled = false;
    this.mouseStick = { x: 0, y: 0 };
    this.mouseButtons = { left: false };
    this.touchBrakeHeld = false;
    this.touchVisible = defaultTouchUI(window);
    // Phones: landscape flying, compact UI, Lab as a sheet that holds the sim while open
    this.isPhone = isPhoneDevice(window);
    document.body.classList.toggle('phone', this.isPhone);
    if (this.isPhone) this.labOpen = false;
    this.simHeld = false;
    this.stallBuzzAt = -10;
    this.showTelemetry = !this.isPhone;

    this.catapultBoostTimer = 0;
    this.lastTouchdownTime = -10;
    this.accumulator = 0;
    this.lastFrameTime = performance.now();
    this.elapsedTime = 0;
    this.bannerTimeout = null;

    this.bindUI();
    this.bindInputs();
    this.bindChallengesAndControls();
    this.updateTouchVisibility();
    if (this.isPhone) {
      this.renderer.maxDpr = 1.75;
      document.getElementById('btn-lab').textContent = 'LAB';
      document.getElementById('btn-menu').textContent = 'MENU';
      document.getElementById('drawer-close-btn').textContent = 'CLOSE ✕';
    }

    requestAnimationFrame((now) => this.frame(now));
  }

  createActor(spec, pos, headingDeg, initialSpeed = null, gearDown = true) {
    const headingRad = headingDeg * (Math.PI / 180);
    const q = Quat.fromAxisAngle({ x: 0, y: 1, z: 0 }, -headingRad);
    const fwd = Quat.transformVec3({ x: 0, y: 0, z: 1 }, q);
    const spd = initialSpeed !== null ? initialSpeed : spec.cruiseSpeed;
    const body = new FlightPhysicsBody(spec, pos, Vec3.scale(fwd, spd), q);
    body.gearDown = gearDown;
    body.onGround = spd < 1;

    return {
      body,
      throttle: spd < 1 ? 0.0 : 0.72,
      propAngle: 0,
      smokeAcc: 0,
      vortexAcc: 0,
      gunCooldown: 0
    };
  }

  buildAerobaticRingsCourse() {
    // 14 scenic sky gates sweeping from north of Emerald Bay Runway -> Carrier Flyby -> Mountain Valley -> North Peak Strip
    const rawWaypoints = [
      { x: 0, y: 120, z: 420 },
      { x: 320, y: 185, z: 1150 },
      { x: 1150, y: 160, z: 1620 },
      { x: 2450, y: 95, z: 1900 },    // Low pass right over CVN-78 Aircraft Carrier!
      { x: 3550, y: 260, z: 2680 },
      { x: 4300, y: 540, z: 3650 },    // Climbing past East Volcano slope
      { x: 3400, y: 740, z: 4850 },
      { x: 1850, y: 860, z: 5800 },
      { x: 450, y: 980, z: 6850 },
      { x: 0, y: 995, z: 7950 },       // Lined up over North Peak Bush Strip!
      { x: -1250, y: 920, z: 7200 },
      { x: -2500, y: 680, z: 4800 },
      { x: -1650, y: 390, z: 1900 },
      { x: -450, y: 180, z: -200 }
    ];

    return rawWaypoints.map((pt, idx) => {
      const next = rawWaypoints[(idx + 1) % rawWaypoints.length];
      const dir = Vec3.normalizeSafe({ x: next.x - pt.x, y: (next.y - pt.y) * 0.3, z: next.z - pt.z });
      const ground = Math.max(0, sampleTerrainHeight(pt.x, pt.z));
      return {
        index: idx,
        position: { x: pt.x, y: Math.max(pt.y, ground + 68), z: pt.z },
        orientation: Quat.lookRotation(dir, { x: 0, y: 1, z: 0 }),
        passed: false
      };
    });
  }

  buildScenicBalloons() {
    const spots = [
      { x: -780, z: 620, agl: 240 },
      { x: 920, z: -480, agl: 310 },
      { x: 2100, z: 2450, agl: 220 },
      { x: 4200, z: 3100, agl: 380 },
      { x: -4500, z: 3800, agl: 420 },
      { x: 520, z: 8300, agl: 240 },
      { x: -680, z: 8750, agl: 290 },
      { x: -3900, z: -4600, agl: 360 }
    ];
    return spots.map((s) => ({
      position: {
        x: s.x,
        y: Math.max(40, sampleTerrainHeight(s.x, s.z)) + s.agl,
        z: s.z
      }
    }));
  }

  bindUI() {
    // 1. Populate 5 Sandbox Aircraft Cards in Hangar
    const grid = document.getElementById('aircraft-grid');
    const orderedSpecs = [
      AircraftPresets.BushProp,
      AircraftPresets.VintageProp,
      AircraftPresets.ModernJet,
      AircraftPresets.DeltaInterceptor,
      AircraftPresets.Sailplane
    ];
    grid.innerHTML = '';

    for (const spec of orderedSpecs) {
      const speedBar = Math.min(100, Math.round((spec.cruiseSpeed / 240) * 100));
      const liftBar = Math.min(100, Math.round(((spec.liftSlope / Math.max(25, spec.massKg / spec.wingAreaM2)) * 2900)));
      const glideRatio = Math.round(1.0 / (2.0 * Math.sqrt(spec.baseDragCoeff * spec.inducedDragFactor)));
      const glideBar = Math.min(100, Math.round((glideRatio / 26) * 100));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `aircraft-card ${spec.id === this.selectedSpecId ? 'selected' : ''}`;
      btn.dataset.spec = spec.id;
      btn.id = `select-aircraft-${spec.id}`;
      btn.innerHTML = `
        <div>
          <div class="aircraft-era">${spec.category}</div>
          <div class="aircraft-name">${spec.name}</div>
          <div class="aircraft-desc">${spec.description}</div>
        </div>
        <div class="spec-bars">
          <div class="spec-bar-row">
            <span>SPEED</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(18, speedBar)}%"></div></div>
            <span>${Math.round(spec.cruiseSpeed * 1.94)}kt</span>
          </div>
          <div class="spec-bar-row">
            <span>STOL</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(24, liftBar)}%"></div></div>
            <span>${spec.stallAngleDeg}°</span>
          </div>
          <div class="spec-bar-row">
            <span>GLIDE</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(28, glideBar)}%"></div></div>
            <span>${glideRatio}:1</span>
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.selectedSpecId = spec.id;
        document.querySelectorAll('.aircraft-card').forEach((el) => el.classList.toggle('selected', el.dataset.spec === spec.id));
        document.getElementById('live-aircraft-select').value = spec.id;
        if (!this.inFlight) {
          this.player = this.createActor(AircraftPresets[spec.id], this.player.body.position, 0);
        }
      });
      grid.appendChild(btn);
    }

    // 2. Starting Location Selection in Hangar
    document.querySelectorAll('#spawn-grid .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedSpawnId = btn.dataset.spawn;
        document.querySelectorAll('#spawn-grid .mode-btn').forEach((b) => b.classList.toggle('selected', b.dataset.spawn === this.selectedSpawnId));
      });
    });

    // 3. Hangar Launch / Resume / Respawn
    document.getElementById('launch-btn').addEventListener('click', () => {
      this.audio.init();
      this.enterPhoneFullscreen();
      if (this.inFlight && this.paused) {
        this.setPaused(false);
      } else {
        this.startSandboxFlight(this.selectedSpecId, this.selectedSpawnId);
      }
    });

    document.getElementById('restart-btn').addEventListener('click', () => {
      this.audio.init();
      this.startSandboxFlight(this.selectedSpecId, this.selectedSpawnId);
    });

    // Offline Single-File Download Handler
    document.getElementById('download-offline-btn').addEventListener('click', (e) => {
      if (window.__AERIAL_OFFLINE_BUNDLE__) {
        e.preventDefault();
        const htmlContent = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
        const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'ArchipelagoFlightSandbox-Offline.html';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    });

    // 4. Top Bar Buttons
    document.getElementById('btn-lab').addEventListener('click', () => this.toggleLabDrawer());
    document.getElementById('drawer-close-btn').addEventListener('click', () => this.toggleLabDrawer(false));
    document.getElementById('btn-camera').addEventListener('click', () => this.cycleCamera());
    document.getElementById('btn-telemetry').addEventListener('click', () => {
      this.showTelemetry = !this.showTelemetry;
      document.getElementById('telemetry-card').classList.toggle('hidden', !this.showTelemetry);
      document.getElementById('btn-telemetry').classList.toggle('active', this.showTelemetry);
    });
    document.getElementById('btn-touch-toggle').addEventListener('click', () => {
      this.touchVisible = !this.touchVisible;
      this.updateTouchVisibility();
    });
    document.getElementById('btn-audio').addEventListener('click', () => {
      this.audio.init();
      const muted = this.audio.toggleMute();
      document.getElementById('btn-audio').textContent = muted ? 'SFX: OFF' : 'SFX: ON';
    });
    document.getElementById('btn-menu').addEventListener('click', () => {
      if (this.inFlight) this.setPaused(!this.paused);
    });

    // 5. Live Sandbox Lab Drawer Controls
    const liveSelect = document.getElementById('live-aircraft-select');
    liveSelect.value = this.selectedSpecId;
    liveSelect.addEventListener('change', (e) => {
      this.swapAircraftMidFlight(e.target.value);
      liveSelect.blur();
    });

    document.querySelectorAll('[data-teleport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.teleportToLocation(btn.dataset.teleport);
        if (this.isPhone) this.toggleLabDrawer(false);
        btn.blur();
      });
    });

    document.getElementById('btn-boost-alt').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.boostAltitude(600);
    });

    document.querySelectorAll('#time-of-day-row [data-time]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.timeOfDay = btn.dataset.time;
        document.querySelectorAll('#time-of-day-row [data-time]').forEach((b) => b.classList.toggle('active', b.dataset.time === this.timeOfDay));
        this.showBanner(`TIME OF DAY: ${this.timeOfDay.toUpperCase()}`, 1400);
        btn.blur();
      });
    });

    document.querySelectorAll('#smoke-color-row [data-smoke]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setSmokeColor(btn.dataset.smoke);
        btn.blur();
      });
    });

    const gravSlider = document.getElementById('slider-gravity');
    gravSlider.addEventListener('input', () => {
      this.env.gravityScale = parseFloat(gravSlider.value);
      if (this.ringRun.running) this.ringRun.tainted = true;
      if (this.challenge) this.challenge.labChanged = true;
      this.physicsChangedAt = this.elapsedTime;
      document.getElementById('val-gravity').textContent = `${this.env.gravityScale.toFixed(2)}x`;
    });

    const thrustSlider = document.getElementById('slider-thrust');
    thrustSlider.addEventListener('input', () => {
      this.env.thrustScale = parseFloat(thrustSlider.value);
      if (this.ringRun.running) this.ringRun.tainted = true;
      if (this.challenge) this.challenge.labChanged = true;
      this.physicsChangedAt = this.elapsedTime;
      document.getElementById('val-thrust').textContent = `${this.env.thrustScale.toFixed(2)}x`;
    });

    const windSlider = document.getElementById('slider-wind');
    windSlider.addEventListener('input', () => {
      this.env.windSpeed = parseFloat(windSlider.value);
      this.env.turbulence = Math.min(0.45, 0.05 + (this.env.windSpeed / 28) * 0.35);
      if (this.challenge) this.challenge.labChanged = true;
      this.syncWindReadout();
    });

    document.getElementById('toggle-rings').addEventListener('click', (e) => {
      this.ringsEnabled = !this.ringsEnabled;
      e.currentTarget.classList.toggle('active', this.ringsEnabled);
      e.currentTarget.textContent = `Sky Rings: ${this.ringsEnabled ? 'ON' : 'OFF'}`;
      this.resetRingRun();
      this.updateTopChips();
      e.currentTarget.blur();
    });

    document.getElementById('toggle-thermals').addEventListener('click', (e) => {
      this.env.thermalsEnabled = !this.env.thermalsEnabled;
      e.currentTarget.classList.toggle('active', this.env.thermalsEnabled);
      e.currentTarget.textContent = `Thermals: ${this.env.thermalsEnabled ? 'ON' : 'OFF'}`;
      e.currentTarget.blur();
    });

    document.getElementById('toggle-crashes').addEventListener('click', (e) => {
      this.env.crashBounce = !this.env.crashBounce;
      this.syncCrashToggle();
      e.currentTarget.blur();
    });

    document.getElementById('toggle-wingmen').addEventListener('click', (e) => {
      const counts = [0, 2, 4];
      this.wingmenTargetCount = counts[(counts.indexOf(this.wingmenTargetCount) + 1) % counts.length];
      e.currentTarget.classList.toggle('active', this.wingmenTargetCount > 0);
      e.currentTarget.textContent = `Wingmen: ${this.wingmenTargetCount}`;
      this.syncWingmen();
      e.currentTarget.blur();
    });

    document.getElementById('toggle-waypoints').addEventListener('click', (e) => {
      this.waypointsVisible = !this.waypointsVisible;
      e.currentTarget.classList.toggle('active', this.waypointsVisible);
      e.currentTarget.textContent = `Markers: ${this.waypointsVisible ? 'ON' : 'OFF'}`;
      e.currentTarget.blur();
    });

    document.getElementById('btn-level-plane').addEventListener('click', (e) => {
      this.recoverAttitude();
      e.currentTarget.blur();
    });

    document.getElementById('btn-reset-physics').addEventListener('click', (e) => {
      this.env = createDefaultSandboxEnv();
      gravSlider.value = '1.0';
      thrustSlider.value = '1.0';
      windSlider.value = '4';
      if (this.challenge) this.challenge.labChanged = true;
      this.physicsChangedAt = this.elapsedTime;
      this.savedWeather = null;
      document.getElementById('val-gravity').textContent = '1.00x';
      document.getElementById('val-thrust').textContent = '1.00x';
      this.syncWindReadout();
      this.syncCrashToggle();
      document.getElementById('toggle-thermals').classList.add('active');
      document.getElementById('toggle-thermals').textContent = 'Thermals: ON';
      this.showBanner('PHYSICS & WEATHER RESET TO EARTH STANDARD', 1700);
      e.currentTarget.blur();
    });
  }

  /**
   * Phones hold the simulation while the Lab sheet covers the screen or the phone is upright
   * (the rotate overlay shows); the world keeps rendering behind.
   */
  updateSimHold() {
    const portrait = this.isPhone && window.innerHeight > window.innerWidth;
    document.body.classList.toggle('portrait-hold', portrait && this.inFlight && !this.paused);
    const held = this.inFlight && !this.paused && this.isPhone && (portrait || this.labOpen);
    if (held && !this.simHeld && this.touchUI) this.touchUI.releaseStick();
    this.simHeld = held;
  }

  syncCrashToggle() {
    const on = !this.env.crashBounce;
    const btn = document.getElementById('toggle-crashes');
    btn.classList.toggle('active', on);
    btn.textContent = `Crashes: ${on ? 'ON' : 'OFF'}`;
  }

  toggleLabDrawer(forceState = null) {
    this.labOpen = forceState !== null ? forceState : !this.labOpen;
    document.getElementById('sandbox-drawer').classList.toggle('hidden', !this.labOpen || !this.inFlight || this.paused);
    document.getElementById('btn-lab').classList.toggle('active', this.labOpen);
  }

  setSmokeColor(color) {
    this.smokeColor = color;
    document.querySelectorAll('#smoke-color-row [data-smoke]').forEach((b) => b.classList.toggle('active', b.dataset.smoke === color));
    document.getElementById('touch-smoke-btn').classList.toggle('active', color !== 'off');
    this.showBanner(color === 'off' ? 'AIRSHOW SMOKE OFF' : `AIRSHOW SMOKE: ${color.toUpperCase()}`, 1200);
  }

  cycleSmokeColor() {
    const order = ['off', 'white', 'gold', 'emerald', 'sky'];
    const next = order[(order.indexOf(this.smokeColor) + 1) % order.length];
    this.setSmokeColor(next);
  }

  toggleLandingGear() {
    const body = this.player.body;
    if (body.onGround && body.gearDown) {
      this.showBanner('CANNOT RETRACT GEAR WHILE ON GROUND', 1500);
      return;
    }
    body.gearDown = !body.gearDown;
    this.audio.playServoClick(body.gearDown);
    document.getElementById('touch-gear-btn').classList.toggle('active', body.gearDown);
    this.showBanner(body.gearDown ? 'LANDING GEAR EXTENDED' : 'LANDING GEAR RETRACTED', 1400);
  }

  cycleFlaps() {
    const body = this.player.body;
    const steps = [0.0, 0.5, 1.0];
    const curIdx = steps.findIndex((s) => Math.abs(s - body.flaps01) < 0.15);
    body.flaps01 = steps[(curIdx + 1) % steps.length];
    this.audio.playServoClick(body.flaps01 > 0);
    document.getElementById('touch-flaps-btn').classList.toggle('active', body.flaps01 > 0);
    this.showBanner(`FLAPS ${Math.round(body.flaps01 * 100)}%`, 1200);
  }

  swapAircraftMidFlight(specId) {
    const newSpec = AircraftPresets[specId];
    if (!newSpec) return;
    if (this.ringRun.running) this.resetRingRun('RING RUN CANCELLED — AIRCRAFT CHANGED');
    this.cancelChallenge('CHALLENGE CANCELLED — AIRCRAFT CHANGED');
    this.selectSpec(specId);

    const oldBody = this.player.body;
    const wasOnGround = oldBody.onGround;
    const pos = Vec3.clone(oldBody.position);
    if (wasOnGround) {
      pos.y += (newSpec.gearHeight - oldBody.spec.gearHeight) + 0.1;
    }

    const fwd = oldBody.getForward();
    const curSpeed = oldBody.telemetry.speed;
    const newSpeed = wasOnGround ? curSpeed : Math.max(newSpec.referenceSpeed * 1.15, Math.min(curSpeed || newSpec.cruiseSpeed, newSpec.cruiseSpeed * 1.35));

    const nextBody = new FlightPhysicsBody(newSpec, pos, Vec3.scale(fwd, newSpeed), oldBody.orientation);
    nextBody.gearDown = oldBody.gearDown;
    nextBody.flaps01 = oldBody.flaps01;
    nextBody.onGround = wasOnGround;
    this.player.body = nextBody;
    // A new aircraft in the wreck's place would sit in the water or the hillside: put it back in the air.
    if (this.wrecked) this.recoverAttitude();

    // Update formation wingmen to match new airframe!
    this.syncWingmen(true);
    this.updateTopChips();
    this.showBanner(`SWAPPED TO ${newSpec.name.toUpperCase()}`, 1800);
  }

  boostAltitude(meters = 600) {
    this.clearWreck();
    const body = this.player.body;
    body.position.y += meters;
    body.onGround = false;
    if (Vec3.length(body.velocity) < body.spec.cruiseSpeed * 0.8) {
      body.velocity = Vec3.scale(body.getForward(), body.spec.cruiseSpeed);
      this.player.throttle = Math.max(0.7, this.player.throttle);
      this.syncThrottleUI();
    }
    this.showBanner(`ALTITUDE BOOST +${meters}M`, 1400);
  }

  recoverAttitude() {
    this.clearWreck();
    const body = this.player.body;
    const fwd = body.getForward();
    const horizFwd = Vec3.normalizeSafe({ x: fwd.x, y: 0.06, z: fwd.z }, { x: 0, y: 0.06, z: 1 });
    body.orientation = Quat.lookRotation(horizFwd, { x: 0, y: 1, z: 0 });
    body.angularRates = { pitch: 0, roll: 0, yaw: 0 };

    const minSafe = Math.max(0, sampleTerrainHeight(body.position.x, body.position.z)) + 140;
    if (body.position.y < minSafe) {
      body.position.y = minSafe;
      body.onGround = false;
    }
    const minSpeed = body.spec.cruiseSpeed * 0.85;
    if (Vec3.length(body.velocity) < minSpeed) {
      body.velocity = Vec3.scale(horizFwd, minSpeed);
      this.player.throttle = Math.max(0.68, this.player.throttle);
      this.syncThrottleUI();
    }
    this.showBanner('WINGS LEVELED & AIRSPEED RESTORED', 1600);
  }

  startSandboxFlight(specId, spawnId) {
    this.selectedSpecId = specId;
    this.selectedSpawnId = spawnId;
    document.getElementById('live-aircraft-select').value = specId;

    this.inFlight = true;
    this.paused = false;
    this.particles = [];
    this.bullets = [];

    document.getElementById('hangar-overlay').classList.add('hidden');
    document.getElementById('restart-btn').style.display = 'none';
    document.getElementById('hangar-title').textContent = 'Archipelago Flight Sandbox';

    this.teleportToLocation(spawnId, true);
    this.toggleLabDrawer(this.labOpen);
    this.updateTouchVisibility();
  }

  selectSpec(specId) {
    this.selectedSpecId = specId;
    document.querySelectorAll('.aircraft-card').forEach((el) => el.classList.toggle('selected', el.dataset.spec === specId));
    document.getElementById('live-aircraft-select').value = specId;
  }

  /**
   * Airborne on a final approach: `opts` = { approachId, distance, heightAboveField?, engineOut? }.
   * Speed is 1.3x stall; attitude and throttle are trimmed so the aircraft starts close to holding the path.
   */
  placeOnFinal(spec, opts) {
    const a = APPROACHES.find((ap) => ap.id === opts.approachId) || APPROACHES[0];
    const dir = { x: a.heading.x, y: 0, z: a.heading.z };
    const h = opts.heightAboveField ?? opts.distance * Math.tan(a.glideDeg * Math.PI / 180);
    const pos = { x: a.aim.x - dir.x * opts.distance, y: a.elevation + h, z: a.aim.z - dir.z * opts.distance };
    const flaps = opts.engineOut ? 0 : 0.5;
    const rho = 1.225 * Math.exp(-pos.y / 8500);
    const speed = approachSpeed(stallSpeed(spec, flaps, rho));
    // Flight-path angle: the glidepath, but never steeper than 4 deg at the start (the dead-stick start is high).
    const gamma = Math.min(Math.atan2(h, opts.distance), 4 * Math.PI / 180);
    const q = 0.5 * rho * speed * speed;
    const weight = spec.massKg * 9.81;
    const cl = weight * Math.cos(gamma) / (q * spec.wingAreaM2 * (1 + flaps * 0.24));
    const rawAoa = cl / spec.liftSlope - flaps * 4.2 * Math.PI / 180;
    const pitch = rawAoa - gamma;
    const drag = q * spec.wingAreaM2 * (spec.baseDragCoeff + 0.012 + flaps * 0.026 + spec.inducedDragFactor * cl * cl);
    const throttle = opts.engineOut ? 0 : Math.max(0.05, Math.min(1, (drag - weight * Math.sin(gamma)) / spec.maxThrustNewtons));

    this.player = this.createActor(spec, pos, 0, speed, true);
    const body = this.player.body;
    body.onGround = false;
    body.flaps01 = flaps;
    body.trimAoaRad = rawAoa;
    // `speed` is airspeed. Fly a ground track straight down the approach: crab into the steady
    // wind so the crosswind doesn't drift the aircraft off the centreline.
    const wind = sampleAtmosphereWind(pos, this.env, this.elapsedTime);
    const perp = { x: -dir.z, z: dir.x };
    const wAlong = wind.x * dir.x + wind.z * dir.z;
    const wAcross = wind.x * perp.x + wind.z * perp.z;
    const vh = speed * Math.cos(gamma);
    const ground = wAlong + Math.sqrt(Math.max(0, vh * vh - wAcross * wAcross));
    body.velocity = { x: dir.x * ground, y: -speed * Math.sin(gamma), z: dir.z * ground };
    const air = Vec3.normalizeSafe({ x: dir.x * ground - wind.x, y: 0, z: dir.z * ground - wind.z }, { x: dir.x, y: 0, z: dir.z });
    body.orientation = Quat.lookRotation({ x: air.x * Math.cos(pitch), y: Math.sin(pitch), z: air.z * Math.cos(pitch) }, { x: 0, y: 1, z: 0 });
    this.player.throttle = throttle;
    return a;
  }

  teleportToLocation(locId, initialLaunch = false, opts = {}) {
    this.clearWreck();
    const spec = AircraftPresets[this.selectedSpecId] || AircraftPresets.BushProp;
    this.resetRingRun();
    this.hideScoreCard();
    this.cancelChallenge(initialLaunch || opts.forChallenge ? null : 'CHALLENGE CANCELLED');

    if (locId === 'ringStart') {
      // Airborne, 900 m short of gate 1 and pointed through it toward gate 2.
      if (!this.ringsEnabled) {
        this.ringsEnabled = true;
        const btn = document.getElementById('toggle-rings');
        btn.classList.add('active');
        btn.textContent = 'Sky Rings: ON';
      }
      const g0 = this.rings[0].position;
      const g1 = this.rings[1].position;
      const dir = Vec3.normalizeSafe({ x: g1.x - g0.x, y: 0, z: g1.z - g0.z });
      const start = { x: g0.x - dir.x * 900, y: g0.y, z: g0.z - dir.z * 900 };
      const speed = Math.max(spec.cruiseSpeed, spec.referenceSpeed * 1.3);
      this.player = this.createActor(spec, start, 0, speed, false);
      this.player.body.orientation = Quat.lookRotation(dir, { x: 0, y: 1, z: 0 });
      this.player.body.velocity = Vec3.scale(dir, speed);
      this.player.throttle = spec.id === 'Sailplane' ? 0.0 : 0.8;
      const best = this.records.bestRun(spec.id);
      this.showBanner(`RING RUN — CLOCK STARTS AT GATE 1${best ? ` · BEST ${formatRunTime(best.total)}` : ''}`, 3600);
    } else if (locId === 'finalApproach') {
      const a = this.placeOnFinal(spec, opts);
      this.showBanner(`${a.label} FINAL — ${(opts.distance / 1000).toFixed(0)} KM OUT`, 2600);
    } else if (locId === 'carrierApproach') {
      // Lined up 1,550m South (-Z) of CVN-78 on a 3.5-degree glideslope with Gear & Half-Flaps
      const c = SANDBOX_LOCATIONS.carrier;
      const appSpeed = Math.max(46, spec.referenceSpeed * 1.12);
      this.player = this.createActor(spec, { x: c.x, y: 122, z: c.z - 1550 }, 0, appSpeed, true);
      this.player.body.flaps01 = 0.5;
      this.player.throttle = 0.54;
      this.showBanner('CARRIER FINAL APPROACH — AIM FOR FLIGHT DECK WIRES', 3200);
    } else if (locId === 'highCruise') {
      const loc = SANDBOX_LOCATIONS.highCruise;
      this.player = this.createActor(spec, { x: loc.x, y: loc.y, z: loc.z }, loc.headingDeg, spec.cruiseSpeed, false);
      this.player.throttle = spec.id === 'Sailplane' ? 0.0 : 0.75;
      this.showBanner(
        spec.id === 'Sailplane'
          ? 'SOARING OVERFLIGHT — GLIDE OVER MOUNTAIN RIDGES FOR THERMAL LIFT'
          : 'ARCHIPELAGO OVERFLIGHT — PRESS [K] FOR AIRSHOW SMOKE',
        3400
      );
    } else {
      const loc = SANDBOX_LOCATIONS[locId] || SANDBOX_LOCATIONS.mainRunway;
      const startZ = locId === 'carrier' ? (loc.z - 110) : (locId === 'mountainStrip' ? (loc.z - 340) : loc.z);
      const startPos = { x: loc.x, y: loc.elevation + spec.gearHeight, z: startZ };
      this.player = this.createActor(spec, startPos, loc.headingDeg, 0, true);
      this.player.body.flaps01 = 0.5; // Takeoff flaps set
      this.player.throttle = 0.0;
      this.catapultBoostTimer = 0;

      if (locId === 'carrier') {
        this.showBanner('CVN-78 CATAPULT READY — HOLD [SHIFT] FULL THROTTLE TO LAUNCH!', 3600);
      } else {
        this.showBanner(`${loc.name.toUpperCase()} — HOLD [SHIFT] TO THROTTLE UP & ROTATE [S]`, 3600);
      }
    }

    this.camera.smoothOrientation = Quat.clone(this.player.body.orientation);
    document.getElementById('touch-gear-btn').classList.toggle('active', this.player.body.gearDown);
    document.getElementById('touch-flaps-btn').classList.toggle('active', this.player.body.flaps01 > 0);
    this.syncThrottleUI();
    this.syncWingmen(true);
    this.updateTopChips();
  }

  syncWingmen(forceRebuild = false) {
    if (forceRebuild) {
      this.wingmen = [];
    }
    while (this.wingmen.length > this.wingmenTargetCount) {
      this.wingmen.pop();
    }
    const spec = this.player.body.spec;
    while (this.wingmen.length < this.wingmenTargetCount) {
      const idx = this.wingmen.length;
      const side = idx % 2 === 0 ? 1 : -1;
      const tier = Math.floor(idx / 2) + 1;
      const right = this.player.body.getRight();
      const fwd = this.player.body.getForward();
      const pos = Vec3.add(
        this.player.body.position,
        Vec3.add(Vec3.scale(right, side * 28 * tier), Vec3.scale(fwd, -24 * tier))
      );
      pos.y = Math.max(pos.y, sampleTerrainHeight(pos.x, pos.z) + 55);
      const wm = {
        body: new FlightPhysicsBody(spec, pos, Vec3.clone(this.player.body.velocity), Quat.clone(this.player.body.orientation)),
        throttle: Math.max(0.5, this.player.throttle),
        propAngle: idx * 1.7,
        smokeAcc: 0,
        vortexAcc: 0
      };
      wm.body.gearDown = this.player.body.gearDown;
      this.wingmen.push(wm);
    }
  }

  /** How far the thumb buttons reach in from their screen edge (phones only), for the HUD to clear. */
  get thumbEdge() {
    if (!this.isPhone) return undefined;
    const rect = document.querySelector('#touch-controls .tc-panel')?.getBoundingClientRect();
    if (!rect || !rect.width) return undefined;
    return this.controls.stickSide === 'left' ? window.innerWidth - rect.left : rect.right;
  }

  updateTouchVisibility() {
    document.body.classList.toggle('touch', this.touchVisible);
    const tc = document.getElementById('touch-controls');
    tc.classList.toggle('hidden', !this.touchVisible || !this.inFlight || this.paused);
    document.getElementById('btn-touch-toggle').classList.toggle('active', this.touchVisible);
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
        if (this.inFlight && !this.paused) e.preventDefault();
      }
      this.keys.add(e.code);

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.inFlight) this.setPaused(!this.paused);
      } else if (this.inFlight && !this.paused) {
        if (e.code === 'Tab') this.toggleLabDrawer();
        if (e.code === 'KeyV') this.cycleCamera();
        if (e.code === 'KeyG') this.toggleLandingGear();
        if (e.code === 'KeyF') this.cycleFlaps();
        if (e.code === 'KeyK') this.cycleSmokeColor();
        if (e.code === 'KeyR') this.recoverAttitude();
        if (e.code === 'KeyT') this.teleportToLocation('ringStart');
        if (e.code === 'KeyC') this.retryChallenge();
        if (e.code === 'KeyH') this.toggleHud();
        if (e.code === 'KeyM') {
          this.mouseControlEnabled = !this.mouseControlEnabled;
          this.mouseStick.x = 0;
          this.mouseStick.y = 0;
          this.showBanner(this.mouseControlEnabled ? 'MOUSE YOKE ENABLED' : 'KEYBOARD FLIGHT CONTROLS', 1500);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('gamepadconnected', (e) => {
      if (this.gamepadIndex === null) this.gamepadIndex = e.gamepad.index;
      this.showBanner('GAMEPAD CONNECTED — LEFT STICK FLY · RT/LT THROTTLE · A BRAKE', 2600);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.gamepadIndex === e.gamepad.index) {
        this.gamepadIndex = null;
        this.padInput = null;
        this.gamepadPressed = new Set();
        this.showBanner('GAMEPAD DISCONNECTED', 1600);
      }
    });

    this.glCanvas.addEventListener('mousemove', (e) => {
      if (!this.mouseControlEnabled || !this.inFlight || this.paused) return;
      const rect = this.glCanvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      const dz = 0.06;
      this.mouseStick.x = Math.abs(nx) < dz ? 0 : Math.max(-1, Math.min(1, (nx - Math.sign(nx) * dz) * 1.35));
      this.mouseStick.y = Math.abs(ny) < dz ? 0 : Math.max(-1, Math.min(1, (ny - Math.sign(ny) * dz) * 1.35));
    });

    this.glCanvas.addEventListener('wheel', (e) => {
      if (!this.inFlight || this.paused) return;
      this.player.throttle = Math.max(0.0, Math.min(1.0, this.player.throttle - Math.sign(e.deltaY) * 0.06));
      this.syncThrottleUI();
    }, { passive: true });

    // Phone & tablet controls (docs/js/touch.js)
    this.touchUI = new TouchFlightControls(document.getElementById('touch-controls'), {
      getThrottle: () => this.player.throttle,
      setThrottle: (v) => {
        this.audio.init();
        this.player.throttle = v;
        this.syncThrottleUI();
      },
      expo: () => STICK_RESPONSES[this.controls.stickResponse],
      hapticsOn: () => this.controls.haptics,
      onAction: (action, down) => {
        this.audio.init();
        if (action === 'brake') {
          this.touchBrakeHeld = down;
          return;
        }
        if (action === 'gear') this.toggleLandingGear();
        else if (action === 'flaps') this.cycleFlaps();
        else if (action === 'smoke') this.cycleSmokeColor();
        else if (action === 'camera') this.cycleCamera();
        else if (action === 'retry') this.retryChallenge();
      }
    });
  }

  syncThrottleUI() {
    if (this.touchUI) this.touchUI.syncThrottle();
  }

  /** Phones: go fullscreen and lock to landscape when a flight starts (needs the tap's user gesture). */
  enterPhoneFullscreen() {
    if (!this.isPhone) return;
    const standalone = window.matchMedia && window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
    const lock = () => {
      try {
        const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape');
        if (p && p.catch) p.catch(() => {});
      } catch (_) { /* not supported */ }
    };
    if (standalone || document.fullscreenElement) { lock(); return; }
    try {
      const el = document.documentElement;
      const p = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.then) p.then(lock).catch(() => {});
    } catch (_) { /* not supported */ }
  }

  /** Vibrate if haptics are on. */
  buzz(pattern) {
    if (this.touchVisible) haptic(pattern, this.controls.haptics);
  }

  showBanner(text, durationMs = 2600) {
    const el = document.getElementById('center-banner');
    el.textContent = this.touchVisible ? touchText(text) : text;
    el.classList.add('visible');
    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => el.classList.remove('visible'), durationMs);
  }

  toggleHud() {
    this.hudVisible = !this.hudVisible;
    this.showBanner(this.hudVisible ? 'HUD ENABLED' : 'CLEAN SCREENSHOT VIEW (HUD OFF)', 1300);
  }

  /** Reads the active gamepad once per rendered frame: stick inputs for the physics step, button presses as actions. */
  pollGamepad() {
    const pads = (typeof navigator !== 'undefined' && navigator.getGamepads) ? navigator.getGamepads() : [];
    let pad = this.gamepadIndex !== null ? pads[this.gamepadIndex] : null;
    if (!pad) {
      // Some browsers only list a pad after a button press and never fire gamepadconnected.
      pad = Array.from(pads || []).find((p) => p && p.connected) || null;
      this.gamepadIndex = pad ? pad.index : null;
    }
    this.setGamepadStatus(pad);
    if (!pad) {
      this.padInput = null;
      return;
    }
    const input = readGamepad(pad, this.gamepadPressed, { expo: STICK_RESPONSES[this.controls.stickResponse] });
    this.gamepadPressed = input.pressed;
    this.padInput = input;

    for (const action of input.actions) {
      if (action === 'pause') {
        if (this.inFlight) this.setPaused(!this.paused);
        continue;
      }
      if (!this.inFlight || this.paused) continue;
      if (action === 'flaps') this.cycleFlaps();
      else if (action === 'gear') this.toggleLandingGear();
      else if (action === 'camera') this.cycleCamera();
      else if (action === 'smoke') this.cycleSmokeColor();
      else if (action === 'level') this.recoverAttitude();
      else if (action === 'lab') this.toggleLabDrawer();
      else if (action === 'hud') this.toggleHud();
      else if (action === 'ringRun') this.teleportToLocation('ringStart');
      else if (action === 'retryChallenge') this.retryChallenge();
    }
  }

  /** Approach guidance for the HUD and the colours of nearby PAPI lights, as seen from the cockpit. */
  updateLandingAids() {
    const body = this.player.body;
    if (!this.inFlight) {
      this.approachInfo = null;
      this.papiLights = [];
      return;
    }
    const info = body.onGround ? null : findApproach(body.position, body.velocity);
    if (info) {
      info.targetSpeedMs = approachSpeed(stallSpeed(body.spec, body.flaps01, body.telemetry.airDensity || 1.225));
      info.wind = windComponents(this.env, info.approach.heading);
    }
    this.approachInfo = info;

    const eye = body.position;
    const lights = [];
    for (const site of this.papiSites) {
      const a = site.approach;
      const d = Math.hypot(eye.x - a.aim.x, eye.z - a.aim.z);
      if (d > 16000) continue;
      // Roughly constant on-screen size so the boxes stay readable from a long final.
      const size = Math.max(2.4, d * 0.0042);
      const white = papiColors(a, site.units, eye);
      site.units.forEach((u, i) => {
        lights.push({ pos: { x: u.x, y: u.y, z: u.z }, col: white[i] ? [1.0, 0.98, 0.92] : [1.0, 0.13, 0.1], size });
      });
    }
    this.papiLights = lights;
  }

  cycleCamera() {
    const modes = ['chase', 'cockpit', 'tactical', 'orbit'];
    const next = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
    this.cameraMode = next;
    const labels = { chase: 'CAM: CHASE', cockpit: 'CAM: COCKPIT', tactical: 'CAM: WIDE', orbit: 'CAM: CINEMATIC' };
    document.getElementById('btn-camera').textContent = labels[next];
    this.showBanner(labels[next], 1400);
  }

  setPaused(paused) {
    this.paused = paused;
    document.getElementById('hangar-overlay').classList.toggle('hidden', !paused);
    document.getElementById('sandbox-drawer').classList.toggle('hidden', paused || !this.labOpen);

    if (paused) {
      this.audio.suspendEngine();
      document.getElementById('hangar-title').textContent = 'Hangar & Flight Configuration';
      document.getElementById('launch-btn').textContent = 'Resume Flight';
      document.getElementById('restart-btn').style.display = 'inline-flex';
    }
    this.updateTouchVisibility();
  }

  updateTopChips() {
    const shortNames = {
      BushProp: 'STOL PROP',
      VintageProp: '1944 WARBIRD',
      ModernJet: 'CARRIER JET',
      DeltaInterceptor: 'X-29 DELTA',
      Sailplane: 'SAILPLANE'
    };
    document.getElementById('chip-airframe').innerHTML = `AIRCRAFT <strong>${shortNames[this.player.body.spec.id] || 'JET'}</strong>`;

    const statusChip = document.getElementById('chip-status');
    if (this.challenge) {
      statusChip.innerHTML = `CHALLENGE <strong>${this.challenge.def.title.toUpperCase()}</strong>`;
    } else if (this.ringsEnabled) {
      statusChip.innerHTML = `SKY RINGS <strong>${this.ringsCleared}/${this.rings.length}</strong>`;
    } else {
      statusChip.innerHTML = `SANDBOX <strong>FREE FLIGHT</strong>`;
    }
  }

  frame(now) {
    const dt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    this.pollGamepad();
    this.updateSimHold();
    if (!this.paused && !this.simHeld) {
      this.elapsedTime += dt;
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.fixedStep(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
    }
    this.updateLandingAids();

    this.updateCamera(dt);
    const viewProj = this.renderer.renderScene(this, this.elapsedTime);
    this.hud.render(this, viewProj, this.elapsedTime);
    this.updateTelemetryDOM();
    this.updateRunTimer();

    requestAnimationFrame((t) => this.frame(t));
  }

  fixedStep(dt) {
    if (!this.inFlight) {
      // Scenic hangar flyby around Emerald Bay & CVN-78 Carrier
      const angle = this.elapsedTime * 0.13;
      const radius = 2400;
      this.player.body.position = {
        x: Math.cos(angle) * radius,
        y: 880 + Math.sin(this.elapsedTime * 0.35) * 90,
        z: Math.sin(angle) * radius
      };
      const tangent = { x: -Math.sin(angle), y: 0.03 * Math.cos(this.elapsedTime * 0.35), z: Math.cos(angle) };
      const bankedUp = { x: -Math.cos(angle) * 0.28, y: 0.95, z: -Math.sin(angle) * 0.28 };
      this.player.body.orientation = Quat.lookRotation(tangent, bankedUp);
      this.player.body.gearDown = false;
      this.player.propAngle += 32 * dt;
      this.player.throttle = 0.85;
      return;
    }

    this.stepPlayerControls(dt);

    // Step friendly formation wingmen
    for (let i = 0; i < this.wingmen.length; i++) {
      const wm = this.wingmen[i];
      updateFormationWingman(wm, this.player, i, dt, this.env, this.elapsedTime);
      this.emitAircraftSmokeAndVortices(wm, dt);
    }

    // Check Aerobatic Sky Rings passage
    if (this.ringsEnabled) {
      this.checkSkyRings();
    }
    this.stepGhost();

    this.stepParticles(dt);

    // Stall shaker on phones: a buzz as the wing lets go, repeated while it stays stalled.
    if (this.player.body.telemetry.isStalling && this.elapsedTime - this.stallBuzzAt > 1.2) {
      this.stallBuzzAt = this.elapsedTime;
      this.buzz([40, 30, 40, 30, 40]);
    }

    this.audio.updateFlightLoop({
      specId: this.player.body.spec.id,
      throttle: this.player.throttle,
      airspeed: this.player.body.telemetry.airspeed,
      isStalling: this.player.body.telemetry.isStalling,
      onGround: this.player.body.onGround,
      timeSec: this.elapsedTime
    });
  }

  stepPlayerControls(dt) {
    const p = this.player;
    const body = p.body;

    // A wreck stays where it stopped, engine off, until clearWreck().
    if (this.wrecked) {
      if (p.throttle > 0) {
        p.throttle = 0;
        this.syncThrottleUI();
      }
      return;
    }

    // Throttle: Shift / Up = Increase, Ctrl = Decrease
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      p.throttle = Math.min(1.0, p.throttle + 0.48 * dt);
      this.syncThrottleUI();
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) {
      p.throttle = Math.max(0.0, p.throttle - 0.52 * dt);
      this.syncThrottleUI();
    }

    const pad = this.padInput;
    if (pad && pad.throttleRate !== 0) {
      p.throttle = Math.max(0.0, Math.min(1.0, p.throttle + pad.throttleRate * 0.5 * dt));
      this.syncThrottleUI();
    }
    // Dead-stick challenge: the engine stays off.
    if (this.challenge && this.challenge.def.engineOut && p.throttle > 0) {
      p.throttle = 0;
      this.syncThrottleUI();
    }

    // Wheel Brakes / Airbrake: B or Space or Touch Brake (or gamepad A)
    const braking = this.keys.has('KeyB') || this.keys.has('Space') || this.touchBrakeHeld || (pad && pad.brake);
    body.brakes01 = braking ? 1.0 : 0.0;

    // Pitch, Roll, Yaw
    let pitchKeys = 0;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitchKeys += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitchKeys -= 1;
    // Pitch keys build up while held (tap = small nudge, hold = full rate)
    this.keyPitch = this.controls.gradualKeys ? rampKeyAxis(this.keyPitch || 0, pitchKeys, dt) : pitchKeys;
    let pitch = this.keyPitch;

    let roll = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll -= 1;

    let yaw = 0;
    if (this.keys.has('KeyE')) yaw += 1;
    if (this.keys.has('KeyQ')) yaw -= 1;

    if (pad) {
      pitch = Math.max(-1, Math.min(1, pitch + pad.pitch));
      roll = Math.max(-1, Math.min(1, roll + pad.roll));
      yaw = Math.max(-1, Math.min(1, yaw + pad.yaw));
    }

    // On ground, A/D also gently steer nosewheel so taxiing on runways is effortless!
    if (body.onGround && Math.abs(yaw) < 0.05 && Math.abs(roll) > 0.05) {
      yaw = roll * 0.65;
    }

    const touchAxes = this.touchUI ? this.touchUI.axes() : null;
    if (touchAxes && touchAxes.active) {
      roll = Math.max(-1, Math.min(1, roll + touchAxes.x));
      pitch = Math.max(-1, Math.min(1, pitch + touchAxes.y));
      if (body.onGround) yaw = touchAxes.x * 0.7;
    } else if (this.mouseControlEnabled) {
      roll = Math.max(-1, Math.min(1, roll + this.mouseStick.x));
      pitch = Math.max(-1, Math.min(1, pitch + this.mouseStick.y));
    }

    if (this.controls.invertPitch) pitch = -pitch;

    // Steam Catapult Assist when launching from CVN-78 Flight Deck at high throttle!
    if (body.onGround && body.surfaceType === 'carrier' && p.throttle > 0.78 && body.telemetry.speed < 72 && !braking) {
      const fwd = body.getForward();
      body.velocity = Vec3.addScaled(body.velocity, { x: fwd.x, y: 0, z: fwd.z }, 38.0 * dt);
    }

    body.stepSandbox(dt, p.throttle, pitch, roll, yaw, this.env, this.elapsedTime, {
      onTouchdown: (info) => this.handleTouchdown(info),
      onCrash: (reason, info) => this.handleCrash(reason, info),
      onWaterBounce: () => {
        if (this.challenge && this.challenge.def.kind === 'landing') {
          this.completeChallenge({ stars: 0, value: null, reason: 'DITCHED IN THE WATER' });
        }
        if (this.elapsedTime - this.lastTouchdownTime > 1.5) {
          this.lastTouchdownTime = this.elapsedTime;
          this.showBanner('WATER SKIM — PULL UP!', 1400);
        }
      }
    });

    const spinRate = body.spec.id === 'Sailplane' ? (p.throttle > 0.03 ? 25 * p.throttle : 0) : (10 + p.throttle * 34);
    p.propAngle += spinRate * dt;

    // Gentle airspace wrap/turnback at 21km radius
    if (Math.hypot(body.position.x, body.position.z) > 20500) {
      const toCenter = Vec3.normalizeSafe({ x: -body.position.x, y: 0, z: -body.position.z });
      body.orientation = Quat.slerp(body.orientation, Quat.lookRotation(toCenter), dt * 1.4);
      this.showBanner('TURNING BACK TOWARD ARCHIPELAGO', 1200);
    }

    this.emitAircraftSmokeAndVortices(p, dt);
  }

  handleCrash(reason, info) {
    if (this.wrecked) return;
    this.wrecked = true;
    this.wreckInfo = info || { reason, severity: 'MAJOR' };
    this.player.throttle = 0;
    this.syncThrottleUI();
    // The physics no longer steps, so clear the readings it left from the moment of impact.
    Object.assign(this.player.body.telemetry, {
      speed: 0, airspeed: 0, mach: 0, agl: 0, gLoad: 1, aoaRad: 0, aoaDeg: 0,
      isStalling: false, liftNewtons: 0, dragNewtons: 0, thrustNewtons: 0
    });
    this.lastTouchdownTime = this.elapsedTime;

    if (this.challenge && this.challenge.def.kind === 'landing') {
      this.completeChallenge({ stars: 0, value: null, reason: `${reason} (${this.wreckInfo.severity})` });
    }

    if (this.audio && typeof this.audio.playTouchdown === 'function') {
      this.audio.playTouchdown(24);
    }
    this.showBanner(`${reason} — ${this.wreckInfo.severity} WRECK — PRESS [R] TO RECOVER`, 3200);
  }

  clearWreck() {
    this.wrecked = false;
    this.wreckInfo = null;
  }

  handleTouchdown(info) {
    if (this.elapsedTime - this.lastTouchdownTime < 1.4) return;
    this.lastTouchdownTime = this.elapsedTime;

    this.audio.playTouchdown(info.arrested);
    const vs = Math.abs(info.verticalSpeed);
    this.buzz(info.arrested ? [60, 40, 120] : (vs < 1.5 ? 20 : (vs < 3.8 ? 45 : [80, 40, 80])));

    const body = this.player.body;
    const score = scoreLanding({
      surfaceType: info.surfaceType,
      gearDown: info.gearDown,
      arrested: info.arrested,
      verticalSpeed: info.verticalSpeed,
      x: body.position.x,
      z: body.position.z,
      velocityZ: body.velocity.z,
      groundSpeed: info.speedKnots / 1.94384,
      stallSpeed: stallSpeed(body.spec, body.flaps01, body.telemetry.airDensity || 1.225)
    });
    // Only score an arrival from real flight: a bounce or a hop off a bump is not a new landing.
    if (info.airTime >= 4 && this.challenge && this.challenge.def.kind === 'landing') {
      if (score.scored && !this.labPhysicsChanged(info.airTime)) this.records.submitLanding(score.stripId, score.total);
      this.completeChallenge(evaluateLanding(this.challenge.def, score));
    } else if (score.scored && info.airTime >= 4) {
      this.showLandingScore(score, info.airTime);
    }

    if (info.arrested) {
      this.showBanner(`CARRIER WIRE TRAP! (-${vs.toFixed(1)} m/s · ${Math.round(info.speedKnots)} KT)`, 3400);
    } else if (!info.gearDown) {
      this.showBanner(`BELLY LANDING! (-${vs.toFixed(1)} m/s) — PRESS [G] FOR GEAR`, 2800);
    } else if (vs < 1.5) {
      this.showBanner(`BUTTER LANDING! (-${vs.toFixed(1)} m/s · ${Math.round(info.speedKnots)} KT) — HOLD [B] TO BRAKE`, 3200);
    } else if (vs < 3.8) {
      this.showBanner(`SMOOTH TOUCHDOWN (-${vs.toFixed(1)} m/s · ${Math.round(info.speedKnots)} KT) — HOLD [B] TO BRAKE`, 2800);
    } else {
      this.showBanner(`FIRM LANDING (-${vs.toFixed(1)} m/s)`, 2200);
    }
  }

  /**
   * Gravity or thrust is off 1.00x in the Lab, or was moved in the last `withinSec` seconds:
   * results are shown but not recorded.
   */
  labPhysicsChanged(withinSec = 0) {
    return this.env.gravityScale !== 1 || this.env.thrustScale !== 1 ||
      this.elapsedTime - this.physicsChangedAt < withinSec;
  }

  showLandingScore(score, airTime) {
    const tainted = this.labPhysicsChanged(airTime);
    const prevBest = tainted ? this.records.bestLanding(score.stripId) : this.records.submitLanding(score.stripId, score.total);
    const isBest = prevBest === null || score.total > prevBest;
    const tagClass = score.total >= 55 ? '' : (score.total >= 30 ? 'warn' : 'bad');
    const rows = score.parts.map((p) => [p.label, p.detail, `${p.points}/${p.max}`]);
    let footer;
    if (tainted) footer = 'LAB PHYSICS CHANGED — NOT RECORDED';
    else if (prevBest === null) footer = 'FIRST SCORED LANDING HERE';
    else if (isBest) footer = `NEW BEST · PREVIOUS ${prevBest}`;
    else footer = `BEST ${prevBest}`;
    this.showScoreCard(`LANDING · ${score.stripName}`, `${score.total}`, score.grade, tagClass, rows, footer, 7000);
  }

  /** `action` {label, run} adds a tappable button (Retry, Go again). */
  showScoreCard(title, value, tag, tagClass, rows, footer, durationMs, action = null) {
    if (footer && this.touchVisible) footer = touchText(footer);
    const el = document.getElementById('score-card');
    const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const table = rows.length
      ? `<table>${rows.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td class="sc-detail">${esc(b)}</td><td class="sc-pts">${esc(c)}</td></tr>`).join('')}</table>`
      : '';
    el.innerHTML =
      `<div class="sc-title">${esc(title)}</div>` +
      `<div class="sc-headline"><span class="sc-value">${esc(value)}</span><span class="sc-tag ${tagClass}">${esc(tag)}</span></div>` +
      table +
      (footer ? `<div class="sc-footer">${esc(footer)}</div>` : '') +
      (action ? `<button type="button" class="sc-action">${esc(action.label)}</button>` : '');
    if (action) {
      el.querySelector('.sc-action').addEventListener('click', (e) => {
        e.stopPropagation();
        el.classList.add('hidden');
        action.run();
      });
    }
    // Restart the entrance animation for back-to-back cards.
    el.classList.add('hidden');
    void el.offsetWidth;
    el.classList.remove('hidden');
    if (this.scoreCardTimeout) clearTimeout(this.scoreCardTimeout);
    this.scoreCardTimeout = setTimeout(() => el.classList.add('hidden'), durationMs);
  }

  // ---- Challenges -------------------------------------------------------------------------

  startChallenge(id) {
    const def = challengeById(id);
    if (!def || !this.inFlight) return;
    this.lastChallengeId = id;
    document.getElementById('touch-retry-btn').classList.remove('hidden');
    this.cancelChallenge(null);
    this.applyChallengeWeather(def);
    this.selectSpec(def.aircraft);
    if (def.kind === 'ringRun') {
      this.teleportToLocation('ringStart', false, { forChallenge: true });
    } else {
      this.teleportToLocation('finalApproach', false, {
        forChallenge: true, approachId: def.approach, distance: def.distance,
        heightAboveField: def.heightAboveField, engineOut: def.engineOut
      });
    }
    this.challenge = { def, labChanged: false };
    // Ring runs start their ghost at gate 1 (checkSkyRings); landings from the start.
    if (def.kind === 'landing') this.beginGhost(`challenge:${def.id}`, 'landing');
    this.showBanner(`CHALLENGE · ${def.title.toUpperCase()} — ${def.brief.toUpperCase()}`, 4200);
    this.updateTopChips();
    this.renderChallengeList();
  }

  retryChallenge() {
    if (this.lastChallengeId) this.startChallenge(this.lastChallengeId);
    else this.showBanner('PICK A CHALLENGE IN THE SANDBOX LAB [TAB]', 2000);
  }

  cancelChallenge(message) {
    if (!this.challenge) return;
    this.challenge = null;
    this.endGhost(false);
    this.restoreWeather();
    if (message) this.showBanner(message, 2000);
    this.updateTopChips();
    this.renderChallengeList();
  }

  /** Ends the active challenge with `result` = { stars, value, reason } and shows the result card. */
  completeChallenge(result) {
    if (!this.challenge) return;
    const def = this.challenge.def;
    const labChanged = this.challenge.labChanged;
    this.challenge = null;
    const tainted = this.labPhysicsChanged() || labChanged;
    const recordValue = result.failed ? null : result.value;
    let ghostSaved = false;
    const isRun = def.kind === 'ringRun';
    const valueText = result.value === null || result.value === undefined ? '—' : (isRun ? formatRunTime(result.value) : String(result.value));
    let tag;
    let tagClass = result.stars >= 2 ? '' : (result.stars === 1 ? 'warn' : 'bad');
    if (tainted) {
      tag = 'LAB SETTINGS CHANGED — NOT RECORDED';
      tagClass = 'warn';
      this.endGhost(false);
    } else {
      const prev = this.records.submitChallenge(def.id, result.stars, recordValue, (v, b) => isBetter(def, v, b));
      ghostSaved = this.endGhost(isBetter(def, recordValue, prev ? prev.best : null));
      if (result.stars === 0) tag = result.reason || 'NO STARS';
      else if (!prev || result.stars > prev.stars) tag = prev ? 'NEW STAR RECORD' : 'COMPLETE';
      else if (isBetter(def, recordValue, prev.best)) tag = 'PERSONAL BEST';
      else tag = 'COMPLETE';
    }
    const rows = isRun
      ? [['Time', valueText, ''], ['Stars at', 'finish · 2:15 · 1:45', '']]
      : [['Landing score', valueText, ''], ['Stars at', def.stars.join(' · '), '']];
    const record = this.records.challenge(def.id);
    if (record && record.best !== null && record.best !== undefined) {
      rows.push(['Best', isRun ? formatRunTime(record.best) : String(record.best), starString(record.stars)]);
    }
    const footer = ghostSaved ? 'GHOST SAVED · PRESS [C] OR D-PAD DOWN TO RETRY' : 'PRESS [C] OR D-PAD DOWN TO RETRY';
    this.showScoreCard(`CHALLENGE · ${def.title.toUpperCase()}`, starString(result.stars), tag, tagClass, rows, footer, 10000,
      { label: 'Retry', run: () => this.startChallenge(def.id) });
    this.buzz(result.stars > 0 ? [30, 60, 30, 60, 30 + result.stars * 30] : 220);
    this.restoreWeather();
    this.updateTopChips();
    this.renderChallengeList();
  }

  renderChallengeList() {
    const list = document.getElementById('challenge-list');
    if (!list) return;
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let total = 0;
    list.innerHTML = CHALLENGES.map((def) => {
      const rec = this.records.challenge(def.id);
      const stars = rec ? rec.stars : 0;
      total += stars;
      const active = this.challenge && this.challenge.def.id === def.id;
      return `<div class="challenge-row${active ? ' active' : ''}">` +
        `<div class="challenge-name"><span>${esc(def.title)}</span><span class="challenge-stars" aria-label="${stars} of 3 stars">${starString(stars)}</span></div>` +
        `<button type="button" class="seg-btn" data-challenge="${esc(def.id)}">${active ? 'Restart' : (rec ? 'Retry' : 'Start')}</button>` +
        `<div class="challenge-brief">${esc(def.brief)}</div>` +
        `</div>`;
    }).join('');
    document.getElementById('challenge-star-total').textContent = `${total}/${CHALLENGES.length * 3} ★`;
  }

  // ---- Challenge weather ------------------------------------------------------------------

  /** Sets the challenge's fixed wind, gusts and visibility, remembering the Lab's own. */
  applyChallengeWeather(def) {
    const w = weatherFor(def);
    if (!this.savedWeather) {
      const e = this.env;
      this.savedWeather = { windSpeed: e.windSpeed, windDirDeg: e.windDirDeg, turbulence: e.turbulence, visibilityM: e.visibilityM || 0 };
    }
    this.env.windSpeed = w.windSpeed;
    this.env.windDirDeg = windDirFromBearing(w.windFromDeg);
    this.env.turbulence = w.turbulence;
    this.env.visibilityM = w.visibilityM || 0;
    this.syncWindReadout();
  }

  restoreWeather() {
    if (!this.savedWeather) return;
    Object.assign(this.env, this.savedWeather);
    this.savedWeather = null;
    this.syncWindReadout();
  }

  /** Wind slider and label, e.g. "10 m/s 060°". */
  syncWindReadout() {
    const slider = document.getElementById('slider-wind');
    if (slider) slider.value = String(this.env.windSpeed);
    const from = Math.round(((180 - (this.env.windDirDeg || 0)) % 360 + 360) % 360) || 360;
    const fog = this.env.visibilityM ? ' · FOG' : '';
    const el = document.getElementById('val-wind');
    el.textContent = `${Math.round(this.env.windSpeed)} m/s ${String(from).padStart(3, '0')}°${fog}`;
    el.title = `Wind from ${String(from).padStart(3, '0')}° at ${Math.round(this.env.windSpeed)} m/s` +
      (this.env.visibilityM ? `, visibility ${this.env.visibilityM} m` : '');
  }

  // ---- Ghost replays -----------------------------------------------------------------------

  /** Starts recording the current attempt under `key` and loads the best ghost for it. */
  beginGhost(key, kind) {
    this.ghostRun = {
      key, kind, t0: this.elapsedTime,
      rec: new GhostRecorder(this.player.body.spec.id),
      playback: this.ghosts.get(key)
    };
    this.ghost = null;
  }

  /** Ends the attempt; saves its recording when `save`. Returns true if a ghost was saved. */
  endGhost(save) {
    const run = this.ghostRun;
    this.ghostRun = null;
    this.ghost = null;
    if (!run || !save) return false;
    run.rec.sample(this.elapsedTime - run.t0, this.player.body);
    return this.ghosts.put(run.key, run.rec.finish());
  }

  stepGhost() {
    const run = this.ghostRun;
    if (!run) return;
    const t = this.elapsedTime - run.t0;
    run.rec.sample(t, this.player.body);
    const pose = this.controls.showGhost && run.playback ? sampleGhost(run.playback, t) : null;
    this.ghost = pose ? { ...pose, specId: run.playback.specId } : null;
  }

  // ---- Touch settings (Controls panel) ----------------------------------------------------

  bindTouchSettings() {
    const tiltBtn = document.getElementById('toggle-tilt');
    const levelBtn = document.getElementById('btn-tilt-level');
    const sideBtn = document.getElementById('toggle-stick-side');
    const hapticsBtn = document.getElementById('toggle-haptics');
    const sync = () => {
      tiltBtn.classList.toggle('active', this.controls.tilt);
      tiltBtn.textContent = `Tilt to Fly: ${this.controls.tilt ? 'ON' : 'OFF'}`;
      levelBtn.disabled = !this.controls.tilt;
      sideBtn.textContent = `Stick: ${this.controls.stickSide === 'left' ? 'Left' : 'Right'} Thumb`;
      hapticsBtn.classList.toggle('active', this.controls.haptics);
      hapticsBtn.textContent = `Haptics: ${this.controls.haptics ? 'ON' : 'OFF'}`;
    };
    const save = () => { saveControls(this.storage, this.controls); sync(); };
    this.touchUI.setSide(this.controls.stickSide);
    // Tilt can need a permission tap (iOS), so a saved "on" is re-requested on the first touch.
    if (this.controls.tilt) {
      const arm = () => { this.touchUI.setTilt(true).then((on) => { if (!on) { this.controls.tilt = false; save(); } }); };
      window.addEventListener('touchend', arm, { once: true });
    }
    tiltBtn.addEventListener('click', async (e) => {
      e.currentTarget.blur();
      const on = await this.touchUI.setTilt(!this.controls.tilt);
      this.controls.tilt = on;
      this.showBanner(on ? 'TILT TO FLY ON — HOLD THE PHONE LEVEL, THEN TAP LEVEL TILT HERE IF IT DRIFTS' : 'TILT TO FLY OFF', 2600);
      save();
    });
    levelBtn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.touchUI.calibrate();
      this.showBanner('TILT LEVELLED', 1200);
    });
    sideBtn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.controls.stickSide = this.controls.stickSide === 'left' ? 'right' : 'left';
      this.touchUI.setSide(this.controls.stickSide);
      save();
    });
    hapticsBtn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.controls.haptics = !this.controls.haptics;
      save();
      this.buzz(30);
    });
    sync();
  }

  // ---- Controls panel ---------------------------------------------------------------------

  bindChallengesAndControls() {
    document.getElementById('challenge-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-challenge]');
      if (btn) {
        this.startChallenge(btn.dataset.challenge);
        if (this.isPhone) this.toggleLabDrawer(false);
      }
    });
    this.renderChallengeList();

    const ghostBtn = document.getElementById('toggle-ghost');
    const syncGhost = () => {
      ghostBtn.classList.toggle('active', this.controls.showGhost);
      ghostBtn.textContent = `Ghost Replay: ${this.controls.showGhost ? 'ON' : 'OFF'}`;
    };
    syncGhost();
    ghostBtn.addEventListener('click', (e) => {
      this.controls.showGhost = !this.controls.showGhost;
      if (!this.controls.showGhost) this.ghost = null;
      saveControls(this.storage, this.controls);
      syncGhost();
      e.currentTarget.blur();
    });
    this.syncWindReadout();
    this.bindTouchSettings();

    const invertBtn = document.getElementById('toggle-invert-pitch');
    const gradualBtn = document.getElementById('toggle-gradual-keys');
    const stickRow = document.getElementById('stick-response-row');
    const sync = () => {
      invertBtn.classList.toggle('active', this.controls.invertPitch);
      invertBtn.textContent = `Invert Pitch: ${this.controls.invertPitch ? 'ON' : 'OFF'}`;
      gradualBtn.classList.toggle('active', this.controls.gradualKeys);
      gradualBtn.textContent = `Gradual Keys: ${this.controls.gradualKeys ? 'ON' : 'OFF'}`;
      stickRow.querySelectorAll('[data-stick]').forEach((b) => b.classList.toggle('active', b.dataset.stick === this.controls.stickResponse));
    };
    const save = () => { saveControls(this.storage, this.controls); sync(); };
    invertBtn.addEventListener('click', () => {
      this.controls.invertPitch = !this.controls.invertPitch;
      save();
      this.showBanner(this.controls.invertPitch ? 'PITCH INVERTED — PUSH FORWARD TO CLIMB' : 'PITCH NORMAL — PULL BACK TO CLIMB', 1800);
    });
    gradualBtn.addEventListener('click', () => {
      this.controls.gradualKeys = !this.controls.gradualKeys;
      this.keyPitch = 0;
      save();
    });
    stickRow.addEventListener('click', (e) => {
      const b = e.target.closest('[data-stick]');
      if (!b) return;
      this.controls.stickResponse = b.dataset.stick;
      save();
    });
    sync();
    this.setGamepadStatus(null);
  }

  setGamepadStatus(pad) {
    let label = pad ? (pad.id || '').split('(')[0].trim() || 'Gamepad' : 'No gamepad';
    if (label.length > 26) label = `${label.slice(0, 25)}…`;
    if (label === this.gamepadStatusLabel) return;
    this.gamepadStatusLabel = label;
    const el = document.getElementById('gamepad-status');
    if (el) {
      el.textContent = pad ? `● ${label}` : 'No gamepad';
      el.title = pad ? (pad.id || label) : 'Connect a controller and press any button';
    }
  }

  hideScoreCard() {
    if (this.scoreCardTimeout) clearTimeout(this.scoreCardTimeout);
    document.getElementById('score-card').classList.add('hidden');
  }

  resetRingRun(message) {
    this.ringRun.reset();
    if (this.ghostRun && this.ghostRun.kind === 'ring') this.endGhost(false);
    this.rings.forEach((r) => { r.passed = false; });
    this.nextRingIndex = 0;
    this.ringsCleared = 0;
    if (message) this.showBanner(message, 2200);
    this.updateTopChips();
  }

  updateRunTimer() {
    const el = document.getElementById('run-timer');
    const show = this.inFlight && this.ringsEnabled && this.ringRun.running;
    el.classList.toggle('hidden', !show);
    if (!show) return;
    const t = this.ringRun.elapsed(this.elapsedTime);
    el.innerHTML = `RING RUN <strong>${formatRunTime(t)}</strong> · GATE ${this.ringRun.nextGate + 1}/${this.rings.length}`;
  }

  finishRingRun(result) {
    if (this.challenge && this.challenge.def.kind === 'ringRun') {
      if (!result.tainted) this.records.submitRun(this.player.body.spec.id, result.total, result.splits);
      this.completeChallenge(evaluateRun(this.challenge.def, result.total));
      return;
    }
    const specId = this.player.body.spec.id;
    const name = this.player.body.spec.name.toUpperCase();
    const rows = [];
    let tag;
    let tagClass = '';
    let footer;
    if (result.tainted) {
      tag = 'LAB PHYSICS CHANGED';
      tagClass = 'warn';
      footer = 'RESET GRAVITY & THRUST TO 1.00X TO SET A RECORD';
      this.endGhost(false);
    } else {
      const prev = this.records.submitRun(specId, result.total, result.splits);
      const ghostSaved = this.endGhost(prev === null || result.total < prev.total);
      if (prev === null) {
        tag = 'FIRST RUN';
        footer = 'PRESS [T] TO GO AGAIN';
      } else if (result.total < prev.total) {
        tag = 'NEW BEST';
        footer = `${formatDelta(result.total - prev.total)} ON PREVIOUS BEST ${formatRunTime(prev.total)}`;
      } else {
        tag = formatDelta(result.total - prev.total);
        tagClass = 'warn';
        footer = `BEST ${formatRunTime(prev.total)}`;
      }
      if (ghostSaved) footer = `GHOST SAVED · ${footer}`;
    }
    // Halfway and final splits give a feel for where the time went.
    const mid = Math.floor(result.splits.length / 2);
    rows.push([`Gate ${mid + 1}`, formatRunTime(result.splits[mid]), '']);
    rows.push([`Gate ${result.splits.length}`, formatRunTime(result.total), '']);
    this.showScoreCard(`RING RUN · ${name}`, formatRunTime(result.total), tag, tagClass, rows, footer, 9000,
      { label: 'Go again', run: () => this.teleportToLocation('ringStart') });
    this.showBanner(`ALL ${this.rings.length} GATES! ${formatRunTime(result.total)}`, 3600);
  }

  checkSkyRings() {
    // Gates are flown in order: only the next one counts. The clock starts at gate 1.
    const idx = this.ringRun.nextGate;
    const ring = this.rings[idx];
    if (!ring || Vec3.distance(this.player.body.position, ring.position) > 56) return;

    if (this.labPhysicsChanged()) this.ringRun.tainted = true;
    const result = this.ringRun.pass(idx, this.elapsedTime);
    if (!result) return;
    if (result.gate === 0) {
      const key = this.challenge ? `challenge:${this.challenge.def.id}` : `ring:${this.player.body.spec.id}`;
      this.beginGhost(key, 'ring');
    }

    ring.passed = true;
    this.audio.playRingCollect();
    this.buzz(18);

    // Celebratory ring burst sparkles
    for (let s = 0; s < 18; s++) {
      this.particles.push({
        position: Vec3.clone(ring.position),
        velocity: {
          x: (Math.random() - 0.5) * 55,
          y: (Math.random() - 0.5) * 55,
          z: (Math.random() - 0.5) * 55
        },
        size: 2.2,
        growth: 1.4,
        r: 0.3, g: 1.0, b: 0.65,
        alpha: 0.95,
        age: 0,
        maxAge: 0.75,
        additive: true
      });
    }

    if (result.finished) {
      this.finishRingRun(result);
      this.rings.forEach((r) => { r.passed = false; });
      this.nextRingIndex = 0;
      this.ringsCleared = 0;
    } else {
      this.nextRingIndex = this.ringRun.nextGate;
      this.ringsCleared = this.ringRun.splits.length;
      if (idx === 0) {
        this.hideScoreCard();
        this.showBanner(`GATE 1/${this.rings.length} — CLOCK RUNNING!`, 1600);
      } else {
        // Compare with the same gate on this aircraft's best run.
        const best = this.records.bestRun(this.player.body.spec.id);
        const delta = best && best.splits[idx] !== undefined ? `  ${formatDelta(result.split - best.splits[idx])}` : '';
        this.showBanner(`GATE ${idx + 1}/${this.rings.length} · ${formatRunTime(result.split)}${delta}`, 1600);
      }
    }
    this.updateTopChips();
  }

  emitAircraftSmokeAndVortices(actor, dt) {
    const body = actor.body;
    const tel = body.telemetry;
    const right = body.getRight();
    const fwd = body.getForward();

    // 1. Aerobatic Airshow Smoke Ribbon
    if (this.smokeColor !== 'off' && tel.speed > 12) {
      actor.smokeAcc += dt;
      if (actor.smokeAcc >= 0.018) {
        actor.smokeAcc = 0;
        const rgb = SMOKE_PALETTES[this.smokeColor] || SMOKE_PALETTES.white;
        const tailPos = Vec3.addScaled(body.position, fwd, -5.8);
        this.particles.push({
          position: tailPos,
          velocity: {
            x: (Math.random() - 0.5) * 2.2,
            y: (Math.random() - 0.5) * 2.2,
            z: (Math.random() - 0.5) * 2.2
          },
          size: 2.4,
          growth: 3.2,
          r: rgb[0], g: rgb[1], b: rgb[2],
          alpha: 0.68,
          age: 0,
          maxAge: 4.5,
          additive: false
        });
      }
    }

    // 2. High-G / High-AoA Wingtip Condensation Vortices
    if (!body.onGround && (tel.gLoad > 3.1 || Math.abs(tel.aoaDeg) > 10.5 || tel.altitude > 5200)) {
      actor.vortexAcc += dt;
      if (actor.vortexAcc >= 0.022) {
        actor.vortexAcc = 0;
        const span = body.spec.id === 'Sailplane' ? 10.6 : (body.spec.id === 'DeltaInterceptor' ? 6.0 : 6.8);
        const zBack = (body.spec.id === 'ModernJet' || body.spec.id === 'DeltaInterceptor') ? -4.1 : -0.25;
        for (const s of [-1, 1]) {
          const tipPos = Vec3.add(
            Vec3.addScaled(body.position, right, s * span),
            Vec3.scale(fwd, zBack)
          );
          this.particles.push({
            position: tipPos,
            velocity: Vec3.scale(body.velocity, 0.06),
            size: 0.72,
            growth: 1.8,
            r: 0.92, g: 0.96, b: 1.0,
            alpha: Math.min(0.42, (Math.abs(tel.aoaDeg) / 26) * 0.40 + 0.12),
            age: 0,
            maxAge: 0.55,
            additive: false
          });
        }
      }
    }
  }

  stepParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.position = Vec3.addScaled(pt.position, pt.velocity, dt);
    }
  }

  updateCamera(dt) {
    const body = this.player.body;

    if (!this.inFlight) {
      const fwd = body.getForward();
      const right = body.getRight();
      this.camera.pos = Vec3.add(
        Vec3.addScaled(body.position, fwd, -19),
        Vec3.add(Vec3.scale(right, 10), { x: 0, y: 5.2, z: 0 })
      );
      const lookTarget = Vec3.addScaled(body.position, fwd, 6);
      this.camera.forward = Vec3.normalizeSafe(Vec3.sub(lookTarget, this.camera.pos));
      this.camera.up = { x: 0, y: 1, z: 0 };
      this.fovDeg = 58;
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const fwd = body.getForward();
      const up = body.getUp();
      this.camera.pos = Vec3.add(
        Vec3.addScaled(body.position, fwd, 2.0),
        Vec3.scale(up, 0.85)
      );
      this.camera.forward = fwd;
      this.camera.up = up;
      this.fovDeg = 68;
    } else if (this.cameraMode === 'orbit') {
      // Scenic slow-panning external airshow camera around the aircraft
      const pan = this.elapsedTime * 0.35;
      const dist = 24;
      const desiredPos = {
        x: body.position.x + Math.cos(pan) * dist,
        y: Math.max(sampleTerrainHeight(body.position.x, body.position.z) + 3.5, body.position.y + 5.5 + Math.sin(pan * 0.7) * 3.5),
        z: body.position.z + Math.sin(pan) * dist
      };
      this.camera.pos = desiredPos;
      this.camera.forward = Vec3.normalizeSafe(Vec3.sub(body.position, desiredPos));
      this.camera.up = { x: 0, y: 1, z: 0 };
      this.fovDeg = 58;
    } else {
      const followRate = this.cameraMode === 'tactical' ? 4.5 : 7.8;
      this.camera.smoothOrientation = Quat.slerp(
        this.camera.smoothOrientation,
        body.orientation,
        Math.min(1, dt * followRate)
      );

      const camFwd = Quat.transformVec3({ x: 0, y: 0, z: 1 }, this.camera.smoothOrientation);
      const camUp = Quat.transformVec3({ x: 0, y: 1, z: 0 }, this.camera.smoothOrientation);

      const spanFactor = body.spec.id === 'Sailplane' ? 1.2 : 1.0;
      const backDist = ((this.cameraMode === 'tactical' ? 31 : 19.5) + this.player.throttle * 3.0) * spanFactor;
      const upOffset = this.cameraMode === 'tactical' ? 7.4 : 4.5;

      const desiredPos = Vec3.add(
        Vec3.addScaled(body.position, camFwd, -backDist),
        Vec3.scale(camUp, upOffset)
      );
      const minCamY = Math.max(2.2, sampleTerrainHeight(desiredPos.x, desiredPos.z) + 2.6);
      if (desiredPos.y < minCamY) desiredPos.y = minCamY;

      this.camera.pos = desiredPos;
      const lookAhead = Vec3.addScaled(body.position, body.getForward(), 13);
      this.camera.forward = Vec3.normalizeSafe(Vec3.sub(lookAhead, desiredPos));
      this.camera.up = Vec3.lerp(camUp, { x: 0, y: 1, z: 0 }, body.onGround ? 0.85 : (this.cameraMode === 'tactical' ? 0.35 : 0.14));
      this.fovDeg = 62 + Math.min(10, (body.telemetry.airspeed / 280) * 8);
    }
  }

  updateTelemetryDOM() {
    if (!this.showTelemetry || !this.inFlight) return;
    const tel = this.player.body.telemetry;
    document.getElementById('tel-lift').textContent = `${(tel.liftNewtons / 1000).toFixed(1)} kN`;
    document.getElementById('tel-drag').textContent = `${(tel.dragNewtons / 1000).toFixed(1)} kN`;
    document.getElementById('tel-thrust').textContent = `${(tel.thrustNewtons / 1000).toFixed(1)} kN`;
    document.getElementById('tel-rho').textContent = `${tel.airDensity.toFixed(3)} kg/m³`;
    document.getElementById('tel-updraft').textContent = `${tel.updraftMs >= 0 ? '+' : ''}${tel.updraftMs.toFixed(1)} m/s`;
    document.getElementById('tel-aoa').textContent = `${tel.aoaDeg.toFixed(1)}° / ${this.player.body.spec.stallAngleDeg}°`;
  }
}

const bootFlightSandbox = () => {
  try {
    window.__flightSandbox = new FlightSandboxGame();
  } catch (err) {
    console.error('Failed to boot FlightSandboxGame:', err);
  }
};

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootFlightSandbox);
} else {
  bootFlightSandbox();
}
