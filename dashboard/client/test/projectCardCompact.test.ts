import assert from 'node:assert/strict'
import test from 'node:test'
import { compactMemory } from '../src/lib/overviewFleet.ts'

const MIB = 1024 ** 2

test('memory with a limit shows used over limit and the percent', () => {
  const m = compactMemory(142 * MIB, 512 * MIB, (142 / 512) * 100)
  assert.equal(m.memoryLine, '142 / 512 MiB')
  assert.equal(m.memoryNote, '28% of limit')
})

test('memory without a limit says so', () => {
  const m = compactMemory(142 * MIB, null, null)
  assert.equal(m.memoryLine, '142 MiB')
  assert.equal(m.memoryNote, 'no limit set')
})

test('memory without a reading is No data', () => {
  assert.equal(compactMemory(null, null, null).memoryLine, 'No data')
})
