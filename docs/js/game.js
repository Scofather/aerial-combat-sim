// Main 3D Aerial Combat Game Loop, Combat Simulation, Camera Rig, and Desktop/Mobile Input
import { Vec3, Quat } from './math3d.js';
import { AircraftPresets, FlightPhysicsBody, sampleTerrainHeight } from './physics.js';
import { createFlightRenderer } from './renderer.js';
import { FlightAudio } from './audio.js';
import { updateEnemyAI } from './ai.js';
import { AvionicsHUD } from './hud.js';

const FIXED_DT = 1.0 / 60.0;

class AerialCombatGame {
  constructor() {
    this.glCanvas = document.getElementById('gl-canvas');
    this.hudCanvas = document.getElementById('hud-canvas');

    this.renderer = createFlightRenderer(this.glCanvas);
    this.glCanvas = this.renderer.canvas;
    this.hud = new AvionicsHUD(this.hudCanvas);
    this.audio = new FlightAudio();

    this.selectedSpecId = 'ModernJet';
    this.gameMode = 'dogfight'; // 'dogfight' | 'sandbox'
    this.cameraMode = 'chase';  // 'chase' | 'cockpit' | 'tactical'
    this.inFlight = false;
    this.paused = false;

    this.wave = 1;
    this.kills = 0;
    this.score = 0;
    this.nextWaveTimer = 0;
    this.nextEntityId = 1;

    this.player = this.createActor(AircraftPresets.ModernJet, { x: 0, y: 1200, z: -2200 }, 0, false, 'VIPER-1');
    this.enemies = [];
    this.bullets = [];
    this.missiles = [];
    this.flares = [];
    this.particles = [];

    this.lockedTarget = null;
    this.lockProgress = 0;
    this.lockState = 'none';
    this.incomingMissileAlert = false;

    this.camera = {
      pos: { x: 0, y: 1220, z: -2230 },
      forward: { x: 0, y: 0, z: 1 },
      up: { x: 0, y: 1, z: 0 },
      smoothOrientation: Quat.identity()
    };
    this.fovDeg = 64;

    // Input state
    this.keys = new Set();
    this.mouseControlEnabled = false;
    this.mouseStick = { x: 0, y: 0 };
    this.mouseButtons = { left: false, right: false };
    this.touchStick = { active: false, id: null, x: 0, y: 0 };
    this.touchButtons = { gun: false };
    this.touchVisible = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    this.showTelemetry = true;

    this.accumulator = 0;
    this.lastFrameTime = performance.now();
    this.elapsedTime = 0;
    this.bannerTimeout = null;

    this.bindUI();
    this.bindInputs();
    this.updateTouchVisibility();

    requestAnimationFrame((now) => this.frame(now));
  }

  createActor(spec, pos, headingRad, isEnemy, callsign, skill = 1) {
    const q = Quat.fromAxisAngle({ x: 0, y: 1, z: 0 }, -headingRad);
    const fwd = Quat.transformVec3({ x: 0, y: 0, z: 1 }, q);
    const vel = Vec3.scale(fwd, spec.cruiseSpeed);
    return {
      id: this.nextEntityId++,
      callsign,
      isEnemy,
      alive: true,
      body: new FlightPhysicsBody(spec, pos, vel, q),
      throttle: 0.78,
      hp: spec.maxHp,
      missilesLeft: spec.missileCount,
      flaresLeft: spec.flareCount,
      gunCooldown: 0,
      missileCooldown: 0,
      flareCooldown: 0,
      propAngle: 0,
      hitFlash: 0,
      smokeAcc: 0,
      vortexAcc: 0,
      skill,
      skillScale: Math.min(1.0, 0.72 + skill * 0.09)
    };
  }

  bindUI() {
    // Populate Aircraft Selection Cards
    const grid = document.getElementById('aircraft-grid');
    const specs = [AircraftPresets.ModernJet, AircraftPresets.VintageProp, AircraftPresets.DeltaInterceptor];
    grid.innerHTML = '';

    for (const spec of specs) {
      const twRatio = Math.min(100, Math.round(((spec.maxThrustNewtons / (spec.massKg * 9.81)) / 1.45) * 100));
      const turnRating = Math.min(100, Math.round(((spec.liftSlope / (spec.massKg / spec.wingAreaM2)) * 7500)));
      const stallRating = Math.min(100, Math.round((spec.stallAngleDeg / 26) * 100));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `aircraft-card ${spec.id === this.selectedSpecId ? 'selected' : ''}`;
      btn.dataset.spec = spec.id;
      btn.id = `select-aircraft-${spec.id}`;
      btn.innerHTML = `
        <div>
          <div class="aircraft-era">${spec.era}</div>
          <div class="aircraft-name">${spec.name}</div>
          <div class="aircraft-desc">${spec.description}</div>
        </div>
        <div class="spec-bars">
          <div class="spec-bar-row">
            <span>THRUST</span>
            <div class="bar-track"><div class="bar-fill" style="width:${twRatio}%"></div></div>
            <span>${(spec.maxThrustNewtons / 1000).toFixed(0)}kN</span>
          </div>
          <div class="spec-bar-row">
            <span>AGILITY</span>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.max(38, Math.min(98, turnRating))}%"></div></div>
            <span>${spec.wingAreaM2}m²</span>
          </div>
          <div class="spec-bar-row">
            <span>MAX AoA</span>
            <div class="bar-track"><div class="bar-fill" style="width:${stallRating}%"></div></div>
            <span>${spec.stallAngleDeg}°</span>
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.selectedSpecId = spec.id;
        document.querySelectorAll('.aircraft-card').forEach((el) => el.classList.toggle('selected', el.dataset.spec === spec.id));
        if (!this.inFlight) {
          this.player = this.createActor(AircraftPresets[this.selectedSpecId], { x: 0, y: 1150, z: -2200 }, 0, false, 'VIPER-1');
        }
      });
      grid.appendChild(btn);
    }

    // Mode Selection
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.gameMode = btn.dataset.mode;
        document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('selected', b.dataset.mode === this.gameMode));
      });
    });

    // Launch / Resume button
    document.getElementById('launch-btn').addEventListener('click', () => {
      this.audio.init();
      if (this.inFlight && this.paused && this.player.alive) {
        this.setPaused(false);
      } else {
        this.startMission();
      }
    });

    // Restart button (shown when paused in-flight)
    document.getElementById('restart-btn').addEventListener('click', () => {
      this.audio.init();
      this.startMission();
    });

    // Offline Single-File Download Handler (works both online & inside offline bundle!)
    document.getElementById('download-offline-btn').addEventListener('click', (e) => {
      if (window.__AERIAL_OFFLINE_BUNDLE__) {
        e.preventDefault();
        const htmlContent = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
        const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'AerialCombatSim-Offline.html';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    });

    // Top bar buttons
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
      if (this.inFlight) {
        this.setPaused(!this.paused);
      }
    });
  }

  updateTouchVisibility() {
    const tc = document.getElementById('touch-controls');
    tc.classList.toggle('hidden', !this.touchVisible || !this.inFlight || this.paused);
    document.getElementById('btn-touch-toggle').classList.toggle('active', this.touchVisible);
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        if (this.inFlight && !this.paused) e.preventDefault();
      }
      this.keys.add(e.code);

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.inFlight) this.setPaused(!this.paused);
      } else if (this.inFlight && !this.paused) {
        if (e.code === 'KeyV') this.cycleCamera();
        if (e.code === 'KeyT') this.cycleTarget();
        if (e.code === 'KeyX') this.tryPlayerMissile();
        if (e.code === 'KeyC') this.deployFlare(this.player);
        if (e.code === 'KeyM') {
          this.mouseControlEnabled = !this.mouseControlEnabled;
          this.mouseStick.x = 0;
          this.mouseStick.y = 0;
          this.showBanner(this.mouseControlEnabled ? 'MOUSE FLIGHT STICK ENABLED' : 'KEYBOARD FLIGHT CONTROLS');
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    // Mouse controls on canvas
    this.glCanvas.addEventListener('mousemove', (e) => {
      if (!this.mouseControlEnabled || !this.inFlight || this.paused) return;
      const rect = this.glCanvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      // Deadzone in center
      const dz = 0.06;
      this.mouseStick.x = Math.abs(nx) < dz ? 0 : Math.max(-1, Math.min(1, (nx - Math.sign(nx) * dz) * 1.35));
      this.mouseStick.y = Math.abs(ny) < dz ? 0 : Math.max(-1, Math.min(1, (ny - Math.sign(ny) * dz) * 1.35));
    });

    this.glCanvas.addEventListener('mousedown', (e) => {
      if (!this.inFlight || this.paused) return;
      this.audio.init();
      if (e.button === 0) this.mouseButtons.left = true;
      if (e.button === 2) this.tryPlayerMissile();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseButtons.left = false;
    });

    this.glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.glCanvas.addEventListener('wheel', (e) => {
      if (!this.inFlight || this.paused) return;
      this.player.throttle = Math.max(0.0, Math.min(1.0, this.player.throttle - Math.sign(e.deltaY) * 0.06));
      this.syncThrottleUI();
    }, { passive: true });

    // Multi-touch Virtual Flight Stick
    const stickZone = document.getElementById('touch-stick-zone');
    const stickKnob = document.getElementById('touch-stick-knob');
    const updateStick = (touch) => {
      const rect = stickZone.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.42;
      let dx = touch.clientX - cx;
      let dy = touch.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      stickKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      this.touchStick.x = dx / maxR;
      this.touchStick.y = dy / maxR;
    };

    stickZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.audio.init();
      const t = e.changedTouches[0];
      this.touchStick.active = true;
      this.touchStick.id = t.identifier;
      updateStick(t);
    }, { passive: false });

    stickZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.touchStick.id) updateStick(t);
      }
    }, { passive: false });

    const resetStick = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.touchStick.id) {
          this.touchStick.active = false;
          this.touchStick.id = null;
          this.touchStick.x = 0;
          this.touchStick.y = 0;
          stickKnob.style.transform = 'translate(0px, 0px)';
        }
      }
    };
    stickZone.addEventListener('touchend', resetStick);
    stickZone.addEventListener('touchcancel', resetStick);

    // Touch Throttle Slider
    const thrZone = document.getElementById('touch-throttle-zone');
    const updateTouchThrottle = (clientY) => {
      const rect = thrZone.getBoundingClientRect();
      const frac = 1.0 - (clientY - rect.top) / rect.height;
      this.player.throttle = Math.max(0, Math.min(1, frac));
      this.syncThrottleUI();
    };
    thrZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      updateTouchThrottle(e.changedTouches[0].clientY);
    }, { passive: false });
    thrZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      updateTouchThrottle(e.changedTouches[0].clientY);
    }, { passive: false });

    // Touch Combat Buttons
    const gunBtn = document.getElementById('touch-gun-btn');
    gunBtn.addEventListener('touchstart', (e) => { e.preventDefault(); this.audio.init(); this.touchButtons.gun = true; gunBtn.classList.add('pressed'); }, { passive: false });
    gunBtn.addEventListener('touchend', () => { this.touchButtons.gun = false; gunBtn.classList.remove('pressed'); });
    gunBtn.addEventListener('touchcancel', () => { this.touchButtons.gun = false; gunBtn.classList.remove('pressed'); });

    document.getElementById('touch-msl-btn').addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.audio.init();
      this.tryPlayerMissile();
    }, { passive: false });

    document.getElementById('touch-flr-btn').addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.deployFlare(this.player);
    }, { passive: false });

    document.getElementById('touch-tgt-btn').addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.cycleTarget();
    }, { passive: false });
  }

  syncThrottleUI() {
    const fill = document.getElementById('touch-throttle-fill');
    if (fill) fill.style.height = `${Math.round(this.player.throttle * 100)}%`;
  }

  showBanner(text, durationMs = 2600) {
    const el = document.getElementById('center-banner');
    el.textContent = text;
    el.classList.add('visible');
    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => el.classList.remove('visible'), durationMs);
  }

  cycleCamera() {
    const modes = ['chase', 'cockpit', 'tactical'];
    const next = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
    this.cameraMode = next;
    const labels = { chase: 'CAM: CHASE', cockpit: 'CAM: COCKPIT', tactical: 'CAM: WIDE' };
    document.getElementById('btn-camera').textContent = labels[next];
    this.showBanner(labels[next], 1500);
  }

  cycleTarget() {
    const aliveEnemies = this.enemies.filter((e) => e.alive);
    if (aliveEnemies.length === 0) {
      this.lockedTarget = null;
      return;
    }
    const idx = aliveEnemies.indexOf(this.lockedTarget);
    this.lockedTarget = aliveEnemies[(idx + 1) % aliveEnemies.length];
    this.lockProgress = 0;
  }

  setPaused(paused) {
    this.paused = paused;
    const overlay = document.getElementById('hangar-overlay');
    overlay.classList.toggle('hidden', !paused);
    const launchBtn = document.getElementById('launch-btn');
    const restartBtn = document.getElementById('restart-btn');
    const titleEl = document.getElementById('hangar-title');

    if (paused) {
      this.audio.suspendEngine();
      if (this.player.alive) {
        titleEl.textContent = 'Mission Paused — Tactical Briefing';
        launchBtn.textContent = 'Resume Flight';
        restartBtn.style.display = 'inline-flex';
      } else {
        titleEl.textContent = `Aircraft Down — Wave ${this.wave} (${this.kills} Kills)`;
        launchBtn.textContent = 'Sortie Again';
        restartBtn.style.display = 'none';
      }
    }
    this.updateTouchVisibility();
  }

  startMission() {
    const spec = AircraftPresets[this.selectedSpecId] || AircraftPresets.ModernJet;
    this.player = this.createActor(spec, { x: 0, y: 1100, z: -2600 }, 0, false, 'VIPER-1');
    this.camera.smoothOrientation = Quat.clone(this.player.body.orientation);

    this.enemies = [];
    this.bullets = [];
    this.missiles = [];
    this.flares = [];
    this.particles = [];
    this.wave = 1;
    this.kills = 0;
    this.score = 0;
    this.nextWaveTimer = 0;
    this.lockedTarget = null;
    this.lockProgress = 0;
    this.inFlight = true;
    this.paused = false;

    document.getElementById('hangar-overlay').classList.add('hidden');
    document.getElementById('restart-btn').style.display = 'none';
    document.getElementById('hangar-title').textContent = 'Aerial Combat Simulator';
    this.syncThrottleUI();
    this.updateTouchVisibility();

    if (this.gameMode === 'dogfight') {
      this.spawnWave(1);
    } else {
      this.showBanner('FREE FLIGHT & AERODYNAMICS SANDBOX', 3200);
    }
    this.updateTopChips();
  }

  spawnWave(waveNum) {
    this.wave = waveNum;
    const count = Math.min(5, 1 + waveNum);
    const callsigns = ['BANDIT-1', 'BANDIT-2', 'COBRA-3', 'RAVEN-4', 'FOXBAT-5'];

    for (let i = 0; i < count; i++) {
      // Match or escalate enemy aircraft types across waves
      let eSpec = AircraftPresets.VintageProp;
      if (waveNum >= 3 || (this.selectedSpecId !== 'VintageProp' && i % 2 === 0)) {
        eSpec = (waveNum >= 4 && i === 0) ? AircraftPresets.DeltaInterceptor : AircraftPresets.ModernJet;
      }

      const angle = (i / count) * Math.PI * 1.4 - 0.7;
      const dist = 2800 + i * 550;
      const pPos = this.player.body.position;
      const spawnPos = {
        x: pPos.x + Math.sin(angle) * dist,
        y: Math.max(1100, pPos.y + (i - 1) * 240),
        z: pPos.z + Math.cos(angle) * dist
      };
      // Point toward player
      const heading = Math.atan2(-(pPos.x - spawnPos.x), pPos.z - spawnPos.z);
      const bandit = this.createActor(eSpec, spawnPos, heading, true, callsigns[i % callsigns.length], Math.min(4, waveNum));
      this.enemies.push(bandit);
    }

    this.lockedTarget = this.enemies.find((e) => e.alive) || null;
    this.lockProgress = 0;
    this.showBanner(`WAVE ${waveNum} — ${count} BOGEYS INBOUND`, 3200);
    this.updateTopChips();
  }

  updateTopChips() {
    const modeChip = document.getElementById('chip-mission');
    const scoreChip = document.getElementById('chip-score');
    if (this.gameMode === 'sandbox') {
      modeChip.innerHTML = `MODE <strong>SANDBOX</strong>`;
      scoreChip.innerHTML = `AIRFRAME <strong>${this.player.body.spec.id === 'VintageProp' ? '1944 PROP' : (this.player.body.spec.id === 'ModernJet' ? 'TWIN JET' : 'X-29 DELTA')}</strong>`;
    } else {
      const aliveCount = this.enemies.filter((e) => e.alive).length;
      modeChip.innerHTML = `WAVE <strong>${this.wave}</strong> · HOSTILES <strong>${aliveCount}</strong>`;
      scoreChip.innerHTML = `KILLS <strong>${this.kills}</strong> · SCORE <strong>${this.score}</strong>`;
    }
  }

  frame(now) {
    const dt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (!this.paused) {
      this.elapsedTime += dt;
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.fixedStep(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
    }

    this.updateCamera(dt);
    const viewProj = this.renderer.renderScene(this, this.elapsedTime);
    this.hud.render(this, viewProj, this.elapsedTime);
    this.updateTelemetryDOM();

    requestAnimationFrame((t) => this.frame(t));
  }

  fixedStep(dt) {
    if (!this.inFlight) {
      // Scenic hangar background flyby orbit around central island
      const angle = this.elapsedTime * 0.14;
      const radius = 2500;
      this.player.body.position = {
        x: Math.cos(angle) * radius,
        y: 920 + Math.sin(this.elapsedTime * 0.35) * 110,
        z: Math.sin(angle) * radius
      };
      const tangent = { x: -Math.sin(angle), y: 0.03 * Math.cos(this.elapsedTime * 0.35), z: Math.cos(angle) };
      const bankedUp = { x: -Math.cos(angle) * 0.32, y: 0.94, z: -Math.sin(angle) * 0.32 };
      this.player.body.orientation = Quat.lookRotation(tangent, bankedUp);
      this.player.propAngle += 32 * dt;
      this.player.throttle = 0.85;
      return;
    }

    // 1. Player Controls & Physics
    if (this.player.alive) {
      this.stepPlayerControls(dt);
    }

    // 2. Enemy AI & Physics
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (!enemy.alive) continue;
      const incoming = this.missiles.find((m) => m.target === enemy);
      updateEnemyAI(enemy, this.player, incoming, dt, {
        fireGun: (actor, isEnemy) => this.fireGun(actor, isEnemy),
        fireMissile: (actor, target, isEnemy) => this.launchMissile(actor, target, isEnemy),
        deployFlare: (actor) => this.deployFlare(actor)
      });
      this.emitAircraftParticles(enemy, dt);
      this.checkTerrainCollision(enemy);
    }

    // 3. Target Lock-On Calculation
    this.updatePlayerMissileSeeker(dt);

    // 4. Bullets, Missiles, Flares, and Particles
    this.stepBullets(dt);
    this.stepMissiles(dt);
    this.stepFlares(dt);
    this.stepParticles(dt);

    // 5. Wave Progression check
    if (this.gameMode === 'dogfight' && this.player.alive) {
      const aliveEnemies = this.enemies.filter((e) => e.alive).length;
      if (aliveEnemies === 0) {
        if (this.nextWaveTimer <= 0) {
          this.nextWaveTimer = 3.2;
          // Partial field repair & rearm
          this.player.hp = Math.min(this.player.body.spec.maxHp, this.player.hp + this.player.body.spec.maxHp * 0.35);
          this.player.missilesLeft = Math.min(this.player.body.spec.missileCount, this.player.missilesLeft + 3);
          this.player.flaresLeft = Math.min(this.player.body.spec.flareCount, this.player.flaresLeft + 4);
          this.showBanner(`WAVE ${this.wave} CLEARED — REARMING FOR WAVE ${this.wave + 1}`, 2800);
        } else {
          this.nextWaveTimer -= dt;
          if (this.nextWaveTimer <= 0) {
            this.enemies = [];
            this.spawnWave(this.wave + 1);
          }
        }
      }
    }

    // 6. Audio Update
    if (this.player.alive) {
      this.audio.updateFlightLoop({
        specId: this.player.body.spec.id,
        throttle: this.player.throttle,
        speed: this.player.body.telemetry.speed,
        isStalling: this.player.body.telemetry.isStalling,
        lockState: this.lockState,
        timeSec: this.elapsedTime
      });
    }
  }

  stepPlayerControls(dt) {
    const p = this.player;
    p.gunCooldown = Math.max(0, p.gunCooldown - dt);
    p.missileCooldown = Math.max(0, p.missileCooldown - dt);
    p.flareCooldown = Math.max(0, p.flareCooldown - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 2.4);

    // Throttle: Shift / R = Up, Ctrl / F = Down
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyR')) {
      p.throttle = Math.min(1.0, p.throttle + 0.45 * dt);
      this.syncThrottleUI();
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyF')) {
      p.throttle = Math.max(0.0, p.throttle - 0.45 * dt);
      this.syncThrottleUI();
    }

    // Pitch: S / ArrowDown = Pull Up (+1), W / ArrowUp = Push Nose Down (-1)
    let pitch = 0;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitch += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitch -= 1;

    // Roll: D / ArrowRight = Roll Right (+1), A / ArrowLeft = Roll Left (-1)
    let roll = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll -= 1;

    // Yaw: E = Rudder Right (+1), Q = Rudder Left (-1)
    let yaw = 0;
    if (this.keys.has('KeyE')) yaw += 1;
    if (this.keys.has('KeyQ')) yaw -= 1;

    // Blend Mouse Stick or Mobile Touch Stick
    if (this.touchStick.active) {
      roll = Math.max(-1, Math.min(1, roll + this.touchStick.x));
      pitch = Math.max(-1, Math.min(1, pitch + this.touchStick.y));
    } else if (this.mouseControlEnabled) {
      roll = Math.max(-1, Math.min(1, roll + this.mouseStick.x));
      pitch = Math.max(-1, Math.min(1, pitch + this.mouseStick.y));
    }

    p.body.stepWithControls(dt, p.throttle, pitch, roll, yaw);
    p.propAngle += (16 + p.throttle * 32) * dt;

    // Keep mission battleground within 22km soft boundary turn-back warning
    if (Math.hypot(p.body.position.x, p.body.position.z) > 19500) {
      const toCenter = Vec3.normalizeSafe({ x: -p.body.position.x, y: 0, z: -p.body.position.z });
      p.body.orientation = Quat.slerp(p.body.orientation, Quat.lookRotation(toCenter), dt * 1.5);
      this.showBanner('RETURNING TO COMBAT AIRSPACE', 1000);
    }

    // Weapons
    if (this.keys.has('Space') || this.mouseButtons.left || this.touchButtons.gun) {
      this.fireGun(p, false);
    }

    this.emitAircraftParticles(p, dt);
    this.checkTerrainCollision(p);
  }

  updatePlayerMissileSeeker(dt) {
    if (!this.player.alive || this.player.missilesLeft <= 0) {
      this.lockProgress = 0;
      this.lockState = 'none';
      return;
    }

    if (!this.lockedTarget || !this.lockedTarget.alive) {
      this.lockedTarget = this.enemies.find((e) => e.alive) || null;
      this.lockProgress = 0;
    }

    if (!this.lockedTarget) {
      this.lockState = 'none';
      return;
    }

    const toTgt = Vec3.sub(this.lockedTarget.body.position, this.player.body.position);
    const dist = Vec3.length(toTgt);
    const dir = Vec3.scale(toTgt, 1 / Math.max(1, dist));
    const cosAngle = Vec3.dot(this.player.body.getForward(), dir);

    // Seeker cone: ~24 deg off nose within 3,400m
    if (dist < 3400 && cosAngle > 0.91) {
      this.lockProgress = Math.min(1.0, this.lockProgress + dt * 0.95);
      this.lockState = this.lockProgress >= 0.99 ? 'locked' : 'tracking';
    } else {
      this.lockProgress = Math.max(0, this.lockProgress - dt * 1.4);
      this.lockState = this.lockProgress > 0.1 ? 'tracking' : 'none';
    }
  }

  fireGun(actor, isEnemy) {
    if (actor.gunCooldown > 0) return;
    actor.gunCooldown = 1.0 / actor.body.spec.gunFireRate;

    const fwd = actor.body.getForward();
    const right = actor.body.getRight();
    const up = actor.body.getUp();
    actor.gunSide = -(actor.gunSide || 1);

    const wingOffset = actor.body.spec.id === 'VintageProp' ? 2.1 * actor.gunSide : 0.65 * actor.gunSide;
    const muzzlePos = Vec3.add(
      Vec3.addScaled(actor.body.position, fwd, 6.2),
      Vec3.add(Vec3.scale(right, wingOffset), Vec3.scale(up, -0.15))
    );

    // Slight dispersion
    const spread = 0.0045;
    const dir = Vec3.normalizeSafe({
      x: fwd.x + (Math.random() - 0.5) * spread,
      y: fwd.y + (Math.random() - 0.5) * spread,
      z: fwd.z + (Math.random() - 0.5) * spread
    });

    const bulletVel = Vec3.add(actor.body.velocity, Vec3.scale(dir, actor.body.spec.gunMuzzleSpeed));
    this.bullets.push({
      owner: actor,
      isEnemy,
      position: muzzlePos,
      velocity: bulletVel,
      damage: actor.body.spec.gunDamage,
      age: 0,
      maxAge: 2.1
    });

    if (!isEnemy) {
      this.audio.playGunShot(actor.body.spec.id === 'VintageProp');
    }
  }

  tryPlayerMissile() {
    if (!this.player.alive) return;
    if (this.player.missilesLeft <= 0) {
      this.showBanner('WINCHESTER — NO MISSILES REMAINING', 1600);
      return;
    }
    if (this.player.missileCooldown > 0) return;

    const target = (this.lockState === 'locked' && this.lockedTarget && this.lockedTarget.alive)
      ? this.lockedTarget
      : null;

    this.launchMissile(this.player, target, false);
    if (!target) {
      this.showBanner('MISSILE FIRED UNGUIDED (NO LOCK)', 1500);
    }
  }

  launchMissile(actor, target, isEnemy) {
    if (actor.missilesLeft <= 0) return;
    actor.missilesLeft--;
    actor.missileCooldown = 0.75;

    const fwd = actor.body.getForward();
    const up = actor.body.getUp();
    const launchPos = Vec3.add(
      Vec3.addScaled(actor.body.position, fwd, 4.0),
      Vec3.scale(up, -0.9)
    );
    const launchSpeed = Math.max(actor.body.telemetry.speed + 110, 310);

    this.missiles.push({
      owner: actor,
      isEnemy,
      target,
      position: launchPos,
      velocity: Vec3.scale(fwd, launchSpeed),
      speed: launchSpeed,
      maxSpeed: 590,
      turnRate: 2.55,
      age: 0,
      maxAge: 8.5,
      smokeAcc: 0
    });

    if (!isEnemy) {
      this.audio.playMissileLaunch();
    } else if (target === this.player) {
      this.audio.playIncomingWarning();
    }
  }

  deployFlare(actor) {
    if (!actor.alive || actor.flaresLeft <= 0 || actor.flareCooldown > 0) return;
    actor.flaresLeft--;
    actor.flareCooldown = 0.65;

    const up = actor.body.getUp();
    const right = actor.body.getRight();

    for (const side of [-1, 1]) {
      const flareObj = {
        owner: actor,
        position: Vec3.clone(actor.body.position),
        velocity: Vec3.add(
          actor.body.velocity,
          Vec3.add(Vec3.scale(right, side * 18), Vec3.scale(up, -22))
        ),
        age: 0,
        maxAge: 3.4
      };
      this.flares.push(flareObj);

      // Chance to spoof incoming IR missiles locked onto this actor
      for (const m of this.missiles) {
        if (m.target === actor && Math.random() < 0.62) {
          m.target = { alive: true, isFlare: true, body: { position: flareObj.position, velocity: flareObj.velocity } };
          m.flareRef = flareObj;
        }
      }
    }

    if (!actor.isEnemy) {
      this.showBanner(`FLARES DEPLOYED (${actor.flaresLeft} LEFT)`, 1300);
    }
  }

  stepBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.bullets.splice(i, 1);
        continue;
      }

      const prevPos = Vec3.clone(b.position);
      b.velocity.y -= 9.81 * dt;
      b.position = Vec3.addScaled(b.position, b.velocity, dt);

      // Sea / terrain hit
      const terrH = Math.max(0, sampleTerrainHeight(b.position.x, b.position.z));
      if (b.position.y <= terrH) {
        this.spawnImpactSparks(b.position, 4);
        this.bullets.splice(i, 1);
        continue;
      }

      // Hit check against aircraft using segment-point distance
      const candidates = b.isEnemy ? [this.player] : this.enemies;
      let hit = false;
      for (let c = 0; c < candidates.length; c++) {
        const target = candidates[c];
        if (!target.alive) continue;
        const hitRadius = target.isEnemy ? 11.5 : 8.5;
        if (this.pointSegmentDistSq(target.body.position, prevPos, b.position) <= hitRadius * hitRadius) {
          this.applyDamage(target, b.damage, b.position, !b.isEnemy);
          hit = true;
          break;
        }
      }
      if (hit) {
        this.bullets.splice(i, 1);
      }
    }
  }

  stepMissiles(dt) {
    this.incomingMissileAlert = false;

    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.spawnExplosion(m.position, 0.45);
        this.missiles.splice(i, 1);
        continue;
      }

      if (m.target === this.player && this.player.alive) {
        this.incomingMissileAlert = true;
      }

      if (m.flareRef) {
        if (m.flareRef.age >= m.flareRef.maxAge) {
          m.target = null;
        } else {
          m.target.body.position = m.flareRef.position;
          m.target.body.velocity = m.flareRef.velocity;
        }
      }

      m.speed = Math.min(m.maxSpeed, m.speed + 190 * dt);
      let dir = Vec3.normalizeSafe(m.velocity);

      // Lead homing guidance
      if (m.target && m.target.alive) {
        const toTgt = Vec3.sub(m.target.body.position, m.position);
        const dist = Vec3.length(toTgt);
        const tInt = Math.min(1.6, dist / Math.max(150, m.speed));
        const intercept = Vec3.addScaled(m.target.body.position, m.target.body.velocity, tInt * 0.75);
        const desired = Vec3.normalizeSafe(Vec3.sub(intercept, m.position));

        // Only track if target remains in forward 75-degree gimbal cone
        if (Vec3.dot(dir, desired) > 0.25) {
          const maxTurn = m.turnRate * dt;
          dir = Vec3.normalizeSafe(Vec3.lerp(dir, desired, Math.min(1, maxTurn * 2.2)));
        } else {
          m.target = null; // Gimbal limit exceeded (dodged!)
        }
      }

      const prevPos = Vec3.clone(m.position);
      m.velocity = Vec3.scale(dir, m.speed);
      m.position = Vec3.addScaled(m.position, m.velocity, dt);

      // Dense white missile smoke trail
      m.smokeAcc += dt;
      while (m.smokeAcc >= 0.016) {
        m.smokeAcc -= 0.016;
        this.particles.push({
          position: Vec3.clone(m.position),
          velocity: { x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 },
          size: 2.1,
          growth: 2.6,
          r: 0.90, g: 0.92, b: 0.94,
          alpha: 0.52,
          age: 0,
          maxAge: 1.45,
          additive: false
        });
      }

      // Ground detonation
      const terrH = Math.max(0, sampleTerrainHeight(m.position.x, m.position.z));
      if (m.position.y <= terrH) {
        this.spawnExplosion(m.position, 0.85);
        this.missiles.splice(i, 1);
        continue;
      }

      // Proximity warhead detonation against opposing aircraft
      const candidates = m.isEnemy ? [this.player] : this.enemies;
      let detonated = false;
      for (let c = 0; c < candidates.length; c++) {
        const tgt = candidates[c];
        if (!tgt.alive) continue;
        const proxRadius = tgt.isEnemy ? 19.0 : 15.0;
        if (this.pointSegmentDistSq(tgt.body.position, prevPos, m.position) <= proxRadius * proxRadius) {
          this.spawnExplosion(tgt.body.position, 1.0);
          this.applyDamage(tgt, 78, tgt.body.position, !m.isEnemy);
          detonated = true;
          break;
        }
      }
      if (detonated) {
        this.missiles.splice(i, 1);
      }
    }
  }

  stepFlares(dt) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.age += dt;
      if (f.age >= f.maxAge) {
        this.flares.splice(i, 1);
        continue;
      }
      f.velocity.y -= 9.81 * 0.7 * dt;
      f.velocity = Vec3.scale(f.velocity, 1 - 0.35 * dt);
      f.position = Vec3.addScaled(f.position, f.velocity, dt);

      if (Math.random() < 0.55) {
        this.particles.push({
          position: Vec3.clone(f.position),
          velocity: { x: (Math.random() - 0.5) * 3, y: 2, z: (Math.random() - 0.5) * 3 },
          size: 1.6,
          growth: 2.2,
          r: 0.95, g: 0.90, b: 0.82,
          alpha: 0.45,
          age: 0,
          maxAge: 0.9,
          additive: false
        });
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

  emitAircraftParticles(actor, dt) {
    const tel = actor.body.telemetry;
    const right = actor.body.getRight();
    const fwd = actor.body.getForward();

    // High-G or High-AoA Wingtip Vortex Contrails
    if (tel.gLoad > 3.2 || Math.abs(tel.aoaDeg) > 10.5 || tel.altitude > 5200) {
      actor.vortexAcc += dt;
      if (actor.vortexAcc >= 0.022) {
        actor.vortexAcc = 0;
        const span = actor.body.spec.id === 'DeltaInterceptor' ? 6.0 : 6.9;
        const zBack = actor.body.spec.id === 'VintageProp' ? -0.3 : -4.1;
        for (const s of [-1, 1]) {
          const tipPos = Vec3.add(
            Vec3.addScaled(actor.body.position, right, s * span),
            Vec3.scale(fwd, zBack)
          );
          this.particles.push({
            position: tipPos,
            velocity: Vec3.scale(actor.body.velocity, 0.08),
            size: 0.72,
            growth: 1.8,
            r: 0.92, g: 0.96, b: 1.0,
            alpha: Math.min(0.42, (Math.abs(tel.aoaDeg) / 28) * 0.42 + 0.12),
            age: 0,
            maxAge: 0.55,
            additive: false
          });
        }
      }
    }

    // Dark smoke trail when hull damaged below 50%
    const hpRatio = actor.hp / actor.body.spec.maxHp;
    if (hpRatio < 0.52) {
      actor.smokeAcc += dt;
      if (actor.smokeAcc >= 0.03) {
        actor.smokeAcc = 0;
        const tailPos = Vec3.addScaled(actor.body.position, fwd, -5.5);
        this.particles.push({
          position: tailPos,
          velocity: { x: (Math.random() - 0.5) * 6, y: 3 + Math.random() * 4, z: (Math.random() - 0.5) * 6 },
          size: 2.2,
          growth: 3.1,
          r: hpRatio < 0.25 ? 0.25 : 0.35,
          g: 0.22,
          b: 0.20,
          alpha: 0.65,
          age: 0,
          maxAge: 1.6,
          additive: false
        });
      }
    }
  }

  checkTerrainCollision(actor) {
    if (!actor.alive) return;
    const pos = actor.body.position;
    const groundY = Math.max(0, sampleTerrainHeight(pos.x, pos.z));
    if (pos.y <= groundY + 2.5) {
      this.destroyActor(actor, false);
    }
  }

  applyDamage(target, amount, hitPos, byPlayer) {
    if (!target.alive) return;
    target.hp -= amount;
    target.hitFlash = 1.0;
    this.spawnImpactSparks(hitPos, 7);

    if (byPlayer) {
      this.score += Math.round(amount * 5);
      this.audio.playHitConfirm();
    }

    if (target.hp <= 0) {
      this.destroyActor(target, byPlayer);
    }
    this.updateTopChips();
  }

  destroyActor(actor, creditedToPlayer) {
    if (!actor.alive) return;
    actor.alive = false;
    actor.hp = 0;
    this.spawnExplosion(actor.body.position, 1.5);
    this.audio.playExplosion(actor === this.player ? 1.5 : 1.1);

    if (actor.isEnemy) {
      if (creditedToPlayer) {
        this.kills++;
        this.score += 500 * this.wave;
        this.showBanner(`SPLASH ONE — ${actor.callsign} DOWN (+${500 * this.wave})`, 2400);
      }
      if (this.lockedTarget === actor) {
        this.cycleTarget();
      }
    } else {
      this.showBanner('AIRCRAFT DESTROYED', 3000);
      setTimeout(() => {
        if (!this.player.alive) this.setPaused(true);
      }, 1400);
    }
    this.updateTopChips();
  }

  spawnImpactSparks(pos, count = 6) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        position: Vec3.clone(pos),
        velocity: {
          x: (Math.random() - 0.5) * 65,
          y: (Math.random() - 0.5) * 65,
          z: (Math.random() - 0.5) * 65
        },
        size: 1.3,
        growth: 0.6,
        r: 1.0, g: 0.78, b: 0.28,
        alpha: 0.95,
        age: 0,
        maxAge: 0.35 + Math.random() * 0.2,
        additive: true
      });
    }
  }

  spawnExplosion(pos, scale = 1.0) {
    // Bright additive fireball core
    for (let i = 0; i < 22; i++) {
      const spd = (15 + Math.random() * 75) * scale;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      this.particles.push({
        position: Vec3.clone(pos),
        velocity: {
          x: Math.sin(phi) * Math.cos(theta) * spd,
          y: Math.cos(phi) * spd,
          z: Math.sin(phi) * Math.sin(theta) * spd
        },
        size: (5.5 + Math.random() * 6.5) * scale,
        growth: 2.2,
        r: 1.0,
        g: 0.45 + Math.random() * 0.45,
        b: 0.12,
        alpha: 0.95,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.45,
        additive: true
      });
    }
    // Billowing dark smoke cloud
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        position: Vec3.clone(pos),
        velocity: {
          x: (Math.random() - 0.5) * 42 * scale,
          y: (8 + Math.random() * 28) * scale,
          z: (Math.random() - 0.5) * 42 * scale
        },
        size: (7 + Math.random() * 7) * scale,
        growth: 2.8,
        r: 0.18, g: 0.17, b: 0.17,
        alpha: 0.72,
        age: 0,
        maxAge: 1.6 + Math.random() * 0.9,
        additive: false
      });
    }
  }

  pointSegmentDistSq(p, a, b) {
    const ab = Vec3.sub(b, a);
    const ap = Vec3.sub(p, a);
    const abLenSq = Vec3.lengthSq(ab);
    if (abLenSq < 1e-6) return Vec3.lengthSq(ap);
    const t = Math.max(0, Math.min(1, Vec3.dot(ap, ab) / abLenSq));
    const closest = Vec3.addScaled(a, ab, t);
    return Vec3.lengthSq(Vec3.sub(p, closest));
  }

  updateCamera(dt) {
    const body = this.player.body;

    if (!this.inFlight) {
      // Dramatic cinematic hangar camera looking slightly back/side at orbiting fighter
      const fwd = body.getForward();
      const right = body.getRight();
      this.camera.pos = Vec3.add(
        Vec3.addScaled(body.position, fwd, -19),
        Vec3.add(Vec3.scale(right, 10), { x: 0, y: 5.5, z: 0 })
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
        Vec3.addScaled(body.position, fwd, 2.2),
        Vec3.scale(up, 0.85)
      );
      this.camera.forward = fwd;
      this.camera.up = up;
      this.fovDeg = 68;
    } else {
      // Smooth spring-lagged chase orientation so high-G rolls and afterburner surges feel visceral
      const followRate = this.cameraMode === 'tactical' ? 4.5 : 7.5;
      this.camera.smoothOrientation = Quat.slerp(
        this.camera.smoothOrientation,
        body.orientation,
        Math.min(1, dt * followRate)
      );

      const camFwd = Quat.transformVec3({ x: 0, y: 0, z: 1 }, this.camera.smoothOrientation);
      const camUp = Quat.transformVec3({ x: 0, y: 1, z: 0 }, this.camera.smoothOrientation);

      const backDist = (this.cameraMode === 'tactical' ? 32 : 20.5) + this.player.throttle * 3.5;
      const upOffset = this.cameraMode === 'tactical' ? 7.8 : 4.8;

      const desiredPos = Vec3.add(
        Vec3.addScaled(body.position, camFwd, -backDist),
        Vec3.scale(camUp, upOffset)
      );
      const minCamY = Math.max(2.5, sampleTerrainHeight(desiredPos.x, desiredPos.z) + 3.0);
      if (desiredPos.y < minCamY) desiredPos.y = minCamY;

      this.camera.pos = desiredPos;
      const lookAhead = Vec3.addScaled(body.position, body.getForward(), 14);
      this.camera.forward = Vec3.normalizeSafe(Vec3.sub(lookAhead, desiredPos));
      this.camera.up = Vec3.lerp(camUp, { x: 0, y: 1, z: 0 }, this.cameraMode === 'tactical' ? 0.35 : 0.12);
      this.fovDeg = 62 + Math.min(10, (body.telemetry.speed / 300) * 8);
    }
  }

  updateTelemetryDOM() {
    if (!this.showTelemetry || !this.inFlight) return;
    const tel = this.player.body.telemetry;
    document.getElementById('tel-lift').textContent = `${(tel.liftNewtons / 1000).toFixed(1)} kN`;
    document.getElementById('tel-drag').textContent = `${(tel.dragNewtons / 1000).toFixed(1)} kN`;
    document.getElementById('tel-thrust').textContent = `${(tel.thrustNewtons / 1000).toFixed(1)} kN`;
    document.getElementById('tel-rho').textContent = `${tel.airDensity.toFixed(3)} kg/m³`;
    document.getElementById('tel-aoa').textContent = `${tel.aoaDeg.toFixed(1)}° / ${this.player.body.spec.stallAngleDeg}°`;
  }
}

const bootAerialCombatGame = () => {
  try {
    window.__aerialGame = new AerialCombatGame();
  } catch (err) {
    console.error('Failed to boot AerialCombatGame:', err);
  }
};

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', bootAerialCombatGame);
} else {
  bootAerialCombatGame();
}
