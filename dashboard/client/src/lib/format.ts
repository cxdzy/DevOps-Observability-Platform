// Display helpers. All times are shown in the browser's local time zone with a 24-hour clock.

export function localDateTime(ms: number | null | undefined): string {
  return ms ? new Date(ms).toLocaleString([], { hour12: false }) : '-'
}

export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
}

export function shortDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-US', { day: '2-digit', month: 'short' })
}

// A date with its year and time, for example "Dec 04 2026, 15:05".
export function dateTimeText(ms: number): string {
  return `${shortDate(ms)} ${new Date(ms).getFullYear()}, ${clockTime(ms)}`
}

export function fixed(value: number | null | undefined, digits = 3): string {
  return value === null || value === undefined || Number.isNaN(value) ? '-' : value.toFixed(digits)
}

export function orDash(value: string | null | undefined): string {
  return value ? value : '-'
}

// Bytes in binary gigabytes (1024 to the power 3), shown as GB with one decimal.
export function gigabytes(bytes: number | null | undefined): string {
  return bytes === null || bytes === undefined ? '-' : (bytes / 1024 ** 3).toFixed(1)
}

export function megabytes(bytes: number | null | undefined): string {
  return bytes === null || bytes === undefined ? '-' : `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

// Share of a total in whole percent, or null when either value is missing.
export function percentUsed(used: number | null, total: number | null): number | null {
  return used === null || total === null || total <= 0 ? null : Math.round((used / total) * 100)
}

// ---- Shared by the Overview and incident pages (8 Dec redesign). Every helper returns "No data"
// for a missing value, so a page never shows a number the API did not return.

export const NO_DATA = 'No data'

function sized(value: number): string {
  return value >= 100 ? value.toFixed(0) : value.toFixed(1).replace(/\.0$/, '')
}

// Bytes in mebibytes (1024 squared), for example "142 MiB" or "31.5 MiB".
export function mibFromBytes(bytes: number | null | undefined): string {
  return typeof bytes === 'number' && Number.isFinite(bytes) ? `${sized(bytes / 1024 ** 2)} MiB` : NO_DATA
}

// Bytes in gibibytes (1024 cubed), for example "3.8 GiB".
export function gibFromBytes(bytes: number | null | undefined): string {
  return typeof bytes === 'number' && Number.isFinite(bytes) ? `${sized(bytes / 1024 ** 3)} GiB` : NO_DATA
}

// A value that is already in MiB, such as the worker's memory_mb (scripts/train_anomaly_model.py
// divides bytes by 1024 * 1024), with one decimal: "84.2 MiB".
export function mibValue(mib: number | null | undefined): string {
  return typeof mib === 'number' && Number.isFinite(mib) ? `${mib.toFixed(1)} MiB` : NO_DATA
}

// Local midnight of the day of ms.
function dayStart(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// How long ago, in words: "just now", "26 min ago", "3 h ago", "4 days ago".
export function agoText(ms: number, now: number): string {
  const minutes = Math.floor((now - ms) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? 'day' : 'days'} ago`
}

// A time with its day and how long ago, for example "today 14:06, 26 min ago",
// "yesterday 09:12, 1 day ago" or "04 Dec 07:05, 4 days ago".
export function whenText(ms: number, now: number): string {
  const days = Math.round((dayStart(now) - dayStart(ms)) / 86400000)
  const day = days === 0 ? 'today' : days === 1 ? 'yesterday' : shortDate(ms)
  return `${day} ${clockTime(ms)}, ${agoText(ms, now)}`
}
