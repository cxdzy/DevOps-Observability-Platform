import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Incident } from '../src/types.ts'
import {
  arrowTarget, keepSelection, LIST_KEY, listCollapsed, nextIndex, pagerModel, railTitle, readListState, revealOffset, rowLine, rowModel, rowTitle, writeListState,
} from '../src/lib/incidentList.ts'
import { clockTime, shortDate } from '../src/lib/format.ts'

function inc(start: number, over: Partial<Incident> = {}): Incident {
  return { start, end: start + 300000, status: 'closed', job: 'sample-service', tier: 'high', action: 'rollback', signal: 'latency_p95', peakScore: 0.8123, minutes: 5, deployment: true, source: null, explanation: null, ...over }
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
    setItem: (key: string, value: string) => { data.set(key, String(value)) },
  }
}
const throwing = {
  getItem: () => { throw new Error('blocked') },
  setItem: () => { throw new Error('quota') },
}

test('row title comes from the signal', () => {
  assert.equal(rowTitle('latency_p95'), 'Latency spike')
  assert.equal(rowTitle('memory_mb'), 'Memory rise')
  assert.equal(rowTitle('cpu_percent'), 'CPU spike')
  assert.equal(rowTitle(null), 'Incident')
  assert.equal(rowTitle('other'), 'Incident')
})

test('row line skips missing parts', () => {
  assert.equal(rowLine({ action: 'rollback', minutes: 5, deployment: true }), 'rollback, 5 min, after a deployment')
  assert.equal(rowLine({ action: 'restart', minutes: 3, deployment: false }), 'restart, 3 min')
  assert.equal(rowLine({ action: null, minutes: 3, deployment: true }), '3 min, after a deployment')
  assert.equal(rowLine({ action: null, minutes: Number.NaN, deployment: false }), '')
})

test('row model marks the selected row', () => {
  const t = new Date(2026, 11, 4, 15, 5).getTime()
  const a = rowModel(inc(t), t)
  assert.equal(a.selected, true)
  assert.equal(a.ariaCurrent, 'true')
  assert.equal(a.time, clockTime(t))
  assert.equal(a.date, shortDate(t))
  assert.equal(a.peak, '0.812')
  assert.equal(a.statusLabel, 'Closed')
  const b = rowModel(inc(t, { status: 'awaiting_explanation', peakScore: null }), null)
  assert.equal(b.selected, false)
  assert.equal(b.ariaCurrent, undefined)
  assert.equal(b.statusLabel, 'Awaiting explanation')
  assert.equal(b.peak, '-')
})

test('rail title names time, date and tier', () => {
  const t = new Date(2026, 11, 4, 15, 5).getTime()
  assert.equal(railTitle({ start: t, tier: 'high' }), '15:05, Dec 04, High tier')
  assert.equal(railTitle({ start: t, tier: 'low' }), '15:05, Dec 04, Low tier')
})

test('the list is the rail by width and stored choice', () => {
  for (const w of [1000, 1279]) {
    for (const stored of [null, 'open', 'collapsed'] as const) assert.equal(listCollapsed(w, stored), true, `${w} ${stored}`)
  }
  assert.equal(listCollapsed(1366, null), true)
  assert.equal(listCollapsed(1366, 'open'), false)
  assert.equal(listCollapsed(1366, 'collapsed'), true)
  assert.equal(listCollapsed(1599, null), true)
  assert.equal(listCollapsed(1599, 'open'), false)
  assert.equal(listCollapsed(1600, null), false)
  assert.equal(listCollapsed(1600, 'collapsed'), true)
  assert.equal(listCollapsed(1920, null), false)
  assert.equal(listCollapsed(1920, 'open'), false)
  assert.equal(listCollapsed(1920, 'collapsed'), true)
  assert.equal(listCollapsed(1280, null), true)
})

test('list state is saved and read, null when nothing is stored', () => {
  const s = memoryStorage()
  assert.equal(readListState(() => s), null)
  assert.equal(s.data.size, 0)
  assert.equal(writeListState(() => s, 'collapsed'), true)
  assert.equal(s.data.get(LIST_KEY), 'collapsed')
  assert.equal(readListState(() => s), 'collapsed')
  writeListState(() => s, 'open')
  assert.equal(readListState(() => s), 'open')
  s.data.set(LIST_KEY, 'junk')
  assert.equal(readListState(() => s), null)
})

test('a storage that throws gives no choice and does not crash', () => {
  assert.equal(readListState(() => throwing), null)
  assert.equal(readListState(() => { throw new Error('no window') }), null)
  assert.equal(readListState(() => null), null)
  assert.equal(writeListState(() => throwing, 'open'), false)
  assert.equal(writeListState(() => null, 'open'), false)
})

test('the selection is kept when present, else the newest, else null', () => {
  assert.equal(keepSelection(200, [300, 200, 100]), 200)
  assert.equal(keepSelection(50, [100, 300, 200]), 300)
  assert.equal(keepSelection(null, [100, 300, 200]), 300)
  assert.equal(keepSelection(200, []), null)
  assert.equal(keepSelection(null, []), null)
})

test('arrow keys move through the list', () => {
  assert.equal(nextIndex(1, 'ArrowDown', 4), 2)
  assert.equal(nextIndex(1, 'ArrowUp', 4), 0)
  assert.equal(nextIndex(0, 'ArrowUp', 4), 0)
  assert.equal(nextIndex(3, 'ArrowDown', 4), 3)
  assert.equal(nextIndex(-1, 'ArrowDown', 4), 0)
  assert.equal(nextIndex(1, 'Enter', 4), null)
  assert.equal(nextIndex(0, 'ArrowDown', 0), null)
})

test('pager model for the middle and the ends', () => {
  const t = new Date(2026, 11, 4, 15, 5).getTime()
  const list = [inc(t + 7200000), inc(t + 3600000), inc(t)]
  const mid = pagerModel(list, t + 3600000)!
  assert.equal(mid.position, '2 of 3')
  assert.equal(mid.newer.disabled, false)
  assert.equal(mid.newer.target, t + 7200000)
  assert.equal(mid.older.text, 'Older: 15:05, Dec 04')
  assert.equal(mid.older.target, t)
  const first = pagerModel(list, t + 7200000)!
  assert.equal(first.position, '1 of 3')
  assert.equal(first.newer.disabled, true)
  assert.equal(first.newer.target, null)
  assert.equal(first.newer.text, 'Newer incident')
  const last = pagerModel(list, t)!
  assert.equal(last.older.disabled, true)
  assert.equal(last.older.text, 'Older incident')
  assert.equal(last.older.target, null)
  assert.equal(pagerModel(list, 5), null)
  assert.equal(pagerModel(list, null), null)
})

test('arrow target needs focus on a row and no modifier key', () => {
  const starts = [30, 20, 10]
  const base = { onRow: true, key: 'ArrowDown', modifiers: false, starts, current: 30 }
  assert.equal(arrowTarget(base), 20)
  assert.equal(arrowTarget({ ...base, key: 'ArrowUp', current: 10 }), 20)
  assert.equal(arrowTarget({ ...base, onRow: false }), null)
  assert.equal(arrowTarget({ ...base, modifiers: true }), null)
  assert.equal(arrowTarget({ ...base, key: 'Enter' }), null)
  assert.equal(arrowTarget({ ...base, key: 'Home' }), null)
})

test('arrow target stops at the ends and handles an empty or unknown row', () => {
  const starts = [30, 20, 10]
  assert.equal(arrowTarget({ onRow: true, key: 'ArrowUp', modifiers: false, starts, current: 30 }), null)
  assert.equal(arrowTarget({ onRow: true, key: 'ArrowDown', modifiers: false, starts, current: 10 }), null)
  assert.equal(arrowTarget({ onRow: true, key: 'ArrowDown', modifiers: false, starts: [], current: null }), null)
  assert.equal(arrowTarget({ onRow: true, key: 'ArrowDown', modifiers: false, starts, current: null }), 30)
  assert.equal(arrowTarget({ onRow: true, key: 'ArrowDown', modifiers: false, starts, current: 99 }), 30)
})

test('a disabled pager side has no target', () => {
  const list = [inc(300), inc(200), inc(100)]
  const first = pagerModel(list, 300)!
  assert.equal(first.newer.disabled, true)
  assert.equal(first.newer.target, null)
  assert.equal(first.older.disabled, false)
  assert.equal(first.older.target, 200)
  const last = pagerModel(list, 100)!
  assert.equal(last.older.disabled, true)
  assert.equal(last.older.target, null)
  const only = pagerModel([inc(300)], 300)!
  assert.equal(only.newer.target, null)
  assert.equal(only.older.target, null)
})

test('reveal offset moves the least', () => {
  assert.equal(revealOffset(100, 150, 80, 200), 80)
  assert.equal(revealOffset(50, 100, 80, 200), 50)
  assert.equal(revealOffset(180, 230, 80, 200), 110)
  assert.equal(revealOffset(100, 400, 80, 200), 100)
})

test('keepSelection uses the fallback list when the first is empty', () => {
  assert.equal(keepSelection(null, [], [100, 300, 200]), 300)
  assert.equal(keepSelection(200, [], [100, 300, 200]), 200)
  assert.equal(keepSelection(200, [100], [100, 300, 200]), 100)
  assert.equal(keepSelection(null, [], []), null)
})
