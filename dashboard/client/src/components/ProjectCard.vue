<script setup lang="ts">
import type { ProjectCardData } from '@/lib/overviewFleet'
import { computed, onUnmounted, ref, watch } from 'vue'
import { DOT_CLASS, STATUS_CLASS } from '@/components/ProjectsView.vue'
import ForecastChip from '@/components/ForecastChip.vue'
import { clockTime, shortDate } from '@/lib/format'
import { expandedAttr, foldLabel } from '@/lib/fold'
import { CELL_FILL, CELL_HEIGHT, CELL_NAME, cell, cellY, mergeStrip, pickMerge, stripLabel } from '@/lib/projectStrip'
import { toMs } from '@/types'

// One project of the fleet, compact: header and a row of cells. The strip, last deploy, rollback
// and links sit in a fold.
const props = defineProps<{ data: ProjectCardData }>()

const stripEl = ref<HTMLElement | null>(null)
const stripWidth = ref<number | null>(null)
let observer: ResizeObserver | null = null
watch(stripEl, (el) => {
  observer?.disconnect()
  observer = null
  if (!el || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => { stripWidth.value = el.getBoundingClientRect().width })
  observer.observe(el)
})
onUnmounted(() => observer?.disconnect())

// Open state of the fold, kept from the details toggle event.
const foldOpen = ref(false)
function onToggle(e: Event) { foldOpen.value = (e.target as HTMLDetailsElement).open }

const merge = computed(() => pickMerge(stripWidth.value))
const cells = computed(() => mergeStrip(props.data.strip, merge.value))
const label = computed(() => stripLabel(props.data.name, cells.value, merge.value))

const deployTime = computed(() => {
  const ms = toMs(props.data.lastDeploy?.at)
  return ms === null ? 'No data' : `${shortDate(ms)} ${clockTime(ms)}`
})

// The progress bar thresholds of the Containers tab: amber from 70 percent, red from 90.
function barClass(p: number): string {
  return p >= 90 ? 'bg-red' : p >= 70 ? 'bg-amber' : 'bg-okdot'
}
function barLabel(p: number): string {
  return `${Math.round(p)} percent of its limit${p >= 90 ? ', above 90 percent' : p >= 70 ? ', above 70 percent' : ''}`
}
const rollbackClass = computed(() => {
  const rb = props.data.rollback
  if (rb.mode === 'n8n' && rb.ready === true) return 'bg-tier-medium-bg text-tier-medium-fg'
  if (rb.mode === 'own_pipeline' || rb.mode === 'none' || (rb.mode === 'n8n' && rb.ready === false)) return 'border border-dashed border-input text-chipfg'
  return 'bg-chip text-foreground'
})

const dt = 'text-xs text-muted-foreground'
const dd = 'mt-1 font-mono text-lg font-medium tracking-[-0.02em] [overflow-wrap:anywhere]'
// One line each (16 px), cut with an ellipsis, so the cells have a known height.
const sub = 'mt-0.5 truncate text-xs text-muted-foreground'
// The score line may wrap to a second line and is never cut.
const subWrap = 'mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]'
const link = 'inline-flex items-center rounded text-xs underline underline-offset-3 hover:text-foreground pointer-coarse:min-h-11 max-sm:min-h-11'
</script>

<template>
  <article class="@container flex min-w-0 flex-col rounded-xl border border-border" :aria-label="data.name">
    <header class="flex min-w-0 flex-col justify-center gap-1 px-4 py-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="size-2 shrink-0 rounded-full" :class="DOT_CLASS[data.status] ?? DOT_CLASS.no_data" aria-hidden="true" />
        <a
          :href="data.href"
          :aria-label="`${data.name} in Projects`"
          class="min-w-0 truncate rounded font-mono text-[13px] font-medium underline underline-offset-3 hover:text-foreground [--focus-offset:1px] focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 pointer-coarse:inline-flex pointer-coarse:items-center max-sm:min-h-11 max-sm:inline-flex max-sm:items-center"
        ><span class="truncate">{{ data.name }}</span></a>
        <span class="min-w-0 flex-1 truncate whitespace-nowrap text-xs text-muted-foreground" :title="`on ${data.server}`">on {{ data.server }}</span>
      </div>
      <div class="flex min-w-0 items-center gap-2 pl-[18px]">
        <span class="min-w-0 truncate whitespace-nowrap rounded-md bg-chip px-2 py-px text-xs font-medium text-chipfg" :title="data.modelLabel">{{ data.modelLabel }}</span>
        <span class="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="STATUS_CLASS[data.status] ?? STATUS_CLASS.no_data">{{ data.statusText }}</span>
      </div>
    </header>

    <!-- Narrow card (under 30rem): two columns, score on a second row, min height 179 px
         (1 border + 24 padding + 76 first row + 12 gap + 66 second row). The score spans both
         columns there, so its line does not wrap. Wide card: one row, 107 px (1 border + 24 padding
         + 82). The Memory cell is 16 label + 4 + 28 value + 4 + 6 bar + 18 note = 76. The score
         cell is 16 + 4 + 28 + 2 + 32 = 82 when its line wraps to two lines (66 on one line), so it
         is the tallest and sets the height. Cards without a score use the same min height. -->
    <dl class="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] content-start items-start gap-x-4 gap-y-3 border-t border-border px-4 py-3 @max-[29.99rem]:sm:min-h-[179px] @min-[30rem]:min-h-[107px]" :class="data.compact.hasScore ? '@min-[30rem]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]' : '@min-[30rem]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'">
      <div class="min-w-0">
        <dt :class="dt">Memory</dt>
        <dd :class="[dd, 'whitespace-nowrap', data.compact.memoryLine === 'No data' ? 'text-sm text-muted-foreground' : '']">{{ data.compact.memoryLine }}</dd>
        <span v-if="data.figures.memory.percent !== null" class="mt-1 block h-1.5 overflow-hidden rounded-full bg-track" role="img" :aria-label="barLabel(data.figures.memory.percent)">
          <span class="block h-1.5 rounded-full" :class="barClass(data.figures.memory.percent)" :style="{ width: `${Math.max(2, Math.min(100, data.figures.memory.percent))}%` }" />
        </span>
        <p v-if="data.compact.memoryNote" :class="sub" :title="data.compact.memoryNote">{{ data.compact.memoryNote }}</p>
      </div>
      <div class="min-w-0">
        <dt :class="dt">Forecast</dt>
        <dd class="mt-1 text-[13px]">
          <span v-if="data.compact.noLimit" class="text-[13px] text-muted-foreground">No forecast without a limit</span>
          <ForecastChip v-else-if="data.forecast" kind="memory" :item="data.forecast" nowrap />
          <span v-else class="text-sm text-muted-foreground">No data</span>
        </dd>
      </div>
      <div v-if="data.compact.hasScore" class="col-span-2 min-w-0 @min-[30rem]:col-span-1">
        <dt :class="dt">Anomaly score</dt>
        <dd :class="[dd, data.figures.score.kind === 'value' ? '' : 'text-sm text-muted-foreground']">{{ data.figures.score.text }}</dd>
        <p v-if="data.figures.score.sub" :class="subWrap">{{ data.figures.score.sub }}</p>
      </div>
    </dl>

    <details class="border-t border-border text-[13px]" @toggle="onToggle">
      <summary
        :aria-expanded="expandedAttr(foldOpen)"
        class="flex w-full cursor-pointer list-none items-center justify-between gap-2 rounded-b-xl px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-chip hover:text-foreground [--focus-offset:-2px] focus-visible:outline-2 focus-visible:outline-ring min-h-11 [&::-webkit-details-marker]:hidden"
      >
        <span>{{ foldLabel(foldOpen, 'health, deploys and links') }}</span>
        <svg class="size-4 shrink-0 transition-transform motion-reduce:transition-none" :class="foldOpen ? 'rotate-180' : ''" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div class="flex flex-col gap-3 px-4 pb-3">
        <div>
          <div class="mb-1 text-xs text-muted-foreground">Last 24 hours</div>
          <div ref="stripEl">
            <svg :viewBox="`0 0 ${cells.length * 4} 14`" width="100%" preserveAspectRatio="none" class="block h-3.5" role="img" :aria-label="label">
              <rect
                v-for="(state, i) in cells"
                :key="i"
                :x="i * 4"
                :y="cellY(state)"
                width="3"
                :height="CELL_HEIGHT[cell(state)]"
                rx="1"
                :class="CELL_FILL[cell(state)]"
              >
                <title>{{ CELL_NAME[cell(state)] }}</title>
              </rect>
            </svg>
          </div>
        </div>
        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span class="text-xs text-muted-foreground">Last deploy</span>
          <template v-if="data.lastDeploy">
            <span class="min-w-0 font-mono [overflow-wrap:anywhere]">{{ deployTime }}, {{ data.lastDeploy.ref }}</span>
            <span class="rounded-md bg-chip px-2 py-px text-xs font-medium text-chipfg">{{ data.lastDeploy.chip }}</span>
          </template>
          <span v-else class="text-muted-foreground">{{ data.lastDeployEmpty }}</span>
        </div>
        <div class="rounded-[10px] px-3 py-2 text-[13px] [overflow-wrap:anywhere]" :class="rollbackClass">
          {{ data.rollback.text }}
        </div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
          <a v-if="data.links.incidents" :href="data.links.incidents" :class="link">View incidents</a>
          <a :href="data.links.pipeline" :class="link">Pipeline</a>
        </div>
      </div>
    </details>
  </article>
</template>
