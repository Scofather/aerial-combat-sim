// Procedural 3D triangle mesh builder for fighter aircraft, archipelago terrain, clouds, and ordnance
import { Vec3 } from './math3d.js';
import { sampleTerrainHeight } from './physics.js';

class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
  }

  addTri(p1, p2, p3, color) {
    const e1 = Vec3.sub(p2, p1);
    const e2 = Vec3.sub(p3, p1);
    const n = Vec3.normalizeSafe(Vec3.cross(e1, e2), { x: 0, y: 1, z: 0 });
    this.positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
    this.normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    this.colors.push(
      color[0], color[1], color[2],
      color[0], color[1], color[2],
      color[0], color[1], color[2]
    );
  }

  addTriCustom(p1, p2, p3, c1, c2, c3) {
    const e1 = Vec3.sub(p2, p1);
    const e2 = Vec3.sub(p3, p1);
    const n = Vec3.normalizeSafe(Vec3.cross(e1, e2), { x: 0, y: 1, z: 0 });
    this.positions.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
    this.normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
    this.colors.push(
      c1[0], c1[1], c1[2],
      c2[0], c2[1], c2[2],
      c3[0], c3[1], c3[2]
    );
  }

  addQuad(p1, p2, p3, p4, color) {
    this.addTri(p1, p2, p3, color);
    this.addTri(p1, p3, p4, color);
  }

  /**
   * Extrudes a segmented fuselage along Z from an array of { z, rx, ry, yOff, color } cross-sections
   */
  addLoftedTube(sections, sides = 8) {
    for (let s = 0; s < sections.length - 1; s++) {
      const a = sections[s];
      const b = sections[s + 1];
      for (let i = 0; i < sides; i++) {
        const t0 = (i / sides) * Math.PI * 2;
        const t1 = ((i + 1) / sides) * Math.PI * 2;
        const p1 = { x: Math.cos(t0) * a.rx, y: Math.sin(t0) * a.ry + (a.yOff || 0), z: a.z };
        const p2 = { x: Math.cos(t1) * a.rx, y: Math.sin(t1) * a.ry + (a.yOff || 0), z: a.z };
        const p3 = { x: Math.cos(t1) * b.rx, y: Math.sin(t1) * b.ry + (b.yOff || 0), z: b.z };
        const p4 = { x: Math.cos(t0) * b.rx, y: Math.sin(t0) * b.ry + (b.yOff || 0), z: b.z };
        this.addQuad(p1, p4, p3, p2, b.color || a.color);
      }
    }
  }

  /**
   * Builds a symmetrical wing pair (+X and -X) with thickness
   */
  addSymmetricWing({ rootZLead, rootZTrail, rootY, rootThick, tipSpan, tipZLead, tipZTrail, tipY, tipThick, topColor, bottomColor }) {
    for (const sign of [1, -1]) {
      const rLeadTop = { x: sign * 0.45, y: rootY + rootThick, z: rootZLead };
      const rTrailTop = { x: sign * 0.45, y: rootY + rootThick * 0.35, z: rootZTrail };
      const rLeadBot = { x: sign * 0.45, y: rootY - rootThick * 0.6, z: rootZLead };
      const rTrailBot = { x: sign * 0.45, y: rootY - rootThick * 0.25, z: rootZTrail };

      const tLeadTop = { x: sign * tipSpan, y: tipY + tipThick, z: tipZLead };
      const tTrailTop = { x: sign * tipSpan, y: tipY + tipThick * 0.3, z: tipZTrail };
      const tLeadBot = { x: sign * tipSpan, y: tipY - tipThick * 0.5, z: tipZLead };
      const tTrailBot = { x: sign * tipSpan, y: tipY - tipThick * 0.2, z: tipZTrail };

      if (sign === 1) {
        this.addQuad(rLeadTop, tLeadTop, tTrailTop, rTrailTop, topColor);
        this.addQuad(rTrailBot, tTrailBot, tLeadBot, rLeadBot, bottomColor);
        this.addQuad(rLeadBot, tLeadBot, tLeadTop, rLeadTop, topColor);
        this.addQuad(rTrailTop, tTrailTop, tTrailBot, rTrailBot, bottomColor);
        this.addQuad(tLeadTop, tLeadBot, tTrailBot, tTrailTop, topColor);
      } else {
        this.addQuad(rTrailTop, tTrailTop, tLeadTop, rLeadTop, topColor);
        this.addQuad(rLeadBot, tLeadBot, tTrailBot, rTrailBot, bottomColor);
        this.addQuad(rLeadTop, tLeadTop, tLeadBot, rLeadBot, topColor);
        this.addQuad(rTrailBot, tTrailBot, tTrailTop, rTrailTop, bottomColor);
        this.addQuad(tTrailTop, tTrailBot, tLeadBot, tLeadTop, topColor);
      }
    }
  }

  addFin({ baseX, tipX, baseY, tipY, baseZLead, baseZTrail, tipZLead, tipZTrail, thick, color }) {
    const bL1 = { x: baseX + thick, y: baseY, z: baseZLead };
    const bT1 = { x: baseX + thick, y: baseY, z: baseZTrail };
    const bL2 = { x: baseX - thick, y: baseY, z: baseZLead };
    const bT2 = { x: baseX - thick, y: baseY, z: baseZTrail };

    const tL1 = { x: tipX + thick * 0.4, y: tipY, z: tipZLead };
    const tT1 = { x: tipX + thick * 0.4, y: tipY, z: tipZTrail };
    const tL2 = { x: tipX - thick * 0.4, y: tipY, z: tipZLead };
    const tT2 = { x: tipX - thick * 0.4, y: tipY, z: tipZTrail };

    this.addQuad(bT1, tT1, tL1, bL1, color);
    this.addQuad(bL2, tL2, tT2, bT2, color);
    this.addQuad(bL1, tL1, tL2, bL2, color);
    this.addQuad(bT2, tT2, tT1, bT1, color);
    this.addQuad(tL1, tT1, tT2, tL2, color);
  }

  build() {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      vertexCount: this.positions.length / 3
    };
  }
}

export function buildVintagePropMesh(isEnemy = false) {
  const b = new MeshBuilder();
  const bodyTop = isEnemy ? [0.42, 0.14, 0.13] : [0.23, 0.33, 0.27];
  const bodyBelly = isEnemy ? [0.28, 0.26, 0.27] : [0.58, 0.65, 0.68];
  const accent = isEnemy ? [0.88, 0.24, 0.18] : [0.92, 0.74, 0.18];
  const canopy = [0.16, 0.28, 0.38];

  b.addLoftedTube([
    { z: -5.4, rx: 0.12, ry: 0.16, yOff: 0.1, color: bodyTop },
    { z: -3.2, rx: 0.36, ry: 0.44, yOff: 0.05, color: bodyTop },
    { z: -0.6, rx: 0.62, ry: 0.72, yOff: 0.02, color: bodyTop },
    { z: 1.8, rx: 0.64, ry: 0.74, yOff: 0.0, color: bodyTop },
    { z: 4.1, rx: 0.48, ry: 0.52, yOff: -0.04, color: accent },
    { z: 4.9, rx: 0.06, ry: 0.06, yOff: -0.04, color: accent }
  ], 8);

  // Bubble Canopy
  b.addLoftedTube([
    { z: -1.8, rx: 0.08, ry: 0.08, yOff: 0.52, color: canopy },
    { z: -0.7, rx: 0.38, ry: 0.42, yOff: 0.58, color: canopy },
    { z: 0.7, rx: 0.36, ry: 0.38, yOff: 0.55, color: canopy },
    { z: 1.5, rx: 0.10, ry: 0.10, yOff: 0.48, color: canopy }
  ], 6);

  // Main elliptical-taper wing
  b.addSymmetricWing({
    rootZLead: 1.75, rootZTrail: -0.75, rootY: -0.18, rootThick: 0.16,
    tipSpan: 6.2, tipZLead: 0.95, tipZTrail: -0.45, tipY: 0.22, tipThick: 0.07,
    topColor: bodyTop, bottomColor: bodyBelly
  });

  // Wingtip stripe
  b.addSymmetricWing({
    rootZLead: 0.95, rootZTrail: -0.45, rootY: 0.22, rootThick: 0.07,
    tipSpan: 6.8, tipZLead: 0.62, tipZTrail: -0.25, tipY: 0.28, tipThick: 0.04,
    topColor: accent, bottomColor: accent
  });

  // Horizontal tailplane
  b.addSymmetricWing({
    rootZLead: -3.8, rootZTrail: -5.0, rootY: 0.14, rootThick: 0.08,
    tipSpan: 2.3, tipZLead: -4.15, tipZTrail: -4.95, tipY: 0.16, tipThick: 0.04,
    topColor: bodyTop, bottomColor: bodyBelly
  });

  // Vertical tail fin
  b.addFin({
    baseX: 0, tipX: 0, baseY: 0.2, tipY: 1.65,
    baseZLead: -3.5, baseZTrail: -5.2, tipZLead: -4.3, tipZTrail: -5.15,
    thick: 0.07, color: accent
  });

  return b.build();
}

export function buildPropellerRotorMesh() {
  const b = new MeshBuilder();
  const bladeColor = [0.15, 0.17, 0.19];
  const tipColor = [0.95, 0.78, 0.2];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const px = -s * 0.13, py = c * 0.13;
    const rMid = 1.35, rTip = 1.62;
    const p0 = { x: px, y: py, z: 4.55 };
    const p1 = { x: -px, y: -py, z: 4.58 };
    const p2 = { x: c * rMid - px, y: s * rMid - py, z: 4.59 };
    const p3 = { x: c * rMid + px, y: s * rMid + py, z: 4.54 };
    b.addQuad(p0, p1, p2, p3, bladeColor);
    b.addQuad(p3, p2, p1, p0, bladeColor);

    const t0 = { x: c * rTip + px * 0.6, y: s * rTip + py * 0.6, z: 4.55 };
    const t1 = { x: c * rTip - px * 0.6, y: s * rTip - py * 0.6, z: 4.58 };
    b.addQuad(p3, p2, t1, t0, tipColor);
    b.addQuad(t0, t1, p2, p3, tipColor);
  }
  return b.build();
}

export function buildModernJetMesh(isEnemy = false) {
  const b = new MeshBuilder();
  const topGray = isEnemy ? [0.22, 0.23, 0.27] : [0.36, 0.43, 0.50];
  const bellyGray = isEnemy ? [0.15, 0.16, 0.19] : [0.52, 0.58, 0.64];
  const trim = isEnemy ? [0.86, 0.20, 0.20] : [0.22, 0.66, 0.88];
  const nozzle = [0.16, 0.17, 0.20];
  const canopy = isEnemy ? [0.55, 0.35, 0.14] : [0.18, 0.35, 0.45];

  // Sleek chined stealth fuselage
  b.addLoftedTube([
    { z: -6.8, rx: 0.95, ry: 0.38, yOff: 0.0, color: nozzle },
    { z: -5.4, rx: 1.25, ry: 0.54, yOff: 0.04, color: topGray },
    { z: -1.5, rx: 1.38, ry: 0.62, yOff: 0.05, color: topGray },
    { z: 2.2, rx: 0.98, ry: 0.56, yOff: 0.02, color: topGray },
    { z: 5.2, rx: 0.52, ry: 0.34, yOff: -0.05, color: topGray },
    { z: 8.2, rx: 0.05, ry: 0.04, yOff: -0.14, color: bellyGray }
  ], 8);

  // Teardrop canopy
  b.addLoftedTube([
    { z: 0.4, rx: 0.12, ry: 0.08, yOff: 0.52, color: canopy },
    { z: 2.2, rx: 0.48, ry: 0.46, yOff: 0.58, color: canopy },
    { z: 4.1, rx: 0.42, ry: 0.38, yOff: 0.46, color: canopy },
    { z: 5.4, rx: 0.08, ry: 0.06, yOff: 0.25, color: canopy }
  ], 6);

  // Swept trapezoidal main wings
  b.addSymmetricWing({
    rootZLead: 2.4, rootZTrail: -3.8, rootY: 0.04, rootThick: 0.16,
    tipSpan: 6.9, tipZLead: -1.9, tipZTrail: -4.3, tipY: -0.04, tipThick: 0.05,
    topColor: topGray, bottomColor: bellyGray
  });

  // Wingtip missile rails
  b.addSymmetricWing({
    rootZLead: -1.7, rootZTrail: -4.4, rootY: -0.04, rootThick: 0.07,
    tipSpan: 7.25, tipZLead: -1.6, tipZTrail: -4.5, tipY: -0.04, tipThick: 0.07,
    topColor: trim, bottomColor: trim
  });

  // All-moving horizontal stabilators
  b.addSymmetricWing({
    rootZLead: -4.5, rootZTrail: -6.9, rootY: 0.02, rootThick: 0.09,
    tipSpan: 3.7, tipZLead: -5.8, tipZTrail: -7.3, tipY: -0.02, tipThick: 0.04,
    topColor: topGray, bottomColor: bellyGray
  });

  // Twin canted vertical tails
  b.addFin({
    baseX: 0.95, tipX: 1.55, baseY: 0.35, tipY: 2.25,
    baseZLead: -3.6, baseZTrail: -6.6, tipZLead: -5.3, tipZTrail: -6.9,
    thick: 0.07, color: trim
  });
  b.addFin({
    baseX: -0.95, tipX: -1.55, baseY: 0.35, tipY: 2.25,
    baseZLead: -3.6, baseZTrail: -6.6, tipZLead: -5.3, tipZTrail: -6.9,
    thick: 0.07, color: trim
  });

  return b.build();
}

export function buildDeltaJetMesh(isEnemy = false) {
  const b = new MeshBuilder();
  const body = isEnemy ? [0.25, 0.16, 0.18] : [0.84, 0.87, 0.90];
  const belly = [0.30, 0.35, 0.40];
  const stripe = isEnemy ? [0.90, 0.25, 0.18] : [0.92, 0.36, 0.14];
  const canopy = [0.14, 0.28, 0.40];

  b.addLoftedTube([
    { z: -6.4, rx: 0.68, ry: 0.58, yOff: 0.0, color: belly },
    { z: -4.6, rx: 0.88, ry: 0.66, yOff: 0.04, color: body },
    { z: 0.8, rx: 0.94, ry: 0.68, yOff: 0.04, color: body },
    { z: 4.5, rx: 0.50, ry: 0.42, yOff: -0.02, color: body },
    { z: 7.9, rx: 0.04, ry: 0.04, yOff: -0.12, color: stripe }
  ], 8);

  b.addLoftedTube([
    { z: 0.8, rx: 0.10, ry: 0.08, yOff: 0.54, color: canopy },
    { z: 2.4, rx: 0.44, ry: 0.44, yOff: 0.58, color: canopy },
    { z: 4.2, rx: 0.36, ry: 0.34, yOff: 0.44, color: canopy },
    { z: 5.3, rx: 0.08, ry: 0.06, yOff: 0.24, color: canopy }
  ], 6);

  // Large delta main wing
  b.addSymmetricWing({
    rootZLead: 2.2, rootZTrail: -5.8, rootY: -0.04, rootThick: 0.15,
    tipSpan: 6.1, tipZLead: -3.6, tipZTrail: -5.9, tipY: -0.08, tipThick: 0.05,
    topColor: body, bottomColor: belly
  });

  // Forward agile canards
  b.addSymmetricWing({
    rootZLead: 4.3, rootZTrail: 2.5, rootY: 0.14, rootThick: 0.06,
    tipSpan: 2.35, tipZLead: 3.2, tipZTrail: 2.2, tipY: 0.22, tipThick: 0.03,
    topColor: stripe, bottomColor: stripe
  });

  // Single tall swept dorsal tail
  b.addFin({
    baseX: 0, tipX: 0, baseY: 0.45, tipY: 2.65,
    baseZLead: -2.8, baseZTrail: -6.3, tipZLead: -5.1, tipZTrail: -6.5,
    thick: 0.08, color: stripe
  });

  return b.build();
}

export function buildAfterburnerPlumeMesh(twin = true) {
  const b = new MeshBuilder();
  const offsets = twin ? [-0.52, 0.52] : [0.0];
  const core = [1.0, 0.86, 0.42];
  const tip = [0.96, 0.38, 0.10];
  for (const ox of offsets) {
    const sides = 7;
    const zBase = -6.7;
    const zTip = -10.2;
    const rad = twin ? 0.34 : 0.48;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p1 = { x: ox + Math.cos(a0) * rad, y: Math.sin(a0) * rad, z: zBase };
      const p2 = { x: ox + Math.cos(a1) * rad, y: Math.sin(a1) * rad, z: zBase };
      const p3 = { x: ox, y: 0, z: zTip };
      b.addTriCustom(p1, p3, p2, core, tip, core);
    }
  }
  return b.build();
}

export function buildMissileMesh() {
  const b = new MeshBuilder();
  const white = [0.92, 0.94, 0.96];
  const seeker = [0.88, 0.25, 0.15];
  b.addLoftedTube([
    { z: -1.5, rx: 0.11, ry: 0.11, yOff: 0, color: white },
    { z: 1.1, rx: 0.11, ry: 0.11, yOff: 0, color: white },
    { z: 1.65, rx: 0.02, ry: 0.02, yOff: 0, color: seeker }
  ], 6);
  b.addFin({
    baseX: 0, tipX: 0, baseY: -0.35, tipY: 0.35,
    baseZLead: -1.1, baseZTrail: -1.48, tipZLead: -1.2, tipZTrail: -1.48,
    thick: 0.02, color: seeker
  });
  b.addSymmetricWing({
    rootZLead: -1.1, rootZTrail: -1.48, rootY: 0, rootThick: 0.02,
    tipSpan: 0.36, tipZLead: -1.2, tipZTrail: -1.48, tipY: 0, tipThick: 0.02,
    topColor: seeker, bottomColor: seeker
  });
  return b.build();
}

export function buildArchipelagoTerrainMesh() {
  const b = new MeshBuilder();
  const halfExtent = 14400;
  const cells = 120; // 240m grid spacing -> 28,800 triangles, fast 60fps single draw call
  const step = (halfExtent * 2) / cells;

  const heights = new Float32Array((cells + 1) * (cells + 1));
  for (let gz = 0; gz <= cells; gz++) {
    const z = -halfExtent + gz * step;
    for (let gx = 0; gx <= cells; gx++) {
      const x = -halfExtent + gx * step;
      heights[gz * (cells + 1) + gx] = sampleTerrainHeight(x, z);
    }
  }

  function colorForTerrain(x, z, h) {
    // Check airbase asphalt runway at center island
    if (Math.abs(x) < 48 && Math.abs(z) < 820 && h > 24 && h < 33) {
      // Centerline markings
      if (Math.abs(x) < 6 && (Math.floor((z + 900) / 90) % 2 === 0)) {
        return [0.85, 0.86, 0.84];
      }
      return [0.20, 0.22, 0.25];
    }
    if (h < 14) return [0.76, 0.70, 0.52];      // Coastal sand
    if (h < 220) return [0.19, 0.38, 0.21];     // Lush coastal lowland
    if (h < 680) return [0.24, 0.34, 0.19];     // Highland forest
    if (h < 1280) return [0.37, 0.35, 0.32];    // Volcanic rock slope
    return [0.84, 0.88, 0.92];                  // High-altitude snow peak
  }

  for (let gz = 0; gz < cells; gz++) {
    const z0 = -halfExtent + gz * step;
    const z1 = z0 + step;
    for (let gx = 0; gx < cells; gx++) {
      const h00 = heights[gz * (cells + 1) + gx];
      const h10 = heights[gz * (cells + 1) + gx + 1];
      const h01 = heights[(gz + 1) * (cells + 1) + gx];
      const h11 = heights[(gz + 1) * (cells + 1) + gx + 1];

      // Skip submerged seabed triangles completely so ocean plane renders cleanly
      if (h00 < -2 && h10 < -2 && h01 < -2 && h11 < -2) continue;

      const x0 = -halfExtent + gx * step;
      const x1 = x0 + step;
      const p00 = { x: x0, y: h00, z: z0 };
      const p10 = { x: x1, y: h10, z: z0 };
      const p01 = { x: x0, y: h01, z: z1 };
      const p11 = { x: x1, y: h11, z: z1 };

      const c1 = colorForTerrain((x0 + x1 + x0) / 3, (z0 + z0 + z1) / 3, (h00 + h10 + h01) / 3);
      const c2 = colorForTerrain((x1 + x1 + x0) / 3, (z0 + z1 + z1) / 3, (h10 + h11 + h01) / 3);

      // Winding order (+Y up): (p00, p01, p10) has upward normal
      b.addTri(p00, p01, p10, c1);
      b.addTri(p10, p01, p11, c2);
    }
  }

  return b.build();
}

export function buildOceanMesh() {
  const b = new MeshBuilder();
  const extent = 38000;
  const grid = 36;
  const step = (extent * 2) / grid;
  const seaColor = [0.05, 0.21, 0.34];

  for (let gz = 0; gz < grid; gz++) {
    const z0 = -extent + gz * step;
    const z1 = z0 + step;
    for (let gx = 0; gx < grid; gx++) {
      const x0 = -extent + gx * step;
      const x1 = x0 + step;
      const p00 = { x: x0, y: 0, z: z0 };
      const p10 = { x: x1, y: 0, z: z0 };
      const p01 = { x: x0, y: 0, z: z1 };
      const p11 = { x: x1, y: 0, z: z1 };
      b.addTri(p00, p01, p10, seaColor);
      b.addTri(p10, p01, p11, seaColor);
    }
  }
  return b.build();
}

export function buildCloudDeckMesh() {
  const b = new MeshBuilder();
  // Deterministic PRNG for scattered cumulus cloud puffs between 1,450m and 3,400m
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  function addPuff(cx, cy, cz, rx, ry, rz) {
    const topC = [0.95, 0.97, 0.99];
    const botC = [0.68, 0.75, 0.83];
    const top = { x: cx, y: cy + ry, z: cz };
    const bot = { x: cx, y: cy - ry * 0.55, z: cz };
    const sides = 7;
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      ring.push({
        x: cx + Math.cos(a) * rx,
        y: cy,
        z: cz + Math.sin(a) * rz
      });
    }
    for (let i = 0; i < sides; i++) {
      const r0 = ring[i];
      const r1 = ring[(i + 1) % sides];
      b.addTri(top, r1, r0, topC);
      b.addTri(bot, r0, r1, botC);
    }
  }

  for (let c = 0; c < 68; c++) {
    const angle = rand() * Math.PI * 2;
    const dist = 900 + rand() * 14500;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const cy = 1450 + rand() * 1950;
    const puffs = 3 + Math.floor(rand() * 3);
    for (let p = 0; p < puffs; p++) {
      addPuff(
        cx + (rand() - 0.5) * 420,
        cy + (rand() - 0.5) * 85,
        cz + (rand() - 0.5) * 420,
        190 + rand() * 240,
        65 + rand() * 85,
        180 + rand() * 230
      );
    }
  }
  return b.build();
}
