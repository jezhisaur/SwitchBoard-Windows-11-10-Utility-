import { app } from 'electron'
import { randomUUID } from 'crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { ActionRecord, Settings, Theme } from '../shared/types'

const THEMES: Theme[] = ['standard', 'light', 'dark', 'acrylic']

const defaults: Settings = {
  rammapPath: '',
  refreshMs: 2000,
  scanBudgetMs: 25000,
  dryRun: false,
  autoCheckUpdates: true,
  hardwareAcceleration: false,
  eulaAccepted: false,
  rammapSkippedVersion: '',
  theme: 'standard',
  favourites: [],
  shortcutFavourites: []
}

const clampRefresh = (ms: number): number => {
  const value = Number(ms)
  return Number.isFinite(value) ? Math.min(5000, Math.max(1000, Math.round(value))) : 2000
}

const clampScanBudget = (ms: unknown): number => {
  const value = Number(ms)
  return Number.isFinite(value) ? Math.min(120000, Math.max(5000, Math.round(value))) : 25000
}

const dataFile = (name: string): string => join(app.getPath('userData'), name)

function readJson<T>(file: string, fallback: T): T {
  for (const candidate of [file, `${file}.bak`]) {
    try {
      return JSON.parse(readFileSync(candidate, 'utf8')) as T
    } catch {
      // Try the backup, then fall back to the default.
    }
  }
  return fallback
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const temp = file + '.' + randomUUID()
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2), { flag: 'wx' })
    renameSync(temp, file)
  } finally {
    rmSync(temp, { force: true })
  }
  // Old builds could leave recovery copies. Do not resurrect cleared history.
  try {
    rmSync(file + '.bak', { force: true })
  } catch {
    // A locked legacy backup need not fail a completed save.
  }
}

export function getSettings(): Settings {
  const raw = readJson<Partial<Settings>>(dataFile('settings.json'), {})
  const merged = { ...defaults, ...raw }
  if (typeof merged.rammapPath !== 'string') merged.rammapPath = ''
  if (typeof merged.rammapSkippedVersion !== 'string') merged.rammapSkippedVersion = ''
  merged.autoCheckUpdates = merged.autoCheckUpdates !== false
  merged.hardwareAcceleration = merged.hardwareAcceleration === true
  merged.dryRun = merged.dryRun === true
  merged.eulaAccepted = merged.eulaAccepted === true
  merged.refreshMs = clampRefresh(merged.refreshMs)
  merged.scanBudgetMs = clampScanBudget(merged.scanBudgetMs)
  if (!THEMES.includes(merged.theme)) merged.theme = 'standard'
  merged.theme = merged.theme as Theme
  merged.favourites = cleanFavourites(merged.favourites, 16).map(id => id === 'admin' ? 'system' : id)
  merged.shortcutFavourites = cleanFavourites(merged.shortcutFavourites, 32)
  return merged
}

function cleanFavourites(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((item): item is string => typeof item === 'string'))].slice(0, limit)
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch }
  next.refreshMs = clampRefresh(next.refreshMs)
  next.scanBudgetMs = clampScanBudget(next.scanBudgetMs)
  if (!THEMES.includes(next.theme)) next.theme = 'standard'
  next.theme = next.theme as Theme
  next.favourites = cleanFavourites(next.favourites, 16)
  next.shortcutFavourites = cleanFavourites(next.shortcutFavourites, 32)
  writeJson(dataFile('settings.json'), next)
  return next
}

export function getHistory(): ActionRecord[] {
  const raw = readJson<ActionRecord[]>(dataFile('history.json'), [])
  if (!Array.isArray(raw)) return []
  return raw.filter((row) => row && typeof row.id === 'string' &&
    typeof row.actionTitle === 'string' && Number.isFinite(row.durationMs) &&
    Number.isFinite(row.timestamp) && Math.abs(row.timestamp) <= 8640000000000000 &&
    ['success', 'error', 'cancelled', 'dry-run'].includes(row.status) &&
    [row.beforeUsed, row.afterUsed, row.freed, row.exitCode].every(
      (value) => value == null || Number.isFinite(value)
    ) && (row.message == null || typeof row.message === 'string')
  ).slice(0, 100)
}

export function appendHistory(record: ActionRecord): ActionRecord[] {
  const next = [record, ...getHistory()].slice(0, 100)
  writeJson(dataFile('history.json'), next)
  return next
}

export function clearHistory(): void {
  writeJson(dataFile('history.json'), [])
}
