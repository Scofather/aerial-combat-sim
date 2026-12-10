// Procedural 3D triangle meshes for Sandbox Aircraft, Naval Carrier, Runways, Sky Rings, Balloons, & Archipelago
import { Vec3 } from './math3d.js';
import { sampleTerrainHeight, SANDBOX_LOCATIONS } from './physics.js';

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

  addBox(cx, cy, cz, hx, hy, hz, color) {
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    // Top / Bottom
    this.addQuad({ x: x0, y: y1, z: z0 }, { x: x0, y: y1, z: z1 }, { x: x1, y: y1, z: z1 }, { x: x1, y: y1, z: z0 }, color);
    this.addQuad({ x: x0, y: y0, z: z1 }, { x: x0, y: y0, z: z0 }, { x: x1, y: y0, z: z0 }, { x: x1, y: y0, z: z1 }, color);
    // Front (+Z) / Back (-Z)
    this.addQuad({ x: x0, y: y0, z: z1 }, { x: x1, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, { x: x0, y: y1, z: z1 }, color);
    this.addQuad({ x: x1, y: y0, z: z0 }, { x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z0 }, { x: x1, y: y1, z: z0 }, color);
    // Left (+X) / Right (-X)
    this.addQuad({ x: x1, y: y0, z: z1 }, { x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, { x: x1, y: y1, z: z1 }, color);
    this.addQuad({ x: x0, y: y0, z: z0 }, { x: x0, y: y0, z: z1 }, { x: x0, y: y1, z: z1 }, { x: x0, y: y1, z: z0 }, color);
  }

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

  addSymmetricWing({ rootZLead, rootZTrail, rootY, rootThick, tipSpan, tipZLead, tipZTrail, tipY, tipThick, topColor, bottomColor }) {
    for (const sign of [1, -1]) {
      const rLeadTop = { x: sign * 0.42, y: rootY + rootThick, z: rootZLead };
      const rTrailTop = { x: sign * 0.42, y: rootY + rootThick * 0.35, z: rootZTrail };
      const rLeadBot = { x: sign * 0.42, y: rootY - rootThick * 0.6, z: rootZLead };
      const rTrailBot = { x: sign * 0.42, y: rootY - rootThick * 0.25, z: rootZTrail };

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

export function buildLandingGearMesh(oversizedTundra = false) {
  const b = new MeshBuilder();
  const strut = [0.24, 0.27, 0.30];
  const tire = [0.11, 0.12, 0.13];
  const wheelR = oversizedTundra ? 0.52 : 0.34;
  const wheelW = oversizedTundra ? 0.22 : 0.13;

  // Main gear struts & tires
  for (const s of [-1, 1]) {
    b.addBox(s * 1.35, -0.95, 0.35, 0.07, 0.75, 0.08, strut);
    b.addBox(s * 1.45, -1.65, 0.35, wheelW, wheelR, wheelR, tire);
  }
  // Nose / tail wheel
  if (oversizedTundra) {
    b.addBox(0, -0.82, -4.1, 0.05, 0.45, 0.06, strut);
    b.addBox(0, -1.25, -4.1, 0.11, 0.24, 0.24, tire);
  } else {
    b.addBox(0, -0.95, 3.6, 0.06, 0.72, 0.07, strut);
    b.addBox(0, -1.68, 3.6, 0.11, 0.28, 0.28, tire);
  }
  return b.build();
}

export function buildBushPropMesh(isWingman = false) {
  const b = new MeshBuilder();
  const cream = isWingman ? [0.85, 0.89, 0.94] : [0.95, 0.93, 0.86];
  const accent = isWingman ? [0.18, 0.54, 0.84] : [0.88, 0.34, 0.14];
  const glass = [0.18, 0.32, 0.42];
  const strut = [0.22, 0.25, 0.28];

  // Boxy high-visibility backcountry cabin fuselage
  b.addLoftedTube([
    { z: -4.9, rx: 0.10, ry: 0.18, yOff: 0.10, color: accent },
    { z: -2.6, rx: 0.40, ry: 0.48, yOff: 0.08, color: cream },
    { z: -0.4, rx: 0.68, ry: 0.82, yOff: 0.12, color: cream },
    { z: 1.9, rx: 0.68, ry: 0.78, yOff: 0.06, color: glass },
    { z: 3.7, rx: 0.52, ry: 0.54, yOff: -0.06, color: accent },
    { z: 4.5, rx: 0.10, ry: 0.10, yOff: -0.06, color: accent }
  ], 8);

  // High straight STOL wing mounted above cabin
  b.addSymmetricWing({
    rootZLead: 1.85, rootZTrail: -0.45, rootY: 0.86, rootThick: 0.16,
    tipSpan: 6.7, tipZLead: 1.75, tipZTrail: -0.35, tipY: 0.98, tipThick: 0.12,
    topColor: accent, bottomColor: cream
  });

  // Wing support struts
  for (const s of [-1, 1]) {
    const p0 = { x: s * 0.62, y: -0.35, z: 0.8 };
    const p1 = { x: s * 0.62, y: -0.25, z: 0.68 };
    const p2 = { x: s * 3.8, y: 0.88, z: 0.75 };
    const p3 = { x: s * 3.8, y: 0.82, z: 0.88 };
    b.addQuad(p0, p1, p2, p3, strut);
    b.addQuad(p3, p2, p1, p0, strut);
  }

  // Tailplane & rudder
  b.addSymmetricWing({
    rootZLead: -3.6, rootZTrail: -4.85, rootY: 0.18, rootThick: 0.07,
    tipSpan: 2.2, tipZLead: -3.9, tipZTrail: -4.8, tipY: 0.18, tipThick: 0.05,
    topColor: accent, bottomColor: cream
  });
  b.addFin({
    baseX: 0, tipX: 0, baseY: 0.2, tipY: 1.75,
    baseZLead: -3.4, baseZTrail: -4.9, tipZLead: -4.1, tipZTrail: -4.85,
    thick: 0.07, color: accent
  });

  return b.build();
}

export function buildSailplaneMesh(isWingman = false) {
  const b = new MeshBuilder();
  const glossWhite = [0.96, 0.97, 0.99];
  const wingletRed = isWingman ? [0.18, 0.68, 0.92] : [0.92, 0.28, 0.18];
  const canopy = [0.16, 0.34, 0.48];

  // Ultra-slender composite glider pod & tailboom
  b.addLoftedTube([
    { z: -5.6, rx: 0.09, ry: 0.11, yOff: 0.08, color: glossWhite },
    { z: -2.2, rx: 0.18, ry: 0.20, yOff: 0.02, color: glossWhite },
    { z: 0.4, rx: 0.42, ry: 0.46, yOff: 0.0, color: glossWhite },
    { z: 2.4, rx: 0.38, ry: 0.42, yOff: -0.04, color: glossWhite },
    { z: 4.1, rx: 0.05, ry: 0.05, yOff: -0.14, color: glossWhite }
  ], 8);

  // Flush panoramic glider canopy
  b.addLoftedTube([
    { z: 0.2, rx: 0.08, ry: 0.06, yOff: 0.34, color: canopy },
    { z: 1.5, rx: 0.33, ry: 0.30, yOff: 0.32, color: canopy },
    { z: 3.1, rx: 0.24, ry: 0.20, yOff: 0.14, color: canopy },
    { z: 3.7, rx: 0.05, ry: 0.04, yOff: -0.02, color: canopy }
  ], 6);

  // Ultra-long high-aspect 18m-class glider wings
  b.addSymmetricWing({
    rootZLead: 1.15, rootZTrail: -0.15, rootY: 0.12, rootThick: 0.10,
    tipSpan: 10.6, tipZLead: 0.45, tipZTrail: -0.10, tipY: 0.58, tipThick: 0.035,
    topColor: glossWhite, bottomColor: glossWhite
  });

  // Upturned aerodynamic winglets
  for (const s of [-1, 1]) {
    b.addFin({
      baseX: s * 10.55, tipX: s * 10.95, baseY: 0.56, tipY: 1.32,
      baseZLead: 0.42, baseZTrail: -0.08, tipZLead: 0.12, tipZTrail: -0.16,
      thick: 0.03, color: wingletRed
    });
  }

  // High T-Tail vertical fin & horizontal stabilizer
  b.addFin({
    baseX: 0, tipX: 0, baseY: 0.1, tipY: 1.55,
    baseZLead: -4.4, baseZTrail: -5.55, tipZLead: -4.95, tipZTrail: -5.6,
    thick: 0.05, color: glossWhite
  });
  b.addSymmetricWing({
    rootZLead: -4.9, rootZTrail: -5.55, rootY: 1.52, rootThick: 0.04,
    tipSpan: 1.85, tipZLead: -5.1, tipZTrail: -5.55, tipY: 1.52, tipThick: 0.03,
    topColor: wingletRed, bottomColor: glossWhite
  });

  return b.build();
}

export function buildVintagePropMesh(isWingman = false) {
  const b = new MeshBuilder();
  const bodyTop = isWingman ? [0.22, 0.34, 0.48] : [0.23, 0.35, 0.28];
  const bodyBelly = [0.60, 0.67, 0.71];
  const accent = isWingman ? [0.36, 0.78, 0.96] : [0.94, 0.76, 0.20];
  const canopy = [0.16, 0.28, 0.38];

  b.addLoftedTube([
    { z: -5.4, rx: 0.12, ry: 0.16, yOff: 0.1, color: bodyTop },
    { z: -3.2, rx: 0.36, ry: 0.44, yOff: 0.05, color: bodyTop },
    { z: -0.6, rx: 0.62, ry: 0.72, yOff: 0.02, color: bodyTop },
    { z: 1.8, rx: 0.64, ry: 0.74, yOff: 0.0, color: bodyTop },
    { z: 4.1, rx: 0.48, ry: 0.52, yOff: -0.04, color: accent },
    { z: 4.9, rx: 0.06, ry: 0.06, yOff: -0.04, color: accent }
  ], 8);

  b.addLoftedTube([
    { z: -1.8, rx: 0.08, ry: 0.08, yOff: 0.52, color: canopy },
    { z: -0.7, rx: 0.38, ry: 0.42, yOff: 0.58, color: canopy },
    { z: 0.7, rx: 0.36, ry: 0.38, yOff: 0.55, color: canopy },
    { z: 1.5, rx: 0.10, ry: 0.10, yOff: 0.48, color: canopy }
  ], 6);

  b.addSymmetricWing({
    rootZLead: 1.75, rootZTrail: -0.75, rootY: -0.18, rootThick: 0.16,
    tipSpan: 6.2, tipZLead: 0.95, tipZTrail: -0.45, tipY: 0.22, tipThick: 0.07,
    topColor: bodyTop, bottomColor: bodyBelly
  });

  b.addSymmetricWing({
    rootZLead: 0.95, rootZTrail: -0.45, rootY: 0.22, rootThick: 0.07,
    tipSpan: 6.8, tipZLead: 0.62, tipZTrail: -0.25, tipY: 0.28, tipThick: 0.04,
    topColor: accent, bottomColor: accent
  });

  b.addSymmetricWing({
    rootZLead: -3.8, rootZTrail: -5.0, rootY: 0.14, rootThick: 0.08,
    tipSpan: 2.3, tipZLead: -4.15, tipZTrail: -4.95, tipY: 0.16, tipThick: 0.04,
    topColor: bodyTop, bottomColor: bodyBelly
  });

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

export function buildModernJetMesh(isWingman = false) {
  const b = new MeshBuilder();
  const topGray = isWingman ? [0.20, 0.36, 0.56] : [0.36, 0.43, 0.50];
  const bellyGray = [0.55, 0.61, 0.67];
  const trim = isWingman ? [0.95, 0.75, 0.18] : [0.22, 0.68, 0.90];
  const nozzle = [0.16, 0.17, 0.20];
  const canopy = [0.18, 0.35, 0.45];

  b.addLoftedTube([
    { z: -6.8, rx: 0.95, ry: 0.38, yOff: 0.0, color: nozzle },
    { z: -5.4, rx: 1.25, ry: 0.54, yOff: 0.04, color: topGray },
    { z: -1.5, rx: 1.38, ry: 0.62, yOff: 0.05, color: topGray },
    { z: 2.2, rx: 0.98, ry: 0.56, yOff: 0.02, color: topGray },
    { z: 5.2, rx: 0.52, ry: 0.34, yOff: -0.05, color: topGray },
    { z: 8.2, rx: 0.05, ry: 0.04, yOff: -0.14, color: bellyGray }
  ], 8);

  b.addLoftedTube([
    { z: 0.4, rx: 0.12, ry: 0.08, yOff: 0.52, color: canopy },
    { z: 2.2, rx: 0.48, ry: 0.46, yOff: 0.58, color: canopy },
    { z: 4.1, rx: 0.42, ry: 0.38, yOff: 0.46, color: canopy },
    { z: 5.4, rx: 0.08, ry: 0.06, yOff: 0.25, color: canopy }
  ], 6);

  b.addSymmetricWing({
    rootZLead: 2.4, rootZTrail: -3.8, rootY: 0.04, rootThick: 0.16,
    tipSpan: 6.9, tipZLead: -1.9, tipZTrail: -4.3, tipY: -0.04, tipThick: 0.05,
    topColor: topGray, bottomColor: bellyGray
  });

  b.addSymmetricWing({
    rootZLead: -1.7, rootZTrail: -4.4, rootY: -0.04, rootThick: 0.07,
    tipSpan: 7.25, tipZLead: -1.6, tipZTrail: -4.5, tipY: -0.04, tipThick: 0.07,
    topColor: trim, bottomColor: trim
  });

  b.addSymmetricWing({
    rootZLead: -4.5, rootZTrail: -6.9, rootY: 0.02, rootThick: 0.09,
    tipSpan: 3.7, tipZLead: -5.8, tipZTrail: -7.3, tipY: -0.02, tipThick: 0.04,
    topColor: topGray, bottomColor: bellyGray
  });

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

export function buildDeltaJetMesh(isWingman = false) {
  const b = new MeshBuilder();
  const body = [0.88, 0.90, 0.93];
  const belly = [0.28, 0.34, 0.40];
  const stripe = isWingman ? [0.20, 0.66, 0.92] : [0.92, 0.36, 0.14];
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

  b.addSymmetricWing({
    rootZLead: 2.2, rootZTrail: -5.8, rootY: -0.04, rootThick: 0.15,
    tipSpan: 6.1, tipZLead: -3.6, tipZTrail: -5.9, tipY: -0.08, tipThick: 0.05,
    topColor: body, bottomColor: belly
  });

  b.addSymmetricWing({
    rootZLead: 4.3, rootZTrail: 2.5, rootY: 0.14, rootThick: 0.06,
    tipSpan: 2.35, tipZLead: 3.2, tipZTrail: 2.2, tipY: 0.22, tipThick: 0.03,
    topColor: stripe, bottomColor: stripe
  });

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

/**
 * Builds the 3D Offshore Naval Aircraft Carrier (CVN-78) at SANDBOX_LOCATIONS.carrier
 */
export function buildAircraftCarrierMesh() {
  const b = new MeshBuilder();
  const c = SANDBOX_LOCATIONS.carrier;
  const hullCol = [0.28, 0.32, 0.36];
  const deckCol = [0.19, 0.21, 0.24];
  const lineWhite = [0.88, 0.90, 0.90];
  const lineYellow = [0.92, 0.74, 0.18];
  const islandCol = [0.38, 0.43, 0.48];

  // Lower hull rising from waterline (0m) to flight deck (22m)
  b.addBox(c.x, 10.5, c.z, 28, 10.5, 152, hullCol);
  // Wide flight deck overhang (84m wide x 330m long, top at y = 22.0m)
  b.addBox(c.x, 21.3, c.z, 42, 0.7, 165, deckCol);

  // Runway centerline dashes & threshold stripes on flight deck (y = 22.08m)
  const yMark = 22.08;
  for (let z = -148; z <= 148; z += 24) {
    b.addQuad(
      { x: c.x - 1.6, y: yMark, z: c.z + z },
      { x: c.x - 1.6, y: yMark, z: c.z + z + 13 },
      { x: c.x + 1.6, y: yMark, z: c.z + z + 13 },
      { x: c.x + 1.6, y: yMark, z: c.z + z },
      lineWhite
    );
  }
  // Yellow catapult track & arresting gear zone bars
  for (const az of [-125, -95, -65, -35]) {
    b.addQuad(
      { x: c.x - 24, y: yMark, z: c.z + az },
      { x: c.x - 24, y: yMark, z: c.z + az + 1.8 },
      { x: c.x + 24, y: yMark, z: c.z + az + 1.8 },
      { x: c.x + 24, y: yMark, z: c.z + az },
      lineYellow
    );
  }

  // Starboard Control Island superstructure (-X is starboard!)
  b.addBox(c.x - 33, 31, c.z + 10, 6.5, 9.0, 26, islandCol);
  b.addBox(c.x - 33, 43, c.z + 8, 3.2, 4.5, 9, hullCol);
  b.addBox(c.x - 33, 52, c.z + 8, 0.8, 6.0, 0.8, lineWhite);

  return b.build();
}

/**
 * Builds a 3D Torus / Octagonal Aerobatic Sky Ring of radius ~46m centered at (0,0,0) facing +Z
 */
export function buildSkyRingMesh(collected = false) {
  const b = new MeshBuilder();
  const outerR = 46;
  const tubeR = 3.2;
  const segs = 16;
  const mainCol = collected ? [0.22, 0.95, 0.56] : [0.98, 0.68, 0.16];
  const innerCol = collected ? [0.70, 1.0, 0.85] : [1.0, 0.92, 0.55];

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const col = (i % 2 === 0) ? mainCol : innerCol;
    const rIn = outerR - tubeR, rOut = outerR + tubeR;
    const zF = tubeR * 0.9, zB = -tubeR * 0.9;

    // Front face
    b.addQuad(
      { x: c0 * rIn, y: s0 * rIn, z: zF },
      { x: c0 * rOut, y: s0 * rOut, z: zF },
      { x: c1 * rOut, y: s1 * rOut, z: zF },
      { x: c1 * rIn, y: s1 * rIn, z: zF },
      col
    );
    // Back face
    b.addQuad(
      { x: c1 * rIn, y: s1 * rIn, z: zB },
      { x: c1 * rOut, y: s1 * rOut, z: zB },
      { x: c0 * rOut, y: s0 * rOut, z: zB },
      { x: c0 * rIn, y: s0 * rIn, z: zB },
      col
    );
    // Inner & Outer rims
    b.addQuad(
      { x: c0 * rOut, y: s0 * rOut, z: zB },
      { x: c1 * rOut, y: s1 * rOut, z: zB },
      { x: c1 * rOut, y: s1 * rOut, z: zF },
      { x: c0 * rOut, y: s0 * rOut, z: zF },
      mainCol
    );
    b.addQuad(
      { x: c1 * rIn, y: s1 * rIn, z: zB },
      { x: c0 * rIn, y: s0 * rIn, z: zB },
      { x: c0 * rIn, y: s0 * rIn, z: zF },
      { x: c1 * rIn, y: s1 * rIn, z: zF },
      innerCol
    );
  }
  return b.build();
}

/**
 * Builds colorful scenic Hot-Air Balloons floating peacefully around the islands
 */
export function buildHotAirBalloonMesh(paletteIdx = 0) {
  const b = new MeshBuilder();
  const palettes = [
    [[0.94, 0.32, 0.22], [0.98, 0.82, 0.22]],
    [[0.18, 0.66, 0.88], [0.95, 0.96, 0.98]],
    [[0.22, 0.78, 0.52], [0.96, 0.72, 0.18]]
  ];
  const [cA, cB] = palettes[paletteIdx % palettes.length];
  const sides = 10;
  const rings = [
    { y: 0, r: 2.2 },
    { y: 8, r: 10.5 },
    { y: 19, r: 15.0 },
    { y: 29, r: 12.2 },
    { y: 35, r: 4.5 },
    { y: 37, r: 0.2 }
  ];

  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = rings[s], r1 = rings[s + 1];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p1 = { x: Math.cos(a0) * r0.r, y: r0.y, z: Math.sin(a0) * r0.r };
      const p2 = { x: Math.cos(a1) * r0.r, y: r0.y, z: Math.sin(a1) * r0.r };
      const p3 = { x: Math.cos(a1) * r1.r, y: r1.y, z: Math.sin(a1) * r1.r };
      const p4 = { x: Math.cos(a0) * r1.r, y: r1.y, z: Math.sin(a0) * r1.r };
      b.addQuad(p1, p4, p3, p2, (i + s) % 2 === 0 ? cA : cB);
    }
  }
  // Wicker basket below envelope
  b.addBox(0, -4.5, 0, 1.8, 1.5, 1.8, [0.48, 0.34, 0.20]);
  return b.build();
}

export function buildArchipelagoTerrainMesh() {
  const b = new MeshBuilder();
  const halfExtent = 14400;
  const cells = 120;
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
    // Main Emerald Bay Airbase Runway
    if (Math.abs(x) < 52 && Math.abs(z) < 860 && h > 24 && h < 33) {
      if (Math.abs(x) < 6 && (Math.floor((z + 900) / 90) % 2 === 0)) return [0.88, 0.90, 0.88];
      return [0.20, 0.22, 0.25];
    }
    // North Peak Mountain Bush Airstrip
    if (Math.abs(x) < 48 && Math.abs(z - 8450) < 430 && Math.abs(h - 920) < 6) {
      if (Math.abs(x) < 6 && (Math.floor((z + 400) / 70) % 2 === 0)) return [0.90, 0.80, 0.45];
      return [0.34, 0.29, 0.23]; // Packed gravel bush strip
    }
    if (h < 14) return [0.76, 0.70, 0.52];
    if (h < 220) return [0.19, 0.38, 0.21];
    if (h < 680) return [0.24, 0.34, 0.19];
    if (h < 1280) return [0.37, 0.35, 0.32];
    return [0.84, 0.88, 0.92];
  }

  for (let gz = 0; gz < cells; gz++) {
    const z0 = -halfExtent + gz * step;
    const z1 = z0 + step;
    for (let gx = 0; gx < cells; gx++) {
      const h00 = heights[gz * (cells + 1) + gx];
      const h10 = heights[gz * (cells + 1) + gx + 1];
      const h01 = heights[(gz + 1) * (cells + 1) + gx];
      const h11 = heights[(gz + 1) * (cells + 1) + gx + 1];

      if (h00 < -2 && h10 < -2 && h01 < -2 && h11 < -2) continue;

      const x0 = -halfExtent + gx * step;
      const x1 = x0 + step;
      const p00 = { x: x0, y: h00, z: z0 };
      const p10 = { x: x1, y: h10, z: z0 };
      const p01 = { x: x0, y: h01, z: z1 };
      const p11 = { x: x1, y: h11, z: z1 };

      const c1 = colorForTerrain((x0 + x1 + x0) / 3, (z0 + z0 + z1) / 3, (h00 + h10 + h01) / 3);
      const c2 = colorForTerrain((x1 + x1 + x0) / 3, (z0 + z1 + z1) / 3, (h10 + h11 + h01) / 3);

      b.addTri(p00, p01, p10, c1);
      b.addTri(p10, p01, p11, c2);
    }
  }

  return b.build();
}

export function buildAirfieldsDetailMesh() {
  const b = new MeshBuilder();
  const asphalt = [0.19, 0.21, 0.24];
  const shoulder = [0.27, 0.30, 0.32];
  const white = [0.90, 0.92, 0.92];
  const yellow = [0.92, 0.76, 0.22];
  const gravel = [0.36, 0.31, 0.25];

  // 1. Emerald Bay Main Runway 36 (y = 28.18m, z in [-840..840], segmented every 70m for crisp near-camera rendering)
  const yMain = 28.18;
  for (let z = -840; z < 840; z += 70) {
    const z1 = z + 70;
    b.addQuad({ x: -38, y: yMain - 0.04, z }, { x: -38, y: yMain - 0.04, z: z1 }, { x: 38, y: yMain - 0.04, z: z1 }, { x: 38, y: yMain - 0.04, z }, shoulder);
    b.addQuad({ x: -30, y: yMain, z }, { x: -30, y: yMain, z: z1 }, { x: 30, y: yMain, z: z1 }, { x: 30, y: yMain, z }, asphalt);
    // Centerline stripe
    b.addQuad({ x: -1.3, y: yMain + 0.05, z: z + 14 }, { x: -1.3, y: yMain + 0.05, z: z + 48 }, { x: 1.3, y: yMain + 0.05, z: z + 48 }, { x: 1.3, y: yMain + 0.05, z: z + 14 }, white);
  }
  // Runway threshold piano-key bars at South (-815) and North (+790) ends
  for (const tz of [-818, 794]) {
    for (let k = -22; k <= 22; k += 5.5) {
      if (Math.abs(k) < 3) continue;
      b.addQuad(
        { x: k - 1.5, y: yMain + 0.06, z: tz },
        { x: k - 1.5, y: yMain + 0.06, z: tz + 24 },
        { x: k + 1.5, y: yMain + 0.06, z: tz + 24 },
        { x: k + 1.5, y: yMain + 0.06, z: tz },
        white
      );
    }
  }

  // Hangars & Control Tower beside Emerald Bay Runway
  b.addBox(125, 39, -320, 26, 11, 38, [0.42, 0.46, 0.50]);
  b.addBox(125, 39, -210, 26, 11, 38, [0.36, 0.41, 0.46]);
  b.addBox(125, 48, -110, 9, 20, 9, [0.76, 0.79, 0.82]);
  b.addBox(125, 70, -110, 13, 4, 13, [0.20, 0.35, 0.46]);

  // 2. North Peak Mountain Bush Strip (y = 920.18m, z in [8030..8870])
  const yMtn = 920.18;
  for (let z = 8030; z < 8870; z += 70) {
    const z1 = z + 70;
    b.addQuad({ x: -24, y: yMtn, z }, { x: -24, y: yMtn, z: z1 }, { x: 24, y: yMtn, z: z1 }, { x: 24, y: yMtn, z }, gravel);
    b.addQuad({ x: -1.1, y: yMtn + 0.05, z: z + 18 }, { x: -1.1, y: yMtn + 0.05, z: z + 46 }, { x: 1.1, y: yMtn + 0.05, z: z + 46 }, { x: 1.1, y: yMtn + 0.05, z: z + 18 }, yellow);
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
      ring.push({ x: cx + Math.cos(a) * rx, y: cy, z: cz + Math.sin(a) * rz });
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
