import { mapLimited } from './bounded'
import { randomUUID } from 'crypto'
import { app } from 'electron'
import { existsSync, promises as fs } from 'fs'
import { isAbsolute, join, parse, relative, resolve, sep } from 'path'
import { getSettings } from './store'
import type {
  StorageCandidate,
  StorageCandidateFile,
  StorageCandidatePreview,
  StorageDeleteResult,
  StorageFolder,
  StorageScan
} from '../shared/types'

interface CandidateDefinition {
  id: string
  label: string
  path: string
  kind: StorageCandidate['kind']
  description: string
  matches?: (fileName: string) => boolean
}

interface CapturedFile extends StorageCandidateFile {
  identity: string
}

interface ScanSession {
  candidates: Map<string, { definition: CandidateDefinition; files: CapturedFile[] }>
}

interface WalkResult {
  files: CapturedFile[]
  bytes: number
  count: number
  timedOut: boolean
}

const MAX_FILES_PER_CANDIDATE = 50000
const DEFAULT_SCAN_BUDGET_MS = 25000

function scanBudgetMs(): number {
  const value = Number(getSettings().scanBudgetMs)
  return Number.isFinite(value) ? Math.min(120000, Math.max(5000, Math.round(value))) : DEFAULT_SCAN_BUDGET_MS
}

let session: ScanSession | null = null
let scanGeneration = 0

function candidateDefinitions(): CandidateDefinition[] {
  const local = process.env.LOCALAPPDATA ?? join(app.getPath('home'), 'AppData', 'Local')
  return [
    {
      id: 'temp-user',
      label: 'User temp files',
      path: process.env.TEMP ?? join(local, 'Temp'),
      kind: 'temp',
      description: 'Temporary files created by apps and installers for the current user.'
    },
    {
      id: 'temp-windows',
      label: 'Windows temp files',
      path: join(process.env.SystemRoot ?? 'C:\\Windows', 'Temp'),
      kind: 'temp',
      description: 'System-wide temporary files. In-use files are skipped.'
    },
    {
      id: 'wer-reports',
      label: 'Windows Error Reporting',
      path: join(local, 'Microsoft', 'Windows', 'WER'),
      kind: 'logs',
      description: 'Crash reports and diagnostic archives collected by Windows.'
    },
    {
      id: 'crash-dumps',
      label: 'Application crash dumps',
      path: join(local, 'CrashDumps'),
      kind: 'logs',
      description: 'Memory dumps left behind by crashed applications.'
    },
    {
      id: 'thumbnails',
      label: 'Thumbnail and icon cache',
      path: join(local, 'Microsoft', 'Windows', 'Explorer'),
      kind: 'cache',
      description: 'Explorer thumbnail and icon caches. Windows rebuilds them automatically.',
      matches: (name) => /^(thumbcache|iconcache)_.*\.db$/i.test(name)
    }
  ]
}

function localAppData(): string {
  return process.env.LOCALAPPDATA ?? join(app.getPath('home'), 'AppData', 'Local')
}

function largeFolderRoots(): string[] {
  const home = app.getPath('home')
  const roots = [
    home,
    localAppData(),
    app.getPath('appData'),
    join(process.env.ProgramData ?? 'C:\\ProgramData'),
    process.env.ProgramFiles ?? 'C:\\Program Files',
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
  ]
  return [...new Set(roots.filter((root) => existsSync(root)))]
}

async function walkFiles(
  root: string,
  matches: ((name: string) => boolean) | undefined,
  capture: boolean,
  deadline: number,
  limit = MAX_FILES_PER_CANDIDATE
): Promise<WalkResult> {
  const files: CapturedFile[] = []
  let count = 0
  let bytes = 0
  let timedOut = false
  const stack: string[] = [root]

  while (stack.length > 0) {
    if (Date.now() > deadline) {
      timedOut = true
      break
    }
    if (count >= limit) break
    const current = stack.pop() as string
    let entries
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (let offset = 0; offset < entries.length; offset += 64) {
      if (Date.now() > deadline) { timedOut = true; break }
      if (count >= limit) break
      const paths: string[] = []
      for (const entry of entries.slice(offset, offset + 64)) {
        if (entry.isSymbolicLink()) continue
        if (entry.isDirectory()) stack.push(join(current, entry.name))
        else if (entry.isFile() && (!matches || matches(entry.name))) paths.push(join(current, entry.name))
      }
      const stats = await mapLimited(paths, 4, async path => {
        if (Date.now() > deadline) { timedOut = true; return null }
        return fs.lstat(path, { bigint: true }).catch(() => null)
      })
      for (const [i, stat] of stats.entries()) {
        if (count >= limit) break
        if (!stat?.isFile()) continue
        const size = Number(stat.size)
        if (capture) files.push({
          path: paths[i], bytes: size, mtimeMs: Number(stat.mtimeNs) / 1e6,
          identity: [stat.dev, stat.ino, stat.birthtimeNs, stat.mtimeNs].join(':')
        })
        count++
        bytes += size
      }
    }
  }

  return { files, bytes, count, timedOut: timedOut || count >= limit }
}

async function measureLargeFolders(deadline: number): Promise<{ folders: StorageFolder[]; errors: string[] }> {
  const folders: StorageFolder[] = []
  let incomplete = false
  const errors: string[] = []
  for (const root of largeFolderRoots()) {
    if (Date.now() > deadline) {
      incomplete = true
      break
    }
    let children
    try {
      children = await fs.readdir(root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const child of children) {
      if (Date.now() > deadline) break
      if (!child.isDirectory() || child.isSymbolicLink()) continue
      const childPath = join(root, child.name)
      if (childPath === join(app.getPath('home'), 'AppData')) {
        // Measure AppData children individually instead of the whole tree.
        try {
          const appDataChildren = await fs.readdir(childPath, { withFileTypes: true })
          for (const appDataChild of appDataChildren) {
            if (Date.now() > deadline) break
            if (!appDataChild.isDirectory() || appDataChild.isSymbolicLink()) continue
            const result = await walkFiles(
              join(childPath, appDataChild.name),
              undefined,
              false,
              deadline,
              30000
            )
            incomplete ||= result.timedOut
            folders.push({
              path: join(childPath, appDataChild.name),
              bytes: result.bytes,
              files: result.count
            })
          }
        } catch {
          // Ignore an AppData folder that cannot be read.
        }
        continue
      }
      const result = await walkFiles(childPath, undefined, false, deadline, 30000)
      incomplete ||= result.timedOut
      folders.push({ path: childPath, bytes: result.bytes, files: result.count })
    }
  }
  if (incomplete || Date.now() > deadline) errors.push('Scan limit reached. Some large-folder sizes are partial.')
  return {
    folders: folders.sort((a, b) => b.bytes - a.bytes).slice(0, 30),
    errors
  }
}

export async function scanStorage(): Promise<StorageScan> {
  const generation = ++scanGeneration
  const scanId = randomUUID()
  const started = Date.now()
  const deadline = started + scanBudgetMs()
  const definitions = candidateDefinitions().filter(({ path }) => isAbsolute(path) && existsSync(path))
  const candidates: StorageCandidate[] = []
  const errors: string[] = []
  const nextSession: ScanSession = { candidates: new Map() }

  const protectedPaths = [
    app.getPath('home'), app.getPath('userData'), localAppData(),
    app.getPath('desktop'), app.getPath('documents'), app.getPath('downloads'),
    app.getPath('pictures'), app.getPath('music'), app.getPath('videos'), app.getPath('appData'),
    process.env.SystemRoot, process.env.ProgramFiles, process.env.ProgramData
  ].filter((path): path is string => Boolean(path))
  const scannedRoots = new Set<string>()
  const candidateResults = await Promise.all(
    definitions.map(async (definition) => {
      const root = resolve(definition.path)
      const normalizedRoot = root.toLowerCase()
      if (scannedRoots.has(normalizedRoot)) return null
      scannedRoots.add(normalizedRoot)
      const containsProtectedPath = protectedPaths.some((path) => {
        const rel = relative(root, path)
        return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
      })
      if (parse(root).root === root || containsProtectedPath || root.startsWith('\\\\') ||
          relative(root, await fs.realpath(root).catch(() => parse(root).root)) !== '') {
        errors.push(`${definition.label} skipped because the folder is unsafe or redirected.`)
        return null
      }
      return { definition, result: await walkFiles(root, definition.matches, true, deadline) }
    })
  )

  for (const candidateResult of candidateResults) {
    if (!candidateResult) continue
    const { definition, result } = candidateResult
    if (result.timedOut) errors.push(`${definition.label} was partially scanned.`)
    const candidate: StorageCandidate = {
      id: `${definition.id}:${scanId}`,
      label: definition.label,
      path: definition.path,
      kind: definition.kind,
      description: definition.description,
      bytes: result.bytes,
      files: result.count
    }
    candidates.push(candidate)
    nextSession.candidates.set(candidate.id, { definition, files: result.files })
  }

  if (generation !== scanGeneration) throw new Error('A newer storage scan has started.')
  session = nextSession
  return {
    scannedAt: Date.now(),
    roots: largeFolderRoots(),
    folders: [],
    candidates: candidates.sort((a, b) => b.bytes - a.bytes),
    totalCandidateBytes: candidates.reduce((sum, candidate) => sum + candidate.bytes, 0),
    totalCandidateFiles: candidates.reduce((sum, candidate) => sum + candidate.files, 0),
    errors
  }
}

export async function scanStorageFolders(): Promise<{
  folders: StorageFolder[]
  errors: string[]
}> {
  return measureLargeFolders(Date.now() + scanBudgetMs())
}

export function getStorageCandidateFiles(id: string): StorageCandidatePreview {
  const item = session?.candidates.get(id)
  if (!item) return { id, files: [], truncated: false }
  return {
    id,
    files: item.files.slice(0, 500).map(({ path, bytes, mtimeMs }) => ({ path, bytes, mtimeMs })),
    truncated: item.files.length > 500
  }
}

export async function deleteStorageCandidates(ids: string[]): Promise<StorageDeleteResult> {
  if (!session) {
    return { ok: false, removedBytes: 0, removedFiles: 0, skipped: 0, message: 'Scan storage first.' }
  }
  const captured = session
  const targets = [...new Set(ids)].map((id) => captured.candidates.get(id))
  if (!targets.length || targets.some((target) => !target)) {
    return { ok: false, removedBytes: 0, removedFiles: 0, skipped: 0, message: 'This cleanup preview has expired. Scan storage again.' }
  }

  session = null
  let removedBytes = 0
  let removedFiles = 0
  let skipped = 0
  let capturedFiles = 0

  // Delete only the exact files captured by the scan that produced the preview.
  // A rescan here would also delete files created after the user inspected the list.
  for (const target of targets) {
    if (!target) continue
    const root = resolve(target.definition.path)
    for (const file of target.files) {
      capturedFiles += 1
      const path = resolve(file.path)
      const relativePath = relative(root, path)
      if (!relativePath || relativePath === '..' || relativePath.startsWith('..' + sep) || isAbsolute(relativePath)) {
        skipped += 1
        continue
      }
      try {
        const stat = await fs.lstat(path, { bigint: true })
        if (
          !stat.isFile() ||
          Number(stat.size) !== file.bytes ||
          [stat.dev, stat.ino, stat.birthtimeNs, stat.mtimeNs].join(':') !== file.identity ||
          relative(path, await fs.realpath(path)) !== ''
        ) {
          skipped += 1
          continue
        }
        await fs.unlink(path)
        removedBytes += file.bytes
        removedFiles += 1
      } catch {
        skipped += 1
      }
    }
  }

  const skippedMessage =
    skipped === 0
      ? 'No files were skipped.'
      : `${skipped} ${skipped === 1 ? 'was' : 'were'} skipped because they changed, disappeared, or were in use.`

  return {
    ok: true,
    removedBytes,
    removedFiles,
    skipped,
    message:
      capturedFiles === 0
        ? 'No captured files were available to remove.'
        : `Removed ${removedFiles} of ${capturedFiles} scanned files (${removedBytes} bytes). ${skippedMessage}`
  }
}
