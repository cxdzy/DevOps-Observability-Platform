import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultServerKey, tabState, tabWord, usageLine } from '../src/lib/serverTabs.ts'

test('the default server is the first with a problem, else main, else the first', () => {
  assert.equal(defaultServerKey([{ key: 'main', up: true }, { key: 'testing', up: false }]), 'testing')
  assert.equal(defaultServerKey([{ key: 'a', up: true }, { key: 'main', up: null }]), 'main')
  assert.equal(defaultServerKey([{ key: 'a', up: true }, { key: 'main', up: true }]), 'main')
  assert.equal(defaultServerKey([{ key: 'a', up: true }, { key: 'b', up: true }]), 'a')
  assert.equal(defaultServerKey([]), null)
})

test('tab state and word', () => {
  assert.equal(tabState(true), 'online')
  assert.equal(tabState(false), 'offline')
  assert.equal(tabState(null), 'nodata')
  assert.equal(tabWord(true), '')
  assert.equal(tabWord(false), 'offline')
  assert.equal(tabWord(null), 'no data')
})

test('usage lines use one unit', () => {
  assert.equal(usageLine(3120 * 1024 ** 2, 7680 * 1024 ** 2, 'MiB'), '3120 / 7680 MiB')
  assert.equal(usageLine(30 * 1024 ** 3, 76.4 * 1024 ** 3, 'GiB'), '30.0 / 76.4 GiB'.replace('30.0', '30'))
  assert.equal(usageLine(null, 5, 'MiB'), 'No data')
  assert.equal(usageLine(5, null, 'GiB'), 'No data')
})
