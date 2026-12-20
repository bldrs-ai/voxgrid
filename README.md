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
  frameDefs?: [{id, parent, matrix} | {id, parent: 'wgs84', enu: {lat, lon, height}}],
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
- A frame with `parent: null` is a root (a microscope stage, DICOM LPS). With
  no `frameDefs` at all, `placement.frame` is taken as a root of its own.
- `voxelTrack` arrays are time-major: entry `t * N + n` for time `t`, listed
  cell `n`. Rotation is axis (xyz) then angle in radians.
- A decomposed mirror gets a negative first scale and a proper rotation.

## API

```js
import {validateGrid, cellIndex, cellCoords, pitch, determinant, isMirrored,
  indexToParent, parentToIndex, resolveFrameChain, indexToRoot,
  decomposeMatrix, composeMatrix, interpolatePlacement} from '@bldrs-ai/voxgrid'
```

| Function | Does |
| --- | --- |
| `validateGrid(grid)` | Returns a list of `"path: problem"` strings, empty when valid. Never throws. |
| `cellIndex(dims, i, j, k)`, `cellCoords(dims, c)` | `c = (i*n1 + j)*n2 + k` and back. |
| `pitch(matrix)` | Lengths of the first three columns. |
| `determinant(matrix)`, `isMirrored(matrix)` | Of the linear part; negative means left-handed. |
| `indexToParent(matrix, [i,j,k])` | A cell's centre in the parent frame. |
| `parentToIndex(matrix, p)` | General 4x4 inverse; fractional index, round to pick a cell. |
| `invert(m)`, `multiply(a, b)`, `identity()` | Column-major 4x4 basics. |
| `resolveFrameChain(grid, frameId)` | `{root, matrix, chain, anchor?}`: the frame's matrix composed up to its root; `anchor` is the `wgs84` ENU anchor. Throws on an unresolved frame or a cycle. |
| `indexToRoot(grid)` | The chain composed with the placement. |
| `decomposeMatrix(m)` / `composeMatrix(parts)` | Translation, quaternion `[x,y,z,w]`, scale and shear (`M = T R S H`). |
| `interpolatePlacement(track, t)` | `step` holds a key; `linear` slerps the rotation and lerps the rest. Clamps outside the track. |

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
