<script setup lang="ts">
import type { Incident } from '@/types'
import { arrowTarget, railTitle, rowModel } from '@/lib/incidentList'
import { nextTick, ref } from 'vue'
import TierBadge from '@/components/TierBadge.vue'
import { TIER_SHAPE, TIER_STYLE, toTier } from '@/lib/tier'

// The incident list at 380 px, or the 72 px rail when collapsed. It is one element, so the show and
// hide button and the arrow keys work the same in both shapes.
const props = defineProps<{
  incidents: Incident[]
  selected: number | null
  collapsed: boolean
  id: string
}>()
const emit = defineEmits<{ select: [start: number], toggle: [] }>()

const listEl = ref<HTMLElement | null>(null)

function rowOf(incident: Incident) {
  return rowModel(incident, props.selected)
}

// Arrow keys are handled here only, on the list element, and only while a row has focus.
function onKeydown(event: KeyboardEvent) {
  const row = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-incident]') ?? null
  const modifiers = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
  const start = arrowTarget({
    onRow: row !== null,
    key: event.key,
    modifiers,
    starts: props.incidents.map(i => i.start),
    current: row ? Number(row.dataset.incident) : null,
  })
  if (start === null) {
    // At either end the arrow key still must not scroll the page.
    if (row && !modifiers && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) event.preventDefault()
    return
  }
  event.preventDefault()
  emit('select', start)
  // The page that owns the list scrolls the selected row into view, so focus must not scroll too.
  void nextTick(() => listEl.value?.querySelector<HTMLElement>(`[data-incident="${start}"]`)?.focus({ preventScroll: true }))
}

const button = 'inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border text-foreground hover:bg-chip motion-reduce:transition-none pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-sm:min-h-11'
const ring = 'ring-[1.5px] ring-foreground'
// Inside the edge, so the narrow rail never clips it.
const ringRail = 'ring-[1.5px] ring-inset ring-foreground'
</script>

<template>
  <div :id="id" class="flex flex-col gap-2 rounded-xl border border-border" :class="collapsed ? 'p-1' : 'p-2'">
    <!-- Below 1280 px the list is always the rail, so the button is only there from xl up. -->
    <div class="flex items-center gap-2 max-xl:hidden" :class="collapsed ? 'flex-col' : 'justify-between px-2 pt-1'">
      <p v-if="!collapsed" :id="`${id}-heading`" class="text-[13px] font-semibold">{{ incidents.length }} {{ incidents.length === 1 ? 'incident' : 'incidents' }}</p>
      <button
        type="button"
        :class="button"
        :aria-label="collapsed ? 'Show the list' : 'Hide the list'"
        :aria-expanded="collapsed ? 'false' : 'true'"
        :aria-controls="id"
        @click="emit('toggle')"
      >
        <svg class="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="2" y="2.5" width="12" height="11" rx="2" />
          <path v-if="!collapsed" d="M6 2.5v11M11 6 9 8l2 2" />
          <path v-else d="M6 2.5v11M9 6l2 2-2 2" />
        </svg>
      </button>
    </div>

    <p v-if="incidents.length === 0 && !collapsed" class="px-2 py-8 text-center text-[13px] text-muted-foreground">No incidents match this filter</p>

    <ul ref="listEl" :aria-label="collapsed ? 'Incidents, newest first' : undefined" :aria-labelledby="collapsed ? undefined : `${id}-heading`" class="flex flex-col gap-1.5" :class="collapsed ? 'p-0' : 'p-1'" @keydown="onKeydown">
      <li v-for="incident in incidents" :key="`${incident.start}-${incident.job}`" class="w-full min-w-0">
        <!-- Rail item -->
        <button
          v-if="collapsed"
          type="button"
          :data-incident="incident.start"
          :title="railTitle(incident)"
          :aria-label="railTitle(incident)"
          :aria-current="rowOf(incident).ariaCurrent"
          class="flex min-h-11 w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-[10px] px-0.5 py-2 leading-tight [--focus-offset:-2px] focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
          :class="rowOf(incident).selected ? `bg-chip ${ringRail}` : 'hover:bg-chip/60'"
          @click="emit('select', incident.start)"
        >
          <svg v-if="toTier(incident.tier) !== 'none'" class="size-3" viewBox="0 0 12 12" aria-hidden="true">
            <path :d="TIER_SHAPE[toTier(incident.tier)]" :style="{ fill: `var(${TIER_STYLE[toTier(incident.tier)].markerVar})` }" />
          </svg>
          <span class="font-mono text-xs font-medium">{{ rowOf(incident).time }}</span>
          <span class="text-[11px] text-muted-foreground">{{ rowOf(incident).date }}</span>
        </button>

        <!-- List row -->
        <button
          v-else
          type="button"
          :data-incident="incident.start"
          :aria-current="rowOf(incident).ariaCurrent"
          class="grid w-full grid-cols-[3.25rem_minmax(0,1fr)_auto] items-start gap-3 rounded-[10px] p-3 text-left [--focus-offset:-2px] focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none pointer-coarse:min-h-11"
          :class="rowOf(incident).selected ? `bg-chip ${ring}` : 'hover:bg-chip/60'"
          @click="emit('select', incident.start)"
        >
          <span class="flex flex-col leading-tight">
            <span class="font-mono text-[13px] font-medium">{{ rowOf(incident).time }}</span>
            <span class="text-xs text-muted-foreground">{{ rowOf(incident).date }}</span>
          </span>
          <span class="flex min-w-0 flex-col gap-1">
            <span class="flex min-w-0 flex-wrap items-center gap-1.5">
              <TierBadge :tier="incident.tier" />
              <span class="truncate text-[13px] font-medium">{{ rowOf(incident).title }}</span>
            </span>
            <span v-if="rowOf(incident).line" class="truncate text-xs text-muted-foreground">{{ rowOf(incident).line }}</span>
          </span>
          <span class="flex flex-col items-end gap-1 text-right leading-tight">
            <span class="font-mono text-[13px]"><span class="sr-only">Peak </span>{{ rowOf(incident).peak }}</span>
            <span
              class="text-xs"
              :class="rowOf(incident).status === 'open' ? 'rounded-md bg-primary px-1.5 py-px font-semibold text-primary-foreground' : 'text-muted-foreground'"
            >{{ rowOf(incident).statusLabel }}</span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
