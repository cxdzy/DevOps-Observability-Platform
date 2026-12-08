// The incident page timeline rows, duration cards, facts and memory chart helpers.
// Run with: node --test test/incidentSteps.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultChartSignal, displaySteps, durationCards, fittedRange, incidentFacts, incidentTitle, limitOnScale, markAlign, markHeights, memoryLimitMib, NOT_RECORDED, rollbackReason, signalSeries, verticalMarkLines } from '../src/lib/incident.ts'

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
    'Early warning', 'First flagged minute', 'Incident opened', 'Asked on Telegram', 'Approved', 'Incident closed', 'Rollback not needed', 'Explanation written',
  ])
  const asked = rows.find(r => r.kind === 'asked')
  assert.equal(asked?.timeText, 'not recorded')
  assert.equal(asked?.time, null)
  assert.equal(rows.find(r => r.kind === 'explanation')?.timeText, 'not recorded')
  assert.match(rows.find(r => r.kind === 'rollback_not_run')?.detail ?? '', /The incident was medium tier\. There was no real deployment/)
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
  assert.deepEqual(rows.map(r => r.title), ['First flagged minute', 'Incident opened', 'Approved', 'Incident closed', 'Rollback not needed', 'Explanation written'])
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

test('two or more marks always alternate heights, however far apart', () => {
  assert.deepEqual(markHeights([T0, T0 + 2 * MIN]), [0, 1])
  assert.deepEqual(markHeights([T0, T0 + 20 * MIN]), [0, 1])
  assert.deepEqual(markHeights([T0, T0 + MIN, T0 + 2 * MIN]), [0, 1, 0])
  assert.deepEqual(markHeights([T0]), [0])
  assert.deepEqual(markHeights([]), [])
})

test('mark labels align inward at the edges of the incident window and marks outside it are dropped', () => {
  const range = { from: T0, to: T0 + 100 * MIN }
  assert.equal(markAlign(T0 + 5 * MIN, range), 'left')
  assert.equal(markAlign(T0 + 50 * MIN, range), 'center')
  assert.equal(markAlign(T0 + 90 * MIN, range), 'right')
  assert.equal(markAlign(T0 + 90 * MIN), 'center')
  const colors = { ink: '#000', panel: '#fff', line: '#ccc' }
  const lines = verticalMarkLines([
    { time: T0 - MIN, text: 'Before' },
    { time: T0 + 5 * MIN, text: 'First flag' },
    { time: T0 + 90 * MIN, text: 'Restart' },
    { time: T0 + 200 * MIN, text: 'After' },
  ], colors, [], 'monospace', range) as { label: { formatter: string, align: string, offset: number[] } }[]
  assert.deepEqual(lines.map(l => l.label.formatter), ['First flag', 'Restart'])
  assert.deepEqual(lines.map(l => l.label.align), ['left', 'right'])
  assert.deepEqual(lines.map(l => l.label.offset), [[0, 0], [0, -18]])
})

test('steps with a time are sorted; Asked stays before its action, the warm-up follows it and Explanation is last', () => {
  const warmup = step('warmup', T0 + 5 * MIN, 'Warm-up', 'Scoring paused.')
  const approvedLate = step('action', T0 + 6 * MIN, 'Approved', 'Restarted. Back up 60 s later.', 'worked')
  const closedLate = step('incident_closed', T0 + 8 * MIN, 'Incident closed', '4 quiet minutes.')
  const rows = displaySteps([opened, approvedLate, warmup, closedLate, explained], base)
  assert.deepEqual(rows.map(r => r.title), ['Incident opened', 'Asked on Telegram', 'Approved', 'Warm-up', 'Incident closed', 'Explanation written'])
  const withRollback = displaySteps([opened, approvedLate, warmup, closedLate, explained, noRollback], base)
  assert.deepEqual(withRollback.slice(-2).map(r => r.title), ['Rollback not needed', 'Explanation written'])
  const open = displaySteps([opened, approvedLate, warmup], { ...base, open: true })
  assert.deepEqual(open.map(r => r.title), ['Incident opened', 'Asked on Telegram', 'Approved', 'Warm-up', 'Back to normal'])
})

test('a warm-up always follows its action, within 5 minutes either side', () => {
  const warmup = (min: number) => step('warmup', T0 + min * MIN, 'Warm-up', 'Scoring paused.')
  const approvedAt6 = step('action', T0 + 6 * MIN, 'Approved', 'Restarted. Back up 60 s later.', 'worked')
  const rows = displaySteps([flag, opened, warmup(5), approvedAt6], base)
  assert.deepEqual(rows.map(r => r.title), ['First flagged minute', 'Incident opened', 'Asked on Telegram', 'Approved', 'Warm-up'])
  const auto = step('action', T0 + 4 * MIN, 'Ran automatically', 'Restarted. Back up 60 s later.', 'worked')
  const autoRows = displaySteps([opened, warmup(2), auto], base)
  assert.deepEqual(autoRows.map(r => r.title), ['Incident opened', 'Ran automatically', 'Warm-up'])
  const plainRows = displaySteps([opened, warmup(2), auto], { ...base, plain: true })
  assert.deepEqual(plainRows.map(r => r.title), ['Incident opened', 'Ran automatically', 'Warm-up'])
  // No matching action (too far away, or it did not run): the warm-up keeps its time position.
  const far = step('action', T0 + 9 * MIN, 'Approved', 'x Back up 60 s later.', 'worked')
  assert.deepEqual(displaySteps([opened, warmup(2), far], { ...base, plain: true }).map(r => r.title), ['Incident opened', 'Warm-up', 'Approved'])
  const skipped = step('action', T0 + 3 * MIN, 'Skipped, cooldown', 'A restart had run recently.', 'not_run')
  assert.deepEqual(displaySteps([opened, warmup(2), skipped], base).map(r => r.title), ['Incident opened', 'Warm-up', 'Skipped, cooldown'])
  assert.deepEqual(displaySteps([opened, warmup(2), closed], base).map(r => r.title), ['Incident opened', 'Warm-up', 'Incident closed'])
})

test('the action detail says when the time was recorded, in normal mode only', () => {
  const detailOf = (plain: boolean) => displaySteps([opened, approved], { ...base, plain }).find(r => r.kind === 'action')?.detail
  assert.equal(detailOf(false), `${approved.detail} Time recorded when the action finished.`)
  assert.equal(detailOf(true), approved.detail)
  assert.equal(displaySteps([opened, closed], base).find(r => r.kind === 'incident_closed')?.detail, closed.detail)
})

test('warm-ups pair with actions in time order, first unused warm-up within 5 minutes', () => {
  const w = (sec: number) => step('warmup', T0 + sec * 1000, 'Warm-up', 'Scoring paused.')
  const act = (sec: number, title: string) => step('action', T0 + sec * 1000, title, 'Restarted. Back up 60 s later.', 'worked')
  const a1 = act(0, 'Approved')
  const a2 = act(240, 'Approved')
  const rows = displaySteps([opened, a1, w(180), a2, w(270)], base)
  assert.deepEqual(rows.map(r => r.title), ['Incident opened', 'Asked on Telegram', 'Approved', 'Warm-up', 'Asked on Telegram', 'Approved', 'Warm-up'])
  assert.deepEqual(rows.filter(r => r.kind === 'warmup').map(r => r.time), [T0 + 180000, T0 + 270000])
  // The pairing does not depend on the order the steps arrive in.
  const shuffled = displaySteps([opened, w(270), a2, w(180), a1], base)
  const timesOf = (list: typeof rows) => list.filter(r => r.kind !== 'asked').map(r => r.time)
  assert.deepEqual(timesOf(shuffled), timesOf(rows))
})

test('every asked action gets its own Asked on Telegram row, an automatic run gets none', () => {
  const act = (sec: number, title: string) => step('action', T0 + sec * 1000, title, 'Restarted. Back up 60 s later.', 'worked')
  const rows = displaySteps([opened, act(60, 'Approved'), act(120, 'Ran automatically'), act(400, 'Approved')], base)
  assert.deepEqual(rows.map(r => r.title), ['Incident opened', 'Asked on Telegram', 'Approved', 'Ran automatically', 'Asked on Telegram', 'Approved'])
  const asked = rows.filter(r => r.kind === 'asked')
  assert.equal(asked.length, 2)
  assert.equal(new Set(rows.map(r => r.key)).size, rows.length)
  assert.ok(asked.every(r => r.time === null && r.timeText === NOT_RECORDED))
  assert.equal(displaySteps([opened, act(60, 'Approved'), act(400, 'Approved')], { ...base, plain: true }).filter(r => r.kind === 'asked').length, 0)
})

test('an action with no stored time gets no time note', () => {
  const noTime = step('action', null, 'Approved', 'Restarted. Back up 60 s later.', 'worked')
  const row = displaySteps([opened, noTime], base).find(r => r.kind === 'action')
  assert.equal(row?.detail, 'Restarted. Back up 60 s later.')
})

test('the page title comes from the signal', () => {
  assert.equal(incidentTitle('latency', 'sample-service'), 'Latency spike on sample-service')
  assert.equal(incidentTitle('memory', 'sample-service'), 'Memory rise on sample-service')
  assert.equal(incidentTitle('cpu', 'x'), 'CPU spike on x')
  assert.equal(incidentTitle(null, 'x'), 'Incident on x')
  assert.equal(incidentTitle('latency', null), 'Latency spike')
  assert.equal(incidentTitle(null, null), 'Incident')
})

test('chart signal, series and fitted axis', () => {
  assert.equal(defaultChartSignal('latency'), 'latency')
  assert.equal(defaultChartSignal('cpu_rate'), 'cpu')
  assert.equal(defaultChartSignal(null), 'memory')
  const pts = [
    { time: T0, latency_ms: 10, memory_mb: 83, cpu_rate: 0.25, is_anomaly: 0, tier: null },
    { time: T0 + MIN, latency_ms: null, memory_mb: 84, cpu_rate: 0.5, is_anomaly: 1, tier: 'medium', warmup: 0 },
    { time: T0 + 2 * MIN, latency_ms: 700, memory_mb: null, cpu_rate: null, is_anomaly: 1, tier: 'high', warmup: 1 },
  ] as never
  assert.deepEqual(signalSeries(pts, 'cpu').map(p => p.value), [25, 50])
  assert.deepEqual(signalSeries(pts, 'latency').map(p => p.flagged), [false, false])
  assert.deepEqual(signalSeries(pts, 'cpu').map(p => p.flagged), [false, true])
  assert.equal(signalSeries(pts, 'memory').length, 2)
  const odd = [{ time: T0, latency_ms: 700, is_anomaly: 1, tier: 'weird', warmup: 0 }, { time: T0 + MIN, latency_ms: 700, is_anomaly: 1, tier: null, warmup: 0 }] as never
  assert.deepEqual(signalSeries(odd, 'latency').map(p => p.tier), ['none', 'none'])
  assert.equal(signalSeries([{ time: T0, latency_ms: null }] as never, 'latency').length, 0)
  const flat = fittedRange([83.1, 83.4, 83.9], 20)
  assert.ok(flat && flat.max - flat.min >= 20 && flat.min <= 83.1 && flat.max >= 83.9)
  const zero = fittedRange([1, 2], 50)
  assert.ok(zero && zero.min === 0 && zero.max - zero.min >= 50)
  for (const [vals, span] of [[[83.1, 538], 20], [[10, 700], 50], [[3, 8], 10], [[0.2, 0.4], 50]] as const) {
    const r = fittedRange([...vals], span)
    assert.ok(r && r.min >= 0 && r.min <= vals[0] && r.max >= vals[1] && r.max - r.min >= span, String(vals))
    assert.equal(r.min % r.interval, 0)
    assert.ok(Math.abs(r.max / r.interval - Math.round(r.max / r.interval)) < 1e-9)
  }
  assert.equal(fittedRange([], 20), null)
})

test('the memory limit shows only within twice the peak', () => {
  assert.equal(limitOnScale(512, 83), false)
  assert.equal(limitOnScale(512, 300), true)
  assert.equal(limitOnScale(512, 256), true)
  assert.equal(limitOnScale(null, 300), false)
  assert.equal(limitOnScale(512, null), false)
})

test('vertical marks carry a visible label with a background', () => {
  const lines = verticalMarkLines([{ time: T0, text: 'First flag' }, { time: T0 + MIN, text: 'Restart' }], { ink: '#000', panel: '#fff', line: '#ccc' }, [0, 1]) as { xAxis: number, label: Record<string, unknown> }[]
  assert.equal(lines.length, 2)
  assert.equal(lines[0].label.show, true)
  assert.equal(lines[0].label.formatter, 'First flag')
  assert.equal(lines[0].label.position, 'end')
  assert.equal(lines[0].label.backgroundColor, '#fff')
  assert.deepEqual(lines[0].label.offset, [0, 0])
  assert.deepEqual(lines[1].label.offset, [0, -18])
})
