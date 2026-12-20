import { mapLimited } from './bounded'
import { app, dialog } from 'electron'
import { createHash } from 'crypto'
import { createReadStream, promises as fs, constants as fsConstants } from 'fs'
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'path'
import { randomUUID } from 'crypto'
import type {
  DuplicateGroup,
  DuplicateScanResult,
  FileHashResult,
  FolderCompareEntry,
  FolderCompareResult,
  PickedPaths,
  RenameOptions,
  RenamePreview,
  RenamePreviewItem,
  RenameResult
} from '../shared/types'

interface FileRecord {
  path: string
  bytes: number
  linkId?: string
}

interface UndoItem {
  oldPath: string
  newPath: string
  identity?: string
  restoredIdentity?: string
}

async function fileIdentity(path: string): Promise<string> {
  const stat = await fs.lstat(path, { bigint: true })
  if (!stat.isFile()) throw new Error('Not a regular file.')
  return [stat.dev, stat.ino, stat.birthtimeNs].join(':')
}

async function saveUndo(record: UndoRecord): Promise<void> {
  const temp = undoPath() + '.' + randomUUID()
  try {
    await fs.writeFile(temp, JSON.stringify(record, null, 2), { flag: 'wx' })
    await fs.rename(temp, undoPath())
  } finally {
    await fs.unlink(temp).catch(() => undefined)
  }
}

// If persistence fails after a move, never fall through to the previous batch.
let pendingUndo: UndoRecord | null | undefined

async function storeUndo(record: UndoRecord | null): Promise<boolean> {
  pendingUndo = record
  try {
    if (record) await saveUndo(record)
    else await fs.rm(undoPath(), { force: true })
    pendingUndo = undefined
    return true
  } catch {
    return false
  }
}

let renaming = false
async function exclusiveRename(operation: () => Promise<RenameResult>): Promise<RenameResult> {
  if (renaming) throw new Error('Another rename operation is in progress.')
  renaming = true
  try {
    return await operation()
  } finally {
    renaming = false
  }
}

interface UndoRecord {
  createdAt: number
  items: UndoItem[]
}

const MAX_RENAME_FILES = 500
const MAX_WALK_FILES = 60000

let renameSession: UndoItem[] | null = null

/**
 * Move a file without ever replacing an existing destination.
 *
 * A hard link is created first (atomic and fails with EEXIST if the target
 * exists), then the source name is removed. This closes the check-then-rename
 * race that a plain fs.rename would leave open.
 */
async function moveNoReplace(
  source: string,
  target: string,
  expected: string
): Promise<{ sourceRemoved: boolean; targetIdentity: string }> {
  let targetCreated = false
  try {
    await fs.link(source, target)
    targetCreated = true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EEXIST') throw error
    if (code !== 'EPERM' && code !== 'ENOSYS' && code !== 'EXDEV' && code !== 'EACCES' && code !== 'EMLINK') {
      throw error
    }
  }

  // Filesystems without hard-link support still get overwrite protection.
  if (!targetCreated) {
    await fs.copyFile(source, target, fsConstants.COPYFILE_EXCL)
  }

  // Check both names before removing the source. A locked or replaced target
  // must never cause the last verified copy to disappear.
  const targetIdentity = await fileIdentity(target)
  if (targetCreated && targetIdentity !== expected) throw new Error('Destination changed.')
  if (!targetCreated) {
    const [before, after] = await Promise.all([hashFile(source), hashFile(target)])
    if (before !== after || await fileIdentity(target) !== targetIdentity) {
      throw new Error('Copied file changed.')
    }
  }
  if (await fileIdentity(source) !== expected) throw new Error('Source changed.')
  try {
    await fs.unlink(source)
    return { sourceRemoved: true, targetIdentity }
  } catch {
    // The destination exists but the old name could not be removed. Callers
    // must report partial completion and retain their recovery information.
    return { sourceRemoved: false, targetIdentity }
  }
}

export async function pickFiles(mode: 'files' | 'folder' = 'files'): Promise<PickedPaths> {
  const result = await dialog.showOpenDialog({
    title: mode === 'folder' ? 'Select a folder' : 'Select files',
    properties: mode === 'folder' ? ['openDirectory'] : ['openFile', 'multiSelections']
  })
  return { paths: result.canceled ? [] : result.filePaths }
}

function undoPath(): string {
  return join(app.getPath('userData'), 'rename-undo.json')
}

async function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

function validateOptions(options: RenameOptions): RenameOptions {
  return {
    prefix: String(options.prefix ?? '').slice(0, 80),
    suffix: String(options.suffix ?? '').slice(0, 80),
    find: String(options.find ?? '').slice(0, 120),
    replace: String(options.replace ?? '').slice(0, 120),
    numbering: Boolean(options.numbering),
    startAt: Math.max(0, Math.min(999999, Math.round(Number.isFinite(options.startAt) ? options.startAt : 1))),
    digits: Math.max(1, Math.min(6, Math.round(Number(options.digits) || 2)))
  }
}

export async function previewRename(paths: string[], optionsInput: RenameOptions): Promise<RenamePreview> {
  renameSession = null
  const unique = [...new Set(paths)].filter((path) => isAbsolute(path)).slice(0, MAX_RENAME_FILES)
  const options = validateOptions(optionsInput)
  const items: RenamePreviewItem[] = []
  const identities = new Map<string, string>()
  const targets = new Set<string>()

  const sources = await mapLimited(unique, 4, path => fileIdentity(path).catch(() => null))
  for (let index = 0; index < unique.length; index += 1) {
    const oldPath = unique[index]
    let error = ''
    let conflict = false
    const identity = sources[index]
    if (identity) identities.set(oldPath, identity)
    else error = 'File missing or not a regular file.'

    const extension = extname(oldPath)
    let base = basename(oldPath, extension)
    if (options.find) base = base.split(options.find).join(options.replace)
    if (options.numbering) {
      base = `${String(options.startAt + index).padStart(options.digits, '0')} - ${base}`
    }
    let name = `${options.prefix}${base}${options.suffix}${extension}`
    name = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim()
    if (!name || name === '.' || name === '..') {
      error = error || 'The generated file name is empty.'
    }
    if (/\.$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]) *(?:\.|$)/i.test(name)) {
      error = error || 'Reserved Windows file name.'
    }
    if (name.length > 240) {
      error = error || 'The generated file name is too long.'
    }

    const newPath = join(dirname(oldPath), name)
    if (newPath === oldPath) {
      conflict = true
    }
    if (targets.has(newPath.toLowerCase())) {
      conflict = true
    }
    targets.add(newPath.toLowerCase())
    items.push({ oldPath, newPath, conflict, error: error || undefined })
  }

  await mapLimited(items, 4, async item => {
    if (!item.error && !item.conflict) {
      item.conflict = await fs.lstat(item.newPath).then(() => true, e => e.code !== 'ENOENT')
    }
  })
  const invalid = items.filter((item) => item.error).length
  const conflicts = items.filter((item) => item.conflict).length
  const canApply =
    items.length > 0 &&
    invalid === 0 &&
    conflicts === 0 &&
    items.some((item) => item.oldPath !== item.newPath)

  renameSession = canApply ? items.map(({ oldPath, newPath }) => ({
    oldPath, newPath, identity: identities.get(oldPath)
  })) : null

  return {
    items,
    canApply,
    summary: `${items.length} file${items.length === 1 ? '' : 's'} · ${conflicts} conflict${
      conflicts === 1 ? '' : 's'
    } · ${invalid} error${invalid === 1 ? '' : 's'}`
  }
}

export function applyRename(items: RenamePreviewItem[]): Promise<RenameResult> {
  return exclusiveRename(() => applyPreview(items))
}

async function applyPreview(items: RenamePreviewItem[]): Promise<RenameResult> {
  if (!renameSession) {
    return { ok: false, renamed: 0, message: 'Generate a preview first.', undoAvailable: false }
  }
  const allowed = renameSession
  if (items.length !== allowed.length || allowed.some((item, i) =>
    items[i]?.oldPath !== item.oldPath || items[i]?.newPath !== item.newPath)) {
    throw new Error('The preview changed. Generate a new preview.')
  }
  renameSession = null
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  // Preview rejects occupied destinations, so no rename needs an intermediate name.
  const completed: UndoItem[] = []
  let targetConflicts = 0
  let failed = 0
  let sourceNotRemoved = 0
  for (const { oldPath, newPath, identity } of allowed) {
    try {
      if (!identity || await fileIdentity(oldPath) !== identity) throw new Error('Source changed.')
      const moved = await moveNoReplace(oldPath, newPath, identity)
      const entry: UndoItem = { oldPath, newPath, identity: moved.targetIdentity }
      if (!moved.sourceRemoved) {
        sourceNotRemoved += 1
        entry.restoredIdentity = identity
      }
      completed.push(entry)
    } catch (error) {
      failed += 1
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') targetConflicts += 1
    }
  }

  const undoAvailable = completed.length > 0
  const details: string[] = []
  const saved = !undoAvailable || await storeUndo({ createdAt: Date.now(), items: completed })
  if (!saved) details.push('Undo is available only until Switchboard closes')
  if (failed > 0) {
    details.push(
      `${failed} file${failed === 1 ? '' : 's'} could not be renamed${
        targetConflicts > 0
          ? `; ${targetConflicts} target name${targetConflicts === 1 ? '' : 's'} already existed`
          : ''
      }`
    )
  }
  if (sourceNotRemoved > 0) {
    details.push(
      `${sourceNotRemoved} original name${sourceNotRemoved === 1 ? '' : 's'} could not be removed`
    )
  }
  const ok = saved && undoAvailable && completed.length === allowed.length && sourceNotRemoved === 0
  const detailText = details.length > 0 ? ` ${details.join('. ')}.` : ''
  return {
    ok,
    renamed: completed.length,
    message: ok
      ? `Renamed ${completed.length} files.`
      : `Renamed ${completed.length} of ${allowed.length} files.${detailText}`,
    undoAvailable
  }
}

export function undoRename(): Promise<RenameResult> {
  return exclusiveRename(restoreNames)
}

async function restoreNames(): Promise<RenameResult> {
  let record: UndoRecord
  try {
    if (pendingUndo === null) throw new Error()
    record = pendingUndo ?? JSON.parse(await fs.readFile(undoPath(), 'utf8')) as UndoRecord
    if (!Array.isArray(record.items) || record.items.length > MAX_RENAME_FILES) throw new Error()
  } catch {
    return { ok: false, renamed: 0, message: 'There is no rename operation to undo.', undoAvailable: false }
  }

  let undone = 0
  const remaining: UndoItem[] = []
  for (const item of record.items) {
    try {
      if (!isAbsolute(item.oldPath) || dirname(item.oldPath) !== dirname(item.newPath) ||
          item.oldPath.toLowerCase() === item.newPath.toLowerCase()) throw new Error('Invalid undo paths.')
      const current = await fileIdentity(item.newPath)
      if (item.identity && current !== item.identity) throw new Error('File was replaced.')
      if (item.restoredIdentity && await fs.lstat(item.oldPath).then(() => true, (error) => error.code !== 'ENOENT')) {
        // Only finish a previously recorded partial move. Never remove a changed copy.
        if (item.identity !== current || await fileIdentity(item.oldPath) !== item.restoredIdentity ||
            (current !== item.restoredIdentity && await hashFile(item.oldPath) !== await hashFile(item.newPath))) {
          throw new Error('Restored file changed.')
        }
        if (await fileIdentity(item.newPath) !== current ||
            await fileIdentity(item.oldPath) !== item.restoredIdentity) throw new Error('Files changed.')
        await fs.unlink(item.newPath)
        undone += 1
        continue
      }
      const moved = await moveNoReplace(item.newPath, item.oldPath, current)
      if (moved.sourceRemoved) {
        undone += 1
      } else {
        item.identity = current
        item.restoredIdentity = moved.targetIdentity
        remaining.push(item)
      }
    } catch {
      remaining.push(item)
    }
  }

  const saved = await storeUndo(remaining.length ? { ...record, items: remaining } : null)

  return {
    ok: remaining.length === 0,
    renamed: undone,
    message: !saved
      ? `Restored ${undone} files. Could not save recovery progress. ${remaining.length} still need attention.`
      : remaining.length === 0
        ? `Restored ${undone} file names.`
        : `Restored ${undone} files; ${remaining.length} could not be fully restored. Recovery information was kept.`,
    undoAvailable: remaining.length > 0
  }
}

export async function hashFiles(paths: string[]): Promise<FileHashResult[]> {
  return mapLimited([...new Set(paths)].filter((item) => isAbsolute(item)).slice(0, 100), 2, async path => {
    try {
      const stat = await fs.stat(path)
      if (!stat.isFile()) throw new Error('Not a file.')
      return { path, bytes: stat.size, sha256: await hashFile(path) }
    } catch (error) {
      return {
        path,
        bytes: 0,
        sha256: '',
        error: error instanceof Error ? error.message : 'Could not hash this file.'
      }
    }
  })
}

async function walkDirectory(
  root: string,
  limit = MAX_WALK_FILES
): Promise<{ files: Map<string, FileRecord>; truncated: boolean }> {
  const files = new Map<string, FileRecord>()
  const stack: string[] = [root]
  let truncated = false
  while (stack.length > 0) {
    if (files.size >= limit) {
      truncated = true
      break
    }
    const current = stack.pop() as string
    let entries
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      truncated = true
      continue
    }
    const paths: string[] = []
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) stack.push(join(current, entry.name))
      else if (entry.isFile()) paths.push(join(current, entry.name))
    }
    // Store only a small batch of big-integer file stats at once.
    for (let offset = 0; offset < paths.length; offset += 64) {
      if (files.size >= limit) { truncated = true; break }
      const batch = paths.slice(offset, offset + 64)
      const stats = await mapLimited(batch, 4, path => fs.lstat(path, { bigint: true }).catch(() => null))
      for (const [i, stat] of stats.entries()) {
        if (files.size >= limit) { truncated = true; break }
        if (!stat?.isFile()) { truncated = true; continue }
        const fullPath = batch[i]
        const rel = relative(root, fullPath).split(sep).join('/')
        files.set(rel, {
          path: fullPath, bytes: Number(stat.size),
          linkId: stat.nlink > 1n && stat.ino !== 0n ? `${stat.dev}:${stat.ino}` : undefined
        })
      }
    }
  }
  return { files, truncated }
}

export async function compareFolders(left: string, right: string): Promise<FolderCompareResult> {
  if (!isAbsolute(left) || !isAbsolute(right)) throw new Error('Both folder paths must be absolute.')
  const [leftStat, rightStat] = await Promise.all([fs.stat(left), fs.stat(right)])
  if (!leftStat.isDirectory() || !rightStat.isDirectory()) throw new Error('Select two folders.')

  const [leftWalk, rightWalk] = await Promise.all([walkDirectory(left), walkDirectory(right)])
  const keys = new Set([...leftWalk.files.keys(), ...rightWalk.files.keys()])
  const entries: FolderCompareEntry[] = []
  let added = 0
  let removed = 0
  let changed = 0
  let same = 0
  let unknown = 0

  await mapLimited([...keys], 2, async key => {
    const leftFile = leftWalk.files.get(key)
    const rightFile = rightWalk.files.get(key)
    if (leftFile && !rightFile && !rightWalk.truncated) {
      removed += 1
      entries.push({ relativePath: key, kind: 'removed', leftBytes: leftFile.bytes })
      return
    }
    if (!leftFile && rightFile && !leftWalk.truncated) {
      added += 1
      entries.push({ relativePath: key, kind: 'added', rightBytes: rightFile.bytes })
      return
    }
    if (!leftFile || !rightFile) {
      unknown += 1
      entries.push({ relativePath: key, kind: 'unknown', leftBytes: leftFile?.bytes, rightBytes: rightFile?.bytes })
      return
    }
    if (leftFile.bytes !== rightFile.bytes) {
      changed += 1
      entries.push({
        relativePath: key,
        kind: 'changed',
        leftBytes: leftFile.bytes,
        rightBytes: rightFile.bytes
      })
      return
    }
    try {
      const [leftHash, rightHash] = await Promise.all([
        hashFile(leftFile.path),
        hashFile(rightFile.path)
      ])
      if (leftHash !== rightHash) {
        changed += 1
        entries.push({
          relativePath: key,
          kind: 'changed',
          leftBytes: leftFile.bytes,
          rightBytes: rightFile.bytes
        })
        return
      }
      same += 1
      entries.push({
        relativePath: key,
        kind: 'same',
        leftBytes: leftFile.bytes,
        rightBytes: rightFile.bytes
      })
    } catch {
      // A file that cannot be read was not proven identical.
      unknown += 1
      entries.push({
        relativePath: key,
        kind: 'unknown',
        leftBytes: leftFile.bytes,
        rightBytes: rightFile.bytes
      })
    }
  })

  entries.sort((a, b) => {
    if (a.kind === b.kind) return a.relativePath.localeCompare(b.relativePath)
    return a.kind === 'same' ? 1 : b.kind === 'same' ? -1 : a.kind.localeCompare(b.kind)
  })

  return {
    left,
    right,
    added,
    removed,
    changed,
    same,
    unknown,
    truncated: leftWalk.truncated || rightWalk.truncated || entries.length > 1000,
    entries: entries.slice(0, 1000)
  }
}

export async function findDuplicates(root: string): Promise<DuplicateScanResult> {
  if (!isAbsolute(root)) throw new Error('Select a folder to scan.')
  const stat = await fs.stat(root)
  if (!stat.isDirectory()) throw new Error('Select a folder to scan.')
  const walk = await walkDirectory(root)
  const bySize = new Map<number, FileRecord[]>()
  const links = new Set<string>()
  for (const file of walk.files.values()) {
    // Additional hard links share the same allocation. Count and hash it once.
    if (file.linkId && links.has(file.linkId)) continue
    if (file.linkId) links.add(file.linkId)
    if (file.bytes === 0) continue
    const group = bySize.get(file.bytes) ?? []
    group.push(file)
    bySize.set(file.bytes, group)
  }

  const groups: DuplicateGroup[] = []
  for (const [bytes, files] of bySize) {
    if (files.length < 2) continue
    const byHash = new Map<string, string[]>()
    const hashes = await mapLimited(files, 3, file => hashFile(file.path).catch(() => null))
    for (const [i, hash] of hashes.entries()) {
      if (!hash) { walk.truncated = true; continue }
      const list = byHash.get(hash) ?? []
      list.push(files[i].path)
      byHash.set(hash, list)
    }
    for (const [hash, paths] of byHash) {
      if (paths.length < 2) continue
      groups.push({ hash, bytes, files: paths })
    }
  }

  groups.sort((a, b) => b.bytes * (b.files.length - 1) - a.bytes * (a.files.length - 1))
  return {
    root,
    scanned: walk.files.size,
    groups: groups.slice(0, 200),
    wastedBytes: groups.reduce((sum, group) => sum + group.bytes * (group.files.length - 1), 0),
    truncated: walk.truncated || groups.length > 200
  }
}
