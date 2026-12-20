/** 4x4 column-major matrix helpers and cell index arithmetic. No dependencies. */

/** A grid holds at most 2^32 - 1 cells: cell indices are Uint32. */
export const MAX_CELLS = 2 ** 32 - 1

/**
 * Cell index `c = (i * n1 + j) * n2 + k`. No bounds check.
 * @param {ArrayLike<number>} dims
 * @return {number}
 */
export function cellIndex(dims, i, j, k) {
  return (i * dims[1] + j) * dims[2] + k
}

/**
 * Inverse of cellIndex.
 * @param {ArrayLike<number>} dims
 * @param {number} c
 * @return {[number, number, number]}
 */
export function cellCoords(dims, c) {
  const n1 = dims[1]
  const n2 = dims[2]
  const k = c % n2
  const ij = (c - k) / n2
  const j = ij % n1
  const i = (ij - j) / n1
  return [i, j, k]
}

/** @return {Float64Array} */
export function identity() {
  const m = new Float64Array(16)
  m[0] = m[5] = m[10] = m[15] = 1
  return m
}

/**
 * a * b (apply b first, then a), column-major.
 * @return {Float64Array}
 */
export function multiply(a, b) {
  const o = new Float64Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let t = 0; t < 4; t++) {
        s += a[t * 4 + r] * b[c * 4 + t]
      }
      o[c * 4 + r] = s
    }
  }
  return o
}

/**
 * Lengths of the first three columns: the spacing between neighbouring cell
 * centres along each index axis. Use this for meshers and legends.
 *
 * Under shear or a mirror it differs from `decomposeMatrix(m).scale`, which
 * is signed (negative first entry for a mirror) and factors the shear out
 * separately; use that scale only for interpolation and recomposition.
 * @return {[number, number, number]}
 */
export function pitch(m) {
  return [
    Math.hypot(m[0], m[1], m[2]),
    Math.hypot(m[4], m[5], m[6]),
    Math.hypot(m[8], m[9], m[10]),
  ]
}

/**
 * Determinant of the linear (upper-left 3x3) part, which is the determinant
 * of an affine matrix.
 */
export function determinant(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) -
    m[4] * (m[1] * m[10] - m[9] * m[2]) +
    m[8] * (m[1] * m[6] - m[5] * m[2])
}

/** True when the placement is left-handed (negative determinant). */
export function isMirrored(m) {
  return determinant(m) < 0
}

/**
 * General 4x4 inverse (cofactor expansion). Throws if singular.
 * @return {Float64Array}
 */
export function invert(m) {
  const a = m
  const inv = new Float64Array(16)
  inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10]
  inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10]
  inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9]
  inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9]
  inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10]
  inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10]
  inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9]
  inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9]
  inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6]
  inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6]
  inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5]
  inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5]
  inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6]
  inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6]
  inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5]
  inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5]
  const det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12]
  if (!det || !Number.isFinite(det)) {
    throw new Error('voxgrid: matrix is singular')
  }
  for (let i = 0; i < 16; i++) {
    inv[i] /= det
  }
  return inv
}

/**
 * Map a point through an affine matrix (w assumed 1, perspective row ignored).
 * @return {[number, number, number]}
 */
export function transformPoint(m, p) {
  const [x, y, z] = p
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

/**
 * A cell's index (i, j, k) to its centre in the parent frame.
 * @return {[number, number, number]}
 */
export function indexToParent(matrix, ijk) {
  return transformPoint(matrix, ijk)
}

/** Alias of `invert`, named for the picking recipe in the README. */
export const invertMatrix = invert

/**
 * A parent-frame point to fractional index space. Round to get the cell
 * (centre convention: cell i covers i - 0.5 .. i + 0.5).
 *
 * Inverting costs a 4x4 cofactor pass per call. For many points (picking,
 * meshing) pass `inverse = invertMatrix(matrix)` computed once.
 * @param {ArrayLike<number>} matrix
 * @param {ArrayLike<number>} p
 * @param {ArrayLike<number>} [inverse] precomputed `invertMatrix(matrix)`
 * @return {[number, number, number]}
 */
export function parentToIndex(matrix, p, inverse) {
  return transformPoint(inverse || invert(matrix), p)
}
