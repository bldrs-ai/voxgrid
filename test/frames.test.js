import test from 'node:test'
import {resolveFrameChain, indexToRoot, multiply, identity, indexToParent, transformPoint} from '../src/index.js'
import {fromRows, near, makeGrid} from '../testutil/grids.js'

const translate = (x, y, z) => fromRows([[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]])
const scale = (s) => fromRows([[s, 0, 0, 0], [0, s, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]])

test('no frameDefs: the frame is a root of its own', (t) => {
  const r = resolveFrameChain({}, 'stage')
  t.assert.equal(r.root, 'stage')
  near(t, r.matrix, identity())
  t.assert.deepEqual(r.chain, ['stage'])
})

test('chain composes matrices up to the root, child first', (t) => {
  const grid = {
    frameDefs: [
      {id: 'stage', parent: null},
      {id: 'objective', parent: 'stage', matrix: scale(2)},
      {id: 'sample', parent: 'objective', matrix: translate(1, 2, 3)},
    ],
  }
  const r = resolveFrameChain(grid, 'sample')
  t.assert.equal(r.root, 'stage')
  t.assert.deepEqual(r.chain, ['sample', 'objective', 'stage'])
  // point in sample: translate(1,2,3) -> scale 2; the root adds nothing
  near(t, transformPoint(r.matrix, [0, 0, 0]), [2, 4, 6])
  near(t, transformPoint(resolveFrameChain(grid, 'objective').matrix, [1, 1, 1]), [2, 2, 2])
})

test('wgs84 ENU anchor: root is wgs84, anchor returned', (t) => {
  const grid = {
    frameDefs: [
      {id: 'site', parent: 'wgs84', enu: {lat: 30.27, lon: -97.74, height: 150}},
      {id: 'tile', parent: 'site', matrix: translate(10, 20, 0)},
    ],
  }
  const r = resolveFrameChain(grid, 'tile')
  t.assert.equal(r.root, 'wgs84')
  t.assert.deepEqual(r.anchor, {lat: 30.27, lon: -97.74, height: 150})
  near(t, transformPoint(r.matrix, [0, 0, 0]), [10, 20, 0])
  t.assert.deepEqual(r.chain, ['tile', 'site', 'wgs84'])
})

test('unresolved frame and cycles throw', (t) => {
  t.assert.throws(() => resolveFrameChain({frameDefs: [{id: 'a', parent: null}]}, 'b'), /not defined/)
  t.assert.throws(() => resolveFrameChain({frameDefs: [{id: 'a', parent: 'zz', matrix: identity()}]}, 'a'), /not defined/)
  t.assert.throws(() => resolveFrameChain({frameDefs: [
    {id: 'a', parent: 'b', matrix: identity()}, {id: 'b', parent: 'a', matrix: identity()},
  ]}, 'a'), /cycle/)
  t.assert.throws(() => resolveFrameChain({frameDefs: [{id: 'a', parent: 'wgs84'}]}, 'a'), /no enu/)
})

test('indexToRoot composes chain with the placement', (t) => {
  const g = makeGrid({
    frameDefs: [{id: 'stage', parent: null}],
    placement: {frame: 'stage', matrix: multiply(translate(1, 1, 1), scale(2))},
  })
  const r = indexToRoot(g)
  near(t, transformPoint(r.matrix, [1, 1, 1]), [3, 3, 3])
  near(t, indexToParent(g.placement.matrix, [1, 1, 1]), [3, 3, 3])
})

test('a matrix on a root is never applied', (t) => {
  const grid = {frameDefs: [{id: 'site', parent: null, matrix: translate(100, 0, 0)}]}
  near(t, resolveFrameChain(grid, 'site').matrix, identity())
})
