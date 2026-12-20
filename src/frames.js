import {identity, multiply} from './matrix.js'

/** The one root that Share places on the Earth layer. */
export const WGS84 = 'wgs84'

/**
 * Walk from a frame up to its root, composing matrices. The result maps
 * coordinates in `frameId` to coordinates in the root.
 *
 * A frame defined with `enu` is anchored on 'wgs84': the root is 'wgs84', the
 * link contributes the identity here, and the anchor is returned in `anchor`
 * for the caller (Share's earthFrame) to apply.
 *
 * With no `frameDefs`, `frameId` is taken to be a root of its own. A root
 * (`parent: null`) takes no matrix; the walk stops before it.
 *
 * @param {{frameDefs?: import('./types.js').FrameDef[]}} grid
 * @param {string} frameId
 * @return {{root: string, matrix: Float64Array, chain: string[], anchor?: {lat: number, lon: number, height: number}}}
 * @throws if a frame doesn't resolve or the tree has a cycle
 */
export function resolveFrameChain(grid, frameId) {
  const defs = grid.frameDefs || []
  if (frameId === WGS84) {
    return {root: WGS84, matrix: identity(), chain: [WGS84]}
  }
  const byId = new Map()
  for (const d of defs) {
    byId.set(d.id, d)
  }
  if (defs.length === 0) {
    return {root: frameId, matrix: identity(), chain: [frameId]}
  }
  const chain = []
  const seen = new Set()
  let acc = identity()
  let anchor
  let id = frameId
  for (;;) {
    if (seen.has(id)) {
      throw new Error(`voxgrid: frame cycle at '${id}'`)
    }
    seen.add(id)
    const def = byId.get(id)
    if (!def) {
      throw new Error(`voxgrid: frame '${id}' is not defined`)
    }
    chain.push(id)
    if (def.parent === WGS84) {
      if (!def.enu) {
        throw new Error(`voxgrid: frame '${id}' has parent wgs84 but no enu`)
      }
      anchor = {...def.enu}
      chain.push(WGS84)
      return {root: WGS84, matrix: acc, chain, anchor}
    }
    if (def.parent === null || def.parent === undefined) {
      // A root has nothing to map into, so any matrix on it is not applied.
      return {root: id, matrix: acc, chain}
    }
    if (!def.matrix || def.matrix.length !== 16) {
      throw new Error(`voxgrid: frame '${id}' has no 16-number matrix`)
    }
    acc = multiply(def.matrix, acc)
    id = def.parent
  }
}

/**
 * The grid's index space to its root frame: the frame chain composed with
 * the placement.
 * @param {import('./types.js').Grid} grid
 */
export function indexToRoot(grid) {
  const r = resolveFrameChain(grid, grid.placement.frame)
  return {...r, matrix: multiply(r.matrix, grid.placement.matrix)}
}
