<script setup lang="ts">
import type { ProjectCardData } from '@/lib/overviewFleet'
import ProjectCard from '@/components/ProjectCard.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { EMPTY_TEXT, ERROR_TEXT } from '@/lib/overviewProjects'

// The Projects section of the Overview. The server returns active projects only, so every
// card received is shown.
defineProps<{
  projects: ProjectCardData[]
  loading: boolean
  loaded: boolean
  failed: boolean
  isAdmin: boolean
}>()

// One legend for the strip of every card. Each swatch matches a fill in lib/projectStrip.ts.
const LEGEND = [
  { label: 'Up', swatch: 'bg-stripup' },
  { label: 'Deploy or restart', swatch: 'bg-primary' },
  { label: 'Flagged', swatch: 'bg-amber' },
  { label: 'Down', swatch: 'bg-red' },
  { label: 'No data', swatch: 'bg-track' },
]

const note = 'rounded-xl border border-border p-4 text-[13px] text-muted-foreground'
</script>

<template>
  <section aria-labelledby="projects-title" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 id="projects-title" class="text-[15px] font-semibold">Projects</h2>
      <span class="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <span v-if="loaded" class="text-xs text-muted-foreground">{{ projects.length }} active</span>
        <a
          v-if="isAdmin"
          href="#settings"
          class="inline-flex items-center rounded-md border border-dashed border-input px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-chip hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring pointer-coarse:min-h-11 max-sm:min-h-11"
        >+ Add a project</a>
      </span>
    </div>
    <ul v-if="loaded && projects.length > 0" class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend for the 24 hour strip of each project">
      <li class="text-muted-foreground">Strip, last 24 hours:</li>
      <li v-for="item in LEGEND" :key="item.label" class="flex items-center gap-1.5">
        <span class="h-3 w-1 rounded-[1px]" :class="item.swatch" aria-hidden="true" />{{ item.label }}
      </li>
    </ul>

    <div v-if="loading && !loaded" class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <Skeleton v-for="n in 2" :key="n" class="h-[190px] rounded-xl" />
    </div>
    <p v-else-if="failed && !loaded" :class="note" role="status">{{ ERROR_TEXT }}</p>
    <template v-else>
      <p v-if="failed" class="text-xs text-muted-foreground" role="status">Could not refresh. Showing the last loaded values.</p>
      <p v-if="projects.length === 0" :class="note" role="status">{{ EMPTY_TEXT }}</p>
      <div v-if="projects.length > 0" class="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <ProjectCard v-for="p in projects" :key="p.key" :data="p" />
      </div>
    </template>
  </section>
</template>
