import type { AnomalyPoint, Incident, IncidentStatus, IncidentTimeline, ProjectRow, TimelineFamily, TimelineStep } from '@/types'
import { clockTime, fixed, mibValue, NO_DATA } from './format.ts'
import { TIER_STYLE, toTier } from './tier.ts'

export const STATUS_STYLE: Record<IncidentStatus, { label: string }> = {
  open: { label: 'Open' },
  closed: { label: 'Closed' },
  awaiting_explanation: { label: 'Awaiting explanation' },
}

// The incident that covers a minute: from its start up to one minute after its end.
export function incidentAt(incidents: Incident[], time: number): Incident | null {
  return incidents.find(i => time >= i.start && time <= i.end + 60000) ?? null
}

export function explanationFallback(incident: Incident): string {
  if (incident.status === 'open') return 'The explanation is written after the incident closes.'
  if (incident.status === 'awaiting_explanation') return 'The incident has ended. Waiting for the explanation.'
  return 'No explanation was recorded.'
}

// ---- The explanation text (shared by IncidentDetail and LatestIncidentCard) ----

export interface ExplanationParts {
  what: string
  cause: string
  next: string
}

// The explainer writes three labelled lines: "What happened: ...", "Likely cause: ..." and
// "Next step: ...". The server turns the stored "\n" into line breaks; a literal "\n" is accepted
// too. Returns null when any of the three is missing, and the page then shows the text whole.
export function parseExplanation(text: string | null | undefined): ExplanationParts | null {
  if (!text) return null
  const body = text.replace(/\\n/g, '\n')
  const find = (label: string) => {
    const match = body.match(new RegExp(`^\\s*${label}:\\s*(.+)$`, 'im'))
    return match ? match[1].trim() : null
  }
  const what = find('What happened')
  const cause = find('Likely cause')
  const next = find('Next step')
  return what && cause && next ? { what, cause, next } : null
}

// The action of an incident in words. Unknown values are shown as they are; missing ones as "No data".
const ACTION_TEXT: Record<string, string> = {
  notify: 'Notification only',
  restart: 'Container restart',
  rollback: 'Rollback to the previous image',
}
export function actionText(action: string | null | undefined): string {
  if (!action) return 'No data'
  return ACTION_TEXT[action] ?? action
}

// ---- The outcome chip (shared by LatestIncidentCard and the incident page head) ----

export type OutcomeTone = 'ok' | 'bad' | 'pending' | 'muted'
export interface Outcome {
  text: string
  tone: OutcomeTone
}

const MINUTE_MS = 60000

// The outcome of an incident in a few words, built only from the timeline steps the server
// returned (GET /api/incidents/timeline). timeline is null when there is none (a low incident has
// no open record, so its timeline is a 404) or it did not load.
// - An action that ran: "Restarted" or "Rolled back"; one that did not succeed: "Action failed".
// - An action that was skipped, rejected or expired: the server's title, such as "Skipped, cooldown".
// - Open with a planned restart or rollback and no action yet: "Waiting for approval". The action
//   row is written only when n8n has finished, so a running action cannot be told apart from one
//   still waiting; the project with a model asks on Telegram before every action.
// - Closed with no action: "Incident closed after N min", from the first flagged minute to the close.
// - Anything else: "Open" while open, otherwise "No data".
export function outcomeOf(incident: Pick<Incident, 'status' | 'action'>, timeline: Pick<IncidentTimeline, 'steps'> | null): Outcome {
  const open = incident.status === 'open'
  const steps: TimelineStep[] = Array.isArray(timeline?.steps) ? timeline.steps : []
  const actions = steps.filter(s => s.kind === 'action')
  const last = actions[actions.length - 1]
  if (last) {
    if (last.family === 'worked') return { text: /rolled back/i.test(last.detail) ? 'Rolled back' : 'Restarted', tone: 'ok' }
    if (last.family === 'failed') return { text: 'Action failed', tone: 'bad' }
    return { text: last.title, tone: 'muted' }
  }
  if (open) {
    if (timeline && (incident.action === 'restart' || incident.action === 'rollback')) return { text: 'Waiting for approval', tone: 'pending' }
    return { text: 'Open', tone: 'pending' }
  }
  const first = steps.find(s => s.kind === 'first_flag' && s.time !== null)
  const closed = steps.find(s => s.kind === 'incident_closed' && s.time !== null)
  if (first && closed && (closed.time as number) >= (first.time as number)) {
    return { text: `Incident closed after ${Math.round(((closed.time as number) - (first.time as number)) / MINUTE_MS)} min`, tone: 'ok' }
  }
  return { text: 'No data', tone: 'muted' }
}

// ---- The incident page timeline (8 Dec redesign) ----

export type RowState = 'past' | 'now' | 'next'

// One line of the timeline as the page draws it. time is the stored time of the step, or null.
// timeText is what the time column shows: "14:06", "not recorded", "Now" or "Next" (an empty text in
// plain mode for a step with no time). kind is the server's step kind, or one made here.
export interface DisplayRow {
  key: string
  kind: string
  time: number | null
  timeText: string
  title: string
  detail: string
  family: TimelineFamily
  muted: boolean
  state: RowState
}

export interface DisplayOptions {
  // The incident is still open.
  open: boolean
  // The tier and deployment flag of the timeline itself (not read from the step's sentence).
  tier: string | null | undefined
  deployment: boolean | null | undefined
  // The planned action of the incident: notify, restart or rollback.
  action: string | null | undefined
  // Plain mode is the Exhibition screen: only the rollback relabel, no extra steps and no
  // "not recorded" labels, because its time column is too narrow for them.
  plain?: boolean
}

export const NOT_RECORDED = 'not recorded'

// Action titles that mean someone was asked on Telegram. Skips and automatic runs never asked.
const ASKED_TITLES = ['Approved', 'Rejected', 'Expired', 'Skipped, incident already closed']
const ASKED_DETAIL = 'The time the question was sent is not stored, so no time is shown.'
const ACTION_TIME_NOTE = 'Time recorded when the action finished.'
// Same window as WARMUP_BEFORE_MS and WARMUP_AFTER_MS in the server's timeline.js.
const WARMUP_MATCH_MS = 5 * 60000
type Unit = { time: number | null, kind: string, family: string, rows: DisplayRow[] }
const WAITING_DETAIL = 'The request is on Telegram. The result is stored when the action finishes, so a running action looks the same.'

// Why a rollback was not needed, from the timeline's own tier and deployment fields.
export function rollbackReason(tier: string | null | undefined, deployment: boolean | null | undefined): string | null {
  const reasons: string[] = []
  // An unknown tier is not evidence that the rule did not apply.
  if (tier != null && tier !== 'high') reasons.push(`The incident was ${tier} tier.`)
  if (!deployment) reasons.push('There was no real deployment in the last 15 minutes.')
  return reasons.length ? reasons.join(' ') : null
}

function timeTextOf(time: number | null, plain: boolean | undefined): string {
  if (time !== null) return clockTime(time)
  return plain ? '' : NOT_RECORDED
}

function pastRow(step: TimelineStep, index: number, plain: boolean | undefined): DisplayRow {
  return {
    key: `${index}-${step.kind}`,
    kind: step.kind,
    time: step.time,
    timeText: timeTextOf(step.time, plain),
    title: step.title,
    detail: step.detail,
    family: step.family,
    muted: step.family === 'not_run',
    state: 'past',
  }
}

// The steps of an incident as display rows, oldest first. Steps with a time are in time order, except a
// warm-up comes directly after the action it pairs with (worked or failed, within 5 minutes, paired as
// the server does). The action's stored time is when n8n finished, and normal mode adds a note saying so.
// - rollback_not_run: hidden while the incident is open. Otherwise, when the rule did not apply (not
//   a high tier, or no deployment) it reads "Rollback not needed" with the reason. It stays
//   "Rollback not run" only when both conditions held and no rollback was recorded.
// - An "Asked on Telegram" row, with no time, goes before the first action only when that action is
//   Approved, Rejected, Expired or "Skipped, incident already closed" (someone was asked). While the incident is open with a planned restart or
//   rollback and no action yet, the same slot is the "Now" row "Waiting for approval", followed by
//   "Next" rows. The action row is written only when n8n has finished, so a running action cannot
//   be told from one still waiting and both read "Waiting for approval".
// - A past step with no stored time shows "not recorded"; a time is never made up.
export function displaySteps(steps: TimelineStep[] | null | undefined, opts: DisplayOptions): DisplayRow[] {
  const list = Array.isArray(steps) ? steps : []
  const firstAction = list.findIndex(s => s.kind === 'action')
  // Each step becomes a unit of one or two rows. An "Asked on Telegram" row stays with its action.
  const units: Unit[] = []
  list.forEach((step, i) => {
    if (step.kind === 'rollback_not_run') {
      if (opts.open) return
      const reason = rollbackReason(opts.tier, opts.deployment)
      const row = pastRow(step, i, opts.plain)
      if (reason) {
        row.title = 'Rollback not needed'
        row.detail = `A rollback only follows a high-tier incident with a real CI deployment in the last 15 minutes. ${reason}`
      }
      units.push({ time: null, kind: step.kind, family: step.family, rows: [row] })
      return
    }
    const rows: DisplayRow[] = []
    if (!opts.plain && i === firstAction && ASKED_TITLES.includes(step.title)) {
      rows.push({ key: 'asked', kind: 'asked', time: null, timeText: NOT_RECORDED, title: 'Asked on Telegram', detail: ASKED_DETAIL, family: 'info', muted: false, state: 'past' })
    }
    const row = pastRow(step, i, opts.plain)
    // The action row is stored when n8n finishes, not when the action started. Plain mode skips this
    // note because the exhibition card moves and clamps details that end with "Back up ...".
    if (!opts.plain && step.kind === 'action' && step.time !== null) row.detail = `${row.detail} ${ACTION_TIME_NOTE}`
    rows.push(row)
    units.push({ time: step.time, kind: step.kind, family: step.family, rows })
  })
  // Steps with a time go in time order (the sort is stable). Steps without one keep their place at the
  // end: the rollback row just before "Explanation written", which is last.
  const sorted = units.filter(u => u.time !== null).sort((a, b) => (a.time as number) - (b.time as number))
  // Pair warm-ups with actions like the server: go through the actions that ran (worked or failed) in
  // time order and give each the first unused warm-up (in start order) within 5 minutes either side.
  const warmups = sorted.filter(u => u.kind === 'warmup')
  const used = new Set<Unit>()
  const pairs = new Map<Unit, Unit>()
  for (const a of sorted) {
    if (a.kind !== 'action' || (a.family !== 'worked' && a.family !== 'failed')) continue
    const w = warmups.find(x => !used.has(x) && Math.abs((x.time as number) - (a.time as number)) <= WARMUP_MATCH_MS)
    if (w) {
      used.add(w)
      pairs.set(a, w)
    }
  }
  const timed: Unit[] = []
  for (const u of sorted) {
    if (used.has(u)) continue
    timed.push(u)
    const w = pairs.get(u)
    if (w) timed.push(w)
  }
  const untimed = units.filter(u => u.time === null)
  const ordered = [
    ...timed,
    ...untimed.filter(u => u.kind !== 'rollback_not_run' && u.kind !== 'explanation'),
    ...untimed.filter(u => u.kind === 'rollback_not_run'),
    ...untimed.filter(u => u.kind === 'explanation'),
  ]
  const rows = ordered.flatMap(u => u.rows)
  if (opts.plain || !opts.open) return rows

  const planned = opts.action === 'restart' || opts.action === 'rollback'
  if (firstAction === -1 && planned) {
    rows.push({ key: 'waiting', kind: 'asked', time: null, timeText: 'Now', title: 'Waiting for approval', detail: WAITING_DETAIL, family: 'info', muted: false, state: 'now' })
    rows.push({
      key: 'next-action',
      kind: 'next_action',
      time: null,
      timeText: 'Next',
      title: opts.action === 'rollback' ? 'Rollback' : 'Container restart',
      detail: 'Runs only after it is approved.',
      family: 'info',
      muted: true,
      state: 'next',
    })
  }
  if (!list.some(s => s.kind === 'incident_closed')) {
    rows.push({ key: 'next-normal', kind: 'next_normal', time: null, timeText: 'Next', title: 'Back to normal', detail: 'The incident closes after 4 quiet minutes.', family: 'info', muted: true, state: 'next' })
  }
  return rows
}

// ---- The "Show details" fold ----

function minutesText(ms: number): string {
  return `${Math.round(ms / MINUTE_MS)} min`
}

export interface DurationCards {
  warnedAhead: string
  waitingForApproval: string
  backUp: string
  firstFlagToRecovery: string
}

// The four duration cards, only from stored step times. A missing value reads "not recorded" when a
// timeline exists and "No data" when it does not.
export function durationCards(timeline: Pick<IncidentTimeline, 'steps'> | null | undefined): DurationCards {
  if (!timeline || !Array.isArray(timeline.steps)) {
    return { warnedAhead: NO_DATA, waitingForApproval: NO_DATA, backUp: NO_DATA, firstFlagToRecovery: NO_DATA }
  }
  const steps = timeline.steps
  const timeOf = (kind: string): number | null => steps.find(s => s.kind === kind && s.time !== null)?.time ?? null
  const warning = timeOf('early_warning')
  const first = timeOf('first_flag')
  const closed = timeOf('incident_closed')
  const action = steps.find(s => s.kind === 'action')
  const hasWarning = steps.some(s => s.kind === 'early_warning')
  const up = action ? /Back up (\d+) s later/.exec(action.detail) : null
  const down = action ? /Still down (\d+) s later/.exec(action.detail) : null
  return {
    warnedAhead: !hasWarning ? 'No early warning' : warning !== null && first !== null && first >= warning ? minutesText(first - warning) : NOT_RECORDED,
    // remediation_action is written when the action has finished, so the time the question was sent is not stored.
    waitingForApproval: NOT_RECORDED,
    backUp: up ? `${up[1]} s` : down ? `Still down after ${down[1]} s` : NO_DATA,
    firstFlagToRecovery: first !== null && closed !== null && closed >= first ? minutesText(closed - first) : NO_DATA,
  }
}

export function firstFlaggedPoint(points: AnomalyPoint[] | null | undefined): AnomalyPoint | null {
  return (points ?? []).find(p => p.is_anomaly === 1 && p.warmup !== 1) ?? null
}

type SignalName = 'cpu' | 'memory' | 'latency'

function signalOf(value: string | null | undefined): SignalName | null {
  const v = (value ?? '').toLowerCase()
  if (v.startsWith('mem')) return 'memory'
  if (v.startsWith('lat')) return 'latency'
  if (v.startsWith('cpu')) return 'cpu'
  return null
}

const SIGNAL_NAME: Record<SignalName, string> = { cpu: 'CPU', memory: 'Memory', latency: 'Latency' }

// A signal value with its unit: memory in MiB (memory_mb is already MiB), latency in ms, CPU as a
// share of one core.
export function signalValueText(point: AnomalyPoint | null | undefined, signal: SignalName): string {
  if (!point) return NO_DATA
  if (signal === 'memory') return mibValue(point.memory_mb)
  if (signal === 'latency') return typeof point.latency_ms === 'number' ? `${point.latency_ms.toFixed(1)} ms` : NO_DATA
  return typeof point.cpu_rate === 'number' ? `${(point.cpu_rate * 100).toFixed(1)}% of a core` : NO_DATA
}

export interface Fact {
  label: string
  value: string
}

// The definition list of the fold. Values come only from the incident and the timeline.
export function incidentFacts(incident: Incident, timeline: IncidentTimeline | null | undefined): Fact[] {
  const point = firstFlaggedPoint(timeline?.points)
  const main = signalOf(point?.signal) ?? signalOf(incident.signal)
  const tier = toTier(incident.tier)
  const tierText = tier === 'none' ? '' : `, ${TIER_STYLE[tier].label.toLowerCase()} tier`
  const peak = incident.peakScore === null || incident.peakScore === undefined ? NO_DATA : `peak ${fixed(incident.peakScore)}`
  const threshold = typeof point?.threshold === 'number' ? `, flag threshold ${fixed(point.threshold)}` : ''
  const others = point
    ? (['memory', 'latency', 'cpu'] as const)
        .filter(s => s !== main)
        .map(s => ({ name: SIGNAL_NAME[s], text: signalValueText(point, s) }))
        .filter(o => o.text !== NO_DATA)
        .map(o => `${o.name} ${o.text}`)
    : []
  const check = timeline?.steps.find(s => s.kind === 'explanation')
  return [
    { label: 'Anomaly score', value: peak === NO_DATA ? NO_DATA : `${peak}${threshold}${tierText}` },
    { label: 'Main signal', value: main && point ? `${SIGNAL_NAME[main]} ${signalValueText(point, main)}` : main ? SIGNAL_NAME[main] : NO_DATA },
    // The API does not return a normal value yet.
    { label: 'Normal value', value: NO_DATA },
    { label: 'Other signals', value: others.length ? others.join(', ') : NO_DATA },
    { label: 'Deployment', value: incident.deployment ? 'Yes' : 'No' },
    { label: 'Explanation check', value: check?.detail || NO_DATA },
    { label: 'Model', value: point?.model || NO_DATA },
  ]
}


// The page title from the incident's signal and job: "Latency spike on sample-service".
export function incidentTitle(signal: string | null | undefined, job: string | null | undefined): string {
  const kind = signalOf(signal)
  const head = kind === 'latency' ? 'Latency spike' : kind === 'memory' ? 'Memory rise' : kind === 'cpu' ? 'CPU spike' : 'Incident'
  return job ? `${head} on ${job}` : kind ? head : 'Incident'
}

// ---- The signal chart ----

export type ChartSignal = 'latency' | 'memory' | 'cpu'
export const CHART_SIGNALS: ChartSignal[] = ['latency', 'memory', 'cpu']

// The signal a chart shows first: the incident's own signal, or memory when it is unknown.
export function defaultChartSignal(value: string | null | undefined): ChartSignal {
  return signalOf(value) ?? 'memory'
}

export const CHART_SIGNAL_INFO: Record<ChartSignal, { tab: string, title: string, axis: string, unit: string, minSpan: number }> = {
  latency: { tab: 'Latency', title: 'Latency around the incident, ms', axis: 'Latency, ms', unit: 'ms', minSpan: 50 },
  memory: { tab: 'Memory', title: 'Memory around the incident, MiB', axis: 'Memory, MiB used', unit: 'MiB', minSpan: 20 },
  cpu: { tab: 'CPU', title: 'CPU around the incident, % of one core', axis: 'CPU, % of one core', unit: '%', minSpan: 10 },
}

export interface SignalPoint {
  time: number
  value: number
  tier: string
  flagged: boolean
}

// The minutes of the window that have a value for one signal. CPU is the share of one core in percent
// (cpu_rate times 100, as in MetricChart). A minute with no value is left out.
export function signalSeries(points: AnomalyPoint[] | null | undefined, signal: ChartSignal): SignalPoint[] {
  const out: SignalPoint[] = []
  for (const p of points ?? []) {
    const raw = signal === 'latency' ? p.latency_ms : signal === 'memory' ? p.memory_mb : p.cpu_rate
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue
    const flagged = p.is_anomaly === 1 && p.warmup !== 1
    out.push({ time: p.time, value: signal === 'cpu' ? raw * 100 : raw, tier: flagged ? toTier(p.tier) : 'none', flagged })
  }
  return out
}

// A round step (1, 2, 5 times a power of ten) at least as large as raw.
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw))
  const f = raw / power
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * power
}

// A y axis fitted to the data. The span is never below minSpan, the axis never goes below 0, and the
// min, max and interval are all multiples of one round step, so the top label is a round number.
export function fittedRange(values: number[], minSpan: number): { min: number, max: number, interval: number } | null {
  const v = values.filter(x => Number.isFinite(x))
  if (v.length === 0) return null
  const lo = Math.min(...v)
  const hi = Math.max(...v)
  const span = Math.max((hi - lo) * 1.2, minSpan)
  const middle = (hi + lo) / 2
  const interval = niceStep(span / 4)
  const min = Math.max(0, Math.floor((middle - span / 2) / interval) * interval)
  let max = Math.ceil(Math.max(middle + span / 2, min + span) / interval - 1e-9) * interval
  if (max <= min) max = min + interval
  return { min, max, interval }
}

// The memory limit line is drawn only when it is within twice the peak of the window. Otherwise it
// would flatten the line, so it is left out and a note says where it is.
export function limitOnScale(limit: number | null | undefined, peak: number | null): boolean {
  return typeof limit === 'number' && limit > 0 && peak !== null && limit <= peak * 2
}

export interface VerticalMark {
  time: number
  text: string
}

// The label alignment of a mark: marks in the right 15% of the x range align right and marks in the
// left 15% align left, so a label is never clipped at the edge of the chart.
export function markAlign(time: number, range?: { from: number, to: number }): 'left' | 'center' | 'right' {
  if (!range || !(range.to > range.from)) return 'center'
  const share = (time - range.from) / (range.to - range.from)
  return share > 0.85 ? 'right' : share < 0.15 ? 'left' : 'center'
}

// The vertical marks (first flag, action) as ECharts markLine entries. The label sits at the top end of the
// line, horizontal, on a solid background. With two or more marks the labels alternate between two heights,
// so they never overlap. When a range is given, marks outside it are dropped and edge labels are aligned
// inward. The range is the incident window, so it does not change when another signal is shown.
export function verticalMarkLines(
  allMarks: VerticalMark[],
  colors: { ink: string, panel: string, line: string },
  givenHeights: number[] = [],
  font = 'monospace',
  range?: { from: number, to: number },
): object[] {
  const marks = range ? allMarks.filter(m => m.time >= range.from && m.time <= range.to) : allMarks
  const heights = givenHeights.length ? givenHeights : markHeights(marks.map(m => m.time))
  return marks.map((m, i) => ({
    xAxis: m.time,
    lineStyle: { color: colors.ink, type: 'solid', width: 1 },
    label: {
      show: true,
      formatter: m.text,
      position: 'end',
      align: markAlign(m.time, range),
      offset: [0, (heights[i] ?? 0) === 1 ? -18 : 0],
      color: colors.ink,
      backgroundColor: colors.panel,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 3,
      padding: [2, 5],
      fontFamily: font,
      fontSize: 11,
    },
  }))
}

// ---- The memory chart ----

// The memory limit of a project in MiB: the sum of its containers' limits, only when every
// container has a numeric limit. Otherwise null (no limit set).
export function memoryLimitMib(projects: Pick<ProjectRow, 'key' | 'containers'>[] | null | undefined, job: string | null | undefined): number | null {
  const project = (projects ?? []).find(p => p.key === job)
  if (!project || !Array.isArray(project.containers) || project.containers.length === 0) return null
  let total = 0
  for (const c of project.containers) {
    if (typeof c.limitBytes !== 'number' || !Number.isFinite(c.limitBytes) || c.limitBytes <= 0) return null
    total += c.limitBytes
  }
  return total / 1024 ** 2
}

// Vertical marks alternate between two heights (by index) whenever there are two or more, so their
// labels never overlap, whatever the screen width.
export function markHeights(times: number[]): number[] {
  return times.map((_, i) => i % 2)
}
