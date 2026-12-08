<script setup lang="ts">
import type { IncidentTimeline, ProjectRow, TimelineStep } from '@/types'
import { LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import VChart from 'vue-echarts'
import { api } from '@/composables/useApi'
import { MONO, useChartTheme } from '@/lib/chartTheme'
import { clockTime, localDateTime } from '@/lib/format'
import { markHeights, memoryLimitMib, memoryRange } from '@/lib/incident'
import { FLAG_TIERS, TIER_SHAPE, TIER_STYLE, toTier } from '@/lib/tier'

use([LineChart, ScatterChart, GridComponent, TooltipComponent, MarkLineComponent, MarkPointComponent, CanvasRenderer])

// Memory (memory_mb, already in MiB) of the scored minutes around one incident. The limit comes from
// /api/projects: the project whose key is the incident's job.
const props = defineProps<{
  timeline: IncidentTimeline
  // A minute selected in the timeline, drawn as a thin solid line.
  minute?: number | null
}>()

const { palette, fontReady } = useChartTheme()

// undefined while loading, null when the project has no limit, a number in MiB otherwise.
const limit = ref<number | null | undefined>(undefined)
const limitFailed = ref(false)
const controller = new AbortController()
onMounted(async () => {
  try {
    const { data } = await api.get<ProjectRow[]>('/api/projects', { signal: controller.signal })
    limit.value = memoryLimitMib(data, props.timeline.job)
  }
  catch {
    if (!controller.signal.aborted) limitFailed.value = true
  }
})
onBeforeUnmount(() => controller.abort())

const series = computed(() => props.timeline.points
  .filter(p => typeof p.memory_mb === 'number' && Number.isFinite(p.memory_mb))
  .map(p => ({ time: p.time, value: p.memory_mb as number, tier: p.is_anomaly === 1 && p.warmup !== 1 ? toTier(p.tier) : 'none' as const })))

const limitText = computed(() => {
  const v = limit.value
  return typeof v === 'number' ? `Limit ${Number.isInteger(v) ? v : v.toFixed(1)} MiB` : null
})

const noteText = computed(() => {
  if (limitFailed.value) return 'The memory limit could not be loaded.'
  return limit.value === null ? 'No memory limit set' : ''
})

// The first flagged minute and the action that ran, with the words drawn next to each mark.
interface Mark { time: number, text: string }
const marks = computed<Mark[]>(() => {
  const steps: TimelineStep[] = props.timeline.steps
  const out: Mark[] = []
  const flag = steps.find(s => s.kind === 'first_flag' && s.time !== null)
  if (flag) out.push({ time: flag.time as number, text: 'First flag' })
  const action = steps.find(s => s.kind === 'action' && s.time !== null && (s.family === 'worked' || s.family === 'failed'))
  if (action) out.push({ time: action.time as number, text: /rolled back|rollback/i.test(`${action.title} ${action.detail}`) ? 'Rollback' : 'Restart' })
  return out.sort((a, b) => a.time - b.time)
})

const range = computed(() => memoryRange(series.value.map(p => p.value), typeof limit.value === 'number' ? limit.value : null))

function tooltip(params: unknown): string {
  const list = Array.isArray(params) ? params : [params]
  const first = list[0] as { value?: [number, number] } | undefined
  return first?.value ? `${localDateTime(first.value[0])}<br>Memory: ${first.value[1].toFixed(1)} MiB` : ''
}

const option = computed(() => {
  const c = palette.value
  void fontReady.value
  const r = range.value
  const pts = series.value
  if (!r || pts.length === 0) return {}
  const axisText = { color: c.faint, fontFamily: MONO, fontSize: 11 }
  const xMin = pts[0].time
  const xMax = pts[pts.length - 1].time > xMin ? pts[pts.length - 1].time : xMin + 60000
  const span = r.max - r.min
  const heights = markHeights(marks.value.map(m => m.time))

  const lines: object[] = marks.value.map(m => ({ xAxis: m.time, lineStyle: { color: c.ink, type: 'solid', width: 1 } }))
  if (props.minute != null) lines.push({ xAxis: props.minute, lineStyle: { color: c.primary, type: 'solid', width: 2 } })
  if (typeof limit.value === 'number') {
    lines.push({
      yAxis: limit.value,
      lineStyle: { color: c.red, type: 'dashed', width: 1.5 },
      label: { show: true, formatter: limitText.value ?? '', position: 'insideStartTop', color: c.muted, fontFamily: MONO, fontSize: 11 },
    })
  }

  // Labels are horizontal text near the x axis. Marks close together use two heights, and a mark in
  // the right part of the chart writes its label to the left, so nothing runs off the edge.
  const points = marks.value.map((m, i) => ({
    coord: [m.time, r.min + span * (0.07 + 0.13 * heights[i])],
    symbol: 'none',
    label: {
      show: true,
      formatter: m.text,
      position: m.time > xMin + (xMax - xMin) * 0.6 ? 'left' : 'right',
      color: c.ink,
      fontFamily: MONO,
      fontSize: 11,
    },
  }))

  // Flagged minutes use their tier's shape as well as its colour.
  const flagged = FLAG_TIERS.map(tier => ({
    name: TIER_STYLE[tier].label,
    type: 'scatter',
    symbol: TIER_STYLE[tier].symbol,
    symbolSize: 10,
    itemStyle: { color: c.tiers[tier] },
    data: pts.filter(p => p.tier === tier).map(p => [p.time, p.value]),
    z: 3,
  })).filter(s => s.data.length > 0)

  return {
    animation: false,
    grid: { left: 56, right: 20, top: 40, bottom: 32 },
    tooltip: {
      trigger: 'axis',
      formatter: tooltip,
      backgroundColor: c.panel,
      borderColor: c.line,
      borderWidth: 1,
      textStyle: { color: c.ink, fontSize: 12 },
      axisPointer: { lineStyle: { color: c.thresh } },
    },
    xAxis: {
      type: 'time',
      min: xMin,
      max: xMax,
      axisLine: { lineStyle: { color: c.grid } },
      axisTick: { lineStyle: { color: c.grid } },
      splitLine: { show: false },
      axisLabel: { ...axisText, formatter: (v: number) => clockTime(v), hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      name: 'Memory, MiB used',
      nameLocation: 'end',
      nameTextStyle: { color: c.muted, fontSize: 12, align: 'left' },
      min: r.min,
      max: r.max,
      axisLine: { show: false },
      splitLine: { lineStyle: { color: c.grid, type: [3, 4] } },
      axisLabel: { ...axisText, formatter: (v: number) => String(Math.round(v)) },
    },
    series: [
      {
        name: 'Memory',
        type: 'line',
        data: pts.map(p => [p.time, p.value]),
        showSymbol: false,
        lineStyle: { width: 1.75, color: c.chartline },
        itemStyle: { color: c.chartline },
        markLine: { silent: true, symbol: 'none', animation: false, label: { show: false }, data: lines },
        markPoint: { silent: true, animation: false, data: points },
      },
      ...flagged,
    ],
  }
})

const flaggedTiers = computed(() => FLAG_TIERS.filter(t => series.value.some(p => p.tier === t)))
const describe = computed(() => {
  const n = series.value.length
  return n === 0 ? 'Memory around the incident, no data' : `Memory around the incident in MiB, ${n} minutes${limitText.value ? `, ${limitText.value.toLowerCase()}` : ''}`
})
</script>

<template>
  <section aria-label="Memory chart" class="flex min-w-0 flex-col gap-2">
    <h3 class="text-[13px] font-semibold">Memory around the incident, MiB</h3>
    <p v-if="series.length === 0" class="rounded-lg bg-chip px-3 py-6 text-center text-[13px] text-muted-foreground">No data</p>
    <template v-else>
      <div class="h-[260px] w-full" role="img" :aria-label="describe">
        <VChart class="size-full" :option="option" autoresize />
      </div>
      <p v-if="noteText" class="text-xs text-muted-foreground">{{ noteText }}</p>
      <p v-if="flaggedTiers.length" class="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
        <span>Flagged minutes:</span>
        <span v-for="t in flaggedTiers" :key="t" class="inline-flex items-center gap-1">
          <svg class="size-2.5" viewBox="0 0 12 12" aria-hidden="true">
            <path :d="TIER_SHAPE[t]" :style="{ fill: `var(${TIER_STYLE[t].markerVar})` }" />
          </svg>
          {{ TIER_STYLE[t].label }}
        </span>
      </p>
    </template>
  </section>
</template>
