/**
 * Typedefs for the voxel grid. The authoritative description is section 6 of
 * https://github.com/bldrs-ai/Share/blob/main/design/new/city-models.md
 *
 * Matrices are 4x4, column-major (three.js and Cesium order): element
 * `m[col * 4 + row]`; the translation is `m[12..14]`.
 */

/**
 * A material. `color` is `[r, g, b]` or `[r, g, b, a]`, each 0..1, or a CSS
 * hex string `#rrggbb` / `#rrggbbaa`. Both forms are sRGB display values, not
 * linear: three.js r152+ reads `Color.setRGB(r, g, b)` in its linear working
 * space unless told otherwise, so convert with
 * `color.setRGB(r, g, b, SRGBColorSpace)`. `materialColor(m)` normalizes
 * either form to `[r, g, b, a]`. `sourceCode` keeps the source's own code.
 * Other fields (a reader's own extras, e.g. `bio`) are allowed and ignored.
 * @typedef {object} Material
 * @property {number} id 1..255 (Uint8Array cells) or 1..65535 (Uint16Array); 0 is empty
 * @property {string} name
 * @property {number[]|string} color
 * @property {number|string} [sourceCode]
 */

/**
 * `at: 'cell'`: dense (one value per cell) without `cells`, sparse with it.
 * `at: 'face'`: always sparse; `cells[n]`, `dirs[n]` name the face for `values[n]`.
 * `dirs` d in 0..5: normal is -/+ along the first axis, then second, then third.
 * NaN is no value. `range` is the colour map's ends.
 * @typedef {object} Scalar
 * @property {string} name
 * @property {'cell'|'face'} at
 * @property {Float32Array} values
 * @property {Uint32Array} [cells]
 * @property {Uint8Array} [dirs]
 * @property {[number, number]} range
 */

/**
 * @typedef {object} Placement
 * @property {string} frame the parent frame's id
 * @property {ArrayLike<number>} matrix 4x4 column-major: index (i,j,k) to the cell's centre in the parent
 */

/**
 * A frame: a matrix into its parent, or an east-north-up anchor on `wgs84`.
 * A frame with no parent (`null`) is a root (a microscope stage, DICOM LPS)
 * and takes no matrix. A `placement.frame` cannot be 'wgs84' itself.
 * @typedef {object} FrameDef
 * @property {string} id
 * @property {string|null} parent a frame id, 'wgs84', or null for a root
 * @property {ArrayLike<number>} [matrix]
 * @property {{lat: number, lon: number, height: number}} [enu]
 */

/**
 * With a `placementTrack`, the track wins and `Placement.matrix` is the rest
 * pose and the fallback. A 'linear' track's keys must share one handedness.
 * @typedef {object} PlacementTrack
 * @property {Float64Array} times
 * @property {Float64Array} matrices 16 per time
 * @property {'step'|'linear'} interpolation
 */

/**
 * Time-major: for time t and listed cell n, entry `t * N + n`.
 * @typedef {object} VoxelTrack
 * @property {Float64Array} times T times
 * @property {Uint32Array} cells N cell indices
 * @property {Float32Array|Float64Array} position T*N*3
 * @property {Float32Array|Float64Array} rotation T*N*4 unit quaternions [x, y, z, w]
 * @property {Float32Array|Float64Array} scale T*N*3
 */

/**
 * @typedef {object} InstanceFrame
 * @property {number} time
 * @property {Uint8Array|Uint16Array} materials M material ids
 * @property {Float32Array|Float64Array} position M*3
 * @property {Float32Array|Float64Array} rotation M*4 unit quaternions [x, y, z, w]
 * @property {Float32Array|Float64Array} scale M*3
 */

/**
 * @typedef {object} Grid
 * @property {[number, number, number]} dims
 * @property {[string, string, string]} axes
 * @property {Uint8Array|Uint16Array} cells length n0*n1*n2, `c = (i*n1 + j)*n2 + k`
 * @property {Material[]} materials
 * @property {Scalar[]} [scalars]
 * @property {Placement} placement
 * @property {FrameDef[]} [frameDefs]
 * @property {PlacementTrack} [placementTrack]
 * @property {VoxelTrack} [voxelTrack]
 * @property {{frames: InstanceFrame[]}} [instanceTrack]
 */

export {}
