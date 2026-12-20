import { scheduleAppUpdate, cancelAppUpdate } from './appUpdates'
import { stopProcesses } from './processes'
import { windowSize } from './windows'
import { app, BrowserWindow, dialog, session, screen, Menu, Tray, nativeImage } from 'electron'
import { cpSync, existsSync, mkdirSync, readdirSync } from 'fs'
import { join } from 'path'
import { registerIpc } from './ipc'
import { startMemoryMonitor, stopMemoryMonitor } from './memory'
import { getSettings } from './store'
import { cleanupRamMapUpdateTemp } from './rammap-updates'
import { restoreStartupBackup } from './startup'
import { developmentUrl, isAllowedExternalUrl, isElevated, openExternalSafe } from './security'
import { applyNativeWindowCorners, activateWindowTheme, pauseWindowTheme, themeWindowOptions } from './theme'
import { stopHardwareMonitor } from './hardware'
import { logError, logInfo } from './logger'

app.setName('Switchboard')
app.setAppUserModelId('com.flynn.switchboard')
app.enableSandbox()

const appDataRoot = app.getPath('appData')
const defaultSwitchboardData = join(appDataRoot, 'Switchboard')
const configuredUserData = app.getPath('userData')
const hasExplicitUserData = process.argv.some(
  (arg) => arg === '--user-data-dir' || arg.startsWith('--user-data-dir=')
)
const usingDefaultUserData = !hasExplicitUserData
const switchboardData = usingDefaultUserData ? defaultSwitchboardData : configuredUserData
const legacyData = join(appDataRoot, 'RamUtil')
if (usingDefaultUserData) app.setPath('userData', switchboardData)

const LEGACY_DATA_ITEMS = [
  'settings.json',
  'history.json',
  'startup-backup.json',
  'startup-disabled',
  'workspaces.json',
  'rename-undo.json',
  'rammap',
  'logs'
]

function migrateLegacyData(): void {
  if (!existsSync(legacyData)) return
  try {
    mkdirSync(switchboardData, { recursive: true })
    for (const item of LEGACY_DATA_ITEMS) {
      const source = join(legacyData, item)
      const target = join(switchboardData, item)
      if (!existsSync(source) || existsSync(target)) continue
      cpSync(source, target, { recursive: true, force: false })
    }
    logInfo('migration', 'Copied legacy RamUtil data into the Switchboard profile.')
  } catch (error) {
    logError('migration', error)
  }
}

if (app.isPackaged && usingDefaultUserData) migrateLegacyData()

// Decide before Electron initializes Chromium. Native DWM materials remain independent.
if (process.platform === 'win32' && !getSettings().hardwareAcceleration) app.disableHardwareAcceleration()

process.on('uncaughtException', (error) => logError('uncaughtException', error))
process.on('unhandledRejection', (reason) => logError('unhandledRejection', reason))
app.on('child-process-gone', (_event, details) => {
  logError('child-process-gone', JSON.stringify(details))
})

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let monitorStarted = false
let monitorTimer: NodeJS.Timeout | null = null

const getWindow = (): BrowserWindow | null => mainWindow

function installSecurityPolicy(): void {
  const csp = app.isPackaged
    ? "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none';"
    : "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws://localhost:* http://localhost:*; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none';"

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    })
  })

  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })
}

function removeTray(): void {
  const previous = tray
  tray = null
  if (previous && !previous.isDestroyed()) previous.destroy()
}

function showMainWindow(): void {
  const window = mainWindow
  if (!window || window.isDestroyed()) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
  resumeMonitoring()
}

function minimizeToTray(): void {
  pauseMonitoring()
  if (!mainWindow || process.platform !== 'win32' || tray) return
  try {
    const icon = nativeImage.createFromPath(app.isPackaged
      ? join(process.resourcesPath, 'tray.ico')
      : join(__dirname, '../../build/icon.ico'))
    if (icon.isEmpty()) throw new Error('Missing tray icon')
    tray = new Tray(icon)
    tray.setToolTip('Switchboard')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Switchboard', click: showMainWindow },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() }
    ]))
    tray.on('click', showMainWindow)
    mainWindow.hide()
  } catch (error) {
    // Keep the normal taskbar entry accessible if tray setup fails.
    removeTray()
    logError('tray', error)
  }
}

function pauseMonitoring(): void {
  pauseWindowTheme()
  if (monitorTimer) clearTimeout(monitorTimer)
  monitorTimer = null
  monitorStarted = false
  stopMemoryMonitor()
  stopProcesses()
  stopHardwareMonitor()
  mainWindow?.webContents.send('window:minimized', true)
}

function resumeMonitoring(): void {
  if (!mainWindow?.isVisible() || mainWindow.isMinimized()) return
  if (tray && getSettings().theme === 'acrylic') activateWindowTheme(mainWindow, 'acrylic', true)
  removeTray()
  if (monitorStarted || monitorTimer) return
  mainWindow.webContents.send('window:minimized', false)
  scheduleMonitorStart()
}

function startMonitorOnce(): void {
  if (monitorStarted || !mainWindow?.isVisible() || mainWindow.isMinimized()) return
  monitorStarted = true
  startMemoryMonitor(getWindow, getSettings().refreshMs)
}

function scheduleMonitorStart(): void {
  if (monitorStarted || monitorTimer) return
  monitorTimer = setTimeout(() => {
    monitorTimer = null
    startMonitorOnce()
  }, 50)
  monitorTimer.unref()
}

function createWindow(): void {
  const icon = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(__dirname, '../../resources/icon.png')
  const theme = getSettings().theme

  mainWindow = new BrowserWindow({
    ...windowSize(screen.getPrimaryDisplay().workAreaSize),
    show: false,
    frame: false,
    transparent: true,
    roundedCorners: true,
    ...themeWindowOptions(theme),
    title: 'Switchboard',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      spellcheck: false,
      safeDialogs: true,
      navigateOnDragDrop: false,
      devTools: !app.isPackaged,
      backgroundThrottling: true,
      v8CacheOptions: 'code'
    }
  })

  mainWindow.removeMenu()

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && theme === 'acrylic') {
      // Start the native corner clip before the window appears so the acrylic
      // backdrop does not flash a square corner while PowerShell compiles.
      applyNativeWindowCorners(mainWindow, true)
    }
    mainWindow?.show()
    mainWindow?.focus()
    if (mainWindow) activateWindowTheme(mainWindow, getSettings().theme)
    resumeMonitoring()
  })

  mainWindow.on('minimize', minimizeToTray)
  mainWindow.on('restore', resumeMonitoring)
  mainWindow.on('hide', pauseMonitoring)
  mainWindow.on('show', resumeMonitoring)

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true)
  })

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false)
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    removeTray()
    pauseMonitoring()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void openExternalSafe(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) event.preventDefault()
  })

  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  mainWindow.webContents.on('did-start-loading', stopProcesses)
  mainWindow.webContents.on('render-process-gone', stopProcesses)
  let rendererRecoveries = 0
  mainWindow.webContents.on('did-finish-load', () => {
    rendererRecoveries = 0
    logInfo('renderer', 'Renderer loaded.')
  })

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logError('renderer-gone', JSON.stringify(details))
    if (details.reason === 'clean-exit' || !mainWindow) return
    if (rendererRecoveries >= 2) return
    rendererRecoveries += 1
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload()
    }, 600)
  })

  mainWindow.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    logError('renderer-load', `${code} ${description} ${url}`)
    if (!isMainFrame || code === -3 || !mainWindow || rendererRecoveries >= 2) return
    rendererRecoveries += 1
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload()
    }, 800)
  })

  mainWindow.webContents.on('unresponsive', () => {
    logError('renderer', 'Window became unresponsive.')
  })

  mainWindow.webContents.on('responsive', () => {
    logInfo('renderer', 'Window responded again.')
  })

  const devUrl = developmentUrl()
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

const elevated = isElevated()
const restoreStartup = process.argv.includes('--switchboard-restore-startup')

if (restoreStartup) {
  app
    .whenReady()
    .then(async () => {
      const startup = await restoreStartupBackup()
      app.exit(startup.ok ? 0 : 1)
    })
    .catch(() => app.exit(1))
} else if (app.isPackaged && !elevated) {
  app
    .whenReady()
    .then(() => {
      dialog.showErrorBox(
        'Administrator access required',
        'Switchboard must run as administrator. Right-click Switchboard and choose “Run as administrator”.'
      )
      app.exit(1)
    })
    .catch(() => app.exit(1))
} else {
  const singleInstance = app.requestSingleInstanceLock()

  if (!singleInstance) {
    app.quit()
  } else {
    app.on('second-instance', showMainWindow)

    app.whenReady().then(() => {
      logInfo('app', `Starting Switchboard ${app.getVersion()}.`)
      installSecurityPolicy()
      registerIpc(getWindow)
      createWindow()
      scheduleAppUpdate(getWindow)
      void cleanupRamMapUpdateTemp()

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
      })
    })

    app.on('before-quit', () => {
      cancelAppUpdate()
      removeTray()
      pauseMonitoring()
    })

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') app.quit()
    })
  }
}
