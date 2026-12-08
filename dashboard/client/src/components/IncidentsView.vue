<script setup lang="ts">
import type { Incident } from '@/types'
import type { Tier } from '@/lib/tier'
import type { ListState } from '@/lib/incidentList'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import IncidentCardRow from '@/components/IncidentCardRow.vue'
import IncidentDetail from '@/components/IncidentDetail.vue'
import IncidentListPanel from '@/components/IncidentListPanel.vue'
import IncidentPager from '@/components/IncidentPager.vue'
import RangeSelect from '@/components/RangeSelect.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { readListState, revealOffset, WIDE_WIDTH, writeListState } from '@/lib/incidentList'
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

// Open or collapsed list, remembered like the sidebar rail. The stored choice applies from 1280 px;
// without one the list is open there. Below 1280 px it is always the 72 px rail, and below 768 px
// the list is not shown at all (cards are).
const LIST_ID = 'incident-list'
const listState = ref<ListState>(readListState(() => window.localStorage, WIDE_WIDTH))
function toggleList() {
  listState.value = listState.value === 'open' ? 'collapsed' : 'open'
  writeListState(() => window.localStorage, listState.value)
}
const wideQuery = window.matchMedia(`(min-width: ${WIDE_WIDTH}px)`)
const wide = ref(wideQuery.matches)
function onWide(event: MediaQueryListEvent) { wide.value = event.matches }
onMounted(() => wideQuery.addEventListener('change', onWide))
onBeforeUnmount(() => wideQuery.removeEventListener('change', onWide))
const rail = computed(() => !wide.value || listState.value === 'collapsed')

// The one Refresh button reloads the timeline of the selected incident. The incident list itself is
// polled by the dashboard shell, so it is not reloaded from here.
const detail = ref<InstanceType<typeof IncidentDetail> | null>(null)
const refreshing = computed(() => detail.value?.status === 'loading')

// Keep the selected row, rail item or card in view when the selection changes (for example from the
// pager). Only the list (the aside) or the phone card row scrolls, never the page, so this sets their
// own scroll position instead of calling scrollIntoView. Reduced motion gets an instant jump.
const root = ref<HTMLElement | null>(null)
const aside = ref<HTMLElement | null>(null)
watch(
  () => [selected.value, props.loaded, rail.value, filter.value, visible.value.length] as const,
  async ([start]) => {
    if (start === null) return
    await nextTick()
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    root.value?.querySelectorAll<HTMLElement>(`[data-incident="${start}"]`).forEach((el) => {
      if (el.getClientRects().length === 0) return // in the part of the layout that is hidden
      const vertical = aside.value?.contains(el) === true
      const box = vertical ? aside.value : el.closest<HTMLElement>('ul')
      if (!box) return
      const room = box.getBoundingClientRect()
      const rect = el.getBoundingClientRect()
      const from = vertical ? box.scrollTop : box.scrollLeft
      const size = vertical ? box.clientHeight : box.clientWidth
      const begin = (vertical ? rect.top - room.top : rect.left - room.left) + from
      const next = revealOffset(begin, begin + (vertical ? rect.height : rect.width), from, from + size)
      if (Math.abs(next - from) < 1) return
      box.scrollTo(vertical ? { top: next, behavior } : { left: next, behavior })
    })
  },
  { flush: 'post', immediate: true },
)

const rangeText = computed(() =>
  hours.value > 24 && hours.value % 24 === 0 ? `${hours.value / 24} days` : `${hours.value} hours`,
)
</script>

<template>
  <div ref="root" class="flex flex-col gap-5">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-[-0.02em]">Incidents</h1>
        <p class="mt-0.5 text-[13px] text-muted-foreground">
          <template v-if="loaded">{{ incidents.length }} in the last {{ rangeText }}, newest first</template>
          <template v-else>Last {{ rangeText }}, newest first</template>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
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
        <button
          type="button"
          class="inline-flex min-h-9 items-center rounded-lg border border-border px-4 text-[13px] font-medium text-foreground hover:bg-chip disabled:opacity-60 pointer-coarse:min-h-11 max-sm:min-h-11"
          :disabled="!incident || refreshing"
          @click="detail?.reload()"
        >
          Refresh
        </button>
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
        <!-- Phone: a sideways row of cards above the incident -->
        <div class="md:hidden">
          <p v-if="visible.length === 0" class="rounded-xl border border-border py-8 text-center text-[13px] text-muted-foreground">No incidents match this filter</p>
          <IncidentCardRow v-else :incidents="visible" :selected="selected" @select="choose" />
        </div>

        <div
          class="flex flex-col gap-4 md:grid md:items-start"
          :class="rail ? 'md:grid-cols-[72px_minmax(0,1fr)]' : 'md:grid-cols-[380px_minmax(0,1fr)]'"
        >
          <aside ref="aside" aria-label="Incident list" class="hidden md:sticky md:top-4 md:block md:max-h-[calc(100dvh-2rem)] md:overflow-x-hidden md:overflow-y-auto">
            <IncidentListPanel
              :id="LIST_ID"
              :incidents="visible"
              :selected="selected"
              :collapsed="rail"
              @select="choose"
              @toggle="toggleList"
            />
          </aside>
          <div class="flex min-w-0 flex-col gap-4">
            <IncidentDetail ref="detail" :incident="incident" />
            <IncidentPager :incidents="visible" :selected="selected" @select="choose" />
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
