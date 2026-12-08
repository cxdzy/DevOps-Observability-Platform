<script setup lang="ts">
import type { Incident } from '@/types'
import { rowModel } from '@/lib/incidentList'
import TierBadge from '@/components/TierBadge.vue'

// The phone version of the list: a row of cards that scrolls sideways, newest first.
const props = defineProps<{ incidents: Incident[], selected: number | null }>()
const emit = defineEmits<{ select: [start: number] }>()

function rowOf(incident: Incident) {
  return rowModel(incident, props.selected)
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <ul aria-label="Incidents, newest first" class="flex snap-x gap-2 overflow-x-auto p-1.5 pb-2">
      <li v-for="incident in incidents" :key="`${incident.start}-${incident.job}`" class="shrink-0 snap-start">
        <button
          type="button"
          :data-incident="incident.start"
          :aria-current="rowOf(incident).ariaCurrent"
          class="flex min-h-11 w-56 flex-col gap-1.5 rounded-[10px] border border-border p-3 text-left motion-reduce:transition-none"
          :class="rowOf(incident).selected ? 'bg-chip ring-[1.5px] ring-foreground' : 'hover:bg-chip/60'"
          @click="emit('select', incident.start)"
        >
          <span class="flex items-baseline justify-between gap-2">
            <span class="font-mono text-[13px] font-medium">{{ rowOf(incident).time }} <span class="font-sans text-xs font-normal text-muted-foreground">{{ rowOf(incident).date }}</span></span>
            <span
              class="text-xs"
              :class="rowOf(incident).status === 'open' ? 'rounded-md bg-primary px-1.5 py-px font-semibold text-primary-foreground' : 'text-muted-foreground'"
            >{{ rowOf(incident).statusLabel }}</span>
          </span>
          <span class="flex min-w-0 flex-wrap items-center gap-1.5">
            <TierBadge :tier="incident.tier" />
            <span class="truncate text-[13px] font-medium">{{ rowOf(incident).title }}</span>
          </span>
          <span v-if="rowOf(incident).line" class="truncate text-xs text-muted-foreground">{{ rowOf(incident).line }}</span>
        </button>
      </li>
    </ul>
    <p class="px-1 text-xs text-muted-foreground">Swipe for older incidents</p>
  </div>
</template>
