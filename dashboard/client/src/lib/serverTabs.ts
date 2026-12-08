import type { NodeInfo } from '@/types'
import { gibFromBytes, mibFromBytes, NO_DATA } from './format.ts'

// Pure parts of the Servers card: which tab opens first, how a tab is described and how a
// used and total pair is written.

type Reporting = Pick<NodeInfo, 'key' | 'up'>

// The first server with a problem (not up), else the main server (key main), else the first.
export function defaultServerKey(nodes: Reporting[]): string | null {
  const problem = nodes.find(n => n.up !== true)
  if (problem) return problem.key
  return (nodes.find(n => n.key === 'main') ?? nodes[0])?.key ?? null
}

export type TabState = 'online' | 'offline' | 'nodata'

export function tabState(up: boolean | null): TabState {
  return up === true ? 'online' : up === false ? 'offline' : 'nodata'
}

// The word after the name in the tab. Online servers have none.
export function tabWord(up: boolean | null): string {
  return up === true ? '' : up === false ? 'offline' : 'no data'
}

// "3120 / 7680 MiB" or "30.2 / 76.4 GiB". Both numbers use the same unit. Without both values:
// "No data".
export function usageLine(used: number | null, total: number | null, unit: 'MiB' | 'GiB'): string {
  if (used === null || total === null) return NO_DATA
  const f = unit === 'MiB' ? mibFromBytes : gibFromBytes
  return `${f(used).replace(/ (MiB|GiB)$/, '')} / ${f(total)}`
}

// The number of services the old table listed: every expected service plus any running container
// that is not in compose. Null when the list is not known (not loaded, failed or cAdvisor named no
// container), so the link never shows a made-up count.
export function serviceCount(
  services: { expected: { name: string }[], containers: { name: string }[], unknown?: boolean } | null,
): number | null {
  if (!services || services.unknown === true) return null
  const known = new Set(services.expected.map(e => e.name))
  return services.expected.length + services.containers.filter(c => !known.has(c.name)).length
}

// The link text on the main server tab.
export function servicesLinkText(count: number | null): string {
  if (count === null) return 'Show services on Resources'
  return `Show the ${count} ${count === 1 ? 'service' : 'services'} on Resources`
}
