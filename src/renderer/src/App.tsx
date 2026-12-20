import { recordMemory } from './lib/memoryFeed'
import { lazy, startTransition, Suspense, useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type {
  ActionRecord,
  AppInfo,
  RamAction,
  RamMapStatus,
  RamMapUpdateInfo,
  Settings,
  ShaderCacheInfo
} from '../../shared/types'
import type { Page } from './lib/navigation'
import { formatBytes } from './lib/format'
import { applyTheme } from './lib/theme'
import { useProgress } from './lib/progress'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { Dashboard } from './components/Dashboard'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ToastStack, type ToastItem } from './components/Toast'
import { Button } from './components/ui/Button'
import logoUrl from './assets/logo.svg?url'

const ConfirmDialog = lazy(() =>
  import('./components/ConfirmDialog').then(module => ({ default: module.ConfirmDialog }))
)
const RamMapUpdateDialog = lazy(() =>
  import('./components/RamMapUpdateDialog').then(module => ({ default: module.RamMapUpdateDialog }))
)
const ActionsPage = lazy(() =>
  import('./components/ActionsPage').then((module) => ({ default: module.ActionsPage }))
)
const ProcessesPage = lazy(() =>
  import('./components/ProcessesPage').then((module) => ({ default: module.ProcessesPage }))
)
const ShaderCachePage = lazy(() =>
  import('./components/ShaderCachePage').then((module) => ({ default: module.ShaderCachePage }))
)
const HistoryPage = lazy(() =>
  import('./components/HistoryPage').then((module) => ({ default: module.HistoryPage }))
)
const SettingsPage = lazy(() =>
  import('./components/SettingsPage').then((module) => ({ default: module.SettingsPage }))
)
const ActivationPage = lazy(() =>
  import('./components/ActivationPage').then((module) => ({ default: module.ActivationPage }))
)
const SystemPage = lazy(() =>
  import('./components/SystemPage').then((module) => ({ default: module.SystemPage }))
)
const ToolboxPage = lazy(() =>
  import('./components/ToolboxPage').then((module) => ({ default: module.ToolboxPage }))
)
const StartupPage = lazy(() =>
  import('./components/StartupPage').then((module) => ({ default: module.StartupPage }))
)
const NetworkPage = lazy(() =>
  import('./components/NetworkPage').then((module) => ({ default: module.NetworkPage }))
)
const StoragePage = lazy(() =>
  import('./components/StoragePage').then((module) => ({ default: module.StoragePage }))
)
const ShortcutsPage = lazy(() =>
  import('./components/ShortcutsPage').then((module) => ({ default: module.ShortcutsPage }))
)
const FileToolkitPage = lazy(() =>
  import('./components/FileToolkitPage').then((module) => ({ default: module.FileToolkitPage }))
)
const AppsPage = lazy(() =>
  import('./components/AppsPage').then((module) => ({ default: module.AppsPage }))
)
const WorkspacesPage = lazy(() =>
  import('./components/WorkspacesPage').then((module) => ({ default: module.WorkspacesPage }))
)

export default function App({ initialSettings }: { initialSettings: Settings | null }): JSX.Element {
  const [page, selectPage] = useState<Page>('dashboard')
  const setPage = useCallback((next: Page) => startTransition(() => selectPage(next)), [])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [status, setStatus] = useState<RamMapStatus | null>(null)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [history, setHistory] = useState<ActionRecord[]>([])
  const [shaderInfo, setShaderInfo] = useState<ShaderCacheInfo | null>(null)
  const [shaderLoading, setShaderLoading] = useState(false)
  const [shaderClearing, setShaderClearing] = useState(false)
  const [confirmAction, setConfirmAction] = useState<RamAction | null>(null)
  const [running, setRunning] = useState(false)
  const [ramMapUpdate, setRamMapUpdate] = useState<RamMapUpdateInfo | null>(null)
  const [ramMapUpdateBusy, setRamMapUpdateBusy] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const progress = useProgress()

  function pushToast(item: Omit<ToastItem, 'id'>): void {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`
    setToasts((current) => [...current, { ...item, id }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 5200)
  }

  useEffect(() => {
    let disposed = false
    let received = false
    const off = window.api.onMemory((snapshot) => {
      if (disposed) return
      received = true
      recordMemory(snapshot)
    })

    void (async () => {
      try {
        const [settingsResult, appInfoResult, last] = await Promise.all([
          initialSettings ?? window.api.getSettings(),
          window.api.getAppInfo(),
          window.api.getLastMemory()
        ])
        if (disposed) return
        setSettings(settingsResult)
        setAppInfo(appInfoResult)
        if (last && !received) recordMemory(last)
      } catch (error) {
        pushToast({
          kind: 'error',
          title: 'Startup failed',
          message: error instanceof Error ? error.message : 'Could not load Switchboard state.'
        })
      }
    })()

    return () => {
      disposed = true
      off()
    }
  }, [])

  useEffect(() => {
    if (settings) applyTheme(settings.theme)
  }, [settings?.theme])

  useEffect(() => {
    void window.api.window.isMaximized().then((maximized) => {
      document.documentElement.dataset.maximized = String(maximized)
    })
    return window.api.window.onMaximized((maximized) => {
      document.documentElement.dataset.maximized = String(maximized)
    })
  }, [])

  useEffect(() => {
    if (page !== 'history') return
    let active = true
    void window.api.getHistory().then(rows => {
      if (active) setHistory(rows)
    }).catch(() => {
      if (active) pushToast({ kind: 'error', title: 'Could not read history' })
    })
    return () => { active = false }
  }, [page])

  useEffect(() => {
    if (page === 'shaders') void refreshShaderCache()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  useEffect(() => {
    if (!settings) return
    let disposed = false

    // Let the dashboard paint before signature verification and network work.
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const current = await window.api.getRamMapStatus()
          if (disposed) return
          setStatus(current)
          if (settings.rammapPath) return

          if (!current.valid) {
            pushToast({
              kind: 'info',
              title: 'Preparing RAMMap',
              message: 'Downloading the latest Microsoft-signed RAMMap…'
            })
            const provisioned = await window.api.provisionManagedRamMap()
            if (disposed) return

            if (provisioned.ok) {
              const next = await window.api.getRamMapStatus()
              if (disposed) return
              setStatus(next)
              pushToast({
                kind: 'success',
                title: 'RAMMap ready',
                message: next?.version
                  ? `Microsoft-signed v${next.version} is installed.`
                  : provisioned.message
              })
              return
            } else {
              pushToast({
                kind: 'warning',
                title: 'RAMMap unavailable',
                message: 'Check your connection and retry in Settings using Get RAMMap.'
              })
              return
            }
          }

          const info = await window.api.checkRamMapUpdate()
          if (disposed) return

          if (
            info.available &&
            info.latestVersion &&
            info.latestVersion !== settings.rammapSkippedVersion
          ) {
            setRamMapUpdate(info)
          }
        } catch (error) {
          if (!disposed) {
            const message =
              error instanceof Error ? error.message : 'Could not verify the RAMMap engine.'
            setStatus({
              path: '',
              exists: false,
              valid: false,
              eulaAccepted: false,
              source: 'none',
              error: message
            })
            pushToast({
              kind: 'warning',
              title: 'RAMMap check failed',
              message
            })
          }
        }
      })()
    }, 900)

    return () => {
      disposed = true
      window.clearTimeout(timer)
    }
  }, [settings?.rammapPath])

  async function handleCheckRamMapUpdate(): Promise<void> {
    const taskId = progress.start('Checking for RAMMap updates…')
    try {
      if (!status?.valid && !settings?.rammapPath) {
        const result = await window.api.provisionManagedRamMap()
        if (result.status) setStatus(result.status)
        pushToast({
          kind: result.ok ? 'success' : 'warning',
          title: result.ok ? 'RAMMap ready' : 'RAMMap unavailable',
          message: result.message
        })
        return
      }
      const info = await window.api.checkRamMapUpdate(true)
      if (info.error) {
        pushToast({
          kind: 'warning',
          title: 'RAMMap update check failed',
          message: info.error
        })
        return
      }
      if (info.available) {
        setRamMapUpdate(info)
        return
      }
      pushToast({
        kind: 'info',
        title: 'RAMMap is up to date',
        message: `Microsoft-signed v${info.currentVersion || info.latestVersion || '—'} is installed.`
      })
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'RAMMap update check failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      progress.finish(taskId)
    }
  }

  async function handleInstallRamMapUpdate(): Promise<void> {
    const version = ramMapUpdate?.latestVersion
    if (!version) return
    const taskId = progress.start('Installing RAMMap update…')
    setRamMapUpdateBusy(true)
    try {
      const result = await window.api.installRamMapUpdate(version)
      if (result.ok) {
        await refreshStatus()
        setSettings(await window.api.getSettings())
        setRamMapUpdate(null)
        pushToast({ kind: 'success', title: 'RAMMap updated', message: result.message })
      } else {
        setRamMapUpdate(null)
        await refreshStatus()
        pushToast({ kind: 'error', title: 'RAMMap update failed', message: result.message })
      }
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'RAMMap update failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setRamMapUpdateBusy(false)
      progress.finish(taskId)
    }
  }

  async function handleSkipRamMapUpdate(): Promise<void> {
    const version = ramMapUpdate?.latestVersion
    setRamMapUpdate(null)
    if (!version) return
    const taskId = progress.start('Skipping RAMMap update.')
    try {
      const next = await window.api.skipRamMapUpdate(version)
      setSettings(next)
      pushToast({
        kind: 'info',
        title: 'RAMMap update skipped',
        message: 'Switchboard will keep using the current signed version.'
      })
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not save update preference',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      progress.finish(taskId)
    }
  }

  async function refreshStatus(): Promise<RamMapStatus | null> {
    const next = await window.api.getRamMapStatus()
    setStatus(next)
    return next
  }

  async function handleSaveSettings(patch: Partial<Settings>): Promise<void> {
    try {
      const next = await window.api.saveSettings(patch)
      setSettings(next)
      if (patch.rammapPath !== undefined) setRamMapUpdate(null)
      if (patch.dryRun !== undefined) {
        pushToast({
          kind: 'info',
          title: patch.dryRun ? 'Dry run enabled' : 'Dry run disabled',
          message: patch.dryRun
            ? 'Actions will be simulated without running RAMMap or changing memory.'
            : 'Live actions will run with Switchboard’s administrator rights.'
        })
      }
      if (patch.refreshMs !== undefined) {
        pushToast({
          kind: 'info',
          title: 'Sample interval updated',
          message: `Refreshing every ${(next.refreshMs / 1000).toFixed(0)} seconds.`
        })
      }
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not save settings',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }

  async function handleChooseRamMap(): Promise<void> {
    try {
      const path = await window.api.chooseRamMap()
      if (!path) return
      const saved = await window.api.saveSettings({ rammapPath: path })
      setSettings(saved)
      setRamMapUpdate(null)
      const next = await refreshStatus()
      pushToast({
        kind: next?.valid ? 'success' : 'warning',
        title: next?.valid ? 'RAMMap verified' : 'RAMMap needs attention',
        message: next?.valid
          ? `Microsoft signature validated · v${next.version || '—'}`
          : next?.error || 'The selected executable is not a valid Microsoft-signed RAMMap.'
      })
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not select RAMMap',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    }
  }

  async function handleVerify(): Promise<void> {
    const taskId = progress.start('Verifying RAMMap…')
    try {
      const next = await refreshStatus()
      pushToast({
        kind: next?.valid ? 'success' : 'warning',
        title: next?.valid ? 'RAMMap verified' : 'RAMMap not verified',
        message: next?.valid
          ? `Microsoft signature valid · v${next.version || '-'}`
          : next?.error || 'RAMMap could not be validated.'
      })
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Verification failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      progress.finish(taskId)
    }
  }

  function openAction(action: RamAction): void {
    if (!status?.valid) {
      pushToast({
        kind: 'warning',
        title: 'RAMMap not verified',
        message: 'Locate and verify the Microsoft-signed RAMMap executable in Settings first.'
      })
      setPage('settings')
      return
    }
    startTransition(() => setConfirmAction(action))
  }

  async function handleConfirm(acceptEula: boolean): Promise<void> {
    if (!confirmAction || !settings || running) return
    const action = confirmAction
    const taskId = progress.start(`Running ${action.title}…`)
    setRunning(true)
    try {
      const result = await window.api.runAction(action.id, { acceptEula, dryRun: settings.dryRun })
      if (result.status === 'success') {
        const reclaimed =
          result.before && result.after ? result.before.used - result.after.used : 0
        pushToast({
          kind: 'success',
          title: `${action.title} complete`,
          message:
            reclaimed > 0
              ? `Reclaimed ${formatBytes(reclaimed)} in ${(result.durationMs / 1000).toFixed(1)}s.`
              : `Used memory is now ${formatBytes(result.after?.used)}.`
        })
      } else if (result.status === 'dry-run') {
        pushToast({
          kind: 'info',
          title: 'Dry run complete',
          message: result.message || 'No memory was changed.'
        })
      } else if (result.status === 'cancelled') {
        pushToast({
          kind: 'warning',
          title: 'Elevation cancelled',
          message: result.message || 'No action was run.'
        })
      } else {
        pushToast({
          kind: 'error',
          title: `${action.title} failed`,
          message: result.message || 'RAMMap returned an error.'
        })
      }

      if (acceptEula) await refreshStatus()
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Action failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setRunning(false)
      setConfirmAction(null)
      progress.finish(taskId)
    }
  }

  async function refreshShaderCache(force = false): Promise<void> {
    setShaderLoading(true)
    try {
      setShaderInfo(await window.api.getShaderCacheInfo(force))
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not scan shader cache',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setShaderLoading(false)
    }
  }

  async function handleClearShaderCache(): Promise<void> {
    const taskId = progress.start('Deep cleaning shader caches…')
    setShaderClearing(true)
    try {
      const result = await window.api.clearShaderCache()
      pushToast({
        kind: result.ok ? 'success' : 'warning',
        title: result.ok ? 'Shader cache deep-cleaned' : 'Could not clean shader caches',
        message: result.message
      })
      await refreshShaderCache(true)
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not clear shader cache',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setShaderClearing(false)
      progress.finish(taskId)
    }
  }

  async function handleClearHistory(): Promise<void> {
    const taskId = progress.start('Clearing action history.')
    try {
      await window.api.clearHistory()
      setHistory([])
      pushToast({ kind: 'info', title: 'History cleared' })
    } catch (error) {
      pushToast({
        kind: 'error',
        title: 'Could not clear history',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      progress.finish(taskId)
    }
  }

  if (!settings) {
    return (
      <div className="app-bg grid place-items-center">
        <div className="flex flex-col items-center gap-4">
          <img src={logoUrl} alt="" className="h-12 w-12 rounded-[10px]" />
          <div className="text-center">
            <p className="text-[13px] font-semibold tracking-tight text-ink">Switchboard</p>
            <p className="tabular mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-faint">
              Starting telemetry
            </p>
          </div>
          <Loader2 className="h-4 w-4 text-faint spin" />
        </div>
      </div>
    )
  }

  const version = appInfo?.version ?? '1.0.0'
  const currentSettings: Settings = settings

  function renderPage(): JSX.Element {
    switch (page) {
      case 'dashboard':
        return (
          <Dashboard
            status={status}
            settings={currentSettings}
            onAction={openAction}
            onNavigate={setPage}
          />
        )
      case 'actions':
        return (
          <ActionsPage
            status={status}
            settings={currentSettings}
            onAction={openAction}
            onNavigate={setPage}
          />
        )
      case 'processes':
        return <ProcessesPage />
      case 'shaders':
        return (
          <ShaderCachePage
            info={shaderInfo}
            loading={shaderLoading}
            clearing={shaderClearing}
            onRefresh={() => refreshShaderCache(true)}
            onClear={handleClearShaderCache}
          />
        )
      case 'history':
        return <HistoryPage history={history} onClear={handleClearHistory} />
      case 'settings':
        return (
          <SettingsPage
            settings={currentSettings}
            status={status}
            appInfo={appInfo}
            onSave={handleSaveSettings}
            onChooseRamMap={handleChooseRamMap}
            onVerify={handleVerify}
            onCheckUpdate={handleCheckRamMapUpdate}
          />
        )
      case 'toolbox':
        return (
          <ToolboxPage
            settings={currentSettings}
            onSave={handleSaveSettings}
            onNavigate={setPage}
          />
        )
      case 'startup':
        return <StartupPage />
      case 'network':
        return <NetworkPage />
      case 'storage':
        return <StoragePage />
      case 'shortcuts':
        return <ShortcutsPage settings={currentSettings} onSave={handleSaveSettings} />
      case 'files':
        return <FileToolkitPage />
      case 'apps':
        return <AppsPage />
      case 'workspaces':
        return <WorkspacesPage />
      case 'activation':
        return <ActivationPage />
      case 'system':
        return <SystemPage />
      default:
        return (
          <div className="max-w-xl">
            <div className="panel rounded-[8px] p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber">
                Navigation error
              </p>
              <h1 className="mt-1 text-[17px] font-semibold tracking-tight text-ink">
                Page not found
              </h1>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Unknown page: <span className="font-mono text-ink">{String(page)}</span>
              </p>
              <Button className="mt-4" variant="primary" size="sm" onClick={() => setPage('dashboard')}>
                Go to Dashboard
              </Button>
            </div>
          </div>
        )
    }
  }

  return (
    <div className="app-bg flex flex-col">
      <TitleBar version={version} />
      <div className="relative z-10 flex min-h-0 flex-1">
        <Sidebar
          page={page}
          onNavigate={setPage}
          status={status}
          favourites={currentSettings.favourites}
        />
        <main className="relative min-w-0 flex-1 overflow-y-auto scroll-thin">
          <div className="mx-auto max-w-[1200px] px-6 py-5">
            <Suspense fallback={<PageFallback />}>
              <div key={page} className="animate-fade-in">
                <ErrorBoundary key={page}>{renderPage()}</ErrorBoundary>
              </div>
            </Suspense>
          </div>
        </main>
      </div>

      <Suspense fallback={null}>
        {confirmAction && <ConfirmDialog
          action={confirmAction}
          running={running}
          status={status}
          settings={currentSettings}
          onClose={() => {
            if (!running) setConfirmAction(null)
          }}
          onConfirm={(acceptEula) => void handleConfirm(acceptEula)}
        />}

        {ramMapUpdate && <RamMapUpdateDialog
          info={ramMapUpdate}
          busy={ramMapUpdateBusy}
          onUpdate={() => void handleInstallRamMapUpdate()}
          onSkip={() => void handleSkipRamMapUpdate()}
        />}
      </Suspense>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))}
      />
    </div>
  )
}

function PageFallback(): JSX.Element {
  return (
    <div className="flex items-center gap-2 py-10 text-[11px] text-faint">
      <Loader2 className="h-3.5 w-3.5 spin" strokeWidth={1.75} />
      Loading…
    </div>
  )
}
