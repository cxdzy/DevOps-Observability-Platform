<script setup lang="ts">
import type { NodeInfo, ProjectRow } from '@/types'
import { computed } from 'vue'
import { NO_DATA, percentUsed } from '@/lib/format'
import { servicesLinkText, usageLine } from '@/lib/serverTabs'

// The panel of the selected server tab.
const props = defineProps<{ node: NodeInfo, projects: ProjectRow[], serviceCount?: number | null }>()

// Offline: not responding (up false) or no data at all (up null). Every value reads No data.
const offline = computed(() => props.node.up !== true)

const place = computed(() => [props.node.hostname, props.node.role, props.node.provider, props.node.location].filter(Boolean).join(' · '))
const hosted = computed(() => props.projects.filter(p => p.server.key === props.node.key).map(p => p.name))

function usage(total: number | null, available: number | null) {
  const used = total === null || available === null ? null : total - available
  return { used, total, percent: percentUsed(used, total) }
}
const memory = computed(() => usage(props.node.memoryTotalBytes, props.node.memoryAvailableBytes))
const disk = computed(() => usage(props.node.diskSizeBytes, props.node.diskAvailableBytes))
const rows = computed(() => [
  { label: 'Memory', u: memory.value, text: offline.value ? NO_DATA : usageLine(memory.value.used, memory.value.total, 'MiB') },
  { label: 'Disk', u: disk.value, text: offline.value ? NO_DATA : usageLine(disk.value.used, disk.value.total, 'GiB') },
])

// okdot below 70 percent, amber from 70, red from 90.
function barClass(percent: number) {
  return percent >= 90 ? 'bg-tier-high-marker' : percent >= 70 ? 'bg-tier-medium-marker' : 'bg-okdot'
}

const cpu = computed(() => {
  if (offline.value) return null
  const { cpuCount, cpuBusy } = props.node
  if (cpuCount === null && cpuBusy === null) return null
  const parts = []
  if (cpuCount !== null) parts.push(`${cpuCount} vCPU`)
  if (cpuBusy !== null) parts.push(`${Math.round(cpuBusy * 100)}% busy`)
  return parts.join(', ')
})
const containers = computed(() => (offline.value ? null : props.node.containers))
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3 px-4 py-3">
    <p v-if="place" class="truncate font-mono text-xs text-muted-foreground" :title="place">{{ place }}</p>

    <div v-if="offline" class="flex flex-col gap-1 text-[13px]">
      <p class="font-medium">{{ node.up === false ? 'Not responding' : 'No data from this server' }}</p>
      <p class="text-muted-foreground">Start the VM, or archive the server in Settings, Servers.</p>
    </div>

    <dl class="flex flex-col gap-2.5">
      <div v-for="row in rows" :key="row.label" class="flex flex-col gap-1">
        <div class="flex justify-between gap-2.5 text-[13px]">
          <dt class="text-muted-foreground">{{ row.label }}</dt>
          <dd class="min-w-0 text-right" :class="row.text === NO_DATA ? 'text-muted-foreground' : 'font-mono'">{{ row.text }}</dd>
        </div>
        <div
          v-if="!offline && row.u.percent !== null"
          class="h-1.5 rounded-full bg-track"
          role="img"
          :aria-label="`${row.u.percent} percent of ${row.label.toLowerCase()} used`"
        >
          <div class="h-1.5 rounded-full" :class="barClass(row.u.percent)" :style="{ width: `${Math.min(100, row.u.percent)}%` }" />
        </div>
        <div v-else class="h-1.5 rounded-full bg-track" aria-hidden="true" />
      </div>
    </dl>
    <dl class="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      <div class="flex gap-1.5">
        <dt class="text-muted-foreground">CPU</dt>
        <dd class="min-w-0"><span v-if="cpu" class="font-mono">{{ cpu }}</span><span v-else class="text-muted-foreground">No data</span></dd>
      </div>
      <div class="flex gap-1.5">
        <dt class="text-muted-foreground">Containers</dt>
        <dd><span v-if="containers !== null" class="font-mono">{{ containers }}</span><span v-else class="text-muted-foreground">No data</span></dd>
      </div>
    </dl>

    <p class="text-[13px] [overflow-wrap:anywhere]">
      <span class="text-muted-foreground">Projects: </span>
      <template v-if="hosted.length > 0">
        <template v-for="(projectName, i) in hosted" :key="projectName"><span class="font-mono">{{ projectName }}</span><span v-if="i < hosted.length - 1">, </span></template>
      </template>
      <span v-else class="text-muted-foreground">none</span>
    </p>

    <a
      v-if="node.key === 'main'"
      href="#resources?node=main&tab=containers"
      class="inline-flex w-fit items-center rounded text-[13px] text-foreground underline underline-offset-3 hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring pointer-coarse:min-h-11 max-sm:min-h-11"
    >{{ servicesLinkText(serviceCount ?? null) }}</a>
  </div>
</template>
