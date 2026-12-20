# @bldrs-ai/voxgrid

A shared voxel grid type, its validation, and small frame and placement
helpers. Plain ESM JavaScript with JSDoc typedefs, zero runtime
dependencies, no three.js, no DOM: it runs in a browser, a worker, Node and
Bun.

The design lives in section 6 of Share's
[city-models.md](https://github.com/bldrs-ai/Share/blob/main/design/new/city-models.md).
This repository is the package that section describes (6.4). The two uses it
serves: large static city grids (VoxCity, drawn as merged surfaces) and small
animated grids (xenobots and imaging, drawn as instances). They share the
data, not the renderer.

## The grid

```js
{
  dims: [n0, n1, n2],
  axes: ['north', 'east', 'up'],
  cells: Uint8Array | Uint16Array,     // c = (i * n1 + j) * n2 + k; 0 is empty
  materials: [{id, name, color, sourceCode?}],
  scalars?: [{name, at: 'cell' | 'face', values: Float32Array, cells?, dirs?, range}],
  placement: {frame, matrix},          // 4x4 column-major, index -> cell centre in parent
  frameDefs?: [{id, parent: null} | {id, parent, matrix} | {id, parent: 'wgs84', enu: {lat, lon, height}}],
  placementTrack?, voxelTrack?, instanceTrack?
}
```

Points worth knowing (all in the design doc): the first axis is slowest; a
grid holds at most 2^32 - 1 cells; a placement may be left-handed (negative
determinant); `pitch` is derived from the matrix, never stored; face scalars
are sparse `(cell, dir)` pairs; `voxelTrack` is keyed by cell,
`instanceTrack` is not.

Choices this package makes where the design leaves room:

- `color` is `[r, g, b]` or `[r, g, b, a]` in 0..1, or a CSS hex string.
  Both are **sRGB display values**, not linear. three.js r152+ reads
  `Color.setRGB(r, g, b)` in its linear working space, so convert:
  `color.setRGB(r, g, b, SRGBColorSpace)`. `materialColor(m)` returns
  `[r, g, b, a]` (alpha 1 when absent) from either form.
- A frame with `parent: null` is a root (a microscope stage, DICOM LPS) and
  takes **no matrix**: it has nothing to map into, so the validator rejects
  one and `resolveFrameChain` stops before it. With no `frameDefs` at all,
  `placement.frame` is taken as a root of its own (the implicit-root rule).
  Once a grid has **any** `frameDefs`, every frame it refers to that is not
  listed is an error.
- `placement.frame` cannot be `'wgs84'`: only a frame defined with `enu`
  hangs on `wgs84`, and the anchor comes back as data (`anchor`).
- When a grid has both `placement.matrix` and a `placementTrack`, the track
  wins; `placement.matrix` is the rest pose and the fallback.
- A `linear` `placementTrack` must have keys of one handedness (determinants
  of the same sign): a mirror can't be reached continuously. Use `step` to
  switch.
- `voxelTrack` arrays are time-major: entry `t * N + n` for time `t`, listed
  cell `n`. Rotations (`voxelTrack`, `instanceTrack`) are unit quaternions
  `[x, y, z, w]`, 4 floats per entry, the order three.js uses. A reader
  converts from its own form once at parse time (`quatFromAxisAngle`).
- A decomposed mirror gets a negative first scale and a proper rotation.
- `pitch(matrix)` is the spacing between neighbouring cell centres along each
  index axis (column lengths): use it for meshers and legends.
  `decomposeMatrix(m).scale` is signed and factors shear out: use it for
  interpolation. They differ under shear or a mirror.

## API

```js
import {validateGrid, cellIndex, cellCoords, pitch, determinant, isMirrored,
  indexToParent, parentToIndex, invertMatrix, resolveFrameChain, indexToRoot,
  decomposeMatrix, composeMatrix, interpolatePlacement, quatFromAxisAngle,
  materialColor} from '@bldrs-ai/voxgrid'
```

| Function | Does |
| --- | --- |
| `validateGrid(grid)` | Returns a list of `"path: problem"` strings, empty when valid. Never throws. |
| `cellIndex(dims, i, j, k)`, `cellCoords(dims, c)` | `c = (i*n1 + j)*n2 + k` and back. |
| `pitch(matrix)` | Lengths of the first three columns. |
| `determinant(matrix)`, `isMirrored(matrix)` | Of the linear part; negative means left-handed. |
| `indexToParent(matrix, [i,j,k])` | A cell's centre in the parent frame. |
| `parentToIndex(matrix, p, inverse?)` | Fractional index; round to pick a cell. Pass a precomputed inverse when calling it many times. |
| `invertMatrix(m)` (alias `invert`), `multiply(a, b)`, `identity()` | Column-major 4x4 basics. |
| `materialColor(m)` | `[r, g, b, a]` (sRGB) from either colour form. |
| `quatFromAxisAngle(axis, angle)` | Unit quaternion `[x, y, z, w]`; a zero axis or angle is the identity. |
| `resolveFrameChain(grid, frameId)` | `{root, matrix, chain, anchor?}`: the frame's matrix composed up to its root; `anchor` is the `wgs84` ENU anchor. Throws on an unresolved frame or a cycle. |
| `indexToRoot(grid)` | The chain composed with the placement. |
| `decomposeMatrix(m)` / `composeMatrix(parts)` | Translation, quaternion `[x,y,z,w]`, scale and shear (`M = T R S H`). |
| `interpolatePlacement(track, t)` | `step` holds a key; `linear` slerps the rotation and lerps the rest. Clamps outside the track. |

Picking recipe (a point in the parent frame to a cell; invert once, then map
each point):

```js
const inv = invertMatrix(grid.placement.matrix)
const [i, j, k] = parentToIndex(grid.placement.matrix, p, inv).map(Math.round)
// bounds-check against grid.dims, then:
const material = grid.cells[cellIndex(grid.dims, i, j, k)]
```

`validateGrid` checks: typed-array types, `cells` length against `dims`, the
2^32 - 1 limit, material ids (range for the cell type, duplicates, 0, every
used id present), scalar lengths, cell indices and face `dirs` in 0..5, matrix
length 16, frame references and cycles, and the lengths of all three tracks.

## Tests

```
npm test
```

## Roadmap

- **Next:** the greedy mesher: a grid in, per material a geometry of merged
  quads and the face to cell map (`Int32Array`, seven numbers a row), with the
  winding reversed for a left-handed placement.
- Colour modes: a palette by material, colour maps by scalar, the legend's
  numbers.

## Licence

MIT
