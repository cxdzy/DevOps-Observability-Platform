<script setup lang="ts">
import type { Incident, IncidentStatus, IncidentTimeline } from '@/types'
import type { OutcomeTone } from '@/lib/incident'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import ChartLoadError from '@/components/ChartLoadError.vue'
import IncidentTimelineList from '@/components/IncidentTimeline.vue'
import TierBadge from '@/components/TierBadge.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/composables/useApi'
import { clockTime, dateTimeText, NO_DATA } from '@/lib/format'
import { expandedAttr, foldLabel } from '@/lib/fold'
import { sourceLine } from '@/lib/latestIncident'
import { actionText, incidentTitle, durationCards, explanationFallback, incidentFacts, outcomeOf, parseExplanation, STATUS_STYLE } from '@/lib/incident'

// ECharts stays out of the main chunk, as for the other charts.
const lazy = (loader: () => Promise<unknown>) => defineAsyncComponent({
  loader: loader as () => Promise<never>,
  loadingComponent: Skeleton,
  errorComponent: ChartLoadError,
  delay: 0,
  timeout: 30000,
})
const AnomalyChart = lazy(() => import('@/components/AnomalyChart.vue'))
const IncidentSignalChart = lazy(() => import('@/components/IncidentSignalChart.vue'))

const props = defineProps<{ incident: Incident | null }>()

const STATUS_CLASS: Record<IncidentStatus, string> = {
  open: 'bg-primary text-primary-foreground',
  closed: 'bg-chip text-chipfg',
  awaiting_explanation: 'bg-chip text-chipfg',
}
const OUTCOME_CLASS: Record<OutcomeTone, string> = {
  ok: 'bg-okbg text-ok',
  pending: 'bg-warnbg text-warnfg',
  muted: 'bg-chip text-chipfg',
  bad: 'bg-tier-high-bg text-tier-high-fg',
}

// The timeline is fetched once here and handed to the timeline list and the charts. Each load gets
// a number and an abort controller, so a quick switch between incidents never shows old data.
const timeline = ref<IncidentTimeline | null>(null)
const status = ref<'loading' | 'missing' | 'failed' | 'ready'>('loading')
const minute = ref<number | null>(null)
let sequence = 0
let controller: AbortController | null = null

// A full load clears the timeline and the selection. A silent load (the quiet refresh) keeps both and
// replaces the timeline only when it succeeds. Both share the sequence guard, so a late answer for an
// old incident or an old load is dropped.
async function load(silent = false) {
  const incident = props.incident
  // A quiet refresh never interrupts a full load that is still running.
  if (silent && (!incident || !incident.job || status.value === 'loading')) return
  controller?.abort()
  const mine = ++sequence
  if (!silent) minute.value = null
  if (!incident || !incident.job) {
    timeline.value = null
    status.value = 'missing'
    return
  }
  const current = new AbortController()
  controller = current
  if (!silent) {
    status.value = 'loading'
    timeline.value = null
  }
  try {
    const { data } = await api.get<IncidentTimeline>('/api/incidents/timeline', {
      params: { start: incident.start, job: incident.job },
      signal: current.signal,
    })
    if (mine !== sequence) return
    timeline.value = data
    status.value = 'ready'
  }
  catch (error) {
    if (mine !== sequence || silent) return
    const code = (error as { response?: { status?: number } }).response?.status
    status.value = code === 404 ? 'missing' : 'failed'
  }
}
const fullLoad = () => load()
// The page head owns the one Refresh button; it reloads the timeline through this.
defineExpose({ reload: fullLoad, status })
// Watch the primitives separately: a new array on every poll would reload the timeline each time.
watch([() => props.incident?.start, () => props.incident?.job], fullLoad, { immediate: true })
// Each poll gives a new incident object. An incident that is not closed may have new steps, and a
// change of status (for example open to closed) adds the closing steps, so both reload quietly.
watch(
  () => [props.incident, props.incident?.status] as const,
  ([now, nowStatus], [before, beforeStatus]) => {
    if (!now || !before || now.start !== before.start || now.job !== before.job) return
    if (now !== before && nowStatus !== 'closed') void load(true)
    else if (nowStatus !== beforeStatus) void load(true)
  },
)
onBeforeUnmount(() => {
  sequence++
  controller?.abort()
})

// The server calls an incident awaiting_explanation after it ended; a Telegram request can still be
// unanswered then, so everything that is not closed counts as open for the timeline.
const isOpen = computed(() => props.incident?.status !== 'closed')
const isRunning = computed(() => props.incident?.status === 'open')
const parts = computed(() => parseExplanation(props.incident?.explanation))
const outcome = computed(() => (props.incident ? outcomeOf({ ...props.incident, status: props.incident.status === 'closed' ? 'closed' : 'open' }, timeline.value) : null))
const cards = computed(() => durationCards(timeline.value))
const facts = computed(() => (props.incident ? incidentFacts(props.incident, timeline.value) : []))
const sourceText = computed(() => sourceLine(props.incident?.source))

// The score chart sits in the details fold and is drawn only once the fold is open, because a chart
// in a closed fold has no size.
const detailsOpen = ref(false)
function onToggle(event: Event) {
  detailsOpen.value = (event.target as HTMLDetailsElement).open
}
const FULL = { start: 0, end: 100 }
const warnings = computed(() => (timeline.value?.steps ?? []).filter(s => s.kind === 'early_warning' && s.time !== null).map(s => s.time as number))
const scoreRange = computed(() => (timeline.value ? `${clockTime(timeline.value.from)} to ${clockTime(timeline.value.to)}` : ''))

const label = 'text-xs font-medium text-muted-foreground'
</script>

<template>
  <section aria-label="Incident detail" class="flex min-w-0 flex-col gap-4">
    <p v-if="!incident" class="rounded-xl border border-border px-5 py-6 text-[13px] text-muted-foreground">Select an incident to see its explanation</p>
    <template v-else>
      <!-- Head -->
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5">
            <TierBadge :tier="incident.tier" />
            <span class="rounded-md px-1.5 py-px text-xs font-semibold" :class="STATUS_CLASS[incident.status]">{{ STATUS_STYLE[incident.status].label }}</span>
            <span v-if="outcome" class="rounded-md px-1.5 py-px text-xs font-medium" :class="OUTCOME_CLASS[outcome.tone]">{{ outcome.text }}</span>
          </div>
          <h2 class="mt-2 text-xl font-semibold tracking-[-0.01em]">{{ incidentTitle(incident.signal, incident.job) }}</h2>
          <p class="font-mono text-xs text-muted-foreground">{{ dateTimeText(incident.start) }}</p>
          <p class="text-xs text-muted-foreground">Project <span class="font-mono">{{ incident.job ?? NO_DATA }}</span></p>
        </div>
      </div>

      <!-- Explanation -->
      <section aria-labelledby="explanation-title" class="rounded-xl border border-foreground p-5 text-[17px] sm:p-6">
        <h3 id="explanation-title" class="sr-only">Explanation</h3>
        <template v-if="incident.explanation">
          <div v-if="parts" class="flex flex-col gap-4">
            <div>
              <h4 class="text-[13px] font-semibold text-muted-foreground">What happened</h4>
              <p class="mt-1 break-words">{{ parts.what }}</p>
            </div>
            <div>
              <h4 class="text-[13px] font-semibold text-muted-foreground">Likely cause</h4>
              <p class="mt-1 break-words">{{ parts.cause }}</p>
            </div>
            <div class="rounded-[10px] bg-chip px-4 py-3">
              <h4 class="text-[13px] font-semibold text-muted-foreground">Next step</h4>
              <p class="mt-1 break-words">{{ parts.next }}</p>
            </div>
          </div>
          <p v-else class="break-words whitespace-pre-wrap">{{ incident.explanation }}</p>
          <p v-if="sourceText" class="mt-3 text-xs text-muted-foreground">{{ sourceText }}</p>
        </template>
        <template v-else>
          <p class="break-words" :class="isRunning ? 'font-medium' : 'text-muted-foreground'">{{ explanationFallback(incident) }}</p>
          <p v-if="isRunning" class="mt-1 text-[13px] text-muted-foreground">The incident closes after 4 quiet minutes, and the explanation appears here then.</p>
        </template>

        <dl class="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4 text-[13px]">
          <div class="flex items-center gap-2"><dt :class="label">Tier</dt><dd><TierBadge :tier="incident.tier" /></dd></div>
          <div class="flex items-center gap-2"><dt :class="label">Action</dt><dd>{{ actionText(incident.action) }}</dd></div>
          <div v-if="outcome" class="flex items-center gap-2">
            <dt :class="label">Outcome</dt>
            <dd><span class="rounded-md px-1.5 py-px text-xs font-medium" :class="OUTCOME_CLASS[outcome.tone]">{{ outcome.text }}</span></dd>
          </div>
        </dl>
      </section>

      <!-- Details fold -->
      <details class="group rounded-xl border border-border" @toggle="onToggle">
        <summary
          class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 text-[13px] font-medium hover:bg-chip focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"
          :aria-expanded="expandedAttr(detailsOpen)"
        >
          {{ foldLabel(detailsOpen, 'details') }}
          <svg class="size-4 shrink-0 transition-transform motion-reduce:transition-none" :class="detailsOpen ? 'rotate-180' : ''" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l5 5 5-5" /></svg>
        </summary>
        <div class="flex flex-col gap-4 border-t border-border p-4">
          <dl class="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div class="rounded-[10px] bg-chip px-3 py-2.5">
              <dt :class="label">Warned ahead</dt>
              <dd class="mt-0.5 font-mono text-[13px]">{{ cards.warnedAhead }}</dd>
            </div>
            <div class="rounded-[10px] bg-chip px-3 py-2.5">
              <dt :class="label">Waiting for approval</dt>
              <dd class="mt-0.5 font-mono text-[13px]">{{ cards.waitingForApproval }}</dd>
            </div>
            <div class="rounded-[10px] bg-chip px-3 py-2.5">
              <dt :class="label">Back up after the action</dt>
              <dd class="mt-0.5 font-mono text-[13px]">{{ cards.backUp }}</dd>
            </div>
            <div class="rounded-[10px] bg-chip px-3 py-2.5">
              <dt :class="label">First flag to recovery</dt>
              <dd class="mt-0.5 font-mono text-[13px]">{{ cards.firstFlagToRecovery }}</dd>
            </div>
          </dl>
          <dl class="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
            <div v-for="fact in facts" :key="fact.label" class="min-w-0">
              <dt :class="label">{{ fact.label }}</dt>
              <dd class="mt-0.5 break-words">{{ fact.value }}</dd>
            </div>
          </dl>
          <div v-if="timeline && timeline.points.length" class="min-w-0">
            <p class="mb-1 text-xs text-muted-foreground">Score around the incident, <span class="font-mono">{{ scoreRange }}</span></p>
            <AnomalyChart
              v-if="detailsOpen"
              compact
              :points="timeline.points"
              :hours="1"
              :selected="minute"
              :zoom="FULL"
              :warnings="warnings"
              @select="minute = $event"
            />
          </div>
        </div>
      </details>

      <!-- Timeline beside the memory chart when the incident area (a @container in the page) is at least 900 px wide, stacked above it otherwise -->
      <div class="grid items-start gap-4 @min-[900px]:grid-cols-2">
        <div class="min-w-0 rounded-xl border border-border p-4">
          <p v-if="!incident.job" class="text-[13px] text-muted-foreground">Timeline not available, no job recorded</p>
          <IncidentTimelineList
            v-else
            :start="incident.start"
            :job="incident.job"
            :tier="incident.tier"
            :data="timeline"
            :status="status"
            :open="isOpen"
            :action="incident.action"
            :chart="false"
            :minute="minute"
            @retry="fullLoad"
            @pick="minute = $event"
          />
        </div>
        <div class="min-w-0 rounded-xl border border-border p-4">
          <Skeleton v-if="status === 'loading'" class="h-[260px] w-full rounded-lg bg-chip" />
          <IncidentSignalChart v-else-if="timeline" :timeline="timeline" :minute="minute" :signal="incident.signal" />
          <p v-else class="text-[13px] text-muted-foreground">{{ status === 'failed' ? 'The chart could not be loaded.' : NO_DATA }}</p>
        </div>
      </div>
    </template>
  </section>
</template>
