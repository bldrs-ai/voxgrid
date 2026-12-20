import {MAX_CELLS, determinant} from './matrix.js'
import {WGS84} from './frames.js'

const isFloatArray = (a) => a instanceof Float32Array || a instanceof Float64Array
const isMatrix = (m) => m != null && typeof m.length === 'number' && m.length === 16 &&
  Array.prototype.every.call(m, (v) => typeof v === 'number' && Number.isFinite(v))

/**
 * Check a grid against the contract. Returns a list of problems, empty when
 * the grid is valid. Never throws on a malformed grid.
 *
 * @param {import('./types.js').Grid} grid
 * @return {string[]} messages of the form "path: problem"
 */
export function validateGrid(grid) {
  const errs = []
  const err = (path, msg) => errs.push(`${path}: ${msg}`)
  if (grid == null || typeof grid !== 'object') {
    return ['grid: not an object']
  }

  // dims
  let total = null
  const {dims} = grid
  if (!Array.isArray(dims) || dims.length !== 3 || !dims.every((n) => Number.isInteger(n) && n >= 1)) {
    err('dims', 'must be three integers >= 1')
  } else {
    total = dims[0] * dims[1] * dims[2]
    if (total > MAX_CELLS) {
      err('dims', `${total} cells exceeds the limit of ${MAX_CELLS} (2^32 - 1); read as tiles`)
    }
  }

  // axes
  if (!Array.isArray(grid.axes) || grid.axes.length !== 3 || !grid.axes.every((a) => typeof a === 'string' && a)) {
    err('axes', 'must be three names')
  }

  // materials
  const isU8 = grid.cells instanceof Uint8Array
  const isU16 = grid.cells instanceof Uint16Array
  if (!isU8 && !isU16) {
    err('cells', 'must be a Uint8Array or Uint16Array')
  } else if (total !== null && grid.cells.length !== total) {
    err('cells', `length ${grid.cells.length} != dims product ${total}`)
  }
  const maxId = isU16 ? 65535 : 255
  const ids = new Set()
  if (!Array.isArray(grid.materials)) {
    err('materials', 'must be an array')
  } else {
    grid.materials.forEach((mat, n) => {
      const p = `materials[${n}]`
      if (mat == null || typeof mat !== 'object') {
        err(p, 'not an object')
        return
      }
      if (!Number.isInteger(mat.id)) {
        err(p, 'id must be an integer')
      } else if (mat.id === 0) {
        err(p, 'id 0 is empty and cannot be a material')
      } else if (mat.id < 0 || mat.id > maxId) {
        err(p, `id ${mat.id} out of range 1..${maxId} for ${isU16 ? 'Uint16Array' : 'Uint8Array'} cells`)
      } else if (ids.has(mat.id)) {
        err(p, `duplicate id ${mat.id}`)
      } else {
        ids.add(mat.id)
      }
      if (typeof mat.name !== 'string') {
        err(p, 'name must be a string')
      }
      if (!validColor(mat.color)) {
        err(p, 'color must be [r,g,b] or [r,g,b,a] in 0..1, or #rrggbb / #rrggbbaa (sRGB)')
      }
    })
  }
  // every cell value must be a material id (or 0)
  if ((isU8 || isU16) && Array.isArray(grid.materials)) {
    const seen = new Uint8Array(isU16 ? 65536 : 256)
    const cells = grid.cells
    for (let c = 0; c < cells.length; c++) {
      seen[cells[c]] = 1
    }
    for (let v = 1; v < seen.length; v++) {
      if (seen[v] && !ids.has(v)) {
        err('cells', `material id ${v} is used but not in materials`)
      }
    }
  }

  // scalars
  if (grid.scalars !== undefined) {
    if (!Array.isArray(grid.scalars)) {
      err('scalars', 'must be an array')
    } else {
      const names = new Set()
      grid.scalars.forEach((s, n) => validateScalar(s, `scalars[${n}]`, total, names, err))
    }
  }

  // placement and frames
  const frameIds = new Set()
  const defs = grid.frameDefs
  if (defs !== undefined) {
    if (!Array.isArray(defs)) {
      err('frameDefs', 'must be an array')
    } else {
      defs.forEach((d, n) => {
        const p = `frameDefs[${n}]`
        if (d == null || typeof d.id !== 'string' || !d.id) {
          err(p, 'id must be a non-empty string')
        } else if (d.id === WGS84) {
          err(p, "'wgs84' is reserved for the Earth root")
        } else if (frameIds.has(d.id)) {
          err(p, `duplicate frame id '${d.id}'`)
        } else {
          frameIds.add(d.id)
        }
      })
      defs.forEach((d, n) => {
        if (d == null || typeof d.id !== 'string') {
          return
        }
        const p = `frameDefs[${n}]`
        if (d.parent === WGS84) {
          validateEnu(d.enu, p, err)
          if (d.matrix !== undefined) {
            err(p, "a frame on 'wgs84' takes enu, not a matrix")
          }
        } else {
          if (d.enu !== undefined) {
            err(p, "enu is only for a frame whose parent is 'wgs84'")
          }
          if (d.parent === null || d.parent === undefined) {
            if (d.matrix !== undefined) {
              err(p, 'a root frame (parent: null) takes no matrix')
            }
          } else {
            if (!isMatrix(d.matrix)) {
              err(p, 'matrix must be 16 finite numbers')
            }
            if (!frameIds.has(d.parent)) {
              err(p, `parent '${d.parent}' does not resolve`)
            }
          }
        }
      })
      // cycles
      const parentOf = new Map(defs.filter((d) => d && typeof d.id === 'string').map((d) => [d.id, d.parent]))
      for (const id of frameIds) {
        const seen = new Set()
        let cur = id
        while (cur != null && parentOf.has(cur)) {
          if (seen.has(cur)) {
            err('frameDefs', `cycle through '${id}'`)
            break
          }
          seen.add(cur)
          cur = parentOf.get(cur)
        }
      }
    }
  }
  const pl = grid.placement
  if (pl == null || typeof pl !== 'object') {
    err('placement', 'missing')
  } else {
    if (typeof pl.frame !== 'string' || !pl.frame) {
      err('placement.frame', 'must be a non-empty string')
    } else if (pl.frame === WGS84) {
      err('placement.frame', "'wgs84' is not a placement frame; place in a frame defined with enu on 'wgs84'")
    } else if (Array.isArray(defs) && defs.length > 0 && !frameIds.has(pl.frame)) {
      err('placement.frame', `'${pl.frame}' is not in frameDefs`)
    }
    if (!isMatrix(pl.matrix)) {
      err('placement.matrix', 'must be 16 finite numbers')
    } else if (determinant(pl.matrix) === 0) {
      err('placement.matrix', 'is singular (zero determinant)')
    }
  }

  // tracks
  if (grid.placementTrack !== undefined) {
    const t = grid.placementTrack
    const p = 'placementTrack'
    if (!(t.times instanceof Float64Array)) {
      err(p, 'times must be a Float64Array')
    }
    if (!(t.matrices instanceof Float64Array)) {
      err(p, 'matrices must be a Float64Array')
    }
    if (t.interpolation !== 'step' && t.interpolation !== 'linear') {
      err(p, "interpolation must be 'step' or 'linear'")
    }
    if (t.times instanceof Float64Array) {
      checkTimes(t.times, p, err)
      const matricesOk = t.matrices instanceof Float64Array
      if (matricesOk && t.matrices.length !== 16 * t.times.length) {
        err(p, `matrices length ${t.matrices.length} != 16 * ${t.times.length} times`)
      } else if (matricesOk && t.interpolation === 'linear') {
        // Only reached with a Float64Array of the right length: a wrong type is
        // already reported above, and validateGrid must never throw.
        // Handedness cannot flip continuously: a lerped scale would pass
        // through zero. Use 'step' to switch between a left- and right-handed key.
        let pos = false
        let neg = false
        for (let n = 0; n < t.times.length; n++) {
          const d = determinant(t.matrices.subarray(n * 16, n * 16 + 16))
          pos = pos || d > 0
          neg = neg || d < 0
        }
        if (pos && neg) {
          err(p, "'linear' keys must all have the same handedness (determinant sign); use 'step'")
        }
      }
    }
  }
  if (grid.voxelTrack !== undefined) {
    const t = grid.voxelTrack
    const p = 'voxelTrack'
    if (!(t.times instanceof Float64Array)) {
      err(p, 'times must be a Float64Array')
    } else {
      checkTimes(t.times, p, err)
    }
    if (!(t.cells instanceof Uint32Array)) {
      err(p, 'cells must be a Uint32Array')
    } else if (total !== null) {
      for (let n = 0; n < t.cells.length; n++) {
        if (t.cells[n] >= total) {
          err(p, `cells[${n}] = ${t.cells[n]} is outside the grid`)
          break
        }
      }
    }
    if (t.times instanceof Float64Array && t.cells instanceof Uint32Array) {
      const tn = t.times.length * t.cells.length
      for (const [name, per] of [['position', 3], ['rotation', 4], ['scale', 3]]) {
        if (!isFloatArray(t[name])) {
          err(p, `${name} must be a Float32Array or Float64Array`)
        } else if (t[name].length !== tn * per) {
          err(p, `${name} length ${t[name].length} != times * cells * ${per} = ${tn * per}`)
        }
      }
    }
  }
  if (grid.instanceTrack !== undefined) {
    const frames = grid.instanceTrack && grid.instanceTrack.frames
    if (!Array.isArray(frames)) {
      err('instanceTrack', 'frames must be an array')
    } else {
      let prev = -Infinity
      frames.forEach((f, n) => {
        const p = `instanceTrack.frames[${n}]`
        if (!Number.isFinite(f && f.time)) {
          err(p, 'time must be a finite number')
        } else {
          if (f.time < prev) {
            err(p, 'times must not decrease')
          }
          prev = f.time
        }
        if (!(f && (f.materials instanceof Uint8Array || f.materials instanceof Uint16Array))) {
          err(p, 'materials must be a Uint8Array or Uint16Array')
          return
        }
        const m = f.materials.length
        for (const [name, per] of [['position', 3], ['rotation', 4], ['scale', 3]]) {
          if (!isFloatArray(f[name])) {
            err(p, `${name} must be a Float32Array or Float64Array`)
          } else if (f[name].length !== m * per) {
            err(p, `${name} length ${f[name].length} != instances * ${per} = ${m * per}`)
          }
        }
        for (let i = 0; i < m; i++) {
          if (!ids.has(f.materials[i])) {
            err(p, `materials[${i}] = ${f.materials[i]} is not in materials`)
            break
          }
        }
      })
    }
  }
  return errs
}

function validColor(c) {
  if (typeof c === 'string') {
    return /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(c)
  }
  return Array.isArray(c) && (c.length === 3 || c.length === 4) &&
    c.every((v) => typeof v === 'number' && v >= 0 && v <= 1)
}

function validateEnu(enu, p, err) {
  if (!enu || typeof enu !== 'object') {
    err(p, "a frame on 'wgs84' needs enu {lat, lon, height}")
    return
  }
  if (!(Number.isFinite(enu.lat) && enu.lat >= -90 && enu.lat <= 90)) {
    err(p, 'enu.lat must be within -90..90')
  }
  if (!(Number.isFinite(enu.lon) && enu.lon >= -180 && enu.lon <= 180)) {
    err(p, 'enu.lon must be within -180..180')
  }
  if (!Number.isFinite(enu.height)) {
    err(p, 'enu.height must be a number')
  }
}

function checkTimes(times, p, err) {
  for (let i = 0; i < times.length; i++) {
    if (!Number.isFinite(times[i])) {
      err(p, `times[${i}] is not finite`)
      return
    }
    if (i > 0 && times[i] < times[i - 1]) {
      err(p, `times must not decrease (at ${i})`)
      return
    }
  }
}

function validateScalar(s, p, total, names, err) {
  if (s == null || typeof s !== 'object') {
    err(p, 'not an object')
    return
  }
  if (typeof s.name !== 'string' || !s.name) {
    err(p, 'name must be a non-empty string')
  } else if (names.has(s.name)) {
    err(p, `duplicate scalar name '${s.name}'`)
  } else {
    names.add(s.name)
  }
  if (!(s.values instanceof Float32Array)) {
    err(p, 'values must be a Float32Array')
  }
  if (!Array.isArray(s.range) || s.range.length !== 2 || !s.range.every((v) => Number.isFinite(v)) || s.range[0] > s.range[1]) {
    err(p, 'range must be [min, max] with min <= max')
  }
  const nv = s.values instanceof Float32Array ? s.values.length : null
  const checkCells = () => {
    if (!(s.cells instanceof Uint32Array)) {
      err(p, 'cells must be a Uint32Array')
      return false
    }
    if (nv !== null && s.cells.length !== nv) {
      err(p, `cells length ${s.cells.length} != values length ${nv}`)
    }
    if (total !== null) {
      for (let n = 0; n < s.cells.length; n++) {
        if (s.cells[n] >= total) {
          err(p, `cells[${n}] = ${s.cells[n]} is outside the grid`)
          break
        }
      }
    }
    return true
  }
  if (s.at === 'cell') {
    if (s.cells === undefined) {
      if (nv !== null && total !== null && nv !== total) {
        err(p, `dense values length ${nv} != cell count ${total}`)
      }
    } else {
      checkCells()
    }
    if (s.dirs !== undefined) {
      err(p, "dirs is only for at: 'face'")
    }
  } else if (s.at === 'face') {
    checkCells()
    if (!(s.dirs instanceof Uint8Array)) {
      err(p, 'dirs must be a Uint8Array')
    } else {
      if (nv !== null && s.dirs.length !== nv) {
        err(p, `dirs length ${s.dirs.length} != values length ${nv}`)
      }
      for (let n = 0; n < s.dirs.length; n++) {
        if (s.dirs[n] > 5) {
          err(p, `dirs[${n}] = ${s.dirs[n]} not in 0..5`)
          break
        }
      }
    }
  } else {
    err(p, "at must be 'cell' or 'face'")
  }
}

