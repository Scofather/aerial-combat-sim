// Hardware-accelerated WebGL 3D Flight Renderer + Automatic 60fps Software 3D Canvas2D Fallback
import { Vec3, Quat, Mat4 } from './math3d.js';
import {
  buildVintagePropMesh,
  buildPropellerRotorMesh,
  buildModernJetMesh,
  buildDeltaJetMesh,
  buildAfterburnerPlumeMesh,
  buildMissileMesh,
  buildArchipelagoTerrainMesh,
  buildOceanMesh,
  buildCloudDeckMesh
} from './meshes.js';
import { sampleTerrainHeight } from './physics.js';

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
uniform float uAltitudeFactor;

void main() {
  vec3 dir = normalize(
    uCamForward +
    uCamRight * (vUv.x * uTanHalfFov * uAspect) +
    uCamUp * (vUv.y * uTanHalfFov)
  );

  float y = clamp(dir.y, -1.0, 1.0);
  vec3 zenithLow = vec3(0.11, 0.34, 0.64);
  vec3 zenithHigh = vec3(0.03, 0.09, 0.22);
  vec3 zenith = mix(zenithLow, zenithHigh, uAltitudeFactor);
  vec3 horizon = mix(vec3(0.60, 0.78, 0.92), vec3(0.38, 0.56, 0.76), uAltitudeFactor * 0.65);
  vec3 nadir = vec3(0.06, 0.19, 0.30);

  vec3 col;
  if (y >= 0.0) {
    float t = pow(1.0 - y, 2.8);
    col = mix(zenith, horizon, t);
  } else {
    float t = pow(clamp(-y * 3.5, 0.0, 1.0), 0.75);
    col = mix(horizon, nadir, t);
  }

  float sunAmt = max(dot(dir, uSunDir), 0.0);
  col += vec3(0.95, 0.72, 0.42) * pow(sunAmt, 7.0) * 0.32;
  col += vec3(1.0, 0.95, 0.82) * smoothstep(0.9985, 0.9996, sunAmt);

  gl_FragColor = vec4(col, 1.0);
}
`;

const LIT_VS = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uIsOcean;
uniform float uTime;

varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vColor;

void main() {
  vec4 wp = uModel * vec4(aPosition, 1.0);
  if (uIsOcean > 0.5) {
    float swell = sin(wp.x * 0.012 + uTime * 1.4) * cos(wp.z * 0.011 + uTime * 1.1) * 1.8;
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
uniform float uIsOcean;
uniform float uUnlit;
uniform float uAlpha;
uniform float uAltitudeFactor;
uniform float uTime;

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
  vec3 ambient = mix(vec3(0.16, 0.20, 0.25), vec3(0.38, 0.48, 0.58), skyHemisphere);
  vec3 sunColor = vec3(1.02, 0.96, 0.86);

  vec3 lit = vColor * (ambient + sunColor * NdotL * 0.85);

  vec3 H = normalize(uSunDir + V);
  float specPower = uIsOcean > 0.5 ? 64.0 : 26.0;
  float specStrength = uIsOcean > 0.5 ? 0.65 : 0.22;
  float spec = pow(max(dot(N, H), 0.0), specPower) * specStrength;
  lit += sunColor * spec;

  if (uIsOcean > 0.5) {
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    lit = mix(lit, vec3(0.45, 0.66, 0.84), fresnel * 0.55);
  }

  float dist = length(vWorldPos - uCamPos);
  float fogAmt = 1.0 - exp(-dist * 0.000058);
  vec3 fogColor = mix(vec3(0.58, 0.76, 0.90), vec3(0.36, 0.54, 0.74), uAltitudeFactor * 0.65);
  vec3 finalCol = mix(lit, fogColor, clamp(fogAmt, 0.0, 0.94));

  gl_FragColor = vec4(finalCol, uAlpha);
}
`;

const FX_VS = `
attribute vec3 aPos;
attribute vec4 aCol;
uniform mat4 uViewProj;
varying vec4 vCol;
void main() {
  vCol = aCol;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const FX_FS = `
precision mediump float;
varying vec4 vCol;
void main() {
  gl_FragColor = vCol;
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

    this.sunDir = Vec3.normalize({ x: 0.48, y: 0.54, z: 0.69 });
    this.projMat = Mat4.create();
    this.viewMat = Mat4.create();
    this.viewProjMat = Mat4.create();
    this.modelMat = Mat4.create();
    this.identityMat = Mat4.create();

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
    this.maxFxVerts = 12000;
    this.fxPositions = new Float32Array(this.maxFxVerts * 3);
    this.fxColors = new Float32Array(this.maxFxVerts * 4);

    this.meshes = {
      terrain: uploadStaticMesh(gl, buildArchipelagoTerrainMesh()),
      ocean: uploadStaticMesh(gl, buildOceanMesh()),
      clouds: uploadStaticMesh(gl, buildCloudDeckMesh()),
      rotor: uploadStaticMesh(gl, buildPropellerRotorMesh()),
      plumeTwin: uploadStaticMesh(gl, buildAfterburnerPlumeMesh(true)),
      plumeSingle: uploadStaticMesh(gl, buildAfterburnerPlumeMesh(false)),
      missile: uploadStaticMesh(gl, buildMissileMesh()),
      player: {
        VintageProp: uploadStaticMesh(gl, buildVintagePropMesh(false)),
        ModernJet: uploadStaticMesh(gl, buildModernJetMesh(false)),
        DeltaInterceptor: uploadStaticMesh(gl, buildDeltaJetMesh(false))
      },
      enemy: {
        VintageProp: uploadStaticMesh(gl, buildVintagePropMesh(true)),
        ModernJet: uploadStaticMesh(gl, buildModernJetMesh(true)),
        DeltaInterceptor: uploadStaticMesh(gl, buildDeltaJetMesh(true))
      }
    };

    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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

    const camPos = state.camera.pos;
    const camTarget = Vec3.add(camPos, state.camera.forward);
    const camUp = state.camera.up;
    const camRight = Vec3.normalizeSafe(Vec3.cross(state.camera.forward, camUp), { x: -1, y: 0, z: 0 });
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
    gl.uniform3f(gl.getUniformLocation(this.skyProg, 'uSunDir'), this.sunDir.x, this.sunDir.y, this.sunDir.z);
    gl.uniform1f(gl.getUniformLocation(this.skyProg, 'uAltitudeFactor'), altFactor);

    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(skyPosLoc);

    // 2. OPAQUE 3D WORLD & AIRCRAFT
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.litProg);

    const locVP = gl.getUniformLocation(this.litProg, 'uViewProj');
    const locModel = gl.getUniformLocation(this.litProg, 'uModel');
    const locCamPos = gl.getUniformLocation(this.litProg, 'uCamPos');
    const locSun = gl.getUniformLocation(this.litProg, 'uSunDir');
    const locOcean = gl.getUniformLocation(this.litProg, 'uIsOcean');
    const locUnlit = gl.getUniformLocation(this.litProg, 'uUnlit');
    const locAlpha = gl.getUniformLocation(this.litProg, 'uAlpha');
    const locAlt = gl.getUniformLocation(this.litProg, 'uAltitudeFactor');
    const locTime = gl.getUniformLocation(this.litProg, 'uTime');

    gl.uniformMatrix4fv(locVP, false, this.viewProjMat);
    gl.uniform3f(locCamPos, camPos.x, camPos.y, camPos.z);
    gl.uniform3f(locSun, this.sunDir.x, this.sunDir.y, this.sunDir.z);
    gl.uniform1f(locAlt, altFactor);
    gl.uniform1f(locTime, timeSec);
    gl.uniform1f(locUnlit, 0.0);
    gl.uniform1f(locAlpha, 1.0);

    const snapX = Math.floor(camPos.x / 2000) * 2000;
    const snapZ = Math.floor(camPos.z / 2000) * 2000;
    Mat4.fromRotationTranslationScale(this.modelMat, Quat.identity(), { x: snapX, y: 0, z: snapZ }, 1.0);
    gl.uniform1f(locOcean, 1.0);
    this.drawLitMesh(this.meshes.ocean, locModel, this.modelMat);

    gl.uniform1f(locOcean, 0.0);
    this.drawLitMesh(this.meshes.terrain, locModel, this.identityMat);

    const renderAircraft = (actor, isEnemy) => {
      if (!actor.alive) return;
      const specId = actor.body.spec.id;
      const meshBank = isEnemy ? this.meshes.enemy : this.meshes.player;
      const mesh = meshBank[specId] || meshBank.ModernJet;

      Mat4.fromRotationTranslationScale(this.modelMat, actor.body.orientation, actor.body.position, 1.0);
      this.drawLitMesh(mesh, locModel, this.modelMat);

      if (specId === 'VintageProp') {
        const spinQ = Quat.multiply(
          actor.body.orientation,
          Quat.fromAxisAngle({ x: 0, y: 0, z: 1 }, actor.propAngle || (timeSec * 36))
        );
        Mat4.fromRotationTranslationScale(this.modelMat, spinQ, actor.body.position, 1.0);
        this.drawLitMesh(this.meshes.rotor, locModel, this.modelMat);
      } else if (actor.throttle > 0.78) {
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
    for (let i = 0; i < state.enemies.length; i++) {
      renderAircraft(state.enemies[i], true);
    }

    for (let i = 0; i < state.missiles.length; i++) {
      const m = state.missiles[i];
      const mq = Quat.lookRotation(m.velocity);
      Mat4.fromRotationTranslationScale(this.modelMat, mq, m.position, 1.35);
      this.drawLitMesh(this.meshes.missile, locModel, this.modelMat);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(locAlpha, 0.84);
    this.drawLitMesh(this.meshes.clouds, locModel, this.identityMat);
    gl.uniform1f(locAlpha, 1.0);

    this.renderEffects(state, camRight, orthoUp);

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

  renderEffects(state, camRight, camUp) {
    const gl = this.gl;
    gl.useProgram(this.fxProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.fxProg, 'uViewProj'), false, this.viewProjMat);
    gl.depthMask(false);

    const aPos = gl.getAttribLocation(this.fxProg, 'aPos');
    const aCol = gl.getAttribLocation(this.fxProg, 'aCol');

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

      gl.drawArrays(mode, 0, vertCount);
    };

    const pushVert = (idx, x, y, z, r, g, b, a) => {
      const p = idx * 3;
      const c = idx * 4;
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

      const x0 = pos.x - rx - ux, y0 = pos.y - ry - uy, z0 = pos.z - rz - uz;
      const x1 = pos.x + rx - ux, y1 = pos.y + ry - uy, z1 = pos.z + rz - uz;
      const x2 = pos.x + rx + ux, y2 = pos.y + ry + uy, z2 = pos.z + rz + uz;
      const x3 = pos.x - rx + ux, y3 = pos.y - ry + uy, z3 = pos.z - rz + uz;

      pushVert(baseIdx, x0, y0, z0, r, g, b, a);
      pushVert(baseIdx + 1, x1, y1, z1, r, g, b, a);
      pushVert(baseIdx + 2, x2, y2, z2, r, g, b, a);
      pushVert(baseIdx + 3, x0, y0, z0, r, g, b, a);
      pushVert(baseIdx + 4, x2, y2, z2, r, g, b, a);
      pushVert(baseIdx + 5, x3, y3, z3, r, g, b, a);
      return baseIdx + 6;
    };

    let vCount = 0;
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      if (pt.additive || vCount + 6 >= this.maxFxVerts) continue;
      const lifeRatio = 1.0 - pt.age / pt.maxAge;
      const alpha = pt.alpha * lifeRatio;
      const size = pt.size * (1.0 + (1.0 - lifeRatio) * pt.growth);
      vCount = pushBillboard(vCount, pt.position, size, pt.r, pt.g, pt.b, alpha);
    }
    flushBatch(gl.TRIANGLES, vCount, false);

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
      const r = bul.isEnemy ? 1.0 : 0.45;
      const g = bul.isEnemy ? 0.32 : 1.0;
      const b = bul.isEnemy ? 0.22 : 0.62;

      pushVert(vCount, tail.x - side.x * w, tail.y - side.y * w, tail.z - side.z * w, r, g, b, 0.15);
      pushVert(vCount + 1, tail.x + side.x * w, tail.y + side.y * w, tail.z + side.z * w, r, g, b, 0.15);
      pushVert(vCount + 2, bul.position.x + side.x * w, bul.position.y + side.y * w, bul.position.z + side.z * w, 1, 0.98, 0.85, 0.95);
      pushVert(vCount + 3, tail.x - side.x * w, tail.y - side.y * w, tail.z - side.z * w, r, g, b, 0.15);
      pushVert(vCount + 4, bul.position.x + side.x * w, bul.position.y + side.y * w, bul.position.z + side.z * w, 1, 0.98, 0.85, 0.95);
      pushVert(vCount + 5, bul.position.x - side.x * w, bul.position.y - side.y * w, bul.position.z - side.z * w, 1, 0.98, 0.85, 0.95);
      vCount += 6;
    }

    for (let i = 0; i < state.flares.length; i++) {
      if (vCount + 6 >= this.maxFxVerts) break;
      const fl = state.flares[i];
      vCount = pushBillboard(vCount, fl.position, 2.4, 1.0, 0.85, 0.38, 0.95);
    }

    flushBatch(gl.TRIANGLES, vCount, true);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

/**
 * High-speed Canvas 2D Software 3D Renderer used automatically when WebGL is disabled
 * (e.g., headless VMs or software-only environments), rendering full 3D sky, archipelago islands,
 * shaded 3D fighter aircraft, tracers, and explosions at 60 FPS.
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
    this.sunDir = Vec3.normalize({ x: 0.48, y: 0.54, z: 0.69 });
    this.projMat = Mat4.create();
    this.viewMat = Mat4.create();
    this.viewProjMat = Mat4.create();

    this.meshes = {
      rotor: buildPropellerRotorMesh(),
      plumeTwin: buildAfterburnerPlumeMesh(true),
      plumeSingle: buildAfterburnerPlumeMesh(false),
      missile: buildMissileMesh(),
      clouds: buildCloudDeckMesh(),
      player: {
        VintageProp: buildVintagePropMesh(false),
        ModernJet: buildModernJetMesh(false),
        DeltaInterceptor: buildDeltaJetMesh(false)
      },
      enemy: {
        VintageProp: buildVintagePropMesh(true),
        ModernJet: buildModernJetMesh(true),
        DeltaInterceptor: buildDeltaJetMesh(true)
      },
      terrain: this.buildCoarseTerrain()
    };
  }

  buildCoarseTerrain() {
    // Coarse 52x52 terrain grid (~2,100 visible land triangles) for silky 60fps CPU rasterization
    const tris = [];
    const half = 13500;
    const cells = 52;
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
        if (Math.abs(x0 + step * 0.5) < 90 && Math.abs(z0 + step * 0.5) < 850 && avgH < 38) col = [52, 56, 64];
        else if (avgH < 18) col = [194, 178, 132];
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

    const ctx = this.ctx;
    const aspect = w / Math.max(1, h);
    const fovRad = (state.fovDeg || 64) * (Math.PI / 180);

    const camPos = state.camera.pos;
    const camTarget = Vec3.add(camPos, state.camera.forward);
    const camRight = Vec3.normalizeSafe(Vec3.cross(state.camera.forward, state.camera.up), { x: -1, y: 0, z: 0 });
    const orthoUp = Vec3.normalizeSafe(Vec3.cross(camRight, state.camera.forward), { x: 0, y: 1, z: 0 });

    Mat4.perspective(this.projMat, fovRad, aspect, 1.5, 42000.0);
    Mat4.lookAt(this.viewMat, camPos, camTarget, orthoUp);
    Mat4.multiply(this.viewProjMat, this.projMat, this.viewMat);

    // 1. Atmospheric Sky & Ocean Horizon split rotated by camera bank/pitch
    ctx.save();
    const horizonPoint = Vec3.add(camPos, Vec3.scale( Vec3.normalizeSafe({ x: state.camera.forward.x, y: 0, z: state.camera.forward.z }), 25000 ));
    horizonPoint.y = 0;
    const hProj = Mat4.projectToScreen(horizonPoint, this.viewProjMat, w, h);
    const rollAngle = Math.atan2(camRight.y, orthoUp.y);

    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(rollAngle);
    const diag = Math.hypot(w, h) * 1.4;
    const horizonOffsetY = hProj.inFront ? (hProj.y - h * 0.5) * Math.cos(rollAngle) : (state.camera.forward.y > 0 ? diag : -diag);

    const skyGrad = ctx.createLinearGradient(0, -diag, 0, horizonOffsetY);
    skyGrad.addColorStop(0, '#0f3668');
    skyGrad.addColorStop(0.72, '#3d74a8');
    skyGrad.addColorStop(1, '#8fbbe0');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-diag, -diag, diag * 2, horizonOffsetY + diag);

    const seaGrad = ctx.createLinearGradient(0, horizonOffsetY, 0, diag);
    seaGrad.addColorStop(0, '#4f7ea3');
    seaGrad.addColorStop(0.18, '#15476e');
    seaGrad.addColorStop(1, '#0a2942');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(-diag, horizonOffsetY, diag * 2, diag - horizonOffsetY);
    ctx.restore();

    // Sun disc
    const sunWorld = Vec3.addScaled(camPos, this.sunDir, 20000);
    const sunScr = Mat4.projectToScreen(sunWorld, this.viewProjMat, w, h);
    if (sunScr.inFront) {
      const sg = ctx.createRadialGradient(sunScr.x, sunScr.y, 4, sunScr.x, sunScr.y, w * 0.16);
      sg.addColorStop(0, 'rgba(255, 248, 220, 0.95)');
      sg.addColorStop(0.2, 'rgba(255, 210, 140, 0.35)');
      sg.addColorStop(1, 'rgba(255, 190, 110, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Collect visible 3D triangles into painter's depth queue
    const drawList = [];
    const vp = this.viewProjMat;

    const pushWorldTri = (p1, p2, p3, r, g, b, alpha = 1.0, unlit = false) => {
      const s1 = Mat4.projectToScreen(p1, vp, w, h);
      const s2 = Mat4.projectToScreen(p2, vp, w, h);
      const s3 = Mat4.projectToScreen(p3, vp, w, h);
      if (!s1.inFront || !s2.inFront || !s3.inFront) return;

      // Backface cull in screen space
      const area = (s2.x - s1.x) * (s3.y - s1.y) - (s2.y - s1.y) * (s3.x - s1.x);
      if (area >= 0) return;

      if (
        (s1.x < -80 && s2.x < -80 && s3.x < -80) ||
        (s1.x > w + 80 && s2.x > w + 80 && s3.x > w + 80) ||
        (s1.y < -80 && s2.y < -80 && s3.y < -80) ||
        (s1.y > h + 80 && s2.y > h + 80 && s3.y > h + 80)
      ) return;

      const dist = (s1.dist + s2.dist + s3.dist) * 0.3333;
      let fr = r, fg = g, fb = b;
      if (!unlit) {
        const e1 = Vec3.sub(p2, p1);
        const e2 = Vec3.sub(p3, p1);
        const n = Vec3.normalizeSafe(Vec3.cross(e1, e2));
        const lit = 0.42 + Math.max(0, Vec3.dot(n, this.sunDir)) * 0.72;
        const fog = Math.min(0.88, 1.0 - Math.exp(-dist * 0.00006));
        fr = Math.round((r * lit) * (1 - fog) + 142 * fog);
        fg = Math.round((g * lit) * (1 - fog) + 186 * fog);
        fb = Math.round((b * lit) * (1 - fog) + 220 * fog);
      }
      drawList.push({
        dist,
        x1: s1.x, y1: s1.y,
        x2: s2.x, y2: s2.y,
        x3: s3.x, y3: s3.y,
        style: alpha < 0.99 ? `rgba(${fr},${fg},${fb},${alpha.toFixed(2)})` : `rgb(${fr},${fg},${fb})`
      });
    };

    // Terrain triangles within 19km
    for (let i = 0; i < this.meshes.terrain.length; i++) {
      const t = this.meshes.terrain[i];
      const dx = t.a.x - camPos.x;
      const dz = t.a.z - camPos.z;
      if (dx * dx + dz * dz > 19000 * 19000) continue;
      pushWorldTri(t.a, t.b, t.c, t.col[0], t.col[1], t.col[2], 1.0, false);
    }

    const pushMesh = (mesh, orientation, position, scale = 1.0, alpha = 1.0, unlit = false) => {
      const pos = mesh.positions;
      const col = mesh.colors;
      for (let i = 0; i < pos.length; i += 9) {
        const v1 = Vec3.add(position, Quat.transformVec3({ x: pos[i] * scale, y: pos[i + 1] * scale, z: pos[i + 2] * scale }, orientation));
        const v2 = Vec3.add(position, Quat.transformVec3({ x: pos[i + 3] * scale, y: pos[i + 4] * scale, z: pos[i + 5] * scale }, orientation));
        const v3 = Vec3.add(position, Quat.transformVec3({ x: pos[i + 6] * scale, y: pos[i + 7] * scale, z: pos[i + 8] * scale }, orientation));
        pushWorldTri(
          v1, v2, v3,
          Math.round(col[i] * 255),
          Math.round(col[i + 1] * 255),
          Math.round(col[i + 2] * 255),
          alpha,
          unlit
        );
      }
    };

    // Aircraft
    const addActor = (actor, isEnemy) => {
      if (!actor.alive) return;
      const specId = actor.body.spec.id;
      const bank = isEnemy ? this.meshes.enemy : this.meshes.player;
      pushMesh(bank[specId] || bank.ModernJet, actor.body.orientation, actor.body.position);
      if (specId === 'VintageProp') {
        const spinQ = Quat.multiply(actor.body.orientation, Quat.fromAxisAngle({ x: 0, y: 0, z: 1 }, actor.propAngle || (timeSec * 36)));
        pushMesh(this.meshes.rotor, spinQ, actor.body.position);
      } else if (actor.throttle > 0.78) {
        const plume = specId === 'ModernJet' ? this.meshes.plumeTwin : this.meshes.plumeSingle;
        pushMesh(plume, actor.body.orientation, actor.body.position, 1.0, 0.85, true);
      }
    };

    if (state.cameraMode !== 'cockpit') addActor(state.player, false);
    for (let i = 0; i < state.enemies.length; i++) addActor(state.enemies[i], true);
    for (let i = 0; i < state.missiles.length; i++) {
      const m = state.missiles[i];
      pushMesh(this.meshes.missile, Quat.lookRotation(m.velocity), m.position, 1.35);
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

    // Particles & Cannon Tracers
    ctx.lineWidth = 2.2;
    for (let i = 0; i < state.bullets.length; i++) {
      const bul = state.bullets[i];
      const tail = Vec3.addScaled(bul.position, Vec3.normalizeSafe(bul.velocity), -18);
      const s0 = Mat4.projectToScreen(tail, vp, w, h);
      const s1 = Mat4.projectToScreen(bul.position, vp, w, h);
      if (s0.inFront && s1.inFront) {
        ctx.strokeStyle = bul.isEnemy ? '#ff5838' : '#7affb2';
        ctx.beginPath();
        ctx.moveTo(s0.x, s0.y);
        ctx.lineTo(s1.x, s1.y);
        ctx.stroke();
      }
    }

    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const sp = Mat4.projectToScreen(pt.position, vp, w, h);
      if (!sp.inFront || !sp.onScreen) continue;
      const life = 1.0 - pt.age / pt.maxAge;
      const rad = Math.max(1.2, (pt.size * (1 + (1 - life) * pt.growth) * 520) / Math.max(20, sp.dist));
      ctx.fillStyle = `rgba(${Math.round(pt.r * 255)},${Math.round(pt.g * 255)},${Math.round(pt.b * 255)},${(pt.alpha * life).toFixed(2)})`;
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
