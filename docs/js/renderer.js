// Hardware-accelerated WebGL 3D Sandbox Flight Renderer + Automatic 60fps Software 3D Fallback
import { Vec3, Quat, Mat4 } from './math3d.js';
import {
  buildBushPropMesh,
  buildSailplaneMesh,
  buildVintagePropMesh,
  buildPropellerRotorMesh,
  buildModernJetMesh,
  buildDeltaJetMesh,
  buildLandingGearMesh,
  buildAfterburnerPlumeMesh,
  buildAircraftCarrierMesh,
  buildSkyRingMesh,
  buildHotAirBalloonMesh,
  buildArchipelagoTerrainMesh,
  buildAirfieldsDetailMesh,
  buildOceanMesh,
  buildCloudDeckMesh
} from './meshes.js';
import { sampleTerrainHeight, SANDBOX_LOCATIONS } from './physics.js';

export const TIME_PRESETS = {
  dawn: {
    sunDir: Vec3.normalize({ x: 0.72, y: 0.16, z: 0.67 }),
    zenith: [0.11, 0.24, 0.48],
    horizon: [0.92, 0.58, 0.38],
    nadir: [0.06, 0.14, 0.24],
    sunColor: [1.05, 0.76, 0.50],
    ambientSky: [0.34, 0.36, 0.48],
    fog: [0.78, 0.56, 0.46],
    lights: 0.75
  },
  noon: {
    sunDir: Vec3.normalize({ x: 0.46, y: 0.62, z: 0.63 }),
    zenith: [0.10, 0.34, 0.65],
    horizon: [0.60, 0.78, 0.92],
    nadir: [0.06, 0.19, 0.30],
    sunColor: [1.02, 0.97, 0.88],
    ambientSky: [0.38, 0.48, 0.58],
    fog: [0.58, 0.76, 0.90],
    lights: 0.0
  },
  sunset: {
    sunDir: Vec3.normalize({ x: -0.74, y: 0.11, z: 0.66 }),
    zenith: [0.09, 0.15, 0.34],
    horizon: [0.96, 0.44, 0.24],
    nadir: [0.05, 0.10, 0.18],
    sunColor: [1.08, 0.60, 0.32],
    ambientSky: [0.32, 0.26, 0.36],
    fog: [0.76, 0.44, 0.34],
    lights: 0.88
  },
  night: {
    sunDir: Vec3.normalize({ x: -0.35, y: 0.72, z: -0.60 }), // Moonlight direction
    zenith: [0.02, 0.04, 0.10],
    horizon: [0.06, 0.12, 0.22],
    nadir: [0.01, 0.03, 0.07],
    sunColor: [0.34, 0.44, 0.62],
    ambientSky: [0.11, 0.15, 0.24],
    fog: [0.06, 0.11, 0.20],
    lights: 1.0
  }
};

/**
 * Time-of-day palette adjusted for the weather: fog (env.visibilityM) thickens the distance fog,
 * greys it, and washes the sky and sun toward it. Adds fogDensity and fogMax for the shaders.
 */
function weatherPalette(base, env) {
  const vis = env && env.visibilityM > 0 ? env.visibilityM : 0;
  if (!vis) return { ...base, fogDensity: 0.000056, fogMax: 0.94 };
  const lum = base.fog[0] * 0.3 + base.fog[1] * 0.59 + base.fog[2] * 0.11;
  const fog = base.fog.map((c) => c + (lum * 1.02 - c) * 0.6);
  const toward = (col, k) => col.map((c, i) => c + (fog[i] - c) * k);
  return {
    ...base,
    fog,
    zenith: toward(base.zenith, 0.85),
    horizon: toward(base.horizon, 0.97),
    nadir: toward(base.nadir, 0.9),
    sunColor: base.sunColor.map((c) => c * 0.55),
    fogDensity: 3.0 / vis,   // ~95% fogged at the visibility distance
    fogMax: 0.995
  };
}

function buildRunwayLightsList() {
  const lights = [];
  // 1. Emerald Bay Main Runway Edge + Approach Threshold Lights
  for (let z = -840; z <= 840; z += 70) {
    const isThreshold = Math.abs(z) === 840;
    const col = isThreshold ? [0.25, 1.0, 0.48] : [1.0, 0.94, 0.78];
    lights.push({ pos: { x: -46, y: 29.0, z }, col, size: 2.2 });
    lights.push({ pos: { x: 46, y: 29.0, z }, col, size: 2.2 });
  }
  // Approach rabbit lead-in lights on South (-Z) end
  for (let z = -1240; z <= -900; z += 68) {
    const h = Math.max(2, sampleTerrainHeight(0, z) + 2.0);
    lights.push({ pos: { x: 0, y: h, z }, col: [1.0, 0.75, 0.28], size: 2.6 });
  }
  // 2. Carrier Flight Deck Edge & Optical Glideslope Lights
  const c = SANDBOX_LOCATIONS.carrier;
  for (let z = -155; z <= 155; z += 31) {
    lights.push({ pos: { x: c.x - 39, y: 22.8, z: c.z + z }, col: [0.35, 0.78, 1.0], size: 1.8 });
    lights.push({ pos: { x: c.x + 39, y: 22.8, z: c.z + z }, col: [1.0, 0.72, 0.24], size: 1.8 });
  }
  // 3. North Peak Mountain Strip flares
  for (let z = 8050; z <= 8850; z += 80) {
    lights.push({ pos: { x: -42, y: 921.2, z }, col: [1.0, 0.68, 0.22], size: 2.1 });
    lights.push({ pos: { x: 42, y: 921.2, z }, col: [1.0, 0.68, 0.22], size: 2.1 });
  }
  return lights;
}

const SKY_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}
`;

const SKY_FS = `
precision mediump float;
varying vec2 vUv;
uniform vec3 uCamForward;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalfFov;
uniform float uAspect;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uNadir;
uniform vec3 uSunColor;
uniform float uAltitudeFactor;

void main() {
  vec3 dir = normalize(
    uCamForward +
    uCamRight * (vUv.x * uTanHalfFov * uAspect) +
    uCamUp * (vUv.y * uTanHalfFov)
  );

  float y = clamp(dir.y, -1.0, 1.0);
  vec3 zenith = mix(uZenith, uZenith * 0.35, uAltitudeFactor);
  vec3 horizon = mix(uHorizon, uHorizon * 0.72, uAltitudeFactor * 0.6);

  vec3 col;
  if (y >= 0.0) {
    float t = pow(1.0 - y, 2.8);
    col = mix(zenith, horizon, t);
  } else {
    float t = pow(clamp(-y * 3.5, 0.0, 1.0), 0.75);
    col = mix(horizon, uNadir, t);
  }

  float sunAmt = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * pow(sunAmt, 7.0) * 0.34;
  col += vec3(1.0, 0.97, 0.88) * smoothstep(0.9985, 0.9996, sunAmt);

  gl_FragColor = vec4(col, 1.0);
}
`;

const LIT_VS = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mediump float uIsOcean;
uniform mediump float uTime;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;

void main() {
  vec4 wp = uModel * vec4(aPosition, 1.0);
  if (uIsOcean > 0.5) {
    float swell = sin(wp.x * 0.012 + uTime * 1.4) * cos(wp.z * 0.011 + uTime * 1.1) * 1.6;
    wp.y += swell;
  }
  vWorldPos = wp.xyz;
  vNormal = normalize((uModel * vec4(aNormal, 0.0)).xyz);
  vColor = aColor;
  gl_Position = uViewProj * wp;
}
`;

const LIT_FS = `
precision mediump float;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientSky;
uniform vec3 uFogColor;
uniform float uIsOcean;
uniform float uUnlit;
uniform float uAlpha;
uniform float uTime;
uniform float uFogDensity;
uniform float uFogMax;

void main() {
  if (uUnlit > 0.5) {
    gl_FragColor = vec4(vColor, uAlpha);
    return;
  }

  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);

  if (uIsOcean > 0.5) {
    float nx = cos(vWorldPos.x * 0.045 + uTime * 2.1) * 0.07;
    float nz = sin(vWorldPos.z * 0.041 - uTime * 1.8) * 0.07;
    N = normalize(vec3(nx, 1.0, nz));
  }

  float NdotL = max(dot(N, uSunDir), 0.0);
  float skyHemisphere = N.y * 0.5 + 0.5;
  vec3 ambient = mix(uAmbientSky * 0.42, uAmbientSky, skyHemisphere);

  vec3 lit = vColor * (ambient + uSunColor * NdotL * 0.86);

  vec3 H = normalize(uSunDir + V);
  float specPower = uIsOcean > 0.5 ? 64.0 : 26.0;
  float specStrength = uIsOcean > 0.5 ? 0.65 : 0.22;
  float spec = pow(max(dot(N, H), 0.0), specPower) * specStrength;
  lit += uSunColor * spec;

  if (uIsOcean > 0.5) {
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    lit = mix(lit, uFogColor * 0.88, fresnel * 0.55);
  }

  float dist = length(vWorldPos - uCamPos);
  float fogAmt = 1.0 - exp(-dist * uFogDensity);
  vec3 finalCol = mix(lit, uFogColor, clamp(fogAmt, 0.0, uFogMax));

  gl_FragColor = vec4(finalCol, uAlpha);
}
`;

const FX_VS = `
attribute vec3 aPos;
attribute vec4 aCol;
attribute vec2 aUv;
uniform mat4 uViewProj;
varying vec4 vCol;
varying vec2 vUv;
void main() {
  vCol = aCol;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const FX_FS = `
precision mediump float;
varying vec4 vCol;
varying vec2 vUv;
void main() {
  // Billboards carry corner coords in [-1, 1]: fade to a soft round puff. Streaks pass (0, 0) and stay solid.
  float r = length(vUv);
  if (r >= 1.0) discard;
  gl_FragColor = vec4(vCol.rgb, vCol.a * (1.0 - smoothstep(0.35, 1.0, r)));
}
`;

function compileProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile failed: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error('Program link failed: ' + gl.getProgramInfoLog(prog));
  }
  return prog;
}

function uploadStaticMesh(gl, meshData) {
  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, meshData.positions, gl.STATIC_DRAW);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, meshData.normals, gl.STATIC_DRAW);

  const colBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, meshData.colors, gl.STATIC_DRAW);

  return { posBuf, normBuf, colBuf, vertexCount: meshData.vertexCount };
}

class WebGLFlightRenderer {
  constructor(canvas, gl) {
    this.canvas = canvas;
    this.gl = gl;

    this.projMat = Mat4.create();
    this.viewMat = Mat4.create();
    this.viewProjMat = Mat4.create();
    this.modelMat = Mat4.create();
    this.identityMat = Mat4.create();
    this.runwayLights = buildRunwayLightsList();

    this.skyProg = compileProgram(gl, SKY_VS, SKY_FS);
    this.litProg = compileProgram(gl, LIT_VS, LIT_FS);
    this.fxProg = compileProgram(gl, FX_VS, FX_FS);

    this.skyQuadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1
    ]), gl.STATIC_DRAW);

    this.fxPosBuf = gl.createBuffer();
    this.fxColBuf = gl.createBuffer();
    this.fxUvBuf = gl.createBuffer();
    this.maxFxVerts = 16000;
    this.fxPositions = new Float32Array(this.maxFxVerts * 3);
    this.fxColors = new Float32Array(this.maxFxVerts * 4);
    this.fxUvs = new Float32Array(this.maxFxVerts * 2);

    this.meshes = {
      terrain: uploadStaticMesh(gl, buildArchipelagoTerrainMesh()),
      airfields: uploadStaticMesh(gl, buildAirfieldsDetailMesh()),
      ocean: uploadStaticMesh(gl, buildOceanMesh()),
      carrier: uploadStaticMesh(gl, buildAircraftCarrierMesh()),
      clouds: uploadStaticMesh(gl, buildCloudDeckMesh()),
      rotor: uploadStaticMesh(gl, buildPropellerRotorMesh()),
      gearStd: uploadStaticMesh(gl, buildLandingGearMesh(false)),
      gearTundra: uploadStaticMesh(gl, buildLandingGearMesh(true)),
      plumeTwin: uploadStaticMesh(gl, buildAfterburnerPlumeMesh(true)),
      plumeSingle: uploadStaticMesh(gl, buildAfterburnerPlumeMesh(false)),
      ringActive: uploadStaticMesh(gl, buildSkyRingMesh(false)),
      ringDone: uploadStaticMesh(gl, buildSkyRingMesh(true)),
      balloons: [
        uploadStaticMesh(gl, buildHotAirBalloonMesh(0)),
        uploadStaticMesh(gl, buildHotAirBalloonMesh(1)),
        uploadStaticMesh(gl, buildHotAirBalloonMesh(2))
      ],
      player: {
        BushProp: uploadStaticMesh(gl, buildBushPropMesh(false)),
        VintageProp: uploadStaticMesh(gl, buildVintagePropMesh(false)),
        ModernJet: uploadStaticMesh(gl, buildModernJetMesh(false)),
        DeltaInterceptor: uploadStaticMesh(gl, buildDeltaJetMesh(false)),
        Sailplane: uploadStaticMesh(gl, buildSailplaneMesh(false))
      },
      wingman: {
        BushProp: uploadStaticMesh(gl, buildBushPropMesh(true)),
        VintageProp: uploadStaticMesh(gl, buildVintagePropMesh(true)),
        ModernJet: uploadStaticMesh(gl, buildModernJetMesh(true)),
        DeltaInterceptor: uploadStaticMesh(gl, buildDeltaJetMesh(true)),
        Sailplane: uploadStaticMesh(gl, buildSailplaneMesh(true))
      }
    };

    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr || 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  renderScene(state, timeSec) {
    this.resize();
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const aspect = w / Math.max(1, h);
    const fovRad = (state.fovDeg || 64) * (Math.PI / 180);

    const pal = weatherPalette(TIME_PRESETS[state.timeOfDay] || TIME_PRESETS.noon, state.env);
    const camPos = state.camera.pos;
    const camTarget = Vec3.add(camPos, state.camera.forward);
    const camRight = Vec3.normalizeSafe(Vec3.cross(state.camera.forward, state.camera.up), { x: -1, y: 0, z: 0 });
    const orthoUp = Vec3.normalizeSafe(Vec3.cross(camRight, state.camera.forward), { x: 0, y: 1, z: 0 });

    Mat4.perspective(this.projMat, fovRad, aspect, 1.5, 42000.0);
    Mat4.lookAt(this.viewMat, camPos, camTarget, orthoUp);
    Mat4.multiply(this.viewProjMat, this.projMat, this.viewMat);

    const altFactor = Math.max(0, Math.min(1, camPos.y / 9500));

    // 1. SKY DOME
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.skyProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyQuadBuf);
    const skyPosLoc = gl.getAttribLocation(this.skyProg, 'aPos');
    gl.enableVertexAttribArray(skyPosLoc);
    gl.vertexAttribPointer(skyPosLoc, 2, gl.FLOAT, false, 0, 0);

    gl.uniform3f(gl.getUniformLocation(this.skyProg, 'uCamForward'), state.camera.forward.x, state.camera.forward.y, state.camera.forward.z);
    gl.uniform3f(gl.getUniformLocation(this.skyProg, 'uCamRight'), camRight.x, camRight.y, camRight.z);
    gl.uniform3f(gl.getUniformLocation(this.skyProg, 'uCamUp'), orthoUp.x, orthoUp.y, orthoUp.z);
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uTanHalfFov'), Math.tan(fovRad * 0.5));
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uAspect'), aspect);
    gl.uniform3f(gl.getUniformLocation(this.skyProg, 'uSunDir'), pal.sunDir.x, pal.sunDir.y, pal.sunDir.z);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uZenith'), pal.zenith);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uHorizon'), pal.horizon);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uNadir'), pal.nadir);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSunColor'), pal.sunColor);
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uAltitudeFactor'), altFactor);

    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(skyPosLoc);

    // 2. OPAQUE 3D WORLD, CARRIER, RINGS, BALLOONS & AIRCRAFT
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.litProg);

    const locVP = gl.getUniformLocation(this.litProg, 'uViewProj');
    const locModel = gl.getUniformLocation(this.litProg, 'uModel');
    const locCamPos = gl.getUniformLocation(this.litProg, 'uCamPos');
    const locSun = gl.getUniformLocation(this.litProg, 'uSunDir');
    const locSunCol = gl.getUniformLocation(this.litProg, 'uSunColor');
    const locAmb = gl.getUniformLocation(this.litProg, 'uAmbientSky');
    const locFog = gl.getUniformLocation(this.litProg, 'uFogColor');
    const locOcean = gl.getUniformLocation(this.litProg, 'uIsOcean');
    const locUnlit = gl.getUniformLocation(this.litProg, 'uUnlit');
    const locAlpha = gl.getUniformLocation(this.litProg, 'uAlpha');
    const locTime = gl.getUniformLocation(this.litProg, 'uTime');

    gl.uniformMatrix4fv(locVP, false, this.viewProjMat);
    gl.uniform3f(locCamPos, camPos.x, camPos.y, camPos.z);
    gl.uniform3f(locSun, pal.sunDir.x, pal.sunDir.y, pal.sunDir.z);
    gl.uniform3fv(locSunCol, pal.sunColor);
    gl.uniform3fv(locAmb, pal.ambientSky);
    gl.uniform3fv(locFog, pal.fog);
    gl.uniform1f(locTime, timeSec);
    gl.uniform1f(gl.getUniformLocation(this.litProg, 'uFogDensity'), pal.fogDensity);
    gl.uniform1f(gl.getUniformLocation(this.litProg, 'uFogMax'), pal.fogMax);
    gl.uniform1f(locUnlit, 0.0);
    gl.uniform1f(locAlpha, 1.0);

    const snapX = Math.floor(camPos.x / 2000) * 2000;
    const snapZ = Math.floor(camPos.z / 2000) * 2000;
    Mat4.fromRotationTranslationScale(this.modelMat, Quat.identity(), { x: snapX, y: 0, z: snapZ }, 1.0);
    gl.uniform1f(locOcean, 1.0);
    this.drawLitMesh(this.meshes.ocean, locModel, this.modelMat);

    gl.uniform1f(locOcean, 0.0);
    this.drawLitMesh(this.meshes.terrain, locModel, this.identityMat);
    this.drawLitMesh(this.meshes.airfields, locModel, this.identityMat);
    this.drawLitMesh(this.meshes.carrier, locModel, this.identityMat);

    // Scenic Hot-Air Balloons
    for (let i = 0; i < state.balloons.length; i++) {
      const bal = state.balloons[i];
      const bobY = bal.position.y + Math.sin(timeSec * 0.7 + i) * 6.0;
      Mat4.fromRotationTranslationScale(this.modelMat, Quat.identity(), { x: bal.position.x, y: bobY, z: bal.position.z }, 1.25);
      this.drawLitMesh(this.meshes.balloons[i % this.meshes.balloons.length], locModel, this.modelMat);
    }

    // Aerobatic Sky Rings (when enabled)
    if (state.ringsEnabled) {
      gl.uniform1f(locUnlit, 1.0);
      for (let i = 0; i < state.rings.length; i++) {
        const ring = state.rings[i];
        const pulse = (i === state.nextRingIndex && !ring.passed) ? (1.0 + 0.07 * Math.sin(timeSec * 5.0)) : 0.88;
        Mat4.fromRotationTranslationScale(this.modelMat, ring.orientation, ring.position, pulse);
        this.drawLitMesh(ring.passed ? this.meshes.ringDone : this.meshes.ringActive, locModel, this.modelMat);
      }
      gl.uniform1f(locUnlit, 0.0);
    }

    // Player & Formation Wingmen Aircraft
    const renderAircraft = (actor, isWingman) => {
      const specId = actor.body.spec.id;
      const meshBank = isWingman ? this.meshes.wingman : this.meshes.player;
      const mesh = meshBank[specId] || meshBank.ModernJet;

      Mat4.fromRotationTranslationScale(this.modelMat, actor.body.orientation, actor.body.position, 1.0);
      this.drawLitMesh(mesh, locModel, this.modelMat);

      if (actor.body.gearDown) {
        const gMesh = specId === 'BushProp' ? this.meshes.gearTundra : this.meshes.gearStd;
        this.drawLitMesh(gMesh, locModel, this.modelMat);
      }

      if (specId === 'VintageProp' || specId === 'BushProp') {
        const spinQ = Quat.multiply(
          actor.body.orientation,
          Quat.fromAxisAngle({ x: 0, y: 0, z: 1 }, actor.propAngle || (timeSec * 36))
        );
        Mat4.fromRotationTranslationScale(this.modelMat, spinQ, actor.body.position, specId === 'BushProp' ? 0.92 : 1.0);
        this.drawLitMesh(this.meshes.rotor, locModel, this.modelMat);
      } else if ((specId === 'ModernJet' || specId === 'DeltaInterceptor') && actor.throttle > 0.78) {
        const abScale = 0.55 + ((actor.throttle - 0.78) / 0.22) * (0.55 + 0.12 * Math.sin(timeSec * 55));
        Mat4.fromRotationTranslationScale(this.modelMat, actor.body.orientation, actor.body.position, 1.0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.uniform1f(locUnlit, 1.0);
        gl.uniform1f(locAlpha, Math.min(0.92, abScale));
        const plume = specId === 'ModernJet' ? this.meshes.plumeTwin : this.meshes.plumeSingle;
        this.drawLitMesh(plume, locModel, this.modelMat);
        gl.uniform1f(locUnlit, 0.0);
        gl.uniform1f(locAlpha, 1.0);
        gl.disable(gl.BLEND);
      }
    };

    if (state.cameraMode !== 'cockpit') {
      renderAircraft(state.player, false);
    }
    for (let i = 0; i < state.wingmen.length; i++) {
      renderAircraft(state.wingmen[i], true);
    }

    // Ghost replay: see-through, and it never hides what is behind it
    if (state.ghost) {
      const g = state.ghost;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(locAlpha, 0.36);
      Mat4.fromRotationTranslationScale(this.modelMat, g.orientation, g.position, 1.0);
      this.drawLitMesh(this.meshes.wingman[g.specId] || this.meshes.wingman.ModernJet, locModel, this.modelMat);
      if (g.gearDown) this.drawLitMesh(g.specId === 'BushProp' ? this.meshes.gearTundra : this.meshes.gearStd, locModel, this.modelMat);
      gl.uniform1f(locAlpha, 1.0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // Translucent Cloud Deck
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(locAlpha, 0.84);
    this.drawLitMesh(this.meshes.clouds, locModel, this.identityMat);
    gl.uniform1f(locAlpha, 1.0);

    // 3. AIRSHOW SMOKE, CONTRALS, TRACERS & RUNWAY LIGHTS
    this.renderEffects(state, camRight, orthoUp, pal.lights);

    return this.viewProjMat;
  }

  drawLitMesh(mesh, locModel, modelMatrix) {
    const gl = this.gl;
    gl.uniformMatrix4fv(locModel, false, modelMatrix);

    const aPos = gl.getAttribLocation(this.litProg, 'aPosition');
    const aNorm = gl.getAttribLocation(this.litProg, 'aNormal');
    const aCol = gl.getAttribLocation(this.litProg, 'aColor');

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(aNorm);
    gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colBuf);
    gl.enableVertexAttribArray(aCol);
    gl.vertexAttribPointer(aCol, 3, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
  }

  renderEffects(state, camRight, camUp, nightLightAlpha) {
    const gl = this.gl;
    gl.useProgram(this.fxProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.fxProg, 'uViewProj'), false, this.viewProjMat);
    gl.depthMask(false);

    const aPos = gl.getAttribLocation(this.fxProg, 'aPos');
    const aCol = gl.getAttribLocation(this.fxProg, 'aCol');
    const aUv = gl.getAttribLocation(this.fxProg, 'aUv');

    const flushBatch = (mode, vertCount, additive) => {
      if (vertCount === 0) return;
      gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.fxPositions.subarray(0, vertCount * 3), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.fxColors.subarray(0, vertCount * 4), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aCol);
      gl.vertexAttribPointer(aCol, 4, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.fxUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.fxUvs.subarray(0, vertCount * 2), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

      gl.drawArrays(mode, 0, vertCount);
      // Leave no FX slot enabled: a stale array shorter than the next mesh makes that draw fail.
      gl.disableVertexAttribArray(aPos);
      gl.disableVertexAttribArray(aCol);
      gl.disableVertexAttribArray(aUv);
    };

    const pushVert = (idx, x, y, z, r, g, b, a, u = 0, v = 0) => {
      const p = idx * 3;
      const c = idx * 4;
      this.fxUvs[idx * 2] = u;
      this.fxUvs[idx * 2 + 1] = v;
      this.fxPositions[p] = x;
      this.fxPositions[p + 1] = y;
      this.fxPositions[p + 2] = z;
      this.fxColors[c] = r;
      this.fxColors[c + 1] = g;
      this.fxColors[c + 2] = b;
      this.fxColors[c + 3] = a;
    };

    const pushBillboard = (baseIdx, pos, size, r, g, b, a) => {
      const rx = camRight.x * size, ry = camRight.y * size, rz = camRight.z * size;
      const ux = camUp.x * size, uy = camUp.y * size, uz = camUp.z * size;

      pushVert(baseIdx, pos.x - rx - ux, pos.y - ry - uy, pos.z - rz - uz, r, g, b, a, -1, -1);
      pushVert(baseIdx + 1, pos.x + rx - ux, pos.y + ry - uy, pos.z + rz - uz, r, g, b, a, 1, -1);
      pushVert(baseIdx + 2, pos.x + rx + ux, pos.y + ry + uy, pos.z + rz + uz, r, g, b, a, 1, 1);
      pushVert(baseIdx + 3, pos.x - rx - ux, pos.y - ry - uy, pos.z - rz - uz, r, g, b, a, -1, -1);
      pushVert(baseIdx + 4, pos.x + rx + ux, pos.y + ry + uy, pos.z + rz + uz, r, g, b, a, 1, 1);
      pushVert(baseIdx + 5, pos.x - rx + ux, pos.y - ry + uy, pos.z - rz + uz, r, g, b, a, -1, 1);
      return baseIdx + 6;
    };

    // Alpha-blended Airshow Smoke Ribbons & Wingtip Contrails
    let vCount = 0;
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      if (pt.additive || vCount + 6 >= this.maxFxVerts) continue;
      const lifeRatio = 1.0 - pt.age / pt.maxAge;
      const size = pt.size * (1.0 + (1.0 - lifeRatio) * pt.growth);
      vCount = pushBillboard(vCount, pt.position, size, pt.r, pt.g, pt.b, pt.alpha * lifeRatio);
    }
    flushBatch(gl.TRIANGLES, vCount, false);

    // Additive Sparks, Fireworks, Cannon Tracers & Dusk/Night Runway Lights
    vCount = 0;
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      if (!pt.additive || vCount + 6 >= this.maxFxVerts) continue;
      const lifeRatio = 1.0 - pt.age / pt.maxAge;
      const size = pt.size * (0.7 + (1.0 - lifeRatio) * pt.growth);
      vCount = pushBillboard(vCount, pt.position, size, pt.r, pt.g, pt.b, pt.alpha * lifeRatio);
    }

    for (let i = 0; i < state.bullets.length; i++) {
      if (vCount + 6 >= this.maxFxVerts) break;
      const bul = state.bullets[i];
      const dir = Vec3.normalizeSafe(bul.velocity);
      const tail = Vec3.addScaled(bul.position, dir, -18.0);
      const side = Vec3.normalizeSafe(Vec3.cross(dir, state.camera.forward), camRight);
      const w = 0.34;
      pushVert(vCount, tail.x - side.x * w, tail.y - side.y * w, tail.z - side.z * w, 0.35, 1.0, 0.65, 0.15);
      pushVert(vCount + 1, tail.x + side.x * w, tail.y + side.y * w, tail.z + side.z * w, 0.35, 1.0, 0.65, 0.15);
      pushVert(vCount + 2, bul.position.x + side.x * w, bul.position.y + side.y * w, bul.position.z + side.z * w, 1, 0.98, 0.85, 0.95);
      pushVert(vCount + 3, tail.x - side.x * w, tail.y - side.y * w, tail.z - side.z * w, 0.35, 1.0, 0.65, 0.15);
      pushVert(vCount + 4, bul.position.x + side.x * w, bul.position.y + side.y * w, bul.position.z + side.z * w, 1, 0.98, 0.85, 0.95);
      pushVert(vCount + 5, bul.position.x - side.x * w, bul.position.y - side.y * w, bul.position.z - side.z * w, 1, 0.98, 0.85, 0.95);
      vCount += 6;
    }

    if (nightLightAlpha > 0.05) {
      for (let i = 0; i < this.runwayLights.length; i++) {
        if (vCount + 6 >= this.maxFxVerts) break;
        const rl = this.runwayLights[i];
        vCount = pushBillboard(vCount, rl.pos, rl.size, rl.col[0], rl.col[1], rl.col[2], nightLightAlpha);
      }
    }

    // PAPI glideslope lights: on day and night, colour set per frame by game.updateLandingAids()
    const papi = state.papiLights || [];
    for (let i = 0; i < papi.length; i++) {
      if (vCount + 6 >= this.maxFxVerts) break;
      const pl = papi[i];
      vCount = pushBillboard(vCount, pl.pos, pl.size, pl.col[0], pl.col[1], pl.col[2], 1.0);
    }

    flushBatch(gl.TRIANGLES, vCount, true);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

/**
 * High-speed Canvas 2D Software 3D Renderer fallback for headless/non-WebGL environments
 */
class SoftwareFlightRenderer {
  constructor(canvas) {
    let targetCanvas = canvas;
    let ctx = targetCanvas.getContext('2d');
    if (!ctx && targetCanvas.parentNode) {
      const fresh = targetCanvas.cloneNode(false);
      targetCanvas.parentNode.replaceChild(fresh, targetCanvas);
      targetCanvas = fresh;
      ctx = targetCanvas.getContext('2d');
    }
    this.canvas = targetCanvas;
    this.ctx = ctx;
    this.projMat = Mat4.create();
    this.viewMat = Mat4.create();
    this.viewProjMat = Mat4.create();
    this.runwayLights = buildRunwayLightsList();

    this.meshes = {
      airfields: buildAirfieldsDetailMesh(),
      carrier: buildAircraftCarrierMesh(),
      rotor: buildPropellerRotorMesh(),
      gearStd: buildLandingGearMesh(false),
      gearTundra: buildLandingGearMesh(true),
      plumeTwin: buildAfterburnerPlumeMesh(true),
      plumeSingle: buildAfterburnerPlumeMesh(false),
      ringActive: buildSkyRingMesh(false),
      ringDone: buildSkyRingMesh(true),
      balloons: [buildHotAirBalloonMesh(0), buildHotAirBalloonMesh(1), buildHotAirBalloonMesh(2)],
      player: {
        BushProp: buildBushPropMesh(false),
        VintageProp: buildVintagePropMesh(false),
        ModernJet: buildModernJetMesh(false),
        DeltaInterceptor: buildDeltaJetMesh(false),
        Sailplane: buildSailplaneMesh(false)
      },
      wingman: {
        BushProp: buildBushPropMesh(true),
        VintageProp: buildVintagePropMesh(true),
        ModernJet: buildModernJetMesh(true),
        DeltaInterceptor: buildDeltaJetMesh(true),
        Sailplane: buildSailplaneMesh(true)
      },
      terrain: this.buildCoarseTerrain()
    };
  }

  buildCoarseTerrain() {
    const tris = [];
    const half = 13500;
    const cells = 72;
    const step = (half * 2) / cells;
    for (let gz = 0; gz < cells; gz++) {
      const z0 = -half + gz * step;
      const z1 = z0 + step;
      for (let gx = 0; gx < cells; gx++) {
        const x0 = -half + gx * step;
        const x1 = x0 + step;
        const h00 = sampleTerrainHeight(x0, z0);
        const h10 = sampleTerrainHeight(x1, z0);
        const h01 = sampleTerrainHeight(x0, z1);
        const h11 = sampleTerrainHeight(x1, z1);
        if (h00 < -2 && h10 < -2 && h01 < -2 && h11 < -2) continue;

        const avgH = (h00 + h10 + h01 + h11) * 0.25;
        let col = [48, 96, 54];
        if (avgH < 18) col = [194, 178, 132];
        else if (avgH > 1250) col = [214, 224, 234];
        else if (avgH > 680) col = [94, 89, 82];

        const p00 = { x: x0, y: Math.max(0, h00), z: z0 };
        const p10 = { x: x1, y: Math.max(0, h10), z: z0 };
        const p01 = { x: x0, y: Math.max(0, h01), z: z1 };
        const p11 = { x: x1, y: Math.max(0, h11), z: z1 };
        tris.push({ a: p00, b: p01, c: p10, col });
        tris.push({ a: p10, b: p01, c: p11, col });
      }
    }
    return tris;
  }

  renderScene(state, timeSec) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const pal = weatherPalette(TIME_PRESETS[state.timeOfDay] || TIME_PRESETS.noon, state.env);
    const toCss = (rgb) => `rgb(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)})`;

    const ctx = this.ctx;
    const aspect = w / Math.max(1, h);
    const fovRad = (state.fovDeg || 64) * (Math.PI / 180);

    const camPos = state.camera.pos;
    const camFwd = Vec3.normalizeSafe(state.camera.forward);
    const camTarget = Vec3.add(camPos, camFwd);
    const camRight = Vec3.normalizeSafe(Vec3.cross(camFwd, state.camera.up), { x: -1, y: 0, z: 0 });
    const orthoUp = Vec3.normalizeSafe(Vec3.cross(camRight, camFwd), { x: 0, y: 1, z: 0 });

    Mat4.perspective(this.projMat, fovRad, aspect, 1.5, 42000.0);
    Mat4.lookAt(this.viewMat, camPos, camTarget, orthoUp);
    Mat4.multiply(this.viewProjMat, this.projMat, this.viewMat);

    // Sky & Sea horizon
    ctx.save();
    const horizonPoint = Vec3.add(camPos, Vec3.scale(Vec3.normalizeSafe({ x: camFwd.x, y: 0, z: camFwd.z }), 25000));
    horizonPoint.y = 0;
    const hProj = Mat4.projectToScreen(horizonPoint, this.viewProjMat, w, h);
    const rollAngle = Math.atan2(camRight.y, orthoUp.y);

    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(rollAngle);
    const diag = Math.hypot(w, h) * 1.4;
    const horizonOffsetY = hProj.inFront ? (hProj.y - h * 0.5) * Math.cos(rollAngle) : (camFwd.y > 0 ? diag : -diag);

    const skyGrad = ctx.createLinearGradient(0, -diag, 0, horizonOffsetY);
    skyGrad.addColorStop(0, toCss(pal.zenith));
    skyGrad.addColorStop(1, toCss(pal.horizon));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-diag, -diag, diag * 2, horizonOffsetY + diag);

    const seaGrad = ctx.createLinearGradient(0, horizonOffsetY, 0, diag);
    seaGrad.addColorStop(0, toCss(pal.fog));
    seaGrad.addColorStop(0.22, toCss(pal.nadir));
    seaGrad.addColorStop(1, '#061523');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(-diag, horizonOffsetY, diag * 2, diag - horizonOffsetY);
    ctx.restore();

    const drawList = [];
    const vp = this.viewProjMat;
    const fogR = pal.fog[0] * 255, fogG = pal.fog[1] * 255, fogB = pal.fog[2] * 255;
    const nearDist = 2.2;

    const emitProjectedTri = (p1, p2, p3, style, depthBias = 0) => {
      const s1 = Mat4.projectToScreen(p1, vp, w, h);
      const s2 = Mat4.projectToScreen(p2, vp, w, h);
      const s3 = Mat4.projectToScreen(p3, vp, w, h);
      if (!s1.inFront || !s2.inFront || !s3.inFront) return;
      const area = (s2.x - s1.x) * (s3.y - s1.y) - (s2.y - s1.y) * (s3.x - s1.x);
      if (area >= 0) return;

      if (
        (s1.x < -120 && s2.x < -120 && s3.x < -120) ||
        (s1.x > w + 120 && s2.x > w + 120 && s3.x > w + 120) ||
        (s1.y < -120 && s2.y < -120 && s3.y < -120) ||
        (s1.y > h + 120 && s2.y > h + 120 && s3.y > h + 120)
      ) return;

      drawList.push({
        dist: (s1.dist + s2.dist + s3.dist) * 0.3333 + depthBias,
        x1: s1.x, y1: s1.y,
        x2: s2.x, y2: s2.y,
        x3: s3.x, y3: s3.y,
        style
      });
    };

    const pushWorldTri = (p1, p2, p3, r, g, b, alpha = 1.0, unlit = false, depthBias = 0) => {
      const d1 = (p1.x - camPos.x) * camFwd.x + (p1.y - camPos.y) * camFwd.y + (p1.z - camPos.z) * camFwd.z - nearDist;
      const d2 = (p2.x - camPos.x) * camFwd.x + (p2.y - camPos.y) * camFwd.y + (p2.z - camPos.z) * camFwd.z - nearDist;
      const d3 = (p3.x - camPos.x) * camFwd.x + (p3.y - camPos.y) * camFwd.y + (p3.z - camPos.z) * camFwd.z - nearDist;
      if (d1 < 0 && d2 < 0 && d3 < 0) return;

      let fr = r, fg = g, fb = b;
      if (!unlit) {
        const e1 = Vec3.sub(p2, p1);
        const e2 = Vec3.sub(p3, p1);
        const n = Vec3.normalizeSafe(Vec3.cross(e1, e2));
        const sunL = Math.max(0, Vec3.dot(n, pal.sunDir));
        const litR = pal.ambientSky[0] * 0.8 + pal.sunColor[0] * sunL * 0.78;
        const litG = pal.ambientSky[1] * 0.8 + pal.sunColor[1] * sunL * 0.78;
        const litB = pal.ambientSky[2] * 0.8 + pal.sunColor[2] * sunL * 0.78;
        const avgDist = Math.max(0, (d1 + d2 + d3) * 0.3333 + nearDist);
        const fog = Math.min(pal.fogMax < 0.95 ? 0.88 : pal.fogMax, 1.0 - Math.exp(-avgDist * pal.fogDensity));
        fr = Math.min(255, Math.round((r * litR) * (1 - fog) + fogR * fog));
        fg = Math.min(255, Math.round((g * litG) * (1 - fog) + fogG * fog));
        fb = Math.min(255, Math.round((b * litB) * (1 - fog) + fogB * fog));
      }
      const style = alpha < 0.99 ? `rgba(${fr},${fg},${fb},${alpha.toFixed(2)})` : `rgb(${fr},${fg},${fb})`;

      if (d1 >= 0 && d2 >= 0 && d3 >= 0) {
        emitProjectedTri(p1, p2, p3, style, depthBias);
        return;
      }

      // Sutherland-Hodgman clip against camera near plane d >= 0
      const inVerts = [{ p: p1, d: d1 }, { p: p2, d: d2 }, { p: p3, d: d3 }];
      const clipped = [];
      for (let i = 0; i < 3; i++) {
        const cur = inVerts[i];
        const prev = inVerts[(i + 2) % 3];
        if (cur.d >= 0) {
          if (prev.d < 0) {
            clipped.push(Vec3.lerp(prev.p, cur.p, prev.d / (prev.d - cur.d)));
          }
          clipped.push(cur.p);
        } else if (prev.d >= 0) {
          clipped.push(Vec3.lerp(prev.p, cur.p, prev.d / (prev.d - cur.d)));
        }
      }
      if (clipped.length >= 3) {
        emitProjectedTri(clipped[0], clipped[1], clipped[2], style, depthBias);
        if (clipped.length === 4) {
          emitProjectedTri(clipped[0], clipped[2], clipped[3], style, depthBias);
        }
      }
    };

    for (let i = 0; i < this.meshes.terrain.length; i++) {
      const t = this.meshes.terrain[i];
      const dx = t.a.x - camPos.x;
      const dz = t.a.z - camPos.z;
      if (dx * dx + dz * dz > 19000 * 19000) continue;
      pushWorldTri(t.a, t.b, t.c, t.col[0], t.col[1], t.col[2], 1.0, false, 18);
    }

    const pushMesh = (mesh, orientation, position, scale = 1.0, alpha = 1.0, unlit = false, depthBias = 0) => {
      const pos = mesh.positions;
      const col = mesh.colors;
      for (let i = 0; i < pos.length; i += 9) {
        const v1 = Vec3.add(position, Quat.transformVec3({ x: pos[i] * scale, y: pos[i + 1] * scale, z: pos[i + 2] * scale }, orientation));
        const v2 = Vec3.add(position, Quat.transformVec3({ x: pos[i + 3] * scale, y: pos[i + 4] * scale, z: pos[i + 5] * scale }, orientation));
        const v3 = Vec3.add(position, Quat.transformVec3({ x: pos[i + 6] * scale, y: pos[i + 7] * scale, z: pos[i + 8] * scale }, orientation));
        pushWorldTri(v1, v2, v3, Math.round(col[i] * 255), Math.round(col[i + 1] * 255), Math.round(col[i + 2] * 255), alpha, unlit, depthBias);
      }
    };

    pushMesh(this.meshes.airfields, Quat.identity(), { x: 0, y: 0, z: 0 }, 1.0, 1.0, false, -6);
    pushMesh(this.meshes.carrier, Quat.identity(), { x: 0, y: 0, z: 0 }, 1.0, 1.0, false, -6);

    for (let i = 0; i < state.balloons.length; i++) {
      const bal = state.balloons[i];
      const bobY = bal.position.y + Math.sin(timeSec * 0.7 + i) * 6.0;
      pushMesh(this.meshes.balloons[i % this.meshes.balloons.length], Quat.identity(), { x: bal.position.x, y: bobY, z: bal.position.z }, 1.25);
    }

    if (state.ringsEnabled) {
      for (let i = 0; i < state.rings.length; i++) {
        const ring = state.rings[i];
        pushMesh(ring.passed ? this.meshes.ringDone : this.meshes.ringActive, ring.orientation, ring.position, 1.0, 1.0, true);
      }
    }

    const addActor = (actor, isWingman) => {
      const specId = actor.body.spec.id;
      const bank = isWingman ? this.meshes.wingman : this.meshes.player;
      pushMesh(bank[specId] || bank.ModernJet, actor.body.orientation, actor.body.position, 1.0, 1.0, false, -35);
      if (actor.body.gearDown) {
        pushMesh(specId === 'BushProp' ? this.meshes.gearTundra : this.meshes.gearStd, actor.body.orientation, actor.body.position, 1.0, 1.0, false, -34);
      }
      if (specId === 'VintageProp' || specId === 'BushProp') {
        const spinQ = Quat.multiply(actor.body.orientation, Quat.fromAxisAngle({ x: 0, y: 0, z: 1 }, actor.propAngle || (timeSec * 36)));
        pushMesh(this.meshes.rotor, spinQ, actor.body.position, specId === 'BushProp' ? 0.92 : 1.0, 1.0, false, -36);
      } else if ((specId === 'ModernJet' || specId === 'DeltaInterceptor') && actor.throttle > 0.78) {
        pushMesh(specId === 'ModernJet' ? this.meshes.plumeTwin : this.meshes.plumeSingle, actor.body.orientation, actor.body.position, 1.0, 0.85, true, -34);
      }
    };

    if (state.cameraMode !== 'cockpit') addActor(state.player, false);
    for (let i = 0; i < state.wingmen.length; i++) addActor(state.wingmen[i], true);
    if (state.ghost) {
      const g = state.ghost;
      pushMesh(this.meshes.wingman[g.specId] || this.meshes.wingman.ModernJet, g.orientation, g.position, 1.0, 0.36, false, -30);
    }

    drawList.sort((a, b) => b.dist - a.dist);
    for (let i = 0; i < drawList.length; i++) {
      const d = drawList[i];
      ctx.fillStyle = d.style;
      ctx.strokeStyle = d.style;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(d.x1, d.y1);
      ctx.lineTo(d.x2, d.y2);
      ctx.lineTo(d.x3, d.y3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const sp = Mat4.projectToScreen(pt.position, vp, w, h);
      if (!sp.inFront || !sp.onScreen) continue;
      const life = 1.0 - pt.age / pt.maxAge;
      const rad = Math.max(1.4, (pt.size * (1 + (1 - life) * pt.growth) * 520) / Math.max(20, sp.dist));
      ctx.fillStyle = `rgba(${Math.round(pt.r * 255)},${Math.round(pt.g * 255)},${Math.round(pt.b * 255)},${(pt.alpha * life).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    if (pal.lights > 0.05) {
      for (let i = 0; i < this.runwayLights.length; i++) {
        const rl = this.runwayLights[i];
        const sp = Mat4.projectToScreen(rl.pos, vp, w, h);
        if (!sp.inFront || !sp.onScreen || sp.dist > 8500) continue;
        const rad = Math.max(1.5, (rl.size * 480) / Math.max(30, sp.dist));
        ctx.fillStyle = `rgba(${Math.round(rl.col[0] * 255)},${Math.round(rl.col[1] * 255)},${Math.round(rl.col[2] * 255)},${pal.lights.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const papi = state.papiLights || [];
    for (let i = 0; i < papi.length; i++) {
      const pl = papi[i];
      const sp = Mat4.projectToScreen(pl.pos, vp, w, h);
      if (!sp.inFront || !sp.onScreen) continue;
      const rad = Math.max(1.8, (pl.size * 480) / Math.max(30, sp.dist));
      ctx.fillStyle = `rgb(${Math.round(pl.col[0] * 255)},${Math.round(pl.col[1] * 255)},${Math.round(pl.col[2] * 255)})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    return this.viewProjMat;
  }
}

export function createFlightRenderer(canvas) {
  try {
    const gl =
      canvas.getContext('webgl', { antialias: true, alpha: false }) ||
      canvas.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (gl) {
      return new WebGLFlightRenderer(canvas, gl);
    }
  } catch (err) {
    console.warn('WebGL unavailable, switching to Software 3D Renderer:', err);
  }
  return new SoftwareFlightRenderer(canvas);
}
