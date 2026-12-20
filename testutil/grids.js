import {identity} from '../src/index.js'

/** A valid 2x3x4 grid with two materials and no animation. */
export function makeGrid(over = {}) {
  const cells = new Uint8Array(24)
  cells[0] = 1
  cells[23] = 2
  return {
    dims: [2, 3, 4],
    axes: ['x', 'y', 'z'],
    cells,
    materials: [
      {id: 1, name: 'a', color: [1, 0, 0, 1]},
      {id: 2, name: 'b', color: '#00ff00'},
    ],
    placement: {frame: 'stage', matrix: identity()},
    ...over,
  }
}

/** Column-major matrix from rows. */
export function fromRows(rows) {
  const m = new Float64Array(16)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      m[c * 4 + r] = rows[r][c]
    }
  }
  return m
}

export function near(t, a, b, eps = 1e-9, msg = '') {
  t.assert.equal(a.length, b.length, msg + ' length')
  for (let i = 0; i < a.length; i++) {
    if (!(Math.abs(a[i] - b[i]) <= eps)) {
      t.assert.fail(`${msg} [${i}] ${a[i]} != ${b[i]}`)
    }
  }
}
