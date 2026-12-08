// Round numbers for the y axis of a chart.

export type NiceRange = { min: number, max: number, step: number, decimals: number }

const MANTISSAS = [1, 2, 2.5, 5]
// The most intervals the axis may have.
const MAX_INTERVALS = 6

// Number of decimals needed to write mantissa * 10^exp exactly.
function decimalsFor(mantissa: number, exp: number): number {
  return Math.max(0, -exp + (mantissa === 2.5 ? 1 : 0))
}

function roundTo(v: number, decimals: number): number {
  return Number(v.toFixed(decimals))
}

// Turns the data range into a range with round ends. The span is at least minSpan: a narrower range
// is widened around its middle, and it does not go below zero when the data does not. The min is
// rounded down and the max up to a multiple of a step of 1, 2, 2.5 or 5 times a power of ten, with
// the smallest step that gives at most six intervals. Values are rounded to the step's decimals so
// there is no float noise such as 0.30000000000000004.
export function niceRange(dataMin: number, dataMax: number, minSpan: number): NiceRange {
  // Not finite input gets a safe default range.
  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax) || !Number.isFinite(minSpan)) {
    return { min: 0, max: 1, step: 0.2, decimals: 1 }
  }
  let lo = Math.min(dataMin, dataMax)
  let hi = Math.max(dataMin, dataMax)
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2
    lo = mid - minSpan / 2
    if (dataMin >= 0 && lo < 0) lo = 0
    hi = lo + minSpan
    // The widened range still holds the data.
    if (hi < dataMax) hi = dataMax
  }
  // Flat data with no minimum span: widen by 0.5 each side (not below zero when the data is not).
  if (!(hi - lo > 0)) {
    const mid = (lo + hi) / 2
    lo = dataMin >= 0 ? Math.max(0, mid - 0.5) : mid - 0.5
    hi = Math.max(mid + 0.5, lo + 1)
  }
  const span = hi - lo
  const startExp = Math.floor(Math.log10(span / MAX_INTERVALS)) - 1
  for (let exp = startExp; exp < startExp + 8; exp++) {
    for (const m of MANTISSAS) {
      const decimals = decimalsFor(m, exp)
      const step = roundTo(m * 10 ** exp, decimals)
      const first = Math.floor(lo / step + 1e-9)
      const last = Math.ceil(hi / step - 1e-9)
      if (last - first <= MAX_INTERVALS) {
        return { min: roundTo(first * step, decimals), max: roundTo(last * step, decimals), step, decimals }
      }
    }
  }
  // Not reached for finite input; keeps the raw range if it is.
  return { min: lo, max: hi, step: span, decimals: 2 }
}
