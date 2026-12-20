import test from 'node:test'
import {materialColor, quatFromAxisAngle, composeMatrix, decomposeMatrix} from '../src/index.js'
import {near} from '../testutil/grids.js'

test('materialColor normalizes arrays and hex to [r,g,b,a]', (t) => {
  near(t, materialColor({color: [1, 0.5, 0]}), [1, 0.5, 0, 1])
  near(t, materialColor({color: [1, 0.5, 0, 0.25]}), [1, 0.5, 0, 0.25])
  near(t, materialColor({color: '#ff0000'}), [1, 0, 0, 1])
  near(t, materialColor({color: '#00ff0080'}), [0, 1, 0, 128 / 255])
  t.assert.throws(() => materialColor({color: '#fff'}), /bad colour/)
  t.assert.throws(() => materialColor({}), /bad colour/)
})

test('quatFromAxisAngle: unit quaternions [x,y,z,w]; degenerate is identity', (t) => {
  near(t, quatFromAxisAngle([0, 0, 1], Math.PI / 2), [0, 0, Math.SQRT1_2, Math.SQRT1_2])
  near(t, quatFromAxisAngle([0, 0, 5], Math.PI), [0, 0, 1, 0], 1e-12)
  near(t, quatFromAxisAngle([0, 0, 0], 1), [0, 0, 0, 1])
  near(t, quatFromAxisAngle([1, 0, 0], 0), [0, 0, 0, 1])
  // agrees with the placement quaternion convention
  const m = composeMatrix({translation: [0, 0, 0], rotation: quatFromAxisAngle([0, 0, 1], Math.PI / 2), scale: [1, 1, 1]})
  near(t, decomposeMatrix(m).rotation, [0, 0, Math.SQRT1_2, Math.SQRT1_2], 1e-12)
})
