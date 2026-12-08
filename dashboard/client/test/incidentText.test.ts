// The shared explanation parser and the time helpers. Run with: node --test test/incidentText.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agoText, clockTime, dateTimeText, shortDate, gibFromBytes, mibFromBytes, mibValue, whenText } from '../src/lib/format.ts'
import { actionText, parseExplanation } from '../src/lib/incident.ts'

// Five stored explanations (incident_explanation, 26 Nov to 4 Dec 2026), as the server returns them.
const STORED = [
  'What happened: Latency spiked to 602 ms, about 482 times its normal 1 ms, for 5 minutes.\nLikely cause: Likely a slow request path, possibly a regression in the recent deployment.\nNext step: The system response for this tier is to roll back to the previous image.',
  'What happened: Latency spiked to 602 ms, about 482 times its normal 1 ms, for 4 minutes.\nLikely cause: Likely a slow request path, possibly a regression in the recent deployment.\nNext step: The system response for this tier is to roll back to the previous image.',
  'What happened: Latency spiked to 11 ms, about 8.5 times its normal 1 ms, for 1 minute.\nLikely cause: Likely an overloaded service or a slow request path.\nNext step: Monitor the service closely and consider potential scaling or optimization.',
  'What happened: Memory use spiked to 153 MB, about 1.8 times its normal 83 MB, for 10 minutes.\nLikely cause: Likely a memory leak or a large memory allocation.\nNext step: The system response for this tier is to restart the container.',
  'What happened: Memory use spiked to 126 MB, about 1.5 times its normal 83 MB, for 5 minutes.\nLikely cause: Likely a memory leak or a large memory allocation.\nNext step: The system response for this tier is to restart the container.',
]

test('every stored explanation splits into three parts', () => {
  for (const text of STORED) {
    const parts = parseExplanation(text)
    assert.ok(parts, text)
    assert.match(parts.what, /spiked/)
    assert.match(parts.cause, /^Likely/)
    assert.ok(parts.next.length > 0)
  }
  assert.equal(parseExplanation(STORED[3])?.next, 'The system response for this tier is to restart the container.')
})

test('a literal backslash n also splits', () => {
  assert.ok(parseExplanation(STORED[0].replace(/\n/g, '\\n')))
})

test('text without all three labels is not split', () => {
  assert.equal(parseExplanation('Something odd happened.'), null)
  assert.equal(parseExplanation('What happened: x\nLikely cause: y'), null)
  assert.equal(parseExplanation(null), null)
  assert.equal(parseExplanation(''), null)
})

test('action in words', () => {
  assert.equal(actionText('restart'), 'Container restart')
  assert.equal(actionText('rollback'), 'Rollback to the previous image')
  assert.equal(actionText('notify'), 'Notification only')
  assert.equal(actionText(null), 'No data')
  assert.equal(actionText('other'), 'other')
})

test('sizes in MiB and GiB, No data when missing', () => {
  assert.equal(mibFromBytes(142 * 1024 ** 2), '142 MiB')
  assert.equal(mibFromBytes(31.5 * 1024 ** 2), '31.5 MiB')
  assert.equal(mibFromBytes(null), 'No data')
  assert.equal(gibFromBytes(3.8 * 1024 ** 3), '3.8 GiB')
  assert.equal(gibFromBytes(undefined), 'No data')
  assert.equal(mibValue(84.24), '84.2 MiB')
  assert.equal(mibValue(null), 'No data')
})

test('ago and when texts', () => {
  const now = new Date(2026, 11, 8, 14, 32).getTime()
  assert.equal(agoText(now - 20000, now), 'just now')
  assert.equal(agoText(now - 26 * 60000, now), '26 min ago')
  assert.equal(agoText(now - 3 * 3600000, now), '3 h ago')
  assert.equal(agoText(now - 4 * 86400000, now), '4 days ago')
  assert.match(whenText(new Date(2026, 11, 8, 14, 6).getTime(), now), /^today 14:06, 26 min ago$/)
  assert.match(whenText(new Date(2026, 11, 7, 9, 12).getTime(), now), /^yesterday 09:12, 1 day ago$/)
  assert.match(whenText(new Date(2026, 11, 4, 7, 5).getTime(), now), /07:05, 4 days ago$/)
})

// ---- outcomeOf ----
import { outcomeOf } from '../src/lib/incident.ts'

const st = (kind: string, time: number | null, title = '', detail = '', family = 'info'): any => ({ kind, time, title, detail, source: 'x', family })

test('outcome of an action that ran, failed or was skipped', () => {
  const closed = { status: 'closed' as const, action: 'restart' }
  assert.deepEqual(outcomeOf(closed, { steps: [st('action', 1, 'Approved', 'The service was restarted (approved on Telegram). Back up 60 s later.', 'worked')] }), { text: 'Restarted', tone: 'ok' })
  assert.deepEqual(outcomeOf(closed, { steps: [st('action', 1, 'Approved', 'The service was rolled back (approved on Telegram).', 'worked')] }), { text: 'Rolled back', tone: 'ok' })
  assert.deepEqual(outcomeOf(closed, { steps: [st('action', 1, 'Approved', 'x', 'failed')] }), { text: 'Action failed', tone: 'bad' })
  assert.deepEqual(outcomeOf(closed, { steps: [st('action', 1, 'Skipped, cooldown', 'x', 'not_run')] }), { text: 'Skipped, cooldown', tone: 'muted' })
})

test('outcome of an open incident', () => {
  assert.deepEqual(outcomeOf({ status: 'open', action: 'rollback' }, { steps: [] }), { text: 'Waiting for approval', tone: 'pending' })
  assert.deepEqual(outcomeOf({ status: 'open', action: 'notify' }, { steps: [] }), { text: 'Open', tone: 'pending' })
  assert.deepEqual(outcomeOf({ status: 'open', action: 'restart' }, null), { text: 'Open', tone: 'pending' })
})

test('outcome of a closed incident without an action', () => {
  const steps = [st('first_flag', 600000), st('incident_closed', 780000)]
  assert.deepEqual(outcomeOf({ status: 'closed', action: 'notify' }, { steps }), { text: 'Incident closed after 3 min', tone: 'ok' })
  assert.deepEqual(outcomeOf({ status: 'closed', action: 'notify' }, null), { text: 'No data', tone: 'muted' })
  assert.deepEqual(outcomeOf({ status: 'closed', action: 'notify' }, { steps: [st('first_flag', 1)] }), { text: 'No data', tone: 'muted' })
})

test('dateTimeText reads like the Overview: short date, year, time', () => {
  const ms = new Date(2026, 11, 4, 15, 5, 0).getTime()
  assert.equal(dateTimeText(ms), 'Dec 04 2026, 15:05')
  assert.equal(shortDate(ms), 'Dec 04')
  assert.equal(clockTime(new Date(2026, 11, 4, 0, 7, 0).getTime()), '00:07')
})
