/**
 * Normalize a material's colour to `[r, g, b, a]`, each 0..1, alpha 1 when
 * absent. Both input forms (0..1 arrays and `#rrggbb` / `#rrggbbaa`) are
 * sRGB display values; this does no colour-space conversion.
 *
 * @param {{color: number[]|string}} m a Material
 * @return {number[]}
 * @throws on an unrecognised colour
 */
export function materialColor(m) {
  const c = m && m.color
  if (typeof c === 'string') {
    const h = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c)
    if (!h) {
      throw new Error(`voxgrid: bad colour '${c}'`)
    }
    const n = parseInt(h[1], 16)
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, h[2] ? parseInt(h[2], 16) / 255 : 1]
  }
  if (Array.isArray(c) && (c.length === 3 || c.length === 4)) {
    return [c[0], c[1], c[2], c.length === 4 ? c[3] : 1]
  }
  throw new Error('voxgrid: bad colour')
}
