// The incident chosen for the Overview card. Run with: node --test test/latestIncident.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickLatestExplained, sourceLine } from '../src/lib/latestIncident.ts'

const inc = (start: number, over: Record<string, unknown> = {}): any => ({ start, end: start + 1, status: 'closed', explanation: 'text', ...over })

test('picks the newest closed incident with an explanation', () => {
  assert.equal(pickLatestExplained([inc(1), inc(3), inc(2)])?.start, 3)
})

test('skips open, awaiting and empty explanations', () => {
  const list = [inc(5, { status: 'open' }), inc(4, { status: 'awaiting_explanation' }), inc(3, { explanation: '  ' }), inc(2, { explanation: null }), inc(1)]
  assert.equal(pickLatestExplained(list)?.start, 1)
})

test('returns null when nothing qualifies', () => {
  assert.equal(pickLatestExplained([]), null)
  assert.equal(pickLatestExplained(null), null)
  assert.equal(pickLatestExplained([inc(1, { status: 'open' })]), null)
})

test('source line', () => {
  assert.equal(sourceLine('llm'), 'Written by the local LLM, checked against the facts')
  assert.equal(sourceLine('template'), 'Template text')
  assert.equal(sourceLine(null), null)
  assert.equal(sourceLine('other'), null)
})
