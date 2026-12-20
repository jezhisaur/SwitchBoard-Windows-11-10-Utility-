import { memo, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  FolderOpen,
  Package,
  RefreshCw,
  Search,
  Trash2
} from 'lucide-react'
import type { AppManagerData, InstalledApp } from '../../../shared/types'
import { useProgress } from '../lib/progress'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { InlineNotice, MetricTile, ToolEmpty, ToolSection } from './tools/ToolUi'

function AppsPageImpl(): JSX.Element {
  const progress = useProgress()
  const [data, setData] = useState<AppManagerData | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState('')
  const [armedId, setArmedId] = useState('')
  const [message, setMessage] = useState('')
  const [updatesOnly, setUpdatesOnly] = useState(false)

  const load = async (checkUpdates: boolean, force = false): Promise<void> => {
    const taskId = progress.start(checkUpdates ? 'Checking installed apps and updates…' : 'Reading installed apps…')
    setArmedId('')
    setLoading(true)
    setMessage('')
    try {
      setData(await window.api.listApps(checkUpdates, force))
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not read installed apps.')
    } finally {
      setLoading(false)
      progress.finish(taskId)
    }
  }

  useEffect(() => {
    void load(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const summary = useMemo(() => {
    let user = 0, system = 0, updates = 0
    const search = data?.apps.map(app => {
      if (app.scope === 'user') user++
      if (app.scope === 'system') system++
      if (app.update) updates++
      return [app.name, app.publisher, app.version, app.installLocation].join(' ').toLowerCase()
    }) ?? []
    return { search, user, system, updates }
  }, [data])
  const visible = useMemo(() => {
    if (!data) return []
    const needle = query.trim().toLowerCase()
    if (!needle && !updatesOnly) return data.apps
    return data.apps.filter((app, i) =>
      (!updatesOnly || app.update) && summary.search[i].includes(needle))
  }, [data, query, updatesOnly, summary])

  const openFolder = async (app: InstalledApp): Promise<void> => {
    const taskId = progress.start(`Opening ${app.name} folder…`)
    setBusyId(app.id)
    setMessage('')
    try {
      const result = await window.api.openAppFolder(app.id)
      if (!result.ok) setMessage(result.message)
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not open the install folder.')
    } finally {
      setBusyId('')
      progress.finish(taskId)
    }
  }

  const uninstall = async (app: InstalledApp): Promise<void> => {
    if (armedId !== app.id) {
      setArmedId(app.id)
      return
    }
    setArmedId('')
    const taskId = progress.start(`Launching ${app.name} uninstaller…`)
    setBusyId(app.id)
    setMessage('')
    try {
      const result = await window.api.uninstallApp(app.id)
      setMessage(result.message)
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Could not launch the uninstaller.')
    } finally {
      setBusyId('')
      progress.finish(taskId)
    }
  }

  const { updates } = summary

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="Toolbox · System"
        title="App manager"
        subtitle="Search installed applications, open their folders, launch uninstallers and optionally check winget updates."
      >
        <Button variant="secondary" size="sm" loading={loading} onClick={() => void load(false, true)}>
          <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Refresh
        </Button>
        <Button variant="secondary" size="sm" loading={loading} onClick={() => void load(true)}>
          <ArrowUpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
          Check updates
        </Button>
      </PageHeader>

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MetricTile label="Applications" value={data ? String(data.apps.length) : '—'} detail="Registry entries" icon={Package} />
        <MetricTile
          label="User scope"
          value={data ? String(summary.user) : '—'}
          detail="Current account"
          icon={Package}
        />
        <MetricTile
          label="System scope"
          value={data ? String(summary.system) : '—'}
          detail="All users"
          icon={Package}
        />
        <MetricTile label="Updates" value={data ? String(updates) : '—'} detail="Winget available" icon={ArrowUpCircle} />
      </div>

      <ToolSection
        title="Installed applications"
        description="User apps launch their registered uninstallers through Explorer. System uninstallers run with administrator rights."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[10.5px] text-muted">
              <input
                type="checkbox"
                checked={updatesOnly}
                onChange={(event) => setUpdatesOnly(event.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              Updates only
            </label>
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" strokeWidth={1.75} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search apps…"
                className="h-8 w-[220px] rounded-md border border-[var(--line-5)] bg-[var(--overlay-2)] pl-8 pr-2.5 text-[11.5px] text-ink outline-none placeholder:text-faint focus:border-[var(--line-8)]"
              />
            </label>
          </div>
        }
      >
        {message ? (
          <div className="mb-3 rounded-md border border-[var(--line-3)] bg-[var(--overlay-2)] px-3 py-2 text-[11px] text-muted">
            {message}
          </div>
        ) : null}
        {loading && !data ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="skeleton h-14 rounded-md" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <ToolEmpty
            icon={Package}
            title={updatesOnly ? 'No updates found' : 'No matching applications'}
            detail={updatesOnly ? 'Check updates with winget, or clear the updates-only filter.' : 'Try a different search term.'}
          />
        ) : (
          <div className="max-h-[620px] space-y-[6px] overflow-auto scroll-thin pr-1">
            {visible.map((app) => (
              <AppRow
                key={app.id}
                app={app}
                busy={busyId === app.id}
                armed={armedId === app.id}
                onOpen={() => void openFolder(app)}
                onUninstall={() => void uninstall(app)}
              />
            ))}
          </div>
        )}
      </ToolSection>

      {data && data.updates.length > 0 ? (
        <div className="mt-3">
          <ToolSection
            title="Winget updates"
            description={`${data.updates.length} package updates reported by winget. Switchboard does not install them for you.`}
          >
            <div className="max-h-[320px] overflow-auto scroll-thin rounded-md border border-[var(--line-2)]">
              <div className="grid grid-cols-[1fr_1fr_90px_90px] bg-[var(--overlay-2)] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.06em] text-faint">
                <span>Name</span>
                <span>Package</span>
                <span className="text-right">Current</span>
                <span className="text-right">Available</span>
              </div>
              {data.updates.map((update) => (
                <div
                  key={`${update.id}-${update.availableVersion}`}
                  className="grid grid-cols-[1fr_1fr_90px_90px] items-center border-t border-[var(--line-1)] px-3 py-1.5"
                >
                  <span className="truncate text-[10.5px] text-muted" title={update.name}>
                    {update.name}
                  </span>
                  <span className="truncate font-mono text-[10px] text-faint" title={update.id}>
                    {update.id}
                  </span>
                  <span className="tabular text-right font-mono text-[10px] text-faint">
                    {update.currentVersion}
                  </span>
                  <span className="tabular text-right font-mono text-[10px] text-signal">
                    {update.availableVersion}
                  </span>
                </div>
              ))}
            </div>
          </ToolSection>
        </div>
      ) : null}

      {data?.errors.length ? (
        <div className="mt-3">
          <InlineNotice tone="warning">
            {data.errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </InlineNotice>
        </div>
      ) : null}
      <div className="mt-3 rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3.5 py-2.5 text-[11px] leading-relaxed text-muted">
        Update checking uses winget when it is installed. Switchboard does not install updates automatically;
        it only reports the versions winget advertises.
      </div>
    </div>
  )
}

function AppRow({
  app,
  busy,
  armed,
  onOpen,
  onUninstall
}: {
  app: InstalledApp
  busy: boolean
  armed: boolean
  onOpen: () => void
  onUninstall: () => void
}): JSX.Element {
  return (
    <div className="large-list-row rounded-md border border-[var(--line-2)] bg-[var(--overlay-1)] px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[12.5px] font-medium text-ink">{app.name}</p>
            <span className="rounded border border-[var(--line-4)] bg-[var(--overlay-2)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-faint">
              {app.scope}
            </span>
            {app.update ? (
              <span className="inline-flex items-center gap-1 rounded border border-signal/25 bg-signal/[0.06] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.05em] text-signal">
                <ArrowUpCircle className="h-2.5 w-2.5" strokeWidth={2} />
                {app.update}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[10.5px] text-faint">
            {app.publisher || 'Unknown publisher'} · {app.version || 'No version'}
          </p>
          <p className="mt-0.5 truncate font-mono text-[10px] text-faint" title={app.installLocation}>
            {app.installLocation || 'No install folder registered'}
          </p>
        </div>
        <Button variant="subtle" size="sm" loading={busy} onClick={onOpen} disabled={!app.installLocation}>
          <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
          Folder
        </Button>
        <Button
          variant={armed ? 'danger' : 'secondary'}
          size="sm"
          loading={busy}
          disabled={!app.uninstallString && !app.quietUninstallString}
          onClick={onUninstall}
        >
          {armed ? <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} /> : <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />}
          {armed ? 'Confirm' : 'Uninstall'}
        </Button>
      </div>
    </div>
  )
}

export const AppsPage = memo(AppsPageImpl)
