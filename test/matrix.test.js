import test from 'node:test'
import {
  MAX_CELLS, cellIndex, cellCoords, pitch, determinant, isMirrored, invert, multiply, identity,
  indexToParent, parentToIndex,
} from '../src/index.js'
import {fromRows, near} from '../testutil/grids.js'

// VoxCity-style: index axes (north, east, up) into ENU (x east, y north, z up),
// 2 m cells, half-cell offset (i + 0.5) * 2. Left-handed: det < 0.
const voxcity = fromRows([
  [0, 2, 0, 1],
  [2, 0, 0, 1],
  [0, 0, 2, 1],
  [0, 0, 0, 1],
])

// DICOM-like: 0.7 x 0.7 x 2.5 mm, 15 degree gantry tilt (shear), LPS origin.
const t = Math.tan(15 * Math.PI / 180)
const dicom = fromRows([
  [0.7, 0, 0, -100],
  [0, 0.7, 2.5 * t, -120],
  [0, 0, 2.5, 30],
  [0, 0, 0, 1],
])

test('cellIndex and cellCoords: first axis slowest, round trip', (t) => {
  const dims = [4, 5, 6]
  t.assert.equal(cellIndex(dims, 0, 0, 0), 0)
  t.assert.equal(cellIndex(dims, 0, 0, 1), 1)
  t.assert.equal(cellIndex(dims, 0, 1, 0), 6)
  t.assert.equal(cellIndex(dims, 1, 0, 0), 30)
  t.assert.equal(cellIndex(dims, 3, 4, 5), 119)
  for (let c = 0; c < 120; c++) {
    const [i, j, k] = cellCoords(dims, c)
    t.assert.equal(cellIndex(dims, i, j, k), c)
  }
  t.assert.deepEqual(cellCoords(dims, 119), [3, 4, 5])
})

test('cellIndex beyond 2^31 stays exact', (t) => {
  const dims = [2000, 2000, 1000]
  const c = cellIndex(dims, 1999, 1999, 999)
  t.assert.equal(c, 3999999999)
  t.assert.ok(c <= MAX_CELLS)
  t.assert.deepEqual(cellCoords(dims, c), [1999, 1999, 999])
})

test('pitch is the column lengths', (t) => {
  near(t, pitch(voxcity), [2, 2, 2])
  near(t, pitch(dicom), [0.7, 0.7, 2.5 * Math.hypot(1, Math.tan(15 * Math.PI / 180)) / 1], 1e-9)
  near(t, pitch(identity()), [1, 1, 1])
})

test('determinant and isMirrored', (t) => {
  t.assert.equal(determinant(identity()), 1)
  t.assert.ok(Math.abs(determinant(voxcity) - -8) < 1e-12)
  t.assert.equal(isMirrored(voxcity), true)
  t.assert.equal(isMirrored(identity()), false)
  t.assert.ok(Math.abs(determinant(dicom) - 0.7 * 0.7 * 2.5) < 1e-12)
  t.assert.equal(isMirrored(dicom), false)
})

test('indexToParent: VoxCity left-handed placement, half-cell centre', (t) => {
  // cell (0,0,0): centre at north=1, east=1, up=1 m
  near(t, indexToParent(voxcity, [0, 0, 0]), [1, 1, 1])
  // one cell north (i+1) moves +2 in y (north), one east (j+1) moves +2 in x
  near(t, indexToParent(voxcity, [1, 0, 0]), [1, 3, 1])
  near(t, indexToParent(voxcity, [0, 1, 0]), [3, 1, 1])
  near(t, indexToParent(voxcity, [0, 0, 1]), [1, 1, 3])
})

test('parentToIndex inverts indexToParent (mirrored and sheared)', (t) => {
  for (const m of [voxcity, dicom]) {
    for (const ijk of [[0, 0, 0], [3, 7, 11], [10.5, -2, 4.25]]) {
      near(t, parentToIndex(m, indexToParent(m, ijk)), ijk, 1e-9)
    }
  }
})

test('sheared DICOM round trip: general inverse * matrix = identity', (t) => {
  near(t, multiply(invert(dicom), dicom), identity(), 1e-12)
  near(t, multiply(dicom, invert(dicom)), identity(), 1e-12)
  // a hit point rounded back to the cell, after the half-cell step along the axis
  const p = indexToParent(dicom, [10, 20, 30])
  near(t, parentToIndex(dicom, p).map(Math.round), [10, 20, 30])
})

test('invert rejects a singular matrix', (t) => {
  const m = identity()
  m[5] = 0
  t.assert.throws(() => invert(m), /singular/)
})

test('invert handles a general affine (rotation + translation + scale)', (t) => {
  const c = Math.cos(0.7)
  const s = Math.sin(0.7)
  const m = fromRows([[2 * c, -2 * s, 0, 5], [2 * s, 2 * c, 0, -3], [0, 0, 3, 9], [0, 0, 0, 1]])
  near(t, multiply(m, invert(m)), identity(), 1e-12)
})

test('parentToIndex accepts a precomputed inverse; invertMatrix is invert', async (t) => {
  const {parentToIndex, invertMatrix, indexToParent} = await import('../src/index.js')
  t.assert.equal(invertMatrix, invert)
  const m = fromRows([[0, 2, 0, 1], [2, 0, 0, 1], [0, 0, 2, 1], [0, 0, 0, 1]])
  const inv = invertMatrix(m)
  const p = indexToParent(m, [3, 4, 5])
  near(t, parentToIndex(m, p, inv), [3, 4, 5], 1e-12)
  near(t, parentToIndex(m, p), parentToIndex(m, p, inv), 1e-12)
})
