import test from 'node:test'
import {validateGrid, identity, MAX_CELLS} from '../src/index.js'
import {makeGrid, fromRows} from '../testutil/grids.js'

const has = (t, errs, re) => t.assert.ok(errs.some((e) => re.test(e)), `expected /${re}/ in ${JSON.stringify(errs)}`)

test('a valid grid has no errors', (t) => {
  t.assert.deepEqual(validateGrid(makeGrid()), [])
})

test('non-objects do not throw', (t) => {
  t.assert.equal(validateGrid(null).length, 1)
  t.assert.equal(validateGrid(42).length, 1)
  t.assert.ok(validateGrid({}).length > 0)
})

test('Uint16 cells with ids over 255', (t) => {
  const cells = new Uint16Array(24)
  cells[3] = 1000
  cells[4] = 65535
  const g = makeGrid({
    cells,
    materials: [{id: 1000, name: 'x', color: [0, 0, 0]}, {id: 65535, name: 'y', color: [1, 1, 1]}],
  })
  t.assert.deepEqual(validateGrid(g), [])
  // same ids with Uint8 cells are out of range
  const g8 = makeGrid({materials: g.materials})
  has(t, validateGrid(g8), /out of range 1\.\.255/)
})

test('dims rules', (t) => {
  has(t, validateGrid(makeGrid({dims: [2, 3]})), /dims/)
  has(t, validateGrid(makeGrid({dims: [2, 3, 0]})), /dims/)
  has(t, validateGrid(makeGrid({dims: [2, 3.5, 4]})), /dims/)
  has(t, validateGrid(makeGrid({dims: [2, 3, 5]})), /cells: length 24 != dims product 30/)
})

test('too many cells (2^32 - 1 limit)', (t) => {
  const g = makeGrid({dims: [65536, 65536, 1]}) // 2^32, one over
  has(t, validateGrid(g), /exceeds the limit/)
  t.assert.equal(MAX_CELLS, 4294967295)
  // exactly at the limit is a dims-wise pass (cells length mismatch is reported separately)
  const ok = validateGrid(makeGrid({dims: [65535, 65537, 1]}))
  t.assert.ok(!ok.some((e) => /exceeds/.test(e)))
})

test('axes rules', (t) => {
  has(t, validateGrid(makeGrid({axes: ['x', 'y']})), /axes/)
  has(t, validateGrid(makeGrid({axes: ['x', 'y', 3]})), /axes/)
})

test('cells type', (t) => {
  has(t, validateGrid(makeGrid({cells: new Int8Array(24)})), /Uint8Array or Uint16Array/)
  has(t, validateGrid(makeGrid({cells: [1, 2]})), /Uint8Array or Uint16Array/)
})

test('material rules: id 0, duplicate, out of range, non-integer, unused id in cells', (t) => {
  const c = [1, 0, 0]
  has(t, validateGrid(makeGrid({materials: [{id: 0, name: 'e', color: c}, {id: 1, name: 'a', color: c}, {id: 2, name: 'b', color: c}]})), /id 0 is empty/)
  has(t, validateGrid(makeGrid({materials: [{id: 1, name: 'a', color: c}, {id: 1, name: 'b', color: c}, {id: 2, name: 'c', color: c}]})), /duplicate id 1/)
  has(t, validateGrid(makeGrid({materials: [{id: 1, name: 'a', color: c}, {id: 2, name: 'b', color: c}, {id: 256, name: 'c', color: c}]})), /out of range/)
  has(t, validateGrid(makeGrid({materials: [{id: 1.5, name: 'a', color: c}]})), /integer/)
  has(t, validateGrid(makeGrid({materials: [{id: -1, name: 'a', color: c}]})), /out of range/)
  has(t, validateGrid(makeGrid({materials: [{id: 1, name: 'a', color: c}]})), /material id 2 is used but not in materials/)
  has(t, validateGrid(makeGrid({materials: [{id: 1, name: 5, color: c}, {id: 2, name: 'b', color: c}]})), /name/)
  has(t, validateGrid(makeGrid({materials: 'x'})), /materials/)
})

test('material colour forms', (t) => {
  const mk = (color) => validateGrid(makeGrid({materials: [{id: 1, name: 'a', color}, {id: 2, name: 'b', color: [0, 0, 0]}]}))
  t.assert.deepEqual(mk([1, 0.5, 0]), [])
  t.assert.deepEqual(mk('#ff00ff80'), [])
  has(t, mk([2, 0, 0]), /color/)
  has(t, mk('red'), /color/)
  has(t, mk([1, 0]), /color/)
})

test('dense cell scalar', (t) => {
  const s = {name: 'temp', at: 'cell', values: new Float32Array(24), range: [0, 1]}
  t.assert.deepEqual(validateGrid(makeGrid({scalars: [s]})), [])
  has(t, validateGrid(makeGrid({scalars: [{...s, values: new Float32Array(23)}]})), /dense values length 23 != cell count 24/)
  has(t, validateGrid(makeGrid({scalars: [{...s, values: new Float64Array(24)}]})), /Float32Array/)
  has(t, validateGrid(makeGrid({scalars: [{...s, range: [1, 0]}]})), /range/)
  has(t, validateGrid(makeGrid({scalars: [{...s, range: [0]}]})), /range/)
  has(t, validateGrid(makeGrid({scalars: [s, s]})), /duplicate scalar name/)
  has(t, validateGrid(makeGrid({scalars: [{...s, at: 'edge'}]})), /at must be/)
  has(t, validateGrid(makeGrid({scalars: [{...s, name: ''}]})), /name/)
})

test('sparse cell scalar', (t) => {
  const s = {name: 'g', at: 'cell', values: new Float32Array([1, 2]), cells: new Uint32Array([0, 23]), range: [1, 2]}
  t.assert.deepEqual(validateGrid(makeGrid({scalars: [s]})), [])
  has(t, validateGrid(makeGrid({scalars: [{...s, cells: new Uint32Array([0])}]})), /cells length 1 != values length 2/)
  has(t, validateGrid(makeGrid({scalars: [{...s, cells: new Uint32Array([0, 24])}]})), /outside the grid/)
  has(t, validateGrid(makeGrid({scalars: [{...s, cells: new Int32Array([0, 1])}]})), /Uint32Array/)
  has(t, validateGrid(makeGrid({scalars: [{...s, dirs: new Uint8Array(2)}]})), /dirs is only/)
})

test('face scalar: sparse pair, dirs 0..5', (t) => {
  const f = {name: 'flux', at: 'face', values: new Float32Array([1, NaN]), cells: new Uint32Array([0, 5]), dirs: new Uint8Array([0, 5]), range: [0, 1]}
  t.assert.deepEqual(validateGrid(makeGrid({scalars: [f]})), [])
  has(t, validateGrid(makeGrid({scalars: [{...f, dirs: new Uint8Array([0, 6])}]})), /dirs\[1\] = 6 not in 0\.\.5/)
  has(t, validateGrid(makeGrid({scalars: [{...f, dirs: new Uint8Array([0])}]})), /dirs length 1 != values length 2/)
  has(t, validateGrid(makeGrid({scalars: [{...f, dirs: undefined}]})), /dirs must be a Uint8Array/)
  has(t, validateGrid(makeGrid({scalars: [{...f, cells: undefined}]})), /cells must be a Uint32Array/)
})

test('placement matrix: length 16, finite, not singular', (t) => {
  const bad = (matrix) => validateGrid(makeGrid({placement: {frame: 'stage', matrix}}))
  has(t, bad(new Float64Array(15)), /placement\.matrix/)
  has(t, bad(undefined), /placement\.matrix/)
  const nan = identity()
  nan[3] = NaN
  has(t, bad(nan), /placement\.matrix/)
  has(t, bad(new Float64Array(16)), /singular/)
  t.assert.deepEqual(bad(Array.from(identity())), [])
  has(t, validateGrid(makeGrid({placement: undefined})), /placement: missing/)
  has(t, validateGrid(makeGrid({placement: {frame: '', matrix: identity()}})), /placement\.frame/)
})

test('left-handed VoxCity placement is valid', (t) => {
  const m = fromRows([[0, 2, 0, 1], [2, 0, 0, 1], [0, 0, 2, 1], [0, 0, 0, 1]])
  const g = makeGrid({
    axes: ['north', 'east', 'up'],
    placement: {frame: 'site', matrix: m},
    frameDefs: [{id: 'site', parent: 'wgs84', enu: {lat: 30.27, lon: -97.74, height: 150}}],
  })
  t.assert.deepEqual(validateGrid(g), [])
})

test('frames: references must resolve', (t) => {
  const id = identity()
  const site = {id: 'site', parent: 'wgs84', enu: {lat: 1, lon: 2, height: 3}}
  const stage = {id: 'stage', parent: null}
  t.assert.deepEqual(validateGrid(makeGrid({frameDefs: [stage, {id: 'obj', parent: 'stage', matrix: id}]})), [])
  has(t, validateGrid(makeGrid({frameDefs: [site]})), /'stage' is not in frameDefs/)
  has(t, validateGrid(makeGrid({frameDefs: [stage, {id: 'o', parent: 'nope', matrix: id}]})), /parent 'nope' does not resolve/)
  has(t, validateGrid(makeGrid({frameDefs: [stage, stage]})), /duplicate frame id/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'wgs84', parent: null}, stage]})), /reserved/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: 'wgs84'}]})), /enu/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: 'wgs84', enu: {lat: 91, lon: 0, height: 0}}]})), /lat/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: 'wgs84', enu: {lat: 0, lon: 181, height: 0}}]})), /lon/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: 'wgs84', enu: {lat: 0, lon: 0, height: 0}, matrix: id}]})), /takes enu/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: null, enu: {lat: 0, lon: 0, height: 0}}]})), /enu is only/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: null}, {id: 'o', parent: 'stage', matrix: new Float64Array(9)}]})), /16 finite/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: null, matrix: id}]})), /root frame.*no matrix/)
  has(t, validateGrid(makeGrid({frameDefs: [{id: 'stage', parent: 'a', matrix: id}, {id: 'a', parent: 'stage', matrix: id}]})), /cycle/)
  has(t, validateGrid(makeGrid({frameDefs: 'x'})), /frameDefs/)
})

test("placement.frame 'wgs84' has no anchor and is rejected", (t) => {
  has(t, validateGrid(makeGrid({placement: {frame: 'wgs84', matrix: identity()}})), /placement\.frame.*wgs84/)
  const site = {id: 'site', parent: 'wgs84', enu: {lat: 1, lon: 2, height: 3}}
  t.assert.deepEqual(validateGrid(makeGrid({frameDefs: [site], placement: {frame: 'site', matrix: identity()}})), [])
})

test('linear placementTrack cannot flip handedness; step can', (t) => {
  const mirror = fromRows([[0, 2, 0, 0], [2, 0, 0, 0], [0, 0, 2, 0], [0, 0, 0, 1]]) // (north, east, up)
  const matrices = new Float64Array(32)
  matrices.set(identity(), 0)
  matrices.set(mirror, 16)
  const mk = (interpolation) => makeGrid({placementTrack: {times: new Float64Array([0, 1]), matrices, interpolation}})
  has(t, validateGrid(mk('linear')), /same handedness/)
  t.assert.deepEqual(validateGrid(mk('step')), [])
  const same = new Float64Array(32)
  same.set(identity(), 0)
  same.set(identity(), 16)
  t.assert.deepEqual(validateGrid(makeGrid({placementTrack: {times: new Float64Array([0, 1]), matrices: same, interpolation: 'linear'}})), [])
})

test('linear placementTrack with a plain-array matrices reports, never throws', (t) => {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const grid = makeGrid({placementTrack: {times: Float64Array.of(0), matrices: identity, interpolation: 'linear'}})
  let errors
  t.assert.doesNotThrow(() => {
    errors = validateGrid(grid)
  })
  has(t, errors, /matrices must be a Float64Array/)
})

test('placementTrack', (t) => {
  const mk = (o) => makeGrid({placementTrack: {times: new Float64Array([0, 1]), matrices: new Float64Array(32), interpolation: 'linear', ...o}})
  t.assert.deepEqual(validateGrid(mk({})), [])
  has(t, validateGrid(mk({matrices: new Float64Array(31)})), /matrices length 31 != 16 \* 2/)
  has(t, validateGrid(mk({interpolation: 'cubic'})), /interpolation/)
  has(t, validateGrid(mk({times: new Float64Array([1, 0])})), /must not decrease/)
  has(t, validateGrid(mk({times: [0, 1]})), /times must be a Float64Array/)
  has(t, validateGrid(mk({matrices: new Float32Array(32)})), /matrices must be a Float64Array/)
})

test('voxelTrack: lengths and cell range', (t) => {
  const mk = (o) => makeGrid({voxelTrack: {
    times: new Float64Array([0, 1, 2]), cells: new Uint32Array([0, 5]),
    position: new Float32Array(3 * 2 * 3), rotation: new Float32Array(3 * 2 * 4), scale: new Float32Array(3 * 2 * 3), ...o,
  }})
  t.assert.deepEqual(validateGrid(mk({})), [])
  has(t, validateGrid(mk({position: new Float32Array(17)})), /position length 17 != times \* cells \* 3 = 18/)
  has(t, validateGrid(mk({rotation: new Float32Array(23)})), /rotation length/)
  has(t, validateGrid(mk({scale: new Int8Array(18)})), /scale must be/)
  has(t, validateGrid(mk({cells: new Uint32Array([0, 24])})), /outside the grid/)
  has(t, validateGrid(mk({cells: new Uint16Array([0, 1])})), /cells must be a Uint32Array/)
  has(t, validateGrid(mk({times: new Float64Array([0, 2, 1])})), /must not decrease/)
})

test('colour error mentions sRGB', (t) => {
  has(t, validateGrid(makeGrid({materials: [{id: 1, name: 'a', color: [2, 0, 0]}, {id: 2, name: 'b', color: '#fff'}]})), /sRGB/)
})

test('instanceTrack: per-frame counts may differ; lengths must agree within a frame', (t) => {
  const frame = (time, n, o = {}) => ({
    time, materials: new Uint8Array(n).fill(1), position: new Float32Array(3 * n),
    rotation: new Float32Array(4 * n), scale: new Float32Array(3 * n), ...o,
  })
  t.assert.deepEqual(validateGrid(makeGrid({instanceTrack: {frames: [frame(0, 3), frame(0.1, 2), frame(0.2, 0)]}})), [])
  has(t, validateGrid(makeGrid({instanceTrack: {frames: [frame(0, 3, {position: new Float32Array(8)})]}})), /position length 8 != instances \* 3 = 9/)
  has(t, validateGrid(makeGrid({instanceTrack: {frames: [frame(0, 2, {rotation: new Float32Array(3)})]}})), /rotation length/)
  has(t, validateGrid(makeGrid({instanceTrack: {frames: [frame(1, 1), frame(0, 1)]}})), /must not decrease/)
  has(t, validateGrid(makeGrid({instanceTrack: {frames: [frame(NaN, 1)]}})), /time must be/)
  has(t, validateGrid(makeGrid({instanceTrack: {frames: [frame(0, 1, {materials: new Uint8Array([9])})]}})), /not in materials/)
  has(t, validateGrid(makeGrid({instanceTrack: {frames: [frame(0, 1, {materials: [1]})]}})), /materials must be/)
  has(t, validateGrid(makeGrid({instanceTrack: {}})), /frames must be an array/)
})
