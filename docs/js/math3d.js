// 3D Vector, Quaternion, and Matrix4 utilities matching System.Numerics conventions
// Coordinate system: +X Right (or Port/Starboard consistent with cross product), +Y Up (Altitude), +Z Forward

export const Vec3 = {
  create(x = 0, y = 0, z = 0) {
    return { x, y, z };
  },
  clone(a) {
    return { x: a.x, y: a.y, z: a.z };
  },
  set(out, x, y, z) {
    out.x = x; out.y = y; out.z = z;
    return out;
  },
  add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
  },
  sub(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  },
  scale(a, s) {
    return { x: a.x * s, y: a.y * s, z: a.z * s };
  },
  addScaled(a, b, s) {
    return { x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s };
  },
  dot(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
  },
  cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x
    };
  },
  lengthSq(a) {
    return a.x * a.x + a.y * a.y + a.z * a.z;
  },
  length(a) {
    return Math.hypot(a.x, a.y, a.z);
  },
  distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  },
  normalize(a) {
    const len = Math.hypot(a.x, a.y, a.z);
    if (len < 1e-8) return { x: NaN, y: NaN, z: NaN };
    return { x: a.x / len, y: a.y / len, z: a.z / len };
  },
  normalizeSafe(a, fallback = { x: 0, y: 0, z: 1 }) {
    const len = Math.hypot(a.x, a.y, a.z);
    if (len < 1e-7) return { x: fallback.x, y: fallback.y, z: fallback.z };
    return { x: a.x / len, y: a.y / len, z: a.z / len };
  },
  lerp(a, b, t) {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t
    };
  }
};

export const Quat = {
  identity() {
    return { x: 0, y: 0, z: 0, w: 1 };
  },
  clone(q) {
    return { x: q.x, y: q.y, z: q.z, w: q.w };
  },
  fromAxisAngle(axis, rad) {
    const half = rad * 0.5;
    const s = Math.sin(half);
    return {
      x: axis.x * s,
      y: axis.y * s,
      z: axis.z * s,
      w: Math.cos(half)
    };
  },
  multiply(a, b) {
    return {
      x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
    };
  },
  normalize(q) {
    const len = Math.hypot(q.x, q.y, q.z, q.w);
    if (len < 1e-8) return { x: 0, y: 0, z: 0, w: 1 };
    return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
  },
  slerp(a, b, t) {
    let bx = b.x, by = b.y, bz = b.z, bw = b.w;
    let cosom = a.x * bx + a.y * by + a.z * bz + a.w * bw;
    if (cosom < 0) {
      cosom = -cosom;
      bx = -bx; by = -by; bz = -bz; bw = -bw;
    }
    let scale0, scale1;
    if (1.0 - cosom > 1e-5) {
      const omega = Math.acos(Math.min(1, cosom));
      const sinom = Math.sin(omega);
      scale0 = Math.sin((1.0 - t) * omega) / sinom;
      scale1 = Math.sin(t * omega) / sinom;
    } else {
      scale0 = 1.0 - t;
      scale1 = t;
    }
    return Quat.normalize({
      x: scale0 * a.x + scale1 * bx,
      y: scale0 * a.y + scale1 * by,
      z: scale0 * a.z + scale1 * bz,
      w: scale0 * a.w + scale1 * bw
    });
  },
  transformVec3(v, q) {
    // Matches System.Numerics.Vector3.Transform(v, q)
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const tx = 2 * (qy * v.z - qz * v.y);
    const ty = 2 * (qz * v.x - qx * v.z);
    const tz = 2 * (qx * v.y - qy * v.x);
    return {
      x: v.x + qw * tx + (qy * tz - qz * ty),
      y: v.y + qw * ty + (qz * tx - qx * tz),
      z: v.z + qw * tz + (qx * ty - qy * tx)
    };
  },
  conjugate(q) {
    return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
  },
  lookRotation(forward, upHint = { x: 0, y: 1, z: 0 }) {
    const f = Vec3.normalizeSafe(forward, { x: 0, y: 0, z: 1 });
    let r = Vec3.cross(upHint, f);
    if (Vec3.lengthSq(r) < 1e-6) {
      r = Vec3.cross({ x: 1, y: 0, z: 0 }, f);
    }
    r = Vec3.normalizeSafe(r, { x: 1, y: 0, z: 0 });
    const u = Vec3.cross(f, r);

    const m00 = r.x, m01 = u.x, m02 = f.x;
    const m10 = r.y, m11 = u.y, m12 = f.y;
    const m20 = r.z, m21 = u.z, m22 = f.z;
    const trace = m00 + m11 + m22;
    let q;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1.0);
      q = { w: 0.25 / s, x: (m21 - m12) * s, y: (m02 - m20) * s, z: (m10 - m01) * s };
    } else if (m00 > m11 && m00 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
      q = { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s };
    } else if (m11 > m22) {
      const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
      q = { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s };
    } else {
      const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
      q = { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
    }
    return Quat.normalize(q);
  }
};

export const Mat4 = {
  create() {
    const m = new Float32Array(16);
    m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
    return m;
  },
  perspective(out, fovyRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovyRad * 0.5);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
    return out;
  },
  lookAt(out, eye, center, up) {
    let zx = eye.x - center.x;
    let zy = eye.y - center.y;
    let zz = eye.z - center.z;
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up.y * zz - up.z * zy;
    let xy = up.z * zx - up.x * zz;
    let xz = up.x * zy - up.y * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
    out[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
    out[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
    out[15] = 1;
    return out;
  },
  multiply(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
      out[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return out;
  },
  fromRotationTranslationScale(out, q, pos, scale = 1) {
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;

    out[0] = (1 - (yy + zz)) * scale;
    out[1] = (xy + wz) * scale;
    out[2] = (xz - wy) * scale;
    out[3] = 0;
    out[4] = (xy - wz) * scale;
    out[5] = (1 - (xx + zz)) * scale;
    out[6] = (yz + wx) * scale;
    out[7] = 0;
    out[8] = (xz + wy) * scale;
    out[9] = (yz - wx) * scale;
    out[10] = (1 - (xx + yy)) * scale;
    out[11] = 0;
    out[12] = pos.x;
    out[13] = pos.y;
    out[14] = pos.z;
    out[15] = 1;
    return out;
  },
  projectToScreen(worldPos, viewProj, width, height) {
    const x = worldPos.x, y = worldPos.y, z = worldPos.z;
    const cx = viewProj[0] * x + viewProj[4] * y + viewProj[8] * z + viewProj[12];
    const cy = viewProj[1] * x + viewProj[5] * y + viewProj[9] * z + viewProj[13];
    const cz = viewProj[2] * x + viewProj[6] * y + viewProj[10] * z + viewProj[14];
    const cw = viewProj[3] * x + viewProj[7] * y + viewProj[11] * z + viewProj[15];
    if (cw <= 0.05) {
      return { x: 0, y: 0, inFront: false, ndcZ: -1 };
    }
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * width,
      y: (1.0 - (ndcY * 0.5 + 0.5)) * height,
      inFront: true,
      onScreen: ndcX >= -1.05 && ndcX <= 1.05 && ndcY >= -1.05 && ndcY <= 1.05,
      ndcX,
      ndcY,
      dist: cw
    };
  }
};
