import type { Incident, NodeInfo, ProjectRow, ServicesInfo, StatusInfo } from '@/types'
import { FLAG_TIERS, toTier } from './tier.ts'
import type { Tier } from './tier.ts'

// The one status of the Overview page. The title chip, the Status card and the sidebar line all
// show this result, so they cannot disagree. Pure functions, unit tested.
// Priority: an open incident, then a server that is not responding, then a project that is not
// healthy, then the model status. Only when none of those apply is the result Normal, and only
// when every source has loaded. A source that did not load never gives Normal.

export type OverviewState = 'incident' | 'server_down' | 'project_unhealthy' | 'model_attention' | 'normal' | 'unknown'

export interface OverviewStatus {
  state: OverviewState
  tone: 'ok' | 'attention' | 'incident' | 'unknown'
  chip: string
  headline: string
  reason: string
  link: { href: string, text: string } | null
}

export interface OverviewStatusInput {
  // null means not loaded yet, or failed and never loaded.
  incidents: Incident[] | null
  nodes: NodeInfo[] | null
  projects: ProjectRow[] | null
  model: StatusInfo | null
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}
function names(list: string[]): string {
  if (list.length <= 1) return list[0] ?? ''
  if (list.length === 2) return `${list[0]} and ${list[1]}`
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
}
function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const PROJECT_STATE: Record<string, string> = { incident: 'has an incident', partial: 'is partly down', down: 'is down', no_data: 'has no data' }

const MODEL_TEXT: Record<string, { headline: string, sentence: string, part: string }> = {
  watching: { headline: 'Model is watching', sentence: 'The model is watching for a possible fault', part: 'model watching' },
  recovering: { headline: 'Recovering after a restart', sentence: 'The service is recovering after a restart', part: 'model recovering' },
  stale: { headline: 'Model data is out of date', sentence: 'The model has no recent data', part: 'model data out of date' },
}

export function overviewStatus(input: OverviewStatusInput): OverviewStatus {
  const { incidents, nodes, projects, model } = input

  const open = incidents ? incidents.filter(i => i.status === 'open') : []
  const modelIncident = model && model.state === 'incident' ? model : null
  const down = nodes ? nodes.filter(n => n.up === false) : []
  const noData = nodes ? nodes.filter(n => n.up === null) : []
  const unhealthy = projects ? projects.filter(p => p.status !== 'healthy') : []
  const modelAttention = model && model.state !== 'normal' && model.state !== 'incident' ? model : null

  // The summary parts, one per source, used for the reason line.
  const online = nodes ? nodes.filter(n => n.up === true).length : 0
  const serverPart = nodes === null
    ? 'servers unknown'
    : nodes.length === 0
      ? 'no servers reported'
      : noData.length > 0
        ? `no data from server ${names(noData.map(n => n.displayName))}`
        : `${online} of ${plural(nodes.length, 'server', 'servers')} online`
  const projectPart = projects === null
    ? 'projects unknown'
    : projects.length === 0
      ? 'no projects'
      : `${projects.length - unhealthy.length} of ${plural(projects.length, 'project', 'projects')} healthy`
  const incidentPart = incidents === null
    ? 'incidents unknown'
    : open.length > 0 || modelIncident ? 'an incident is open' : 'no incident open'
  const modelPart = model === null
    ? 'model status unknown'
    : model.state === 'normal' ? 'model normal' : model.state === 'incident' ? 'model reports an incident' : MODEL_TEXT[model.state].part

  const rest = (skip: 'server' | 'project' | 'incident' | 'model'): string => {
    const parts = [
      skip === 'server' ? '' : serverPart,
      skip === 'project' ? '' : projectPart,
      skip === 'incident' ? '' : incidentPart,
      skip === 'model' ? '' : modelPart,
    ].filter(Boolean)
    return parts.join(', ')
  }
  const sentence = (lead: string, skip: 'server' | 'project' | 'incident' | 'model') => `${lead}. ${upperFirst(rest(skip))}.`

  if (open.length > 0 || modelIncident) {
    const first = open[0]
    const job = first?.job ?? (modelIncident && 'job' in modelIncident ? modelIncident.job : null)
    const start = first ? first.start : modelIncident && 'start' in modelIncident ? modelIncident.start : null
    const lead = open.length > 1 ? `${open.length} incidents are open` : job ? `An incident is open on ${job}` : 'An incident is open'
    return {
      state: 'incident',
      tone: 'incident',
      chip: 'Incident open',
      headline: open.length > 1 ? `${open.length} incidents open` : 'Incident open',
      reason: sentence(lead, 'incident'),
      link: { href: start !== null ? `#incidents?start=${start}` : '#incidents', text: open.length > 1 ? 'Open incidents' : 'Open incident' },
    }
  }

  if (down.length > 0) {
    const list = names(down.map(n => n.displayName))
    const one = down.length === 1
    return {
      state: 'server_down',
      tone: 'attention',
      chip: 'Server offline',
      headline: one ? `Server ${list} is not responding` : `Servers ${list} are not responding`,
      reason: sentence(one ? `Server ${list} is not responding` : `Servers ${list} are not responding`, 'server'),
      link: one
        ? { href: `#resources?node=${encodeURIComponent(down[0].key)}`, text: `Show server ${down[0].displayName}` }
        : { href: '#resources', text: 'Show servers' },
    }
  }

  if (unhealthy.length > 0) {
    const one = unhealthy.length === 1
    const word = (p: ProjectRow) => PROJECT_STATE[p.status] ?? 'needs attention'
    const lead = one ? `Project ${unhealthy[0].name} ${word(unhealthy[0])}` : `${unhealthy.length} projects need attention: ${names(unhealthy.map(p => p.name))}`
    return {
      state: 'project_unhealthy',
      tone: 'attention',
      chip: 'Needs attention',
      headline: one ? `${unhealthy[0].name} needs attention` : `${unhealthy.length} projects need attention`,
      reason: sentence(lead, 'project'),
      link: one
        ? { href: `#projects?project=${encodeURIComponent(unhealthy[0].key)}`, text: `Show ${unhealthy[0].name}` }
        : { href: '#projects', text: 'Show projects' },
    }
  }

  if (modelAttention) {
    const t = MODEL_TEXT[modelAttention.state]
    return {
      state: 'model_attention',
      tone: 'attention',
      chip: 'Needs attention',
      headline: t.headline,
      reason: sentence(t.sentence, 'model'),
      link: { href: '#anomaly', text: 'Show anomaly view' },
    }
  }

  const unknown = incidents === null || nodes === null || projects === null || model === null || nodes.length === 0 || noData.length > 0
  if (unknown) {
    return {
      state: 'unknown',
      tone: 'unknown',
      chip: 'Status unknown',
      headline: 'Status unknown',
      reason: `${upperFirst([serverPart, projectPart, incidentPart, modelPart].join(', '))}.`,
      link: null,
    }
  }

  return {
    state: 'normal',
    tone: 'ok',
    chip: 'Normal',
    headline: 'All normal',
    reason: `${upperFirst([serverPart, projectPart, incidentPart, modelPart].join(', '))}.`,
    link: null,
  }
}

// ---------------------------------------------------------------- Incidents card

export interface IncidentsSummary {
  count: number
  perTier: { tier: Exclude<Tier, 'none'>, count: number }[]
  openText: string
}

export function incidentsSummary(incidents: Incident[]): IncidentsSummary {
  const open = incidents.filter(i => i.status === 'open').length
  return {
    count: incidents.length,
    perTier: FLAG_TIERS.map(tier => ({ tier, count: incidents.filter(i => toTier(i.tier) === tier).length })),
    openText: open === 0 ? 'None open' : `${open} open`,
  }
}

// ---------------------------------------------------------------- Containers card

export interface ContainersSummary {
  total: number | null
  lines: { text: string, noData: boolean }[]
}

// The expected count is known only for the main server (from /api/services). A server that does not
// answer, or reports no container count, gives "no data" and is flagged so the view can colour it.
export function containersSummary(nodes: NodeInfo[] | null | undefined, services: ServicesInfo | null | undefined): ContainersSummary {
  if (!Array.isArray(nodes)) return { total: null, lines: [] }
  const expected = services && !services.unknown && Array.isArray(services.expected) ? services.expected.length : null
  const counted = nodes.filter(n => n.up === true)
  const total = counted.length ? counted.reduce((sum, n) => sum + (typeof n.containers === 'number' ? n.containers : 0), 0) : null
  const lines = nodes.map((n) => {
    if (n.up !== true) return { text: `${n.displayName}: no data`, noData: true }
    // A server that answers with no container count is running zero containers, not missing data.
    const c = typeof n.containers === 'number' ? n.containers : 0
    const text = n.key === 'main' && expected !== null ? `${n.displayName}: ${c} of ${expected} expected` : `${n.displayName}: ${c} running`
    return { text, noData: false }
  })
  return { total, lines }
}
