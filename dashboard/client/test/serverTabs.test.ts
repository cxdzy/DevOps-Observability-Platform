import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultServerKey, serviceCount, servicesLinkText, tabState, tabWord, usageLine } from '../src/lib/serverTabs.ts'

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

test('service count is expected plus extra containers, never invented', () => {
  const s = { expected: [{ name: 'a' }, { name: 'b' }], containers: [{ name: 'a' }, { name: 'x' }] }
  assert.equal(serviceCount(s), 3)
  assert.equal(serviceCount({ expected: [], containers: [] }), 0)
  assert.equal(serviceCount({ ...s, unknown: true }), null)
  assert.equal(serviceCount(null), null)
})

test('services link text', () => {
  assert.equal(servicesLinkText(12), 'Show the 12 services on Resources')
  assert.equal(servicesLinkText(1), 'Show the 1 service on Resources')
  assert.equal(servicesLinkText(null), 'Show services on Resources')
})
