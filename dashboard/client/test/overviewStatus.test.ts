// The one Overview status. Run with: node --test test/overviewStatus.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { containersSummary, incidentsSummary, overviewStatus } from '../src/lib/overviewStatus.ts'

const node = (key: string, up: boolean | null, over: Record<string, unknown> = {}): any => ({ key, displayName: key === 'main' ? 'fyp-main' : key, up, containers: 5, ...over })
const project = (key: string, status = 'healthy'): any => ({ key, name: key, status })
const incident = (over: Record<string, unknown> = {}): any => ({ start: 1000, end: 2000, status: 'closed', job: 'sample-service', tier: 'medium', ...over })
const NORMAL: any = { state: 'normal', time: 1 }

const good = () => ({
  incidents: [] as any[],
  nodes: [node('main', true), node('testing', true)],
  projects: [project('a'), project('b'), project('c')],
  model: NORMAL,
})

test('everything fine gives Normal', () => {
  const s = overviewStatus(good())
  assert.equal(s.state, 'normal')
  assert.equal(s.tone, 'ok')
  assert.equal(s.chip, 'Normal')
  assert.equal(s.headline, 'All normal')
  assert.equal(s.link, null)
  assert.equal(s.reason, '2 of 2 servers online, 3 of 3 projects healthy, no incident open, model normal.')
})

test('an open incident has the highest priority', () => {
  const s = overviewStatus({ ...good(), incidents: [incident({ status: 'open', start: 5000 })], nodes: [node('testing', false)], projects: [project('a', 'down')] })
  assert.equal(s.state, 'incident')
  assert.equal(s.tone, 'incident')
  assert.equal(s.chip, 'Incident open')
  assert.deepEqual(s.link, { href: '#incidents?start=5000', text: 'Open incident' })
  assert.match(s.reason, /^An incident is open on sample-service\./)
})

test('a closed incident does not count as open', () => {
  assert.equal(overviewStatus({ ...good(), incidents: [incident()] }).state, 'normal')
})

test('an incident from the model status alone counts', () => {
  const s = overviewStatus({ ...good(), model: { state: 'incident', tier: 'high', job: 'sample-service', start: 777, peakScore: 1 } })
  assert.equal(s.state, 'incident')
  assert.equal(s.link?.href, '#incidents?start=777')
})

test('a server that is not responding comes before project and model problems', () => {
  const s = overviewStatus({ ...good(), nodes: [node('main', true), node('testing', false)], projects: [project('a', 'down'), project('b'), project('c')], model: { state: 'watching', time: 1, signal: 'cpu', minutes: 1 } })
  assert.equal(s.state, 'server_down')
  assert.equal(s.tone, 'attention')
  assert.equal(s.chip, 'Server offline')
  assert.equal(s.headline, 'Server testing is not responding')
  assert.deepEqual(s.link, { href: '#resources?node=testing', text: 'Show server testing' })
})

test('the reason line summarises the rest', () => {
  const s = overviewStatus({ ...good(), nodes: [node('main', true), node('testing', false)] })
  assert.equal(s.reason, 'Server testing is not responding. 3 of 3 projects healthy, no incident open, model normal.')
})

test('two servers down link to the Resources page', () => {
  const s = overviewStatus({ ...good(), nodes: [node('a', false), node('b', false)] })
  assert.equal(s.headline, 'Servers a and b are not responding')
  assert.deepEqual(s.link, { href: '#resources', text: 'Show servers' })
})

test('up null is no data, not down', () => {
  const s = overviewStatus({ ...good(), nodes: [node('main', true), node('testing', null)] })
  assert.equal(s.state, 'unknown')
  assert.equal(s.chip, 'Status unknown')
  assert.match(s.reason, /no data from server testing/i)
})

test('an unhealthy project comes before the model status', () => {
  const s = overviewStatus({ ...good(), projects: [project('a', 'partial'), project('b'), project('c')], model: { state: 'stale', time: null } })
  assert.equal(s.state, 'project_unhealthy')
  assert.equal(s.chip, 'Needs attention')
  assert.equal(s.headline, 'a needs attention')
  assert.equal(s.reason, 'Project a is partly down. 2 of 2 servers online, no incident open, model data out of date.')
  assert.deepEqual(s.link, { href: '#projects?project=a', text: 'Show a' })
})

test('several unhealthy projects', () => {
  const s = overviewStatus({ ...good(), projects: [project('a', 'down'), project('b', 'no_data'), project('c')] })
  assert.equal(s.headline, '2 projects need attention')
  assert.deepEqual(s.link, { href: '#projects', text: 'Show projects' })
})

test('watching, recovering and stale are attention', () => {
  for (const model of [{ state: 'watching', time: 1, signal: null, minutes: null }, { state: 'recovering', time: 1 }, { state: 'stale', time: null }] as any[]) {
    const s = overviewStatus({ ...good(), model })
    assert.equal(s.state, 'model_attention')
    assert.equal(s.tone, 'attention')
  }
})

test('a source that did not load never gives Normal', () => {
  for (const key of ['incidents', 'nodes', 'projects', 'model']) {
    const s = overviewStatus({ ...good(), [key]: null })
    assert.equal(s.state, 'unknown', key)
    assert.equal(s.tone, 'unknown')
  }
  assert.match(overviewStatus({ ...good(), incidents: null }).reason, /incidents unknown/)
})

test('a known problem wins over an unknown source', () => {
  assert.equal(overviewStatus({ ...good(), incidents: null, nodes: [node('testing', false)] }).state, 'server_down')
  assert.equal(overviewStatus({ ...good(), model: null, projects: [project('a', 'down')] }).state, 'project_unhealthy')
})

test('no servers reported is unknown', () => {
  assert.equal(overviewStatus({ ...good(), nodes: [] }).state, 'unknown')
})

test('no em dashes in any text', () => {
  const s = overviewStatus({ ...good(), nodes: [node('testing', false)] })
  assert.ok(!/\u2014/.test(JSON.stringify(s)))
})

test('incidentsSummary counts per tier and open', () => {
  const s = incidentsSummary([incident({ tier: 'medium' }), incident({ tier: 'medium', status: 'open' }), incident({ tier: 'high' }), incident({ tier: null })])
  assert.equal(s.count, 4)
  assert.deepEqual(s.perTier, [{ tier: 'low', count: 0 }, { tier: 'medium', count: 2 }, { tier: 'high', count: 1 }])
  assert.equal(s.openText, '1 open')
  assert.equal(incidentsSummary([]).openText, 'None open')
})

test('containersSummary lines and no data', () => {
  const services: any = { expected: new Array(13).fill({ name: 'x', role: '' }), containers: [], unknown: false }
  const r = containersSummary([node('main', true, { containers: 12 }), node('testing', true, { containers: 5 })], services)
  assert.equal(r.total, 17)
  assert.deepEqual(r.lines, [{ text: 'fyp-main: 12 of 13 expected', noData: false }, { text: 'testing: 5 running', noData: false }])
  const r2 = containersSummary([node('main', true, { containers: 12 }), node('testing', false)], { ...services, unknown: true })
  assert.equal(r2.total, 12)
  assert.deepEqual(r2.lines, [{ text: 'fyp-main: 12 running', noData: false }, { text: 'testing: no data', noData: true }])
  // A server that answers but reports no containers is 0 running, not missing data.
  assert.deepEqual(containersSummary([node('testing', true, { containers: null })], null), { total: 0, lines: [{ text: 'testing: 0 running', noData: false }] })
  assert.deepEqual(containersSummary([node('testing', true, { containers: 0 })], null).lines, [{ text: 'testing: 0 running', noData: false }])
  assert.deepEqual(containersSummary([node('testing', false, { containers: null })], null).lines, [{ text: 'testing: no data', noData: true }])
  assert.deepEqual(containersSummary([node('testing', null)], null), { total: null, lines: [{ text: 'testing: no data', noData: true }] })
  assert.deepEqual(containersSummary(null, null), { total: null, lines: [] })
  assert.deepEqual(containersSummary([node('main', true, { containers: 0 })], services).lines, [{ text: 'fyp-main: 0 of 13 expected', noData: false }])
  assert.deepEqual(containersSummary([node('main', true, { containers: null })], services).lines, [{ text: 'fyp-main: 0 of 13 expected', noData: false }])
  assert.deepEqual(containersSummary([node('testing', true, { containers: null })], services).lines, [{ text: 'testing: 0 running', noData: false }])
})
