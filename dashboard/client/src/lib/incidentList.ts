// Pure logic for the Incidents page list, rail, phone cards and pager.
// Only type imports use the '@' alias so the Node test runner can load this file.
import type { Incident, IncidentStatus } from '@/types'
import { clockTime, fixed, shortDate } from './format.ts'
import { STATUS_STYLE } from './incident.ts'

// ---- Open or collapsed list ----

export type ListState = 'open' | 'collapsed'
export const LIST_KEY = 'incidentsList'
// The same width as the Tailwind xl breakpoint. A stored choice applies from here up; below it the
// list is always the narrow rail.
export const WIDE_WIDTH = 1280
// With no stored choice the list is the rail below this width and open from it.
export const OPEN_WIDTH = 1600

type StorageSource = () => Pick<Storage, 'getItem' | 'setItem'> | null | undefined

// Whether the list is the narrow rail. Below 1280 px it always is. From 1280 px a stored choice
// wins; without one the rail stays until 1600 px.
export function listCollapsed(width: number, stored: ListState | null): boolean {
  if (width < WIDE_WIDTH) return true
  if (stored === 'collapsed') return true
  if (stored === 'open') return false
  return width < OPEN_WIDTH
}

// Anything other than the two known values (missing, old or edited by hand) means no choice yet.
export function parseListState(value: unknown): ListState | null {
  return value === 'open' || value === 'collapsed' ? value : null
}

export function readListState(storage: StorageSource): ListState | null {
  try {
    return parseListState(storage()?.getItem(LIST_KEY))
  } catch {
    return null
  }
}

// Returns false when the choice could not be saved; it then lasts until the page is reloaded.
export function writeListState(storage: StorageSource, value: ListState): boolean {
  try {
    const target = storage()
    if (!target) return false
    target.setItem(LIST_KEY, value)
    return true
  } catch {
    return false
  }
}

// ---- Row model ----

// A title from the signal only. The project name is left out because every row is in the same list.
export function rowTitle(signal: string | null | undefined): string {
  const v = (signal ?? '').toLowerCase()
  if (v.startsWith('lat')) return 'Latency spike'
  if (v.startsWith('mem')) return 'Memory rise'
  if (v.startsWith('cpu')) return 'CPU spike'
  return 'Incident'
}

// "rollback, 5 min, after a deployment". A part the data does not have is left out.
export function rowLine(incident: Pick<Incident, 'action' | 'minutes' | 'deployment'>): string {
  const parts: string[] = []
  if (incident.action) parts.push(incident.action)
  if (typeof incident.minutes === 'number' && Number.isFinite(incident.minutes)) parts.push(`${incident.minutes} min`)
  if (incident.deployment) parts.push('after a deployment')
  return parts.join(', ')
}

export interface RowModel {
  start: number
  time: string
  date: string
  tier: string | null
  title: string
  line: string
  peak: string
  status: IncidentStatus
  statusLabel: string
  selected: boolean
  ariaCurrent: 'true' | undefined
}

export function rowModel(incident: Incident, selected: number | null): RowModel {
  const isSelected = incident.start === selected
  return {
    start: incident.start,
    time: clockTime(incident.start),
    date: shortDate(incident.start),
    tier: incident.tier,
    title: rowTitle(incident.signal),
    line: rowLine(incident),
    peak: fixed(incident.peakScore),
    status: incident.status,
    statusLabel: STATUS_STYLE[incident.status]?.label ?? incident.status,
    selected: isSelected,
    ariaCurrent: isSelected ? 'true' : undefined,
  }
}

// The title attribute of a rail item, for example "15:05, Dec 04, High tier".
export function railTitle(incident: Pick<Incident, 'start' | 'tier'>): string {
  const tier = incident.tier === 'low' || incident.tier === 'medium' || incident.tier === 'high' ? incident.tier : null
  const label = tier ? `${tier[0].toUpperCase()}${tier.slice(1)} tier` : 'No tier'
  return `${clockTime(incident.start)}, ${shortDate(incident.start)}, ${label}`
}

// ---- Keyboard ----

// The index to move to for an arrow key, or null for any other key or an empty list. The list is
// newest first, so ArrowUp goes to the newer incident and ArrowDown to the older one. At either end
// the index stays where it is. When nothing is selected yet, ArrowDown starts at the first row.
export function nextIndex(current: number, key: string, length: number): number | null {
  if (length <= 0) return null
  if (key === 'ArrowDown') return current < 0 ? 0 : Math.min(current + 1, length - 1)
  if (key === 'ArrowUp') return current < 0 ? 0 : Math.max(current - 1, 0)
  return null
}

// The start to select for a key press on the list, or null when nothing should change: focus is not
// on a row, a modifier key is held, the key is not an arrow, or the selection is already at that end.
export function arrowTarget(opts: { onRow: boolean, key: string, modifiers: boolean, starts: number[], current: number | null }): number | null {
  if (!opts.onRow || opts.modifiers) return null
  const from = opts.current === null ? -1 : opts.starts.indexOf(opts.current)
  const next = nextIndex(from, opts.key, opts.starts.length)
  if (next === null || next === from) return null
  return opts.starts[next]
}

// ---- Scrolling ----

// The scroll offset that brings an item into view with the least movement. Offsets are measured from
// the start of the scrolling content. An item taller than the view is aligned by its start.
export function revealOffset(itemStart: number, itemEnd: number, viewStart: number, viewEnd: number): number {
  if (itemStart < viewStart) return itemStart
  if (itemEnd > viewEnd) return Math.min(itemStart, itemEnd - (viewEnd - viewStart))
  return viewStart
}

// ---- Pager ----

export interface PagerModel {
  position: string
  newer: { text: string, disabled: boolean, target: number | null }
  older: { text: string, disabled: boolean, target: number | null }
}

// The list is the visible (filtered) list, newest first. Null when the selected incident is not in it.
export function pagerModel(list: Pick<Incident, 'start'>[], selected: number | null): PagerModel | null {
  const index = list.findIndex(i => i.start === selected)
  if (index < 0) return null
  const newer = index > 0 ? list[index - 1] : null
  const older = index < list.length - 1 ? list[index + 1] : null
  return {
    position: `${index + 1} of ${list.length}`,
    newer: { text: 'Newer incident', disabled: newer === null, target: newer ? newer.start : null },
    older: {
      text: older ? `Older: ${clockTime(older.start)}, ${shortDate(older.start)}` : 'Older incident',
      disabled: older === null,
      target: older ? older.start : null,
    },
  }
}

// ---- Refresh ----

// The selection after the list reloads: kept when that incident is still in the list, otherwise the
// newest one (the largest start), and null when the list is empty. When starts is empty the fallback
// list (for example all incidents while a filter shows none) is used instead.
export function keepSelection(selectedStart: number | null, starts: number[], fallback: number[] = []): number | null {
  const pool = starts.length > 0 ? starts : fallback
  if (pool.length === 0) return null
  if (selectedStart !== null && pool.includes(selectedStart)) return selectedStart
  return Math.max(...pool)
}
