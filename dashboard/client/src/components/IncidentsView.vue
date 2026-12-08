<script setup lang="ts">
import type { Incident } from '@/types'
import type { Tier } from '@/lib/tier'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import IncidentDetail from '@/components/IncidentDetail.vue'
import IncidentList from '@/components/IncidentList.vue'
import RangeSelect from '@/components/RangeSelect.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { FLAG_TIERS, TIER_STYLE, toTier } from '@/lib/tier'

const props = defineProps<{
  incidents: Incident[]
  loading: boolean
  failed: boolean
  loaded: boolean
}>()
const hours = defineModel<number>('hours', { required: true })
const selected = defineModel<number | null>('selected', { required: true })

const filter = ref<Tier | 'all'>('all')
const FILTERS = [
  { value: 'all' as const, label: 'All' },
  ...FLAG_TIERS.map(t => ({ value: t, label: TIER_STYLE[t].label })),
]

const visible = computed(() =>
  filter.value === 'all' ? props.incidents : props.incidents.filter(i => toTier(i.tier) === filter.value),
)
const incident = computed(() => props.incidents.find(i => i.start === selected.value) ?? null)

// The Overview links to "#incidents?start=<ms>". The start is read on mount and on every hash
// change; it selects that incident and widens the range when the incident is older than it.
const RANGE_HOURS = [6, 24, 72, 168]
const deepLink = ref<number | null>(null)
function readHash() {
  const match = /^#incidents\?(.*)$/.exec(window.location.hash)
  const start = Number(new URLSearchParams(match?.[1] ?? '').get('start'))
  if (!match || !Number.isFinite(start) || start <= 0) return
  deepLink.value = start
  selected.value = start
  const age = (Date.now() - start) / 3600000
  if (age > hours.value) hours.value = RANGE_HOURS.find(h => h >= age) ?? RANGE_HOURS[RANGE_HOURS.length - 1]
}
onMounted(() => {
  readHash()
  window.addEventListener('hashchange', readHash)
})
onBeforeUnmount(() => window.removeEventListener('hashchange', readHash))

function choose(start: number) {
  deepLink.value = null
  selected.value = start
  if (window.location.hash.startsWith('#incidents?')) history.replaceState(null, '', '#incidents')
}

// The newest incident opens by itself when nothing is selected, so the explanation is the first
// thing on the page.
watch(
  () => [props.loaded, props.loading, props.incidents] as const,
  () => {
    if ((selected.value !== null && (incident.value !== null || deepLink.value !== null)) || !props.loaded || props.loading || props.incidents.length === 0) return
    selected.value = props.incidents.reduce((a, b) => (b.start > a.start ? b : a)).start
  },
  { immediate: true },
)

const linkMissing = computed(() => deepLink.value !== null && props.loaded && !props.loading && incident.value === null)

const rangeText = computed(() =>
  hours.value > 24 && hours.value % 24 === 0 ? `${hours.value / 24} days` : `${hours.value} hours`,
)
</script>

<template>
  <div class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="text-2xl font-semibold tracking-[-0.02em]">Incidents</h1>
      <p class="mt-0.5 text-[13px] text-muted-foreground">
        <template v-if="loaded">{{ incidents.length }} in the last {{ rangeText }}, newest first</template>
        <template v-else>Last {{ rangeText }}, newest first</template>
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <div role="group" aria-label="Filter by tier" class="flex gap-0.5 rounded-lg bg-chip p-[3px]">
        <button
          v-for="f in FILTERS"
          :key="f.value"
          type="button"
          class="min-h-9 rounded-md px-3 text-[13px] pointer-coarse:min-h-11 max-sm:min-h-11 md:min-h-8"
          :class="filter === f.value ? 'bg-card font-medium text-foreground ring-1 ring-border' : 'text-muted-foreground hover:text-foreground'"
          :aria-pressed="filter === f.value"
          @click="filter = f.value"
        >
          {{ f.label }}
        </button>
      </div>
      <RangeSelect v-model="hours" />
    </div>
  </div>

  <div v-if="loading" class="flex flex-col gap-3">
    <Skeleton v-for="n in 3" :key="n" class="h-14 rounded-xl" />
  </div>

  <p v-else-if="failed && !loaded" class="rounded-lg bg-tier-high-bg p-3 text-[13px] text-tier-high-fg" role="alert">
    Incident data unavailable. Retrying every 30 seconds.
  </p>

  <template v-else>
    <p v-if="failed" class="rounded-lg bg-tier-medium-bg p-2.5 text-[13px] text-tier-medium-fg" role="status">
      Incident data could not be refreshed. Showing the last loaded data.
    </p>

    <p v-if="linkMissing" class="text-[13px] text-muted-foreground" role="status">That incident is not in the data for this range.</p>

    <p v-if="incidents.length === 0" class="rounded-xl border border-border py-16 text-center text-[13px] text-muted-foreground">No data in this range</p>
    <template v-else>
      <IncidentDetail :incident="incident" />

      <section aria-labelledby="all-incidents" class="flex flex-col gap-2">
        <h2 id="all-incidents" class="text-[15px] font-semibold">All incidents</h2>
        <p v-if="visible.length === 0" class="rounded-xl border border-border py-16 text-center text-[13px] text-muted-foreground">No incidents match this filter</p>
        <IncidentList v-else :incidents="visible" :selected="selected" @select="choose" />
      </section>
    </template>
  </template>
</template>
