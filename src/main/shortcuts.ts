import { features } from './windows'
import { app, shell } from 'electron'
import { existsSync, statSync } from 'fs'
import { join } from 'path'
import type { AppActionResult } from '../shared/types'
import { WINDOWS_SHORTCUTS } from '../shared/shortcuts'
import { launchDetached, SYSTEM32 } from './shell'

function expandEnv(value: string): string {
  return value.replace(/%([^%]+)%/g, (_match, name: string) => process.env[name] ?? '')
}

export async function openShortcut(id: string): Promise<AppActionResult> {
  const shortcut = WINDOWS_SHORTCUTS.find((item) => item.id === id)
  if (!shortcut) return { ok: false, message: 'Unknown Windows shortcut.' }

  try {
    if (shortcut.kind === 'settings') {
      await shell.openExternal(shortcut.target)
      return { ok: true, message: `Opened ${shortcut.label}.` }
    }

    if (shortcut.kind === 'folder') {
      const folder = id.slice('folder-'.length)
      const target = folder === 'downloads' || folder === 'desktop' || folder === 'documents'
        ? app.getPath(folder) : expandEnv(shortcut.target)
      if (!statSync(target, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, message: 'That folder does not exist.' }
      const error = await shell.openPath(target)
      return error ? { ok: false, message: error } : { ok: true, message: `Opened ${shortcut.label}.` }
    }

    if (shortcut.kind === 'msc') {
      const target = join(SYSTEM32, shortcut.target)
      if (!existsSync(target)) return { ok: false, message: `${shortcut.label} is not available on this edition.` }
      await launchDetached(join(SYSTEM32, 'mmc.exe'), [target])
      return { ok: true, message: `Opened ${shortcut.label}.` }
    }

    if (shortcut.kind === 'control') {
      await launchDetached(join(SYSTEM32, 'control.exe'), [shortcut.target])
      return { ok: true, message: `Opened ${shortcut.label}.` }
    }

    let target = join(SYSTEM32, shortcut.target)
    if (shortcut.target === 'msdt.exe' && (features.modernTroubleshooting || !existsSync(target))) {
      await shell.openExternal('ms-settings:troubleshoot')
      return { ok: true, message: 'Choose the troubleshooter in Windows Settings.' }
    }
    if (shortcut.target === 'regedit.exe' && !existsSync(target)) {
      target = join(SYSTEM32, '..', shortcut.target)
    }
    if (!existsSync(target)) return { ok: false, message: `${shortcut.label} is not available.` }
    await launchDetached(target, shortcut.args ?? [])
    return { ok: true, message: `Opened ${shortcut.label}.` }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not open that tool.'
    }
  }
}
