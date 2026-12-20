const GB = 1024 ** 3

export function formatBytes(bytes?: number | null, decimals = 1): string {
  if (bytes == null || !Number.isFinite(bytes)) return '—'
  if (bytes < 1024 ** 2) return `${Math.max(0, bytes / 1024).toFixed(0)} KB`
  if (bytes < GB) return `${(bytes / 1024 ** 2).toFixed(decimals)} MB`
  return `${(bytes / GB).toFixed(decimals)} GB`
}

export function formatPercent(value?: number | null, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${value.toFixed(decimals)}%`
}

export function formatDuration(ms?: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes}m ${seconds}s`
}

const timestampFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
})
const clockFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit', minute: '2-digit', second: '2-digit'
})

export function formatTimestamp(timestamp?: number | null): string {
  if (!timestamp) return '—'
  return timestampFormat.format(timestamp)
}

export function formatClock(timestamp: number): string {
  return clockFormat.format(timestamp)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function gb(bytes?: number | null): number {
  return bytes == null ? 0 : bytes / GB
}
