<script setup lang="ts">
import type { NodeInfo, ProjectRow } from '@/types'
import { computed, nextTick, ref } from 'vue'
import ServerRow from '@/components/ServerRow.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { defaultServerKey, tabState, tabWord } from '@/lib/serverTabs'
import { TIER_SHAPE } from '@/lib/tier'

const props = defineProps<{
  nodes: NodeInfo[]
  projects: ProjectRow[]
  loading: boolean
  failed: boolean
  loaded: boolean
  // Number of services on the main server, or null when not known.
  serviceCount?: number | null
}>()

const reporting = computed(() => props.nodes.filter(n => n.up === true).length)

// The tab the person chose. Until then, and when that server is gone, the default tab is used.
const chosen = ref<string | null>(null)
const selectedKey = computed(() =>
  chosen.value !== null && props.nodes.some(n => n.key === chosen.value) ? chosen.value : defaultServerKey(props.nodes),
)
const selected = computed(() => props.nodes.find(n => n.key === selectedKey.value) ?? null)

const tabs = ref<HTMLButtonElement[]>([])

async function choose(index: number) {
  const node = props.nodes[index]
  if (!node) return
  chosen.value = node.key
  await nextTick()
  tabs.value[index]?.focus()
}

function onKey(event: KeyboardEvent, index: number) {
  const last = props.nodes.length - 1
  let next = -1
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index === last ? 0 : index + 1
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index === 0 ? last : index - 1
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = last
  if (next < 0) return
  event.preventDefault()
  void choose(next)
}
</script>

<template>
  <section aria-labelledby="servers-title" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="servers-title" class="text-[15px] font-semibold">Servers</h2>
      <span v-if="loaded" class="text-xs text-muted-foreground">{{ reporting }} of {{ nodes.length }} reporting</span>
    </div>
    <Skeleton v-if="loading" class="h-[220px] rounded-xl" />
    <p v-else-if="failed && !loaded" class="rounded-xl border border-border p-4 text-[13px] text-muted-foreground" role="status">
      Prometheus did not answer. Retrying in 30 s.
    </p>
    <template v-else>
      <p v-if="failed" class="text-xs text-muted-foreground" role="status">Could not refresh. Showing the last loaded values.</p>
      <div class="flex min-w-0 flex-col rounded-xl border border-border">
        <div role="tablist" aria-label="Servers" class="flex flex-wrap gap-1 border-b border-border p-2">
          <button
            v-for="(node, index) in nodes"
            :id="`server-tab-${node.key}`"
            :key="node.key"
            :ref="(el) => { if (el) tabs[index] = el as HTMLButtonElement }"
            type="button"
            role="tab"
            :aria-selected="selectedKey === node.key"
            :aria-controls="`server-panel-${node.key}`"
            :tabindex="selectedKey === node.key ? 0 : -1"
            class="inline-flex min-w-0 max-w-full items-center gap-2 rounded-md px-3 py-1.5 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring pointer-coarse:min-h-11 max-sm:min-h-11"
            :class="selectedKey === node.key ? 'bg-chip font-medium text-foreground ring-1 ring-border' : 'text-muted-foreground hover:text-foreground'"
            @click="choose(index)"
            @keydown="onKey($event, index)"
          >
            <span v-if="tabState(node.up) === 'online'" class="size-2.5 shrink-0 rounded-full bg-okdot" aria-hidden="true" />
            <svg v-else-if="tabState(node.up) === 'offline'" viewBox="0 0 12 12" class="size-3 shrink-0" style="fill: var(--tier-medium-marker)" aria-hidden="true">
              <path :d="TIER_SHAPE.medium" />
            </svg>
            <span v-else class="size-2.5 shrink-0 rounded-full border-2 border-dashed border-idle" aria-hidden="true" />
            <span class="min-w-0 truncate font-mono">{{ node.displayName }}</span>
            <span v-if="tabWord(node.up)" class="shrink-0 text-xs">{{ tabWord(node.up) }}</span>
          </button>
        </div>
        <ServerRow
          v-if="selected"
          :id="`server-panel-${selected.key}`"
          role="tabpanel"
          :aria-labelledby="`server-tab-${selected.key}`"
          :node="selected"
          :projects="projects"
          :service-count="serviceCount ?? null"
        />
        <p v-else class="p-4 text-[13px] text-muted-foreground">No data</p>
      </div>
    </template>
  </section>
</template>
