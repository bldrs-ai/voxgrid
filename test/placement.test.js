import test from 'node:test'
import {decomposeMatrix, composeMatrix, interpolatePlacement, identity, determinant, multiply} from '../src/index.js'
import {fromRows, near} from '../testutil/grids.js'

const rotZ = (a) => fromRows([[Math.cos(a), -Math.sin(a), 0, 0], [Math.sin(a), Math.cos(a), 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])
const tilt = Math.tan(15 * Math.PI / 180)
const dicom = fromRows([[0.7, 0, 0, -100], [0, 0.7, 2.5 * tilt, -120], [0, 0, 2.5, 30], [0, 0, 0, 1]])
const voxcity = fromRows([[0, 2, 0, 1], [2, 0, 0, 1], [0, 0, 2, 1], [0, 0, 0, 1]])

test('decompose/compose round trip: identity, rotation, mirrored, sheared', (t) => {
  const rotated = multiply(rotZ(0.8), fromRows([[2, 0, 0, 5], [0, 3, 0, 6], [0, 0, 4, 7], [0, 0, 0, 1]]))
  const rotShear = multiply(rotZ(-1.1), dicom)
  for (const m of [identity(), rotated, voxcity, dicom, rotShear]) {
    near(t, composeMatrix(decomposeMatrix(m)), m, 1e-9)
  }
})

test('decompose parts: scale, shear and translation', (t) => {
  const d = decomposeMatrix(dicom)
  near(t, d.translation, [-100, -120, 30])
  near(t, d.scale, [0.7, 0.7, 2.5])
  t.assert.ok(Math.abs(d.shear[2]) > 0, 'shear present')
  near(t, d.rotation, [0, 0, 0, 1], 1e-9)
})

test('mirrored matrix gets a negative first scale and a proper rotation', (t) => {
  const d = decomposeMatrix(voxcity)
  t.assert.ok(d.scale[0] < 0)
  t.assert.ok(d.scale[1] > 0 && d.scale[2] > 0)
  near(t, d.scale.map(Math.abs), [2, 2, 2])
  const rd = composeMatrix({...d, scale: [1, 1, 1], shear: [0, 0, 0], translation: [0, 0, 0]})
  t.assert.ok(Math.abs(determinant(rd) - 1) < 1e-12)
})

test('decompose rejects degenerate matrices', (t) => {
  const m = identity()
  m[5] = 0
  t.assert.throws(() => decomposeMatrix(m), /dependent|zero/)
  t.assert.throws(() => decomposeMatrix(new Float64Array(16)), /zero/)
})

function track(mats, times, interpolation) {
  const m = new Float64Array(16 * mats.length)
  mats.forEach((a, i) => m.set(a, i * 16))
  return {times: Float64Array.from(times), matrices: m, interpolation}
}

test('linear: slerps rotation (halfway = half the angle, not a blended matrix)', (t) => {
  const tr = track([rotZ(0), rotZ(Math.PI / 2)], [0, 1], 'linear')
  near(t, interpolatePlacement(tr, 0.5), rotZ(Math.PI / 4), 1e-9)
  // element-wise lerp would shrink the basis: check it did not
  const m = interpolatePlacement(tr, 0.5)
  t.assert.ok(Math.abs(Math.hypot(m[0], m[1], m[2]) - 1) < 1e-9)
})

test('linear: lerps translation and scale, and shear', (t) => {
  const a = fromRows([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])
  const b = fromRows([[3, 0, 0, 10], [0, 3, 0, 20], [0, 0, 3, 30], [0, 0, 0, 1]])
  const m = interpolatePlacement(track([a, b], [10, 20], 'linear'), 15)
  near(t, m, fromRows([[2, 0, 0, 5], [0, 2, 0, 10], [0, 0, 2, 15], [0, 0, 0, 1]]), 1e-9)
  const mid = interpolatePlacement(track([identity(), dicom], [0, 1], 'linear'), 0.5)
  const d = decomposeMatrix(mid)
  const dd = decomposeMatrix(dicom)
  near(t, d.shear, dd.shear.map((v) => v / 2), 1e-9)
})

test('linear: shortest arc over the quaternion double cover', (t) => {
  const tr = track([rotZ(0.1), rotZ(2 * Math.PI - 0.1)], [0, 1], 'linear')
  near(t, interpolatePlacement(tr, 0.5), identity(), 1e-9)
})

test('linear between mirrored keys keeps the mirror', (t) => {
  const a = voxcity
  const b = multiply(rotZ(0.4), voxcity)
  const m = interpolatePlacement(track([a, b], [0, 1], 'linear'), 0.5)
  t.assert.ok(determinant(m) < 0)
})

test('step holds each key until the next; clamps outside the track', (t) => {
  const a = rotZ(0)
  const b = rotZ(1)
  const c = rotZ(2)
  const tr = track([a, b, c], [0, 1, 2], 'step')
  near(t, interpolatePlacement(tr, 0.99), a)
  near(t, interpolatePlacement(tr, 1), b)
  near(t, interpolatePlacement(tr, 1.5), b)
  near(t, interpolatePlacement(tr, 99), c)
  near(t, interpolatePlacement(tr, -5), a)
  const lin = {...tr, interpolation: 'linear'}
  near(t, interpolatePlacement(lin, 2), c)
  near(t, interpolatePlacement(lin, -1), a)
})

test('single key and empty track', (t) => {
  near(t, interpolatePlacement(track([dicom], [5], 'linear'), 1), dicom)
  t.assert.throws(() => interpolatePlacement({times: new Float64Array(0), matrices: new Float64Array(0), interpolation: 'step'}, 0), /empty/)
})
