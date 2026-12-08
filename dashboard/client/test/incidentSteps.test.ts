// The incident page timeline rows, duration cards, facts and memory chart helpers.
// Run with: node --test test/incidentSteps.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { displaySteps, durationCards, incidentFacts, markHeights, memoryLimitMib, memoryRange, rollbackReason } from '../src/lib/incident.ts'

const MIN = 60000
const T0 = Date.UTC(2026, 11, 8, 14, 0, 0)

function step(kind: string, time: number | null, title: string, detail = '', family = 'info') {
  return { time, kind, title, detail, source: 'x', family } as never
}
const warn = step('early_warning', T0 - 5 * MIN, 'Early warning', 'Memory rising.', 'warn')
const flag = step('first_flag', T0, 'First flagged minute', 'Score 0.7.', 'flag')
const opened = step('incident_open', T0, 'Incident opened', 'Medium, restart planned.', 'flag')
const approved = step('action', T0 + 3 * MIN, 'Approved', 'The service was restarted (approved on Telegram). Back up 60 s later.', 'worked')
const closed = step('incident_closed', T0 + 10 * MIN, 'Incident closed', '4 quiet minutes.')
const explained = step('explanation', null, 'Explanation written', 'Written by the local LLM, accepted at the first attempt.')
const noRollback = step('rollback_not_run', null, 'Rollback not run', 'A rollback only follows ...', 'not_run')

const base = { open: false, tier: 'medium', deployment: false, action: 'restart' }

test('a closed medium incident gets the Asked step before the action and a relabelled rollback', () => {
  const rows = displaySteps([warn, flag, opened, approved, closed, explained, noRollback], base)
  assert.deepEqual(rows.map(r => r.title), [
    'Early warning', 'First flagged minute', 'Incident opened', 'Asked on Telegram', 'Approved', 'Incident closed', 'Explanation written', 'Rollback not needed',
  ])
  const asked = rows.find(r => r.kind === 'asked')
  assert.equal(asked?.timeText, 'not recorded')
  assert.equal(asked?.time, null)
  assert.equal(rows.find(r => r.kind === 'explanation')?.timeText, 'not recorded')
  assert.match(rows.at(-1)?.detail ?? '', /The incident was medium tier\. There was no real deployment/)
  assert.ok(rows.every(r => r.state === 'past'))
  assert.match(rows[0].timeText, /^\d\d:\d\d$/)
})

test('rollback_not_run keeps its title only when both conditions held', () => {
  const kept = displaySteps([opened, noRollback], { ...base, tier: 'high', deployment: true })
  assert.equal(kept.at(-1)?.title, 'Rollback not run')
  assert.equal(displaySteps([opened, noRollback], { ...base, tier: 'high', deployment: false }).at(-1)?.title, 'Rollback not needed')
  assert.equal(rollbackReason('high', false), 'There was no real deployment in the last 15 minutes.')
  assert.equal(rollbackReason('high', true), null)
})

test('an open incident waiting for approval shows Now and Next, and hides the rollback step', () => {
  const rows = displaySteps([flag, opened, noRollback], { open: true, tier: 'high', deployment: true, action: 'rollback' })
  assert.deepEqual(rows.map(r => r.title), ['First flagged minute', 'Incident opened', 'Waiting for approval', 'Rollback', 'Back to normal'])
  assert.deepEqual(rows.map(r => r.state), ['past', 'past', 'now', 'next', 'next'])
  assert.equal(rows[2].timeText, 'Now')
  assert.equal(rows[3].timeText, 'Next')
  assert.ok(rows[3].muted && rows[4].muted)
  assert.ok(!rows.some(r => /Rollback not run/.test(r.title)))
})

test('an open incident with an action recorded only expects the return to normal', () => {
  const rows = displaySteps([flag, opened, approved], { open: true, tier: 'medium', deployment: false, action: 'restart' })
  assert.deepEqual(rows.map(r => r.title), ['First flagged minute', 'Incident opened', 'Asked on Telegram', 'Approved', 'Back to normal'])
  assert.equal(rows.at(-1)?.state, 'next')
})

test('an open notify-only incident has no approval step', () => {
  const rows = displaySteps([flag, opened], { open: true, tier: 'low', deployment: false, action: 'notify' })
  assert.deepEqual(rows.map(r => r.title), ['First flagged minute', 'Incident opened', 'Back to normal'])
})

test('skips keep the server title and an automatic run is not preceded by a question', () => {
  const skipped = step('action', T0 + MIN, 'Skipped, cooldown', 'A restart had run recently.', 'not_run')
  assert.equal(displaySteps([opened, skipped], base).find(r => r.kind === 'action')?.title, 'Skipped, cooldown')
  const auto = step('action', T0 + MIN, 'Ran automatically', 'run without asking', 'worked')
  assert.ok(!displaySteps([opened, auto], base).some(r => r.kind === 'asked'))
})

test('Asked on Telegram appears only before an action someone was asked about', () => {
  const asks = (title: string) => displaySteps([opened, step('action', T0 + MIN, title, 'x', 'not_run')], base).some(r => r.kind === 'asked')
  for (const t of ['Skipped, cooldown', 'Skipped, no recent deployment', 'Skipped, simulated incident', 'Skipped, no previous image', 'Ran automatically']) {
    assert.equal(asks(t), false, t)
  }
  for (const t of ['Approved', 'Rejected', 'Expired', 'Skipped, incident already closed']) assert.equal(asks(t), true, t)
})

test('an unknown tier does not count as not high tier', () => {
  assert.equal(rollbackReason(null, true), null)
  assert.equal(rollbackReason(null, false), 'There was no real deployment in the last 15 minutes.')
  assert.equal(displaySteps([opened, noRollback], { ...base, tier: null, deployment: true }).at(-1)?.title, 'Rollback not run')
})

test('plain mode only relabels the rollback step', () => {
  const rows = displaySteps([flag, opened, approved, closed, explained, noRollback], { ...base, plain: true })
  assert.deepEqual(rows.map(r => r.title), ['First flagged minute', 'Incident opened', 'Approved', 'Incident closed', 'Explanation written', 'Rollback not needed'])
  assert.equal(rows.find(r => r.kind === 'explanation')?.timeText, '')
  assert.equal(displaySteps([flag, opened, noRollback], { open: true, tier: 'high', deployment: true, action: 'rollback', plain: true }).length, 2)
})

test('duration cards use only stored times', () => {
  const cards = durationCards({ steps: [warn, flag, opened, approved, closed, explained] })
  assert.equal(cards.warnedAhead, '5 min')
  assert.equal(cards.waitingForApproval, 'not recorded')
  assert.equal(cards.backUp, '60 s')
  assert.equal(cards.firstFlagToRecovery, '10 min')
  const none = durationCards({ steps: [flag] })
  assert.equal(none.warnedAhead, 'No early warning')
  assert.equal(none.backUp, 'No data')
  assert.equal(none.firstFlagToRecovery, 'No data')
  assert.equal(durationCards(null).warnedAhead, 'No data')
})

test('facts come from the first flagged point and say No data otherwise', () => {
  const point = { time: T0, score: 0.7, threshold: 0.5, is_anomaly: 1, tier: 'medium', signal: 'memory', cpu_rate: 0.123, memory_mb: 153.04, latency_ms: 1.25, model: 'v3', warmup: 0 }
  const incident = { start: T0, end: T0, status: 'closed', job: 'sample-service', tier: 'medium', action: 'restart', signal: 'memory', peakScore: 0.7123, minutes: 3, deployment: false, source: 'llm', explanation: null }
  const facts = Object.fromEntries(incidentFacts(incident as never, { points: [point], steps: [explained] } as never).map(f => [f.label, f.value]))
  assert.equal(facts['Anomaly score'], 'peak 0.712, flag threshold 0.500, medium tier')
  assert.equal(facts['Main signal'], 'Memory 153.0 MiB')
  assert.equal(facts['Other signals'], 'Latency 1.3 ms, CPU 12.3% of a core')
  assert.equal(facts['Normal value'], 'No data')
  assert.equal(facts.Deployment, 'No')
  assert.equal(facts.Model, 'v3')
  assert.match(facts['Explanation check'], /local LLM/)
  const empty = Object.fromEntries(incidentFacts({ ...incident, peakScore: null, signal: null } as never, null).map(f => [f.label, f.value]))
  assert.equal(empty['Main signal'], 'No data')
  assert.equal(empty['Anomaly score'], 'No data')
  assert.equal(empty.Model, 'No data')
})

test('memory limit needs a numeric limit on every container', () => {
  const mib = 1024 ** 2
  const project = (limits: (number | null)[]) => ({ key: 'sample-service', containers: limits.map((limitBytes, i) => ({ name: `c${i}`, up: true, restarts24h: 0, memBytes: 1, limitBytes })) })
  assert.equal(memoryLimitMib([project([512 * mib])], 'sample-service'), 512)
  assert.equal(memoryLimitMib([project([256 * mib, 256 * mib])], 'sample-service'), 512)
  assert.equal(memoryLimitMib([project([512 * mib, null])], 'sample-service'), null)
  assert.equal(memoryLimitMib([project([512 * mib])], 'other'), null)
  assert.equal(memoryLimitMib(null, 'x'), null)
})

test('memory range keeps at least 20 MiB and runs to the limit when there is one', () => {
  const flat = memoryRange([83.1, 83.4, 83.9], null)
  assert.ok(flat && flat.max - flat.min >= 20 && flat.min <= 83.1 && flat.max >= 83.9)
  const wide = memoryRange([50, 150], null)
  assert.ok(wide && wide.min <= 50 && wide.max >= 150)
  const limited = memoryRange([80, 150], 512)
  assert.ok(limited && limited.min === 0 && limited.max >= 512)
  assert.equal(memoryRange([], 512), null)
})

test('close marks alternate heights', () => {
  assert.deepEqual(markHeights([T0, T0 + 2 * MIN]), [0, 1])
  assert.deepEqual(markHeights([T0, T0 + 20 * MIN]), [0, 0])
  assert.deepEqual(markHeights([T0]), [0])
})
