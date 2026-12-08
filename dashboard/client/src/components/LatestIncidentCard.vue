<script setup lang="ts">
import type { Incident, IncidentTimeline } from '@/types'
import { computed, ref } from 'vue'
import TierBadge from '@/components/TierBadge.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { api, usePoll } from '@/composables/useApi'
import { NO_DATA, whenText } from '@/lib/format'
import { actionText, outcomeOf, parseExplanation } from '@/lib/incident'
import type { OutcomeTone } from '@/lib/incident'
import { pickLatestExplained, sourceLine } from '@/lib/latestIncident'

// The newest explained incident. It asks for the last 6 hours first, then for the longest window
// the server accepts (168 hours), so an older incident is shown with its date.
const incident = ref<Incident | null>(null)
const timeline = ref<IncidentTimeline | null>(null)
const loaded = ref(false)
const failed = ref(false)
const now = ref(Date.now())

async function fetchIncidents(hours: number): Promise<Incident[]> {
  const res = await api.get<Incident[]>('/api/incidents', { params: { hours } })
  if (!Array.isArray(res.data)) throw new Error('unexpected response')
  return res.data
}

async function load() {
  try {
    let found = pickLatestExplained(await fetchIncidents(6))
    if (!found) found = pickLatestExplained(await fetchIncidents(168))
    let tl: IncidentTimeline | null = null
    if (found?.job) {
      try {
        tl = (await api.get<IncidentTimeline>('/api/incidents/timeline', { params: { start: found.start, job: found.job } })).data
      } catch {
        // A 404 (always for a low incident) or a failure: the outcome then reads "No data".
        tl = null
      }
    }
    incident.value = found
    timeline.value = tl
    loaded.value = true
    failed.value = false
    now.value = Date.now()
  } catch {
    failed.value = true
  }
}
usePoll(load, 30000)

const parts = computed(() => parseExplanation(incident.value?.explanation))
const outcome = computed(() => (incident.value ? outcomeOf(incident.value, timeline.value) : null))
const source = computed(() => sourceLine(incident.value?.source))
const when = computed(() => (incident.value ? whenText(incident.value.start, now.value) : ''))

const OUTCOME_CLASS: Record<OutcomeTone, string> = {
  ok: 'bg-okbg text-ok',
  pending: 'bg-warnbg text-warnfg',
  muted: 'bg-chip text-chipfg',
  bad: 'bg-tier-high-bg text-tier-high-fg',
}
const heading = 'text-xs font-medium text-muted-foreground'
</script>

<template>
  <section aria-labelledby="latest-incident-title" class="rounded-xl border border-foreground p-4 sm:p-5">
    <Skeleton v-if="!loaded && !failed" class="h-[180px] rounded-lg" />

    <p v-else-if="!loaded" class="text-[13px] text-muted-foreground" role="status">
      Incident data unavailable. Retrying in 30 s.
    </p>

    <template v-else>
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="latest-incident-title" class="text-[15px] font-semibold">Latest incident explained</h2>
        <p v-if="incident" class="text-[13px] text-muted-foreground">
          <span class="font-mono">{{ incident.job ?? NO_DATA }}</span>, {{ when }}
        </p>
      </div>

      <p v-if="!incident" class="mt-3 text-[15px]">No incident has been explained yet.</p>

      <template v-else>
        <p v-if="source" class="mt-1 text-xs text-muted-foreground">{{ source }}</p>

        <div v-if="parts" class="mt-3 grid gap-3">
          <div>
            <h3 :class="heading">What happened</h3>
            <p class="mt-0.5 text-base">{{ parts.what }}</p>
          </div>
          <div>
            <h3 :class="heading">Likely cause</h3>
            <p class="mt-0.5 text-base">{{ parts.cause }}</p>
          </div>
          <div class="rounded-lg bg-chip p-3">
            <h3 :class="heading">Next step</h3>
            <p class="mt-0.5 text-[15px]">{{ parts.next }}</p>
          </div>
        </div>
        <p v-else class="mt-3 text-base whitespace-pre-wrap">{{ incident.explanation }}</p>

        <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <TierBadge :tier="incident.tier" />
          <span class="text-[13px]">{{ actionText(incident.action) }}</span>
          <span v-if="outcome" class="rounded-md px-2 py-px text-xs font-medium" :class="OUTCOME_CLASS[outcome.tone]">{{ outcome.text }}</span>
          <a
            :href="`#incidents?start=${incident.start}`"
            class="ml-auto inline-flex min-h-9 items-center rounded-lg border border-border px-3.5 text-[13px] font-medium text-foreground no-underline hover:bg-chip pointer-coarse:min-h-11 max-sm:min-h-11"
          >Open incident</a>
        </div>
      </template>
    </template>
  </section>
</template>
