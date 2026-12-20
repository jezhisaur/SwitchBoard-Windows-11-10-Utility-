import { windowsHelper } from './windowsHelper'
import { features } from './windows'
import { execFile } from 'child_process'
import type { ChildProcess } from 'child_process'
import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron'
import type { Theme } from '../shared/types'

const TRANSPARENT = '#00000000'

const BACKGROUND: Record<Theme, string> = {
  standard: TRANSPARENT,
  light: TRANSPARENT,
  dark: TRANSPARENT,
  acrylic: features.material ? TRANSPARENT : '#0A0C0E'
}

let cornerProcess: ChildProcess | null = null
let cornerState: { window: BrowserWindow; enabled: boolean } | null = null

export function themeWindowOptions(
  theme: Theme
): Pick<BrowserWindowConstructorOptions, 'backgroundColor' | 'backgroundMaterial'> {
  return {
    backgroundColor: BACKGROUND[theme],
    ...(features.material ? { backgroundMaterial: 'none' as const } : {})
  }
}

/**
 * Native acrylic paints the whole rectangular window, including the corners
 * that CSS leaves transparent. Windows 11 can round the real window instead,
 * which clips the material cleanly. The DWM attributes have no effect on older
 * Windows builds, where the CSS rounding remains in charge.
 */
export function applyNativeWindowCorners(window: BrowserWindow, enabled: boolean): void {
  if (process.platform !== 'win32' || !features.corners) return
  if (cornerState?.window === window && cornerState.enabled === enabled) return
  cornerState = { window, enabled }

  try {
    const handle = window.getNativeWindowHandle()
    const hwnd =
      handle.length >= 8
        ? handle.readBigUInt64LE().toString()
        : String(handle.readUInt32LE())

    // A rapid theme switch should not let an older call win the race.
    if (cornerProcess && !cornerProcess.killed) {
      cornerProcess.kill()
    }

    const child = execFile(
      windowsHelper(),
      ['corners', hwnd, enabled ? '1' : '0'],
      { windowsHide: true, timeout: 8000 },
      () => {
        if (cornerProcess === child) cornerProcess = null
      }
    )
    cornerProcess = child
  } catch {
    // Window styling is cosmetic; never let it interrupt a theme change.
    cornerState = null
  }
}

let themeTimer: NodeJS.Timeout | undefined

export function pauseWindowTheme(): void {
  clearTimeout(themeTimer)
  cornerState = null
}

export function activateWindowTheme(window: BrowserWindow, theme: Theme, restored = false): void {
  clearTimeout(themeTimer)
  // Windows may discard the DWM backdrop while the native window is hidden.
  if (restored && theme === 'acrylic' && features.material) {
    window.setBackgroundColor('#0A0C0E')
    try { window.setBackgroundMaterial('none') } catch { /* Use the opaque fallback. */ }
  }
  themeTimer = setTimeout(() => applyWindowTheme(window, theme), 120)
}

export function applyWindowTheme(window: BrowserWindow | null, theme: Theme): void {
  clearTimeout(themeTimer)
  if (!window || window.isDestroyed()) return

  try {
    if (!features.material) {
      window.setBackgroundColor(BACKGROUND[theme])
      return
    }
    if (theme === 'acrylic') {
      // Prime DWM with an opaque frame before enabling the material. This is
      // more reliable on first launch than setting acrylic on a fully
      // transparent window that has not been activated yet.
      window.setBackgroundColor('#0A0C0E')
      window.setBackgroundMaterial('acrylic')
      themeTimer = setTimeout(() => {
        if (!window.isDestroyed()) {
          try {
            window.setBackgroundColor(TRANSPARENT)
            window.webContents.invalidate()
          } catch {
            // Ignore a window that closed while the material was settling.
          }
        }
      }, 40)
      applyNativeWindowCorners(window, true)
      return
    }

    window.setBackgroundMaterial('none')
    window.setBackgroundColor(TRANSPARENT)
    applyNativeWindowCorners(window, false)
  } catch {
    // Native acrylic is unavailable on older Windows builds; the CSS theme still applies.
  }
}
