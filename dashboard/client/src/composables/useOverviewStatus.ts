import type { OverviewStatus } from '@/lib/overviewStatus'
import { computed, onMounted, onUnmounted, ref } from 'vue'

// One shared status so the Overview and the sidebar show the same result. The Overview publishes it;
// this file fetches nothing. A status older than MAX_AGE_MS is treated as not known, so the sidebar
// does not keep showing a result after the Overview has stopped updating it.
const MAX_AGE_MS = 90_000
const TICK_MS = 15_000

const published = ref<{ status: OverviewStatus, at: number } | null>(null)
const now = ref(Date.now())

export function publishOverviewStatus(status: OverviewStatus) {
  published.value = { status, at: Date.now() }
  now.value = Date.now()
}

export function useOverviewStatus() {
  let timer: number | undefined
  onMounted(() => {
    now.value = Date.now()
    timer = window.setInterval(() => { now.value = Date.now() }, TICK_MS)
  })
  onUnmounted(() => window.clearInterval(timer))
  return computed(() => {
    const p = published.value
    return p && now.value - p.at < MAX_AGE_MS ? p.status : null
  })
}
