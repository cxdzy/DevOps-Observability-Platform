import assert from 'node:assert/strict'
import { test } from 'node:test'
import { niceRange } from '../src/lib/axis.ts'

const STEPS = [1, 2, 2.5, 5]
function isNiceStep(step: number): boolean {
  const exp = Math.floor(Math.log10(step))
  const m = Number((step / 10 ** exp).toPrecision(12))
  return STEPS.includes(m)
}
function check(lo: number, hi: number, minSpan: number) {
  const r = niceRange(lo, hi, minSpan)
  assert.ok(r.min <= lo, `min ${r.min} <= ${lo}`)
  assert.ok(r.max >= hi, `max ${r.max} >= ${hi}`)
  assert.ok(r.max - r.min >= minSpan - 1e-9, 'span at least minSpan')
  assert.ok(isNiceStep(r.step), `step ${r.step}`)
  const n = Math.round((r.max - r.min) / r.step)
  assert.ok(n <= 6 && n >= 2, `intervals ${n}`)
  for (let i = 0; i <= n; i++) {
    const v = Number((r.min + i * r.step).toFixed(r.decimals))
    const raw = r.min + i * r.step
    // The tick, as ECharts would compute it, rounds to the same value at the step's decimals.
    assert.ok(Math.abs(raw - v) < 1e-9, 'tick on the grid')
    assert.ok(String(v).length <= 12, `no float noise in ${v}`)
  }
  return r
}

test('the memory example gives round labels', () => {
  const r = check(75.15673828125, 85.3, 20)
  assert.equal(r.min % r.step, 0)
  assert.equal(r.min, 70)
  assert.equal(r.max, 95)
})

test('a wide range keeps its span and rounds outwards', () => {
  const r = check(12.3, 187.9, 20)
  assert.equal(r.min, 0)
  assert.ok(r.max >= 187.9)
})

test('a flat series is widened to the minimum span', () => {
  check(50, 50, 10)
  check(0.2, 0.2, 0.3)
})

test('small values do not go below zero when widened', () => {
  const r = check(1, 2, 10)
  assert.ok(r.min >= 0)
})

test('fractional steps carry no float noise', () => {
  const r = niceRange(0.1, 0.4, 0.3)
  assert.equal(r.decimals >= 1, true)
  for (let i = 0; i * r.step <= r.max; i++) {
    const v = Number((r.min + i * r.step).toFixed(r.decimals))
    assert.equal(v.toFixed(r.decimals).length <= 6, true)
  }
  check(0.1, 0.4, 0.3)
  check(0.123, 0.987, 0.5)
})

test('large values', () => {
  check(1200, 5400, 50)
  check(480, 520, 50)
})

test('flat data with minSpan 0 still gets a real range', () => {
  for (const v of [0, 5, 100, -3]) {
    const r = niceRange(v, v, 0)
    assert.ok(r.step > 0 && Number.isFinite(r.step), `step ${r.step}`)
    assert.ok(r.min <= v && r.max >= v && r.max > r.min)
    if (v >= 0) assert.ok(r.min >= 0)
  }
})

test('not finite input gives the safe default range', () => {
  for (const args of [[NaN, 1, 0], [0, Infinity, 0], [0, 1, NaN]] as const) {
    assert.deepEqual(niceRange(...args), { min: 0, max: 1, step: 0.2, decimals: 1 })
  }
})
