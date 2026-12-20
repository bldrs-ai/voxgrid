import {identity} from './matrix.js'

/**
 * Split an affine matrix into translation, rotation, scale and shear:
 * `M = T * R * S * H`, where H is unit upper triangular (the shear).
 *
 * A mirrored matrix (negative determinant) gets a negative `scale[0]`, so
 * the rotation stays proper and keys of the same handedness interpolate well.
 *
 * `scale` here is signed and separate from `shear`, so under shear or a
 * mirror it differs from `pitch(m)` (column lengths). Use this for
 * interpolation and recomposition; use `pitch` for cell spacing (meshers,
 * legends).
 *
 * @param {ArrayLike<number>} m 4x4 column-major, affine
 * @return {{translation: number[], rotation: number[], scale: number[], shear: number[]}}
 *   rotation is a unit quaternion [x, y, z, w]; shear is [h01, h02, h12]
 */
export function decomposeMatrix(m) {
  const c0 = [m[0], m[1], m[2]]
  const c1 = [m[4], m[5], m[6]]
  const c2 = [m[8], m[9], m[10]]
  let s0 = len(c0)
  if (s0 === 0) {
    throw new Error('voxgrid: cannot decompose a matrix with a zero first column')
  }
  let r0 = c0.map((v) => v / s0)
  let k01 = dot(r0, c1)
  const t1 = sub(c1, mul(r0, k01))
  const s1 = len(t1)
  if (s1 === 0) {
    throw new Error('voxgrid: cannot decompose a matrix with dependent columns')
  }
  const r1 = t1.map((v) => v / s1)
  let k02 = dot(r0, c2)
  const k12 = dot(r1, c2)
  const t2 = sub(sub(c2, mul(r0, k02)), mul(r1, k12))
  const s2 = len(t2)
  if (s2 === 0) {
    throw new Error('voxgrid: cannot decompose a matrix with dependent columns')
  }
  const r2 = t2.map((v) => v / s2)
  if (dot(cross(r0, r1), r2) < 0) {
    // Mirror: flip the first axis. Column 0 (s0 * r0) and the shear ratios
    // are unchanged by negating r0, s0, k01 and k02 together.
    r0 = mul(r0, -1)
    s0 = -s0
    k01 = -k01
    k02 = -k02
  }
  return {
    translation: [m[12], m[13], m[14]],
    rotation: matToQuat([...r0, ...r1, ...r2]),
    scale: [s0, s1, s2],
    shear: [k01 / s0, k02 / s0, k12 / s1],
  }
}

/**
 * Inverse of decomposeMatrix.
 * @param {{translation: ArrayLike<number>, rotation: ArrayLike<number>, scale: ArrayLike<number>, shear?: ArrayLike<number>}} p
 * @return {Float64Array}
 */
export function composeMatrix(p) {
  const [x, y, z, w] = normalizeQuat(p.rotation)
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
  ] // columns of R
  const [sx, sy, sz] = p.scale
  const [h01, h02, h12] = p.shear || [0, 0, 0]
  // col0 = sx r0; col1 = sx h01 r0 + sy r1; col2 = sx h02 r0 + sy h12 r1 + sz r2
  const m = identity()
  for (let i = 0; i < 3; i++) {
    const a = r[i]
    const b = r[3 + i]
    const c = r[6 + i]
    m[i] = sx * a
    m[4 + i] = sx * h01 * a + sy * b
    m[8 + i] = sx * h02 * a + sy * h12 * b + sz * c
  }
  m[12] = p.translation[0]
  m[13] = p.translation[1]
  m[14] = p.translation[2]
  return m
}

/**
 * The placement at time t of a placementTrack. 'step' holds each key until
 * the next. 'linear' decomposes both neighbouring keys, slerps the rotation
 * and lerps translation, scale and shear. Times outside the track clamp to
 * the first or last key.
 *
 * @param {import('./types.js').PlacementTrack} track
 * @param {number} t
 * @return {Float64Array} 4x4 column-major
 */
export function interpolatePlacement(track, t) {
  const {times, matrices} = track
  const n = times.length
  if (n === 0) {
    throw new Error('voxgrid: empty placementTrack')
  }
  const key = (i) => matrices.subarray ? matrices.subarray(i * 16, i * 16 + 16) : matrices.slice(i * 16, i * 16 + 16)
  if (t <= times[0]) {
    return Float64Array.from(key(0))
  }
  if (t >= times[n - 1]) {
    return Float64Array.from(key(n - 1))
  }
  // last index with times[i] <= t
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= t) {
      lo = mid
    } else {
      hi = mid
    }
  }
  if (track.interpolation === 'step') {
    return Float64Array.from(key(lo))
  }
  const u = (t - times[lo]) / (times[lo + 1] - times[lo])
  const a = decomposeMatrix(key(lo))
  const b = decomposeMatrix(key(lo + 1))
  const lerp = (p, q) => p.map((v, i) => v + (q[i] - v) * u)
  return composeMatrix({
    translation: lerp(a.translation, b.translation),
    rotation: slerp(a.rotation, b.rotation, u),
    scale: lerp(a.scale, b.scale),
    shear: lerp(a.shear, b.shear),
  })
}

/**
 * Unit quaternion [x, y, z, w] for a rotation of `angle` radians about
 * `axis`. A zero axis or zero angle gives the identity [0, 0, 0, 1].
 * @param {ArrayLike<number>} axis
 * @param {number} angle radians
 * @return {number[]}
 */
export function quatFromAxisAngle(axis, angle) {
  const l = Math.hypot(axis[0], axis[1], axis[2])
  if (!(l > 0) || !angle) {
    return [0, 0, 0, 1]
  }
  const s = Math.sin(angle / 2) / l
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}

/** Quaternion slerp along the shorter arc. Quaternions are [x, y, z, w]. */
export function slerp(a, b, u) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  let bb = b
  if (d < 0) {
    bb = b.map((v) => -v)
    d = -d
  }
  let wa
  let wb
  if (d > 0.9995) {
    wa = 1 - u
    wb = u
  } else {
    const th = Math.acos(d)
    const s = Math.sin(th)
    wa = Math.sin((1 - u) * th) / s
    wb = Math.sin(u * th) / s
  }
  return normalizeQuat([0, 1, 2, 3].map((i) => wa * a[i] + wb * bb[i]))
}

function normalizeQuat(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]
}

// Rotation matrix given as 9 numbers (columns r0, r1, r2) to quaternion [x,y,z,w].
function matToQuat(r) {
  const m00 = r[0]
  const m10 = r[1]
  const m20 = r[2]
  const m01 = r[3]
  const m11 = r[4]
  const m21 = r[5]
  const m02 = r[6]
  const m12 = r[7]
  const m22 = r[8]
  const tr = m00 + m11 + m22
  let q
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]
  }
  return normalizeQuat(q)
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
