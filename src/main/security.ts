import { execFileSync } from 'child_process'
import { app, shell } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'

const ALLOWED_EXTERNAL_HOSTS = new Set(['learn.microsoft.com', 'download.sysinternals.com'])
const RENDERER_URL = pathToFileURL(join(__dirname, '..', 'renderer', 'index.html')).href

export function developmentUrl(): string | undefined {
  const value = process.env.ELECTRON_RENDERER_URL
  if (app.isPackaged || !value) return
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol) && url.port &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        !url.username && !url.password) return url.href
  } catch {
    // Invalid development URLs must never be loaded.
  }
}

/**
 * Checks for an elevated Windows token without loading a native addon.
 * fltmc is a small built-in that fails fast for standard users.
 */
export function isElevated(): boolean {
  if (process.platform !== 'win32') return true

  try {
    execFileSync(
      `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32\\fltmc.exe`,
      [],
      { stdio: 'ignore', windowsHide: true, timeout: 3000 }
    )
    return true
  } catch {
    return false
  }
}

export function isAllowedExternalUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      ALLOWED_EXTERNAL_HOSTS.has(url.hostname.toLowerCase())
    )
  } catch {
    return false
  }
}

export async function openExternalSafe(value: string): Promise<void> {
  if (!isAllowedExternalUrl(value)) {
    throw new Error('That external link is not allowed.')
  }
  await shell.openExternal(value)
}

export function isTrustedSenderUrl(value: string): boolean {
  if (!value) return false

  try {
    const url = new URL(value)
    url.hash = ''
    const expected = new URL(developmentUrl() ?? RENDERER_URL)
    expected.hash = ''
    return url.href === expected.href
  } catch {
    return false
  }
}
