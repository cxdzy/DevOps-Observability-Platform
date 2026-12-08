<script setup lang="ts">
import type { Incident } from '@/types'
import { computed } from 'vue'
import { pagerModel } from '@/lib/incidentList'

const props = defineProps<{ incidents: Incident[], selected: number | null }>()
const emit = defineEmits<{ select: [start: number] }>()

const model = computed(() => pagerModel(props.incidents, props.selected))

const base = 'inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-[13px] font-medium motion-reduce:transition-none'
const on = 'text-foreground hover:bg-chip'
const off = 'cursor-default text-muted-foreground opacity-60'

function go(target: number | null) {
  if (target !== null) emit('select', target)
}
</script>

<template>
  <nav v-if="model" aria-label="Move between incidents" class="flex items-center justify-between gap-2">
    <button type="button" :class="[base, model.newer.disabled ? off : on]" :aria-disabled="model.newer.disabled" @click="go(model.newer.target)">
      {{ model.newer.text }}
    </button>
    <p class="text-[13px] text-muted-foreground" aria-live="polite">{{ model.position }}</p>
    <button type="button" :class="[base, model.older.disabled ? off : on]" :aria-disabled="model.older.disabled" @click="go(model.older.target)">
      {{ model.older.text }}
    </button>
  </nav>
</template>
