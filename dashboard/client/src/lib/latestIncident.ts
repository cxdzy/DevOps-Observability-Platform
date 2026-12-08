import type { Incident } from '@/types'

// The incident the "Latest incident explained" card shows: the newest one that has closed and has
// an explanation. Open incidents and ones still waiting for their explanation are skipped.
export function pickLatestExplained(incidents: Incident[] | null | undefined): Incident | null {
  if (!Array.isArray(incidents)) return null
  let best: Incident | null = null
  for (const i of incidents) {
    if (i.status !== 'closed' || typeof i.explanation !== 'string' || i.explanation.trim() === '') continue
    if (!best || i.start > best.start) best = i
  }
  return best
}

// Where the explanation came from, in words; nothing when the source is not stored.
export function sourceLine(source: string | null | undefined): string | null {
  if (source === 'llm') return 'Written by the local LLM, checked against the facts'
  if (source === 'template') return 'Template text'
  return null
}
