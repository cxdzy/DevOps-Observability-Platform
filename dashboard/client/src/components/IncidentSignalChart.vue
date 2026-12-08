<script setup lang="ts">
import type { IncidentTimeline, ProjectRow, TimelineStep } from '@/types'
import { LineChart, ScatterChart } from 'echarts/charts'
import { GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from 'echarts/components'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import VChart from 'vue-echarts'
import { api } from '@/composables/useApi'
import { MONO, useChartTheme } from '@/lib/chartTheme'
import { clockTime, localDateTime } from '@/lib/format'
import { CHART_SIGNAL_INFO, CHART_SIGNALS, defaultChartSignal, fittedRange, limitOnScale, memoryLimitMib, signalSeries, verticalMarkLines } from '@/lib/incident'
import type { ChartSignal } from '@/lib/incident'
import { FLAG_TIERS, TIER_SHAPE, TIER_STYLE } from '@/lib/tier'

use([LineChart, ScatterChart, GridComponent, TooltipComponent, MarkLineComponent, MarkPointComponent, CanvasRenderer])

// One signal of the scored minutes around one incident: latency in ms, memory in MiB (memory_mb is
// already MiB) or CPU as percent of one core. It opens on the incident's own signal. The memory limit
// comes from /api/projects: the project whose key is the incident's job.
const props = defineProps<{
  timeline: IncidentTimeline
  // A minute selected in the timeline, drawn as a thin solid line.
  minute?: number | null
  // The incident's own signal (latency, memory, cpu), or null when unknown.
  signal?: string | null
}>()

const shown = ref<ChartSignal>(defaultChartSignal(props.signal))
watch(() => [props.timeline.start, props.timeline.job, props.signal], () => { shown.value = defaultChartSignal(props.signal) })
const info = computed(() => CHART_SIGNAL_INFO[shown.value])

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

const series = computed(() => signalSeries(props.timeline.points, shown.value))

// Memory points are always read for the limit check, whatever signal is shown.
const memoryPeak = computed(() => {
  const v = signalSeries(props.timeline.points, 'memory').map(p => p.value)
  return v.length ? Math.max(...v) : null
})
const limitShown = computed(() => shown.value === 'memory' && typeof limit.value === 'number' && limitOnScale(limit.value, memoryPeak.value))
const limitText = computed(() => {
  const v = limit.value
  return typeof v === 'number' ? `Limit ${Number.isInteger(v) ? v : v.toFixed(1)} MiB` : null
})

const noteText = computed(() => {
  if (shown.value !== 'memory') return ''
  if (limitFailed.value) return 'The memory limit could not be loaded.'
  if (limit.value === null) return 'No memory limit set'
  if (typeof limit.value === 'number' && !limitShown.value && series.value.length) return `${limitText.value}, off the scale`
  return ''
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

const range = computed(() => fittedRange(series.value.map(p => p.value), info.value.minSpan))

function tooltip(params: unknown): string {
  const list = Array.isArray(params) ? params : [params]
  const first = list[0] as { value?: [number, number] } | undefined
  return first?.value ? `${localDateTime(first.value[0])}<br>${info.value.tab}: ${first.value[1].toFixed(1)} ${info.value.unit}` : ''
}

const option = computed(() => {
  const c = palette.value
  void fontReady.value
  const r = range.value
  const pts = series.value
  if (!r || pts.length === 0) return {}
  const axisText = { color: c.faint, fontFamily: MONO, fontSize: 11 }
  // The x range is the incident window, not the shown signal's points, so switching tabs never moves the marks.
  const { from, to } = props.timeline
  const windowKnown = Number.isFinite(from) && Number.isFinite(to) && to > from
  const xMin = windowKnown ? from : pts[0].time
  const xMax = windowKnown ? to : (pts[pts.length - 1].time > xMin ? pts[pts.length - 1].time : xMin + 60000)
  const font = MONO

  const lines: object[] = verticalMarkLines(marks.value, c, [], font, { from: xMin, to: xMax })
  if (props.minute != null) lines.push({ xAxis: props.minute, lineStyle: { color: c.primary, type: 'solid', width: 2 } })
  if (limitShown.value && typeof limit.value === 'number') {
    lines.push({
      yAxis: limit.value,
      lineStyle: { color: c.red, type: 'dashed', width: 1.5 },
      label: { show: true, formatter: limitText.value ?? '', position: 'insideStartTop', color: c.muted, fontFamily: MONO, fontSize: 11 },
    })
  }

  // Flagged minutes use their tier's shape as well as its colour.
  const flagged = FLAG_TIERS.map(tier => ({
    name: TIER_STYLE[tier].label,
    type: 'scatter',
    symbol: TIER_STYLE[tier].symbol,
    symbolSize: 10,
    itemStyle: { color: c.tiers[tier] },
    data: pts.filter(p => p.flagged && p.tier === tier).map(p => [p.time, p.value]),
    z: 3,
  })).filter(s => s.data.length > 0)

  return {
    animation: false,
    grid: { left: 56, right: 20, top: 48, bottom: 32 },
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
      name: info.value.axis,
      nameLocation: 'end',
      nameTextStyle: { color: c.muted, fontSize: 12, align: 'left' },
      min: r.min,
      max: r.max,
      interval: r.interval,
      axisLine: { show: false },
      splitLine: { lineStyle: { color: c.grid, type: [3, 4] } },
      axisLabel: { ...axisText, formatter: (v: number) => String(Math.round(v * 10) / 10) },
    },
    series: [
      {
        name: info.value.tab,
        type: 'line',
        data: pts.map(p => [p.time, p.value]),
        showSymbol: false,
        lineStyle: { width: 1.75, color: c.chartline },
        itemStyle: { color: c.chartline },
        markLine: { silent: true, symbol: 'none', animation: false, label: { show: false }, data: lines },
      },
      ...flagged,
    ],
  }
})

const flaggedTiers = computed(() => FLAG_TIERS.filter(t => series.value.some(p => p.flagged && p.tier === t)))
const describe = computed(() => {
  const n = series.value.length
  const what = info.value.title.replace(' around the incident', ' around the incident in')
  return n === 0 ? `${info.value.tab} around the incident, no data` : `${what}, ${n} minutes${limitShown.value && limitText.value ? `, ${limitText.value.toLowerCase()}` : ''}`
})

function onKey(event: KeyboardEvent) {
  const i = CHART_SIGNALS.indexOf(shown.value)
  const next = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : null
  if (next === null) return
  event.preventDefault()
  shown.value = CHART_SIGNALS[(next + CHART_SIGNALS.length) % CHART_SIGNALS.length]
}
</script>

<template>
  <section aria-label="Signal chart" class="flex min-w-0 flex-col gap-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-[13px] font-semibold">{{ info.title }}</h3>
      <div role="tablist" aria-label="Signal shown" class="inline-flex overflow-hidden rounded-lg border border-border" @keydown="onKey">
        <button
          v-for="s in CHART_SIGNALS"
          :key="s"
          type="button"
          role="tab"
          :aria-selected="shown === s"
          :tabindex="shown === s ? 0 : -1"
          class="inline-flex min-w-11 items-center justify-center px-3 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary pointer-coarse:min-h-11 max-sm:min-h-11"
          :class="shown === s ? 'bg-foreground text-background' : 'text-foreground hover:bg-chip'"
          @click="shown = s"
        >
          {{ CHART_SIGNAL_INFO[s].tab }}
        </button>
      </div>
    </div>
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
