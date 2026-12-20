import { useSyncExternalStore } from 'react'
import type { MemorySnapshot } from '../../../shared/types'

// Keep chart history across navigation without re-rendering the entire application.
let series: MemorySnapshot[] = []
const listeners = new Set<() => void>()

export function recordMemory(sample: MemorySnapshot): void {
  if (series.at(-1)?.timestamp === sample.timestamp) return
  series = [...series.slice(-89), sample]
  for (const notify of listeners) notify()
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

const current = (): MemorySnapshot[] => series
export function useMemoryFeed(): MemorySnapshot[] {
  return useSyncExternalStore(subscribe, current)
}
