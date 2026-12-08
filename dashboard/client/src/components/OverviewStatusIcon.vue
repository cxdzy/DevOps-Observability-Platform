<script setup lang="ts">
import type { OverviewStatus } from '@/lib/overviewStatus'
import { TIER_SHAPE } from '@/lib/tier'

// The icon of the one Overview status: a check for normal, the medium triangle for attention, the
// high diamond for an incident and a dash for unknown. It uses the text colour of its parent.
defineProps<{ tone: OverviewStatus['tone'] }>()
</script>

<template>
  <svg class="size-3 shrink-0" viewBox="0 0 12 12" aria-hidden="true">
    <path v-if="tone === 'ok'" d="M2 6.5l2.7 2.7L10 3.5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
    <path v-else-if="tone === 'attention'" :d="TIER_SHAPE.medium" fill="currentColor" />
    <path v-else-if="tone === 'incident'" :d="TIER_SHAPE.high" fill="currentColor" />
    <path v-else d="M3 6h6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
  </svg>
</template>
