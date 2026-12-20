import { createQueue } from './serialize'
import { app } from 'electron'
import { constants, createReadStream, existsSync, promises as fs } from 'fs'
import { basename, dirname, join, resolve } from 'path'
import { createHash, randomUUID } from 'crypto'
import type {
  SignatureStatus,
  StartupEntry,
  StartupList,
  StartupScope,
  StartupSource,
  StartupToggleResult
} from '../shared/types'
import { runPowerShellJson, runPowerShellText, psQuote } from './shell'

interface RawStartupEntry {
  id: string
  name: string
  command: string
  executable: string | null
  fileName?: string
  publisher: string
  scope: StartupScope
  source: StartupSource
  location: string
  enabled: boolean
  signature: SignatureStatus
  signatureSubject: string
  taskPath?: string
  taskName?: string
}

interface BackupRecord {
  entry: StartupEntry
  registry?: {
    hive: 'HKCU' | 'HKLM'
    keyPath: string
    name: string
    value: string
    valueKind: string
  }
  folder?: {
    originalPath: string
    backupPath: string
  }
  task?: {
    taskPath: string
    taskName: string
  }
}

interface BackupFile {
  disabled: BackupRecord[]
}

const startupFile = (): string => join(app.getPath('userData'), 'startup-backup.json')
const disabledDir = (): string => join(app.getPath('userData'), 'startup-disabled')
const entryCache = new Map<string, StartupEntry>()
const LIST_CACHE_MS = 30000
let listCache: { at: number; value: StartupList } | null = null
const serializeStartup = createQueue()

async function readBackup(): Promise<BackupFile> {
  try {
    const raw = JSON.parse(await fs.readFile(startupFile(), 'utf8')) as BackupFile
    if (!Array.isArray(raw.disabled)) throw new Error('Invalid startup backup.')
    return raw
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { disabled: [] }
    throw error
  }
}

async function writeBackup(value: BackupFile): Promise<void> {
  const target = startupFile()
  const temporary = `${target}.${randomUUID()}.tmp`
  await fs.mkdir(join(app.getPath('userData')), { recursive: true })
  try {
    await fs.writeFile(temporary, JSON.stringify(value, null, 2), 'utf8')
    await fs.rename(temporary, target)
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
}

function normalizeSignature(value: string): SignatureStatus {
  if (value === 'valid' || value === 'invalid' || value === 'unsigned') return value
  return 'unknown'
}

function normalizeEntry(raw: RawStartupEntry): StartupEntry {
  return {
    id: raw.id,
    name: raw.name,
    command: raw.command,
    executable: raw.executable,
    fileName: raw.fileName,
    publisher: raw.publisher,
    scope: raw.scope,
    source: raw.source,
    location: raw.location,
    enabled: raw.enabled,
    signature: normalizeSignature(raw.signature),
    signatureSubject: raw.signatureSubject ?? ''
  }
}

const ENUMERATE_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'

function Get-ExecutablePath([string]$command) {
  if ([string]::IsNullOrWhiteSpace($command)) { return $null }
  $cmd = $command.Trim()
  if ($cmd.StartsWith('"')) {
    $end = $cmd.IndexOf('"', 1)
    if ($end -gt 1) { return [Environment]::ExpandEnvironmentVariables($cmd.Substring(1, $end - 1)) }
  }
  $match = [regex]::Match($cmd, '^(.+?\\.(exe|com|cmd|bat|ps1|dll))(?=\\s|$)', 'IgnoreCase')
  if ($match.Success) { return [Environment]::ExpandEnvironmentVariables($match.Groups[1].Value.Trim('"')) }
  $first = ($cmd -split '\\s+')[0].Trim('"')
  return [Environment]::ExpandEnvironmentVariables($first)
}

# Entries can point to the same executable. Reuse only within this enumeration.
$signatures = @{}
function Get-SigInfo([string]$path) {
  if ([string]::IsNullOrWhiteSpace($path)) { return Read-SigInfo $path }
  if ($signatures.ContainsKey($path)) { return $signatures[$path] }
  $info = Read-SigInfo $path
  $signatures[$path] = $info
  return $info
}
function Read-SigInfo([string]$path) {
  $result = [pscustomobject]@{ status = 'unknown'; subject = '' }
  if ([string]::IsNullOrWhiteSpace($path) -or -not (Test-Path -LiteralPath $path -PathType Leaf)) { return $result }
  try {
    $sig = Get-AuthenticodeSignature -LiteralPath $path
    $status = 'unknown'
    switch ($sig.Status) {
      'Valid' { $status = 'valid' }
      'NotSigned' { $status = 'unsigned' }
      default { $status = 'invalid' }
    }
    $subject = ''
    if ($sig.SignerCertificate) {
      $subject = [string]$sig.SignerCertificate.Subject
      $match = [regex]::Match($subject, 'CN=(?:"([^"]+)"|([^,]+))')
      if ($match.Success) {
        $subject = if ($match.Groups[1].Success) { $match.Groups[1].Value } else { $match.Groups[2].Value }
      }
    }
    if ([string]::IsNullOrWhiteSpace($subject)) {
      $subject = [string](Get-Item -LiteralPath $path).VersionInfo.CompanyName
    }
    $subject = $subject.Trim().Trim('"')
    return [pscustomobject]@{ status = $status; subject = $subject }
  } catch { return $result }
}

$rows = New-Object System.Collections.Generic.List[object]
$runKeys = @(
  [pscustomobject]@{ Hive = 'HKCU'; Scope = 'user'; Key = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run' },
  [pscustomobject]@{ Hive = 'HKLM'; Scope = 'system'; Key = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run' },
  [pscustomobject]@{ Hive = 'HKLM'; Scope = 'system'; Key = 'SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run' }
)

foreach ($entry in $runKeys) {
  $keyPath = if ($entry.Hive -eq 'HKCU') { "HKCU:\\$($entry.Key)" } else { "HKLM:\\$($entry.Key)" }
  $props = Get-ItemProperty -LiteralPath $keyPath
  if ($null -eq $props) { continue }
  $props.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object {
    $command = [string]$_.Value
    $exe = Get-ExecutablePath $command
    $sig = Get-SigInfo $exe
    $rows.Add([pscustomobject]@{
      id = "registry:$($entry.Hive):$($entry.Key):$($_.Name)"
      name = [string]$_.Name
      command = $command
      executable = $exe
      publisher = $sig.subject
      scope = $entry.Scope
      source = 'registry'
      location = "$($entry.Hive)\\$($entry.Key)"
      enabled = $true
      signature = $sig.status
      signatureSubject = $sig.subject
    })
  }
}

$ws = New-Object -ComObject WScript.Shell
$startupDirs = @(
  [pscustomobject]@{ Scope = 'user'; Path = [Environment]::GetFolderPath('Startup') },
  [pscustomobject]@{ Scope = 'system'; Path = [Environment]::GetFolderPath('CommonStartup') }
)
foreach ($dir in $startupDirs) {
  if ([string]::IsNullOrWhiteSpace($dir.Path)) { continue }
  Get-ChildItem -LiteralPath $dir.Path -File | ForEach-Object {
    $file = $_
    $target = $file.FullName
    $arguments = ''
    if ($file.Extension -ieq '.lnk') {
      try {
        $shortcut = $ws.CreateShortcut($file.FullName)
        $target = [string]$shortcut.TargetPath
        $arguments = [string]$shortcut.Arguments
      } catch {}
    }
    $command = if ($arguments) { "$target $arguments" } else { $target }
    $exe = if ($file.Extension -ieq '.url') { $null } else { Get-ExecutablePath $command }
    $sig = Get-SigInfo $exe
    $rows.Add([pscustomobject]@{
      id = "folder:$($dir.Scope):$($file.Name)"
      name = $file.BaseName
      command = $command
      executable = $exe
      fileName = $file.Name
      publisher = $sig.subject
      scope = $dir.Scope
      source = 'startup-folder'
      location = $dir.Path
      enabled = $true
      signature = $sig.status
      signatureSubject = $sig.subject
    })
  }
}

Get-ScheduledTask | Where-Object {
  $_.TaskPath -notlike '\\Microsoft\\Windows\\*' -and
  $_.Actions -and $_.Actions.Count -gt 0 -and
  ($_.Triggers | Where-Object { $_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger' })
} | ForEach-Object {
  $task = $_
  $action = $task.Actions | Select-Object -First 1
  $exe = [string]$action.Execute
  $arguments = [string]$action.Arguments
  $command = if ($arguments) { "$exe $arguments" } else { $exe }
  $sig = Get-SigInfo (Get-ExecutablePath $command)
  $rows.Add([pscustomobject]@{
    id = "task:$([uri]::EscapeDataString($task.TaskPath)):$([uri]::EscapeDataString($task.TaskName))"
    name = $task.TaskName
    command = $command
    executable = (Get-ExecutablePath $command)
    publisher = $sig.subject
    scope = 'system'
    source = 'scheduled-task'
    location = $task.TaskPath
    enabled = ($task.State -ne 'Disabled')
    signature = $sig.status
    signatureSubject = $sig.subject
    taskPath = $task.TaskPath
    taskName = $task.TaskName
  })
}

if ($rows.Count -eq 0) { '[]' } else { $rows | ConvertTo-Json -Compress -Depth 6 }
`

let enumeration = 0
let reading: Promise<StartupList> | undefined
export function listStartup(force = false): Promise<StartupList> {
  if (!force && reading) return reading
  const task = readStartup(force, ++enumeration).finally(() => {
    if (reading === task) reading = undefined
  })
  reading = task
  return task
}

async function readStartup(force: boolean, version: number): Promise<StartupList> {
  if (!force && listCache && Date.now() - listCache.at < LIST_CACHE_MS) {
    return listCache.value
  }
  try {
    const raw = await runPowerShellJson<RawStartupEntry[] | RawStartupEntry>(ENUMERATE_SCRIPT, 90000)
    const active = (Array.isArray(raw) ? raw : [raw]).map(normalizeEntry)
    const backup = await readBackup()
    const activeIds = new Set(active.map((entry) => entry.id))
    const disabled = backup.disabled
      .filter((record) => !activeIds.has(record.entry.id))
      .map((record) => ({ ...record.entry, enabled: false }))
    const entries = [...active, ...disabled].sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    if (version !== enumeration) return { entries }
    entryCache.clear()
    for (const entry of entries) entryCache.set(entry.id, entry)
    const value = { entries }
    listCache = { at: Date.now(), value }
    return value
  } catch (error) {
    return {
      entries: [],
      error: error instanceof Error ? error.message : 'Could not read startup entries.'
    }
  }
}

interface DisablePlan {
  record: BackupRecord
  apply: () => Promise<void>
}

function registryPath(hive: string, key: string): string {
  const run = 'software\\microsoft\\windows\\currentversion\\run'
  if ((hive !== 'HKCU' && hive !== 'HKLM') ||
      (key.toLowerCase() !== run && !(hive === 'HKLM' &&
        key.toLowerCase() === 'software\\wow6432node\\microsoft\\windows\\currentversion\\run'))) {
    throw new Error('Invalid startup registry key.')
  }
  return psQuote(hive + ':\\' + key)
}

async function restoreRegistry({ hive, keyPath, name, value, valueKind }: NonNullable<BackupRecord['registry']>): Promise<void> {
  if (!['String', 'ExpandString'].includes(valueKind)) throw new Error('Unsupported startup value type.')
  await runPowerShellText(`
$ErrorActionPreference = 'Stop'
$path = ${registryPath(hive, keyPath)}
$name = ${psQuote(name)}
$value = ${psQuote(value)}
$kind = ${psQuote(valueKind)}
$key = Get-Item -LiteralPath $path
$existing = $key.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
if ($null -eq $existing) {
  New-ItemProperty -LiteralPath $path -Name $name -Value $value -PropertyType $kind | Out-Null
} elseif ($key.GetValueKind($name).ToString() -ne $kind -or $existing -cne $value) {
  throw 'The startup entry has changed. The saved value was kept.'
}
`, 30000)
}

async function shortcutDigest(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

async function restoreFolder({ originalPath, backupPath }: NonNullable<BackupRecord['folder']>): Promise<void> {
  const root = resolve(disabledDir())
  if (dirname(dirname(resolve(backupPath))) !== root ||
      basename(dirname(originalPath)).toLowerCase() !== 'startup' ||
      basename(backupPath).replace(/^\d+-/, '') !== basename(originalPath) ||
      !(await fs.lstat(backupPath)).isFile()) throw new Error('Invalid startup shortcut backup.')
  try {
    await fs.copyFile(backupPath, originalPath, constants.COPYFILE_EXCL)
  } catch (error) {
    // A prior attempt may have copied the shortcut but failed to remove its backup.
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  // The backup remains authoritative until both copies have been verified.
  if (!(await fs.lstat(originalPath)).isFile() ||
      await shortcutDigest(originalPath) !== await shortcutDigest(backupPath)) {
    throw new Error('The restored shortcut could not be verified.')
  }
  await fs.unlink(backupPath)
}

async function planDisableRegistry(entry: StartupEntry): Promise<DisablePlan | null> {
  const match = /^registry:(HKCU|HKLM):([^:]+):(.+)$/.exec(entry.id)
  if (!match) return null
  const [, hive, keyPath, name] = match
  const readScript = `
$path = ${registryPath(hive, keyPath)}
$name = ${psQuote(name)}
$item = Get-Item -LiteralPath $path
$value = $item.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$kind = $item.GetValueKind($name).ToString()
[pscustomobject]@{ value = [string]$value; kind = $kind } | ConvertTo-Json -Compress
`
  const info = await runPowerShellJson<{ value: string; kind: string }>(readScript, 30000)
  if (!['String', 'ExpandString'].includes(info.kind)) throw new Error('Unsupported startup value type.')
  const removeScript = `
$ErrorActionPreference = 'Stop'
$path = ${registryPath(hive, keyPath)}
$name = ${psQuote(name)}
$key = Get-Item -LiteralPath $path
$value = $key.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
if ($key.GetValueKind($name).ToString() -ne ${psQuote(info.kind)} -or $value -cne ${psQuote(info.value)}) {
  throw 'The startup entry changed during the operation.'
}
Remove-ItemProperty -LiteralPath $path -Name $name -Force
`
  return {
    record: {
      entry: { ...entry, enabled: false },
      registry: { hive: hive as 'HKCU' | 'HKLM', keyPath, name, value: info.value, valueKind: info.kind }
    },
    apply: async () => {
      await runPowerShellText(removeScript, 30000)
    }
  }
}

async function planDisableFolder(entry: StartupEntry): Promise<DisablePlan | null> {
  const fileName = entry.fileName ?? `${entry.name}.lnk`
  const source = join(entry.location, fileName)
  if (!existsSync(source)) return null
  const targetDir = join(disabledDir(), entry.scope)
  await fs.mkdir(targetDir, { recursive: true })
  const backupPath = join(targetDir, `${Date.now()}-${fileName}`)
  return {
    record: {
      entry: { ...entry, enabled: false },
      folder: { originalPath: source, backupPath }
    },
    apply: async () => {
      await fs.rename(source, backupPath)
    }
  }
}

async function planDisableTask(entry: StartupEntry): Promise<DisablePlan | null> {
  const match = /^task:([^:]+):(.+)$/.exec(entry.id)
  if (!match) return null
  const taskPath = decodeURIComponent(match[1])
  const taskName = decodeURIComponent(match[2])
  return {
    record: {
      entry: { ...entry, enabled: false },
      task: { taskPath, taskName }
    },
    apply: async () => {
      await runPowerShellText(
        `Disable-ScheduledTask -ErrorAction Stop -TaskPath ${psQuote(taskPath)} -TaskName ${psQuote(taskName)} | Out-Null`,
        30000
      )
    }
  }
}

async function enableTask(entry: StartupEntry): Promise<boolean> {
  const match = /^task:([^:]+):(.+)$/.exec(entry.id)
  if (!match) return false
  const taskPath = decodeURIComponent(match[1])
  const taskName = decodeURIComponent(match[2])
  await runPowerShellText(
    `Enable-ScheduledTask -ErrorAction Stop -TaskPath ${psQuote(taskPath)} -TaskName ${psQuote(taskName)} | Out-Null`,
    30000
  )
  return true
}

function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { killed?: boolean; signal?: string; code?: string; message?: string }
  return Boolean(
    value.killed ||
      value.signal === 'SIGTERM' ||
      value.code === 'ETIMEDOUT' ||
      /timed?\s*out|timeout/i.test(value.message ?? '')
  )
}

async function isEntryEnabled(record: BackupRecord): Promise<boolean | null> {
  try {
    if (record.registry) {
      const { hive, keyPath, name, value, valueKind } = record.registry
      const script = `
$ErrorActionPreference = 'Stop'
$key = Get-Item -LiteralPath ${registryPath(hive, keyPath)}
$name = ${psQuote(name)}
$current = $key.GetValue($name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
[pscustomobject]@{
  enabled = ($null -ne $current)
  matches = ($null -ne $current -and $key.GetValueKind($name).ToString() -eq ${psQuote(valueKind)} -and $current -ceq ${psQuote(value)})
} | ConvertTo-Json -Compress
`
      const result = await runPowerShellJson<{ enabled: boolean; matches: boolean }>(script, 15000)
      if (result.enabled === false) return false
      return result.matches === true ? true : null
    }

    if (record.folder) {
      if (existsSync(record.folder.originalPath)) return existsSync(record.folder.backupPath) ? null : true
      if (existsSync(record.folder.backupPath)) return false
      return null
    }

    if (record.task) {
      const script = `
$task = Get-ScheduledTask -TaskPath ${psQuote(record.task.taskPath)} -TaskName ${psQuote(record.task.taskName)} -ErrorAction Stop
[pscustomobject]@{ enabled = ($task.State -ne 'Disabled') } | ConvertTo-Json -Compress
`
      const result = await runPowerShellJson<{ enabled: boolean }>(script, 15000)
      return result.enabled === true
    }
  } catch {
    // Unknown state: never treat the backup record as obsolete.
  }
  return null
}

async function setStartupEnabledUnlocked(
  id: string,
  enabled: boolean
): Promise<StartupToggleResult> {
  try {
    const list = await listStartup()
    const entry = list.entries.find((item) => item.id === id)
    if (!entry) {
      return { ok: false, message: 'That startup entry no longer exists.', entries: list.entries }
    }

    const backup = await readBackup()
    let recordIndex = backup.disabled.findIndex((record) => record.entry.id === id)
    let record = recordIndex >= 0 ? backup.disabled[recordIndex] : null
    if (record) {
      const actualEnabled = await isEntryEnabled(record)
      if (actualEnabled === true) {
        // The entry is still enabled, so the record came from an operation that
        // did not reach Windows. Remove it only after verifying current state.
        backup.disabled.splice(recordIndex, 1)
        await writeBackup(backup)
        recordIndex = -1
        record = null
        if (enabled) {
          const next = await listStartup(true)
          return {
            ok: true,
            message: `${entry.name} is already enabled at startup.`,
            entries: next.entries
          }
        }
      } else if (actualEnabled === false) {
        if (!enabled) {
          return { ok: false, message: 'That startup entry is already disabled.', entries: list.entries }
        }
        // The record is valid; restore it below.
      } else if (!enabled) {
        return {
          ok: false,
          message: 'Could not verify the current startup state. The restore record was kept.',
          entries: list.entries
        }
      }
      // If state is unknown and we are restoring, try the record rather than
      // deleting it based on a cached value.
    }

    if (enabled) {
      if (entry.source === 'scheduled-task') {
        if (!(await enableTask(entry))) {
          return { ok: false, message: 'The scheduled task could not be enabled.', entries: list.entries }
        }
        if (recordIndex >= 0) backup.disabled.splice(recordIndex, 1)
      } else if (record?.registry) {
        await restoreRegistry(record.registry)
        backup.disabled.splice(recordIndex, 1)
      } else if (record?.folder) {
        if (!existsSync(record.folder.backupPath)) {
          return { ok: false, message: 'The saved startup shortcut is missing.', entries: list.entries }
        }
        await restoreFolder(record.folder)
        backup.disabled.splice(recordIndex, 1)
      } else {
        return { ok: false, message: 'There is no saved state for this entry.', entries: list.entries }
      }
      await writeBackup(backup)
    } else {
      if (record) {
        return { ok: false, message: 'That startup entry is already disabled.', entries: list.entries }
      }
      const plan =
        entry.source === 'scheduled-task'
          ? await planDisableTask(entry)
          : entry.source === 'registry'
            ? await planDisableRegistry(entry)
            : await planDisableFolder(entry)
      if (!plan) {
        return { ok: false, message: 'The startup entry could not be disabled.', entries: list.entries }
      }

      // Persist the restore information before changing Windows. A crash after
      // this point still leaves enough data to restore the original entry.
      backup.disabled.push(plan.record)
      await writeBackup(backup)
      listCache = null

      try {
        await plan.apply()
      } catch (error) {
        if (isTimeoutError(error)) {
          return {
            ok: false,
            message:
              'The startup command timed out. The restore record was kept because the change may have completed.',
            entries: list.entries
          }
        }

        const actualEnabled = await isEntryEnabled(plan.record)
        if (actualEnabled === true) {
          // The change did not happen, so the record is not needed.
          backup.disabled = backup.disabled.filter((item) => item.entry.id !== id)
          await writeBackup(backup).catch(() => undefined)
          return {
            ok: false,
            message: error instanceof Error ? error.message : 'The startup entry could not be disabled.',
            entries: list.entries
          }
        }

        if (actualEnabled === null) {
          return {
            ok: false,
            message:
              'Could not verify whether the startup change completed. The restore record was kept.',
            entries: list.entries
          }
        }

        const next = await listStartup(true).catch(() => list)
        return {
          ok: false,
          message:
            'The startup entry appears disabled, but the command did not complete cleanly. The restore record was kept.',
          entries: next.entries
        }
      }
    }

    const next = await listStartup(true)
    return {
      ok: true,
      message: enabled ? `${entry.name} will run at startup again.` : `${entry.name} is now disabled at startup.`,
      entries: next.entries
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Could not change the startup entry.',
      entries: entryCache.size ? [...entryCache.values()] : []
    }
  }
}

export function setStartupEnabled(
  id: string,
  enabled: boolean
): Promise<StartupToggleResult> {
  return serializeStartup(() => setStartupEnabledUnlocked(id, enabled))
}

async function restoreStartupBackupUnlocked(): Promise<{
  ok: boolean
  restored: number
  message: string
}> {
  const backup = await readBackup()
  if (backup.disabled.length === 0) {
    return { ok: true, restored: 0, message: 'No disabled startup entries to restore.' }
  }

  const remaining: BackupRecord[] = []
  let restored = 0
  for (const record of backup.disabled) {
    try {
      if (record.registry) {
        await restoreRegistry(record.registry)
      } else if (record.folder) {
        await restoreFolder(record.folder)
      } else if (record.task) {
        await runPowerShellText(
          `Enable-ScheduledTask -ErrorAction Stop -TaskPath ${psQuote(record.task.taskPath)} -TaskName ${psQuote(record.task.taskName)} | Out-Null`,
          30000
        )
      } else {
        remaining.push(record)
        continue
      }
      restored += 1
    } catch {
      remaining.push(record)
    }
  }

  await writeBackup({ disabled: remaining })
  return {
    ok: remaining.length === 0,
    restored,
    message:
      remaining.length === 0
        ? `Restored ${restored} startup entries.`
        : `Restored ${restored} startup entries; ${remaining.length} could not be restored.`
  }
}

export function restoreStartupBackup(): Promise<{
  ok: boolean
  restored: number
  message: string
}> {
  return serializeStartup(() => restoreStartupBackupUnlocked())
}
