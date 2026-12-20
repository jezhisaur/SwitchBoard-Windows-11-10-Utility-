const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { registerHooks, stripTypeScriptTypes } = require('node:module')
const { join, resolve } = require('node:path')
const { pathToFileURL, fileURLToPath } = require('node:url')
const fs = require('node:fs')
const io = fs.promises
const root = fs.mkdtempSync(join(require('node:os').tmpdir(), 'switchboard-test-'))
const path = (...parts) => join(root, ...parts)
const app = { getPath: () => root, getAppPath: () => root, isPackaged: true }
globalThis.testApp = app
after(() => io.rm(root, { recursive: true, force: true }))

// Load the actual main-process modules with isolated Electron paths and no live window.
const crypto = require('node:crypto')
const testSigner = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 })
registerHooks({
  resolve(name, context, next) {
    if (name === './updateKey' && context.parentURL?.endsWith('/release.ts')) {
      const key = testSigner.publicKey.export({ format: 'jwk' }).n
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent("export const releaseModulus = '" + key + "'") }
    }
    if (name === './windowsHelper' && context.parentURL?.endsWith('/appUpdates.ts')) {
      const stub = 'export const windowsQuery = (...args) => globalThis.testUpdateHelper(...args)'
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stub) }
    }
    if (name === './adapters' && context.parentURL?.endsWith('/shadercache.ts')) {
      const stub = 'export const getAdapters = async () => globalThis.testAdapters'
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stub) }
    }
    if (name === './shell' && context.parentURL?.endsWith('/startup.ts')) {
      // Startup tests never execute registry, task or other Windows mutations.
      const stub = 'export const psQuote = v => globalThis.testShell.psQuote(v), ' +
        'runPowerShellJson = s => globalThis.startupQuery(s), ' +
        'runPowerShellText = () => { throw Error("Unexpected startup write") }'
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stub) }
    }
    if (name === 'electron') return { shortCircuit: true, url: 'data:text/javascript,export const app=globalThis.testApp,dialog={},shell={},BrowserWindow={}' }
    if (name.startsWith('.') && context.parentURL?.endsWith('.ts')) name += '.ts'
    return next(name, context)
  },
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context)
    const source = stripTypeScriptTypes(fs.readFileSync(fileURLToPath(url), 'utf8'))
    return { shortCircuit: true, format: 'module', source: 'const __dirname = import.meta.dirname\n' + source }
  }
})
const tools = require('../src/main/filetools.ts')
const storage = require('../src/main/storage.ts')
const security = require('../src/main/security.ts')
const store = require('../src/main/store.ts')
const workspaces = require('../src/main/workspaces.ts')
const shell = require('../src/main/shell.ts')
globalThis.testShell = shell
const startup = require('../src/main/startup.ts')

test('packaged IPC accepts only the renderer entry point, development only the configured page', () => {
  process.env.ELECTRON_RENDERER_URL = 'http://localhost:5173'
  const trusted = security.isTrustedSenderUrl
  assert.equal(trusted(pathToFileURL(resolve('src/renderer/index.html')).href), true)
  assert.equal(trusted(pathToFileURL(resolve('src/renderer/other.html')).href), false)
  assert.equal(trusted('http://localhost:5173/'), false)
  app.isPackaged = false
  assert.equal(trusted('http://localhost:5173/'), true)
  assert.equal(trusted('http://localhost:5174/'), false)
  assert.equal(trusted('http://localhost:5173/other'), false)
  app.isPackaged = true
})

test('rename respects zero, rejects reserved names and stale previews', async () => {
  const source = path('name.txt')
  await io.writeFile(source, 'original')
  const first = await tools.previewRename([source], { numbering: true, startAt: 0 })
  assert.equal(first.items[0].newPath, path('00 - name.txt'))
  const second = await tools.previewRename([source], { prefix: 'b' })
  await assert.rejects(tools.applyRename(first.items))
  await io.writeFile(path('bname.txt'), 'existing')
  assert.equal((await tools.applyRename(second.items)).ok, false)
  assert.equal(await io.readFile(path('bname.txt'), 'utf8'), 'existing')
  assert.equal(await io.readFile(source, 'utf8'), 'original')
  assert.equal((await tools.previewRename([source], { find: 'name', replace: 'CON' })).canApply, false)
})

test('a preview cannot rename a replacement file', async () => {
  const source = path('replacement.txt')
  await io.writeFile(source, 'one')
  const preview = await tools.previewRename([source], { prefix: 'changed' })
  await io.rename(source, path('saved.txt'))
  await io.writeFile(source, 'two')
  assert.equal((await tools.applyRename(preview.items)).renamed, 0)
  assert.equal(await io.readFile(source, 'utf8'), 'two')
})

for (const copy of [false, true]) {
  test('partial undo safely retries with ' + (copy ? 'copies' : 'hard links'), async t => {
    const source = path('undo-' + copy)
    await io.writeFile(source, 'keep')
    const preview = await tools.previewRename([source], { prefix: 'new-' })
    const target = preview.items[0].newPath
    assert.equal((await tools.applyRename(preview.items)).ok, true)
    if (copy) t.mock.method(io, 'link', async () => { throw Object.assign(new Error(), { code: 'EPERM' }) })
    const unlink = io.unlink
    t.mock.method(io, 'unlink', async file => {
      if (file === target) throw new Error('locked')
      await unlink(file)
    })
    assert.equal((await tools.undoRename()).undoAvailable, true)
    t.mock.restoreAll()
    if (copy) {
      await io.writeFile(source, 'changed')
      assert.equal((await tools.undoRename()).ok, false)
      assert.equal(await io.readFile(target, 'utf8'), 'keep')
      await io.writeFile(source, 'keep')
    }
    assert.equal((await tools.undoRename()).ok, true)
    assert.equal(fs.existsSync(target), false)
    assert.equal(await io.readFile(source, 'utf8'), 'keep')
  })
}

test('storage skips same-size replacements, new files and redirected directories', async t => {
  const env = { ...process.env }
  t.after(() => Object.assign(process.env, env))
  process.env.TEMP = path('temp')
  process.env.LOCALAPPDATA = process.env.SystemRoot = path('empty')
  const folder = path('temp', 'nested')
  await io.mkdir(folder, { recursive: true })
  const file = path('temp', 'same')
  await io.writeFile(file, 'aaa')
  await io.writeFile(path('temp', 'remove'), 'ok')
  await io.writeFile(join(folder, 'test'), 'file')
  const scan = await storage.scanStorage()
  const candidate = scan.candidates.find(item => item.path === process.env.TEMP)
  assert.ok(candidate)
  const stamp = (await io.stat(file)).mtime
  await io.rename(file, path('prior'))
  await io.writeFile(file, 'bbb')
  await io.utimes(file, stamp, stamp)
  await io.writeFile(path('temp', 'later'), 'later')
  await io.rename(folder, path('outside'))
  await io.symlink(path('outside'), folder, 'junction')
  const result = await storage.deleteStorageCandidates([candidate.id])
  assert.equal(result.removedFiles, 1)
  assert.equal(result.skipped, 2)
  assert.equal(await io.readFile(path('outside', 'test'), 'utf8'), 'file')
  assert.equal(await io.readFile(file, 'utf8'), 'bbb')
  assert.equal(fs.existsSync(path('temp', 'later')), true)
})

test('interrupted settings replacement preserves prior file', t => {
  store.saveSettings({ refreshMs: 3000 })
  const rename = t.mock.method(fs, 'renameSync', () => { throw new Error('locked') })
  require('node:module').syncBuiltinESMExports()
  try {
    assert.throws(() => store.saveSettings({ refreshMs: 4000 }))
    assert.equal(store.getSettings().refreshMs, 3000)
  } finally {
    rename.mock.restore()
    require('node:module').syncBuiltinESMExports()
  }
})

test('workspace saves retain concurrent edits and preserve corrupt data', async () => {
  const items = [{ type: 'url', target: 'https://example.org' }]
  await Promise.all(['first', 'second'].map(id => workspaces.saveWorkspace({ id, name: id, items })))
  assert.equal((await workspaces.listWorkspaces()).filter(x => !x.builtIn).length, 2)
  await io.writeFile(path('workspaces.json'), '{')
  await assert.rejects(workspaces.saveWorkspace({ name: 'new', items }))
  assert.equal(await io.readFile(path('workspaces.json'), 'utf8'), '{')
})

test('startup recovery retains missing and conflicting records without overwriting files', async () => {
  const originalPath = path('Startup', 'item.lnk')
  const backupPath = path('startup-disabled', 'user', '123-item.lnk')
  await io.mkdir(path('Startup'))
  await io.mkdir(path('startup-disabled', 'user'), { recursive: true })
  const file = path('startup-backup.json')
  await io.writeFile(file, JSON.stringify({ disabled: [{ folder: { originalPath, backupPath } }] }))
  assert.equal((await startup.restoreStartupBackup()).ok, false)
  await io.writeFile(originalPath, 'new')
  await io.writeFile(backupPath, 'old')
  assert.equal((await startup.restoreStartupBackup()).ok, false)
  assert.equal(await io.readFile(originalPath, 'utf8'), 'new')
  await io.unlink(originalPath)
  assert.equal((await startup.restoreStartupBackup()).restored, 1)
  assert.equal(await io.readFile(originalPath, 'utf8'), 'old')
})

test('PowerShell quoted data round-trips punctuation and Unicode', { skip: process.platform !== 'win32' }, async () => {
  const value = "O'Brien \u2019 \u2018 $x \n \u2603"
  const result = await shell.runPowerShellJson('[pscustomobject]@{ value = ' + shell.psQuote(value) + ' } | ConvertTo-Json -Compress')
  assert.equal(result.value, value)
})

test('missing executables report launch errors', async () => {
  await assert.rejects(shell.launchDetached(path('missing.exe'), []))
})

const signedCopy = process.env.SWITCHBOARD_TEST_RAMMAP || join(process.env.APPDATA || root, 'Switchboard', 'rammap', 'RAMMap64.exe')
const needsSignedCopy = { skip: process.platform !== 'win32' || !fs.existsSync(signedCopy) }

test('RAMMap rejects a different Microsoft executable', { skip: process.platform !== 'win32' }, async () => {
  const { verifyRamMap } = require('../src/main/rammap.ts')
  const unrelated = await verifyRamMap(join(process.env.SystemRoot, 'System32', 'cmd.exe'), false)
  assert.equal(unrelated.valid, false)
})

test('shader scan skips a redirected NVIDIA cache', async t => {
  const env = { ...process.env }
  t.after(() => Object.assign(process.env, env))
  globalThis.testAdapters = [{ vendor: 'nvidia' }]
  const local = path('fake', 'Local')
  await io.mkdir(join(local, 'NVIDIA'), { recursive: true })
  await io.mkdir(path('other'))
  await io.writeFile(path('other', 'keep'), 'keep')
  await io.symlink(path('other'), join(local, 'NVIDIA', 'DXCache'), 'junction')
  process.env.LOCALAPPDATA = local
  process.env.APPDATA = path('fake', 'Roaming')
  const shader = require('../src/main/shadercache.ts')
  const info = await shader.getShaderCacheInfo(true)
  assert.equal(info.paths.find(p => p.path === join(local, 'NVIDIA', 'DXCache')).exists, false)
})

test('unreadable subfolders never produce false removals', async t => {
  const left = path('left')
  const right = path('right')
  for (const folder of [left, right]) {
    await io.mkdir(join(folder, 'sub'), { recursive: true })
    await io.writeFile(join(folder, 'sub', 'item'), 'identical')
  }
  const readdir = io.readdir
  t.mock.method(io, 'readdir', async (dir, options) => {
    if (dir === join(right, 'sub')) throw new Error('denied')
    return readdir(dir, options)
  })
  const report = await tools.compareFolders(left, right)
  assert.equal(report.removed, 0)
  assert.equal(report.unknown, 1)
  assert.equal(report.truncated, true)
})

test('offline setup leaves no partial file, respects a custom path and permits retry', async t => {
  const updates = require('../src/main/rammap-updates.ts')
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://download.sysinternals.com/files/RAMMap.zip')
    assert.equal(options.redirect, 'error')
    throw Error('offline')
  })
  const failure = await updates.provisionManagedRamMap()
  assert.equal(failure.ok, false)
  assert.equal(failure.message, 'offline')
  assert.equal(fs.existsSync(path('rammap', 'RAMMap64.exe')), false)
  assert.equal(fs.existsSync(path('rammap-updates')), false)
  await updates.provisionManagedRamMap()
  assert.equal(request.mock.callCount(), 2)
  try {
    store.saveSettings({ rammapPath: path('custom.exe') })
    assert.equal((await updates.provisionManagedRamMap()).ok, false)
    assert.equal(request.mock.callCount(), 2)
  } finally {
    store.saveSettings({ rammapPath: '' })
  }
})

test('fresh profile downloads and verifies RAMMap from Microsoft', {
  skip: process.platform !== 'win32' || process.env.SWITCHBOARD_TEST_DOWNLOAD !== '1'
}, async () => {
  const updates = require('../src/main/rammap-updates.ts')
  const result = await updates.provisionManagedRamMap()
  assert.equal(result.ok, true, result.message)
  assert.equal(result.status.source, 'managed')
  assert.equal(result.status.valid, true)
  await io.unlink(path('rammap', 'RAMMap64.exe'))
})

test('queued RAMMap provisioning verifies the staged copy and installs once', needsSignedCopy, async t => {
  const source = signedCopy
  const fixture = path('fixture', 'RAMMap64.exe')
  await io.mkdir(path('fixture'), { recursive: true })
  await io.copyFile(source, fixture)
  const zip = path('signed.zip')
  await shell.runPowerShellText('Compress-Archive -LiteralPath ' + shell.psQuote(fixture) + ' -DestinationPath ' + shell.psQuote(zip))
  const data = await io.readFile(zip)
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(data))
  const updates = require('../src/main/rammap-updates.ts')
  app.isPackaged = false
  try {
    const results = await Promise.all([updates.provisionManagedRamMap(), updates.provisionManagedRamMap()])
    for (const result of results) assert.equal(result.ok, true, result.message)
    assert.equal(fetch.mock.callCount(), 1)
    assert.deepEqual(await io.readFile(path('rammap', 'RAMMap64.exe')), await io.readFile(source))
  } finally {
    app.isPackaged = true
  }
})

test('an old cleanup selection cannot delete a newer scan or be replayed', async t => {
  const env = { ...process.env }
  t.after(() => Object.assign(process.env, env))
  const temp = path('clean')
  process.env.TEMP = temp
  process.env.LOCALAPPDATA = process.env.SystemRoot = path('empty')
  await io.mkdir(temp)
  await io.writeFile(join(temp, 'before'), 'before')
  const scanId = async () => (await storage.scanStorage()).candidates.find(c => c.path === temp).id
  const stale = await scanId()
  await io.writeFile(join(temp, 'after'), 'after')
  const fresh = await scanId()
  assert.notEqual(stale, fresh)
  assert.equal((await storage.deleteStorageCandidates([stale, fresh])).ok, false)
  assert.equal((await io.readdir(temp)).length, 2)
  assert.equal((await storage.deleteStorageCandidates([fresh])).removedFiles, 2)
  assert.equal((await storage.deleteStorageCandidates([fresh])).ok, false)
})

test('Windows traceroute accepts its arguments and parses the loopback hop', { skip: process.platform !== 'win32' }, async () => {
  const network = require('../src/main/network.ts')
  await assert.rejects(network.traceRoute('-d'))
  const result = await network.traceRoute('127.0.0.1')
  assert.equal(result.hops[0]?.host, '127.0.0.1', result.output)
  assert.equal(result.hops[0].hop, 1)
})

test('DNS accepts SRV names and uses reverse lookup for IP literals', async t => {
  const network = require('../src/main/network.ts')
  const { Resolver } = require('node:dns/promises')
  const reverse = t.mock.method(Resolver.prototype, 'reverse', async () => ['example.test'])
  const resolve = t.mock.method(Resolver.prototype, 'resolve', async () => ['record'])
  await network.lookupDns('_sip._tcp.example.test', 'SRV')
  assert.deepEqual(resolve.mock.calls[0].arguments, ['_sip._tcp.example.test', 'SRV'])
  await assert.rejects(network.lookupDns('_sip._tcp.example.test', 'A'))
  await network.lookupDns('::1', 'PTR')
  assert.deepEqual(reverse.mock.calls[0].arguments, ['::1'])
})

test('startup recovery retries after the shortcut copy succeeded but backup removal failed', async t => {
  const originalPath = path('Startup', 'retry.lnk')
  const backupPath = path('startup-disabled', 'user', '124-retry.lnk')
  await io.mkdir(path('startup-disabled', 'user'), { recursive: true })
  await io.mkdir(path('Startup'), { recursive: true })
  await io.writeFile(backupPath, 'exact')
  await io.writeFile(path('startup-backup.json'), JSON.stringify({ disabled: [{ folder: { originalPath, backupPath } }] }))
  const unlink = io.unlink
  const lock = t.mock.method(io, 'unlink', async file => {
    if (file === backupPath) throw new Error('locked')
    return unlink(file)
  })
  assert.equal((await startup.restoreStartupBackup()).ok, false)
  lock.mock.restore()
  assert.equal((await startup.restoreStartupBackup()).restored, 1)
  assert.equal(await io.readFile(originalPath, 'utf8'), 'exact')
  assert.equal(fs.existsSync(backupPath), false)
})

test('rename does not unlink the source when a fallback copy differs', async t => {
  const source = path('copy-source')
  await io.writeFile(source, 'original')
  const preview = await tools.previewRename([source], { prefix: 'copy-' })
  t.mock.method(io, 'link', async () => { throw Object.assign(new Error(), { code: 'EPERM' }) })
  t.mock.method(io, 'copyFile', async (_, target) => io.writeFile(target, 'different'))
  assert.equal((await tools.applyRename(preview.items)).ok, false)
  assert.equal(await io.readFile(source, 'utf8'), 'original')
})

test('cache tracks switching between managed and custom paths to the same executable', needsSignedCopy, async () => {
  const rammap = require('../src/main/rammap.ts')
  const updates = require('../src/main/rammap-updates.ts')
  const file = rammap.managedRamMapPath()
  await io.mkdir(path('rammap'), { recursive: true })
  await io.copyFile(signedCopy, file)
  app.isPackaged = false
  try {
    store.saveSettings({ rammapPath: '' })
    assert.equal((await rammap.getRamMapStatus()).source, 'managed')
    store.saveSettings({ rammapPath: file })
    assert.equal((await rammap.getRamMapStatus()).source, 'custom')
    assert.equal((await updates.installRamMapUpdate('1.0')).ok, false)
  } finally {
    store.saveSettings({ rammapPath: '' })
    app.isPackaged = true
  }
})

test('the app manager prefers the interactive uninstall entry and keeps silent-only support', () => {
  const { uninstallCommand } = require('../src/main/apps.ts')
  assert.equal(uninstallCommand({ uninstallString: 'normal', quietUninstallString: 'silent' }), 'normal')
  assert.equal(uninstallCommand({ uninstallString: '', quietUninstallString: 'silent' }), 'silent')
})

test('a failed undo write never targets the preceding batch', async t => {
  const rename = async name => {
    await io.writeFile(path(name), name)
    const plan = await tools.previewRename([path(name)], { prefix: 'new-' })
    return tools.applyRename(plan.items)
  }
  assert.equal((await rename('older')).ok, true)
  const original = io.rename
  const failure = t.mock.method(io, 'rename', async (from, to) => {
    if (to === path('rename-undo.json')) throw new Error('locked')
    return original(from, to)
  })
  const result = await rename('latest')
  assert.equal(result.undoAvailable, true)
  assert.match(result.message, /until Switchboard closes/)
  failure.mock.restore()
  assert.equal((await tools.undoRename()).ok, true)
  assert.equal(await io.readFile(path('latest'), 'utf8'), 'latest')
  assert.equal(await io.readFile(path('new-older'), 'utf8'), 'older')
})

test('hard links do not inflate reclaimable space', async () => {
  const dir = path('links')
  await io.mkdir(dir)
  await io.writeFile(join(dir, 'first'), 'data')
  await io.link(join(dir, 'first'), join(dir, 'second'))
  assert.equal((await tools.findDuplicates(dir)).wastedBytes, 0)
  await io.writeFile(join(dir, 'third'), 'data')
  assert.equal((await tools.findDuplicates(dir)).wastedBytes, 4)
})

test('a changed startup value retains its original backup', async () => {
  const keyPath = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'
  const entry = { id: 'registry:HKCU:' + keyPath + ':fixture', name: 'fixture', source: 'registry', enabled: true }
  const registry = { hive: 'HKCU', keyPath, name: 'fixture', value: 'original', valueKind: 'String' }
  const before = JSON.stringify({ disabled: [{ entry, registry }] })
  await io.writeFile(path('startup-backup.json'), before)
  let checked = false
  globalThis.startupQuery = async script => {
    if (script.includes('Get-ScheduledTask |')) return [entry]
    assert.ok(script.includes(shell.psQuote('original')))
    checked = true
    return { enabled: true, matches: false }
  }
  assert.equal((await startup.setStartupEnabled(entry.id, false)).ok, false)
  assert.equal(checked, true)
  assert.equal(await io.readFile(path('startup-backup.json'), 'utf8'), before)
})

test('a personal folder configured as TEMP cannot become a cleanup candidate', async t => {
  const env = { ...process.env }
  t.after(() => Object.assign(process.env, env))
  const docs = path('Documents')
  await io.mkdir(docs)
  await io.writeFile(join(docs, 'important'), 'keep')
  t.mock.method(app, 'getPath', key => key === 'documents' ? docs : root)
  process.env.TEMP = docs
  process.env.LOCALAPPDATA = process.env.SystemRoot = path('unused')
  const scan = await storage.scanStorage()
  assert.equal(scan.candidates.length, 0)
  assert.ok(scan.errors.length)
})

test('workspace edits retain offline items and reject destructive truncation', async () => {
  const file = path('workspaces.json')
  await io.writeFile(file, '[]')
  const offline = { type: 'folder', target: path('offline') }
  const preset = { id: 'project', name: 'Project', items: [offline, { type: 'url', target: 'https://example.org' }] }
  const saved = await workspaces.saveWorkspace(preset)
  assert.equal(saved[0].items[0].target, offline.target)
  const before = await io.readFile(file, 'utf8')
  await assert.rejects(workspaces.saveWorkspace({ ...preset, id: {} }))
  await assert.rejects(workspaces.saveWorkspace({ ...preset, items: Array(31).fill(offline) }))
  await assert.rejects(workspaces.saveWorkspace({ ...preset, items: [offline, { type: 'url', target: 'invalid' }] }))
  assert.equal(await io.readFile(file, 'utf8'), before)
})

test('invalid managed RAMMap stays unavailable and missing custom paths are explicit', { skip: process.platform !== 'win32' }, async t => {
  const rammap = require('../src/main/rammap.ts')
  const managed = rammap.managedRamMapPath()
  await io.mkdir(path('rammap'), { recursive: true })
  await io.writeFile(managed, 'invalid')
  app.isPackaged = false
  t.mock.method(app, 'getAppPath', () => resolve(__dirname, '..'))
  try {
    const result = await rammap.getRamMapStatus(true)
    assert.equal(result.source, 'managed')
    assert.equal(result.valid, false)
    store.saveSettings({ rammapPath: path('missing.exe') })
    const custom = await rammap.getRamMapStatus()
    assert.equal(custom.source, 'custom')
    assert.equal(custom.valid, false)
  } finally {
    store.saveSettings({ rammapPath: '' })
    app.isPackaged = true
  }
})

test('a stale update confirmation cannot install a different RAMMap version', needsSignedCopy, async t => {
  const updates = require('../src/main/rammap-updates.ts')
  const source = signedCopy
  const fixture = path('fixture', 'RAMMap64.exe')
  await io.mkdir(path('fixture'), { recursive: true })
  await io.copyFile(source, fixture)
  const zip = path('offer.zip')
  await shell.runPowerShellText('Compress-Archive -LiteralPath ' + shell.psQuote(fixture) + ' -DestinationPath ' + shell.psQuote(zip))
  const data = await io.readFile(zip)
  t.mock.method(globalThis, 'fetch', async () => new Response(data))
  const target = path('rammap', 'RAMMap64.exe')
  await io.mkdir(path('rammap'), { recursive: true })
  await io.writeFile(target, 'invalid')
  app.isPackaged = false
  try {
    const offer = await updates.checkRamMapUpdate(true)
    assert.equal(offer.available, true, offer.error)
    assert.equal((await updates.installRamMapUpdate('other')).ok, false)
    assert.equal(await io.readFile(target, 'utf8'), 'invalid')
    assert.equal((await updates.installRamMapUpdate(offer.latestVersion)).ok, true)
    assert.deepEqual(await io.readFile(target), await io.readFile(source))
  } finally {
    app.isPackaged = true
  }
})

test('an outdated simulated confirmation cannot launch a live memory operation', async () => {
  const rammap = require('../src/main/rammap.ts')
  store.saveSettings({ dryRun: false })
  const result = await rammap.runAction('standby', { dryRun: true, acceptEula: false })
  assert.equal(result.ok, false)
  assert.match(result.message, /Dry-run mode changed/)
})

test('history ignores malformed records and keeps readable entries', async () => {
  const good = { id: 'valid', actionTitle: 'Test', timestamp: 1, durationMs: 100, status: 'dry-run' }
  await io.writeFile(path('history.json'), JSON.stringify([null, { ...good, status: 'bad' },
    { ...good, exitCode: {} }, { ...good, timestamp: 1e20 }, good]))
  assert.deepEqual(store.getHistory(), [good])
})

test('Windows build gates and scaled work areas', () => {
  const { windowSize, windowsFeatures } = require('../src/main/windows.ts')
  assert.deepEqual(windowSize({width: 1024, height: 576}), {width: 1024, height: 576, minWidth: 1024, minHeight: 576})
  assert.deepEqual(windowSize({width: 1920, height: 1040}), {width: 1320, height: 900, minWidth: 1080, minHeight: 700})
  assert.equal(windowSize({width: 1366, height: 728}).height, 728)
  assert.equal(windowsFeatures(19045).corners, false)
  assert.equal(windowsFeatures(22000).material, false)
  assert.equal(windowsFeatures(22621).material, true)
  assert.equal(windowsFeatures(26100).modernTroubleshooting, true)
})

test('localized counter data and missing fields', () => {
  const { parseTypeperfLine } = require('../src/main/memory.ts')
  const line = '"time";' + Array(9).fill('"123,5"').join(';')
  assert.deepEqual(parseTypeperfLine(line), Array(9).fill(123.5))
  assert.equal(parseTypeperfLine(line.replace('123,5', '')), null)
})

test('identify graphics by PCI vendor and keep hybrid sensor readings separate', () => {
  const { vendorOf } = require('../src/main/adapters.ts')
  assert.equal(vendorOf('Basic Display', 'PCI\\VEN_1002&DEV_1234'), 'amd')
  assert.equal(vendorOf('Intel(R) Arc'), 'intel')
  assert.equal(vendorOf('Basic Display', 'PCI\\VEN_8086'), 'intel')
  assert.equal(vendorOf('Basic Display', 'PCI\\VEN_10DE'), 'nvidia')
  assert.equal(vendorOf('Remote Display Adapter'), undefined)
  app.isPackaged = false
  const { mergeGpus, withAdapters } = require('../src/main/hardware.ts')
  app.isPackaged = true
  const intel = {name:'Intel Iris Xe', temperatureC: null}
  const nvidia = {name:'NVIDIA GeForce RTX 3060 Ti', temperatureC: 55}
  const amd = {name:'AMD Radeon RX 7800 XT', utilizationPercent: 23}
  const integrated = {...intel, sharedMemoryUsedMb: 490, utilizationPercent: 0}
  const hybrid = mergeGpus([integrated, amd], [nvidia])
  assert.deepEqual(withAdapters(hybrid, [
    {name: amd.name, vendor:'amd'}, {name: intel.name, vendor:'intel'}, {name:nvidia.name, vendor:'nvidia'}
  ]), [integrated, amd, nvidia])
  const cards = mergeGpus([intel, {name:'GeForce RTX 3060'}], [nvidia])
  assert.deepEqual(cards, [intel, {name:'GeForce RTX 3060'}, nvidia])
  assert.equal(mergeGpus([{name:'GeForce RTX 3060 Ti'}], [nvidia])[0].temperatureC, 55)
  const result = withAdapters([nvidia], [{name:intel.name, vendor:'intel'}, {name:nvidia.name, vendor:'nvidia'}])
  assert.equal(result.length, 2)
  assert.equal(result[1].name, intel.name)
  assert.equal(result[1].temperatureC, null)
})

test('shader targets exclude old drivers and preserve shared DirectX across GPU combinations', async t => {
  const env = {...process.env}
  t.after(() => Object.assign(process.env, env))
  process.env.LOCALAPPDATA = path('drivers', 'Local')
  process.env.APPDATA = path('drivers', 'Roaming')
  process.env.SystemRoot = path('drivers', 'Windows')
  const { cacheTargets } = require('../src/main/shadercache.ts')
  for (const active of [[], ['amd'], ['intel'], ['nvidia'], ['intel','amd'], ['intel','nvidia'], ['amd','nvidia']]) {
    const targets = await cacheTargets(new Set(active))
    assert.ok(targets.some(p => p.source === 'directx'))
    for (const vendor of ['amd','intel','nvidia']) {
      assert.equal(targets.some(p => p.path.toLowerCase().includes(vendor)), active.includes(vendor))
    }
  }
})

test('AMD and Intel scan only recognized caches, ignoring stale drivers and redirected paths', async t => {
  const env = {...process.env}
  t.after(() => Object.assign(process.env, env))
  const local = path('hybrid', 'Local')
  const low = path('hybrid', 'LocalLow')
  process.env.LOCALAPPDATA = local
  process.env.APPDATA = path('hybrid', 'Roaming')
  process.env.SystemRoot = path('hybrid', 'Windows')
  const folders = [join(local, 'AMD', 'DxCache'), join(low, 'Intel', 'ShaderCache'),
    join(local, 'NVIDIA', 'GLCache'), join(local, 'AMD', 'Settings'), join(local, 'D3DSCache')]
  for (const folder of folders) {
    await io.mkdir(folder, {recursive: true})
    await io.writeFile(join(folder, 'fixture'), 'test')
  }
  await io.symlink(folders[3], join(local, 'AMD', 'VkCache'), 'junction')
  const shader = require('../src/main/shadercache.ts')
  globalThis.testAdapters = [{vendor:'amd'}, {vendor:'intel'}]
  const info = await shader.getShaderCacheInfo(true)
  assert.equal(info.totalBytes, 12)
  assert.deepEqual(info.paths.filter(p => p.exists).map(p => p.source).sort(), ['amd','directx','intel'])
  globalThis.testAdapters = [{vendor:'intel'}]
  const refreshed = await shader.getShaderCacheInfo(true)
  assert.equal(refreshed.totalBytes, 8)
  assert.equal(refreshed.paths.some(p => p.source === 'amd'), false)
})

test('bounded file work preserves order and caps active reads', async () => {
  const { mapLimited } = require('../src/main/bounded.ts')
  let active = 0, peak = 0
  const values = Array.from({length: 70}, (_, i) => i)
  const result = await mapLimited(values, 4, async n => {
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 4 - n % 4))
    active--
    return n
  })
  assert.deepEqual(result, values)
  assert.equal(peak, 4)
  assert.deepEqual(await mapLimited([], 4, async () => 1), [])
})

test('file hashes keep the requested order across missing files and empty files', async () => {
  const files = ['a','missing','empty','last'].map(name => path('batch-' + name))
  await io.writeFile(files[0], Buffer.alloc(128 * 1024))
  await io.writeFile(files[2], '')
  await io.writeFile(files[3], 'abc')
  const results = await tools.hashFiles(files)
  assert.deepEqual(results.map(row => row.path), files)
  assert.ok(results[1].error)
  assert.equal(results[2].bytes, 0)
  assert.equal(results[3].sha256, require('node:crypto').createHash('sha256').update('abc').digest('hex'))
})

test('acceleration is opt-in and persists between settings changes', () => {
  store.saveSettings({hardwareAcceleration:true})
  store.saveSettings({refreshMs:2000})
  assert.equal(store.getSettings().hardwareAcceleration,true)
  store.saveSettings({hardwareAcceleration:false})
  assert.equal(store.getSettings().hardwareAcceleration,false)
})

test('concurrent startup readers share enumeration and a refresh invalidates old results', async t => {
  const previous = globalThis.startupQuery
  t.after(() => { globalThis.startupQuery = previous })
  let calls = 0
  let release
  globalThis.startupQuery = async () => {
    const n = ++calls
    if (n === 1) await new Promise(resolve => { release = resolve })
    return [{ id:'test-' + n, name:'Fixture', enabled:true }]
  }
  const first = startup.listStartup(true)
  const second = startup.listStartup()
  assert.equal(first,second)
  const fresh = await startup.listStartup(true)
  release()
  await first
  assert.equal(calls,2)
  assert.ok(fresh.entries.some(row => row.id === 'test-2'))
  assert.deepEqual(await startup.listStartup(), fresh)
})

const releases = require('../src/main/release.ts')
const payload = Buffer.from('sample release')
const digest = 'sha256:' + require('node:crypto').createHash('sha256').update(payload).digest('hex')
const setupAsset = { name: 'Switchboard-Setup-2.4.10.exe', id: 11, size: payload.length, digest }
const portableAsset = { ...setupAsset, id: 12, name: 'Switchboard-2.4.10-portable.exe' }
const signatures = Object.fromEntries([setupAsset, portableAsset].map(a => [a.name,
  crypto.sign('sha256', Buffer.from(['Switchboard-v1', a.name, a.size, a.digest].join('|')), testSigner.privateKey).toString('base64')
]))
const manifest = JSON.stringify(signatures)
const signatureAsset = { name: 'Switchboard-2.4.10-signatures.json', id: 13, size: manifest.length }
const latest = { draft: false, prerelease: false, assets: [setupAsset, portableAsset, signatureAsset] }

test('release signatures bind the filename, version, size and hash before downloading', async t => {
  let assets, body
  t.mock.method(globalThis, 'fetch', async url => url.pathname.endsWith('/latest')
    ? Response.json({ ...latest, assets }) : new Response(body))
  const check = () => releases.latestBuild('2.3.17', false, new AbortController().signal)
  body = manifest
  for (assets of [[setupAsset], [setupAsset, signatureAsset, signatureAsset],
    [setupAsset, {...signatureAsset, size: 8193}], [{...setupAsset, digest:'sha256:'+'0'.repeat(64)}, signatureAsset],
    [{...setupAsset, size:99}, signatureAsset], [{...setupAsset, name:'Switchboard-Setup-2.5.0.exe'},
      {...signatureAsset, name:'Switchboard-2.5.0-signatures.json'}]]) {
    await assert.rejects(check(), releases.UpdateError)
  }
  assets = latest.assets
  for (body of [manifest.slice(1), manifest.replace(signatures[setupAsset.name], signatures[portableAsset.name]),
    manifest.replace(signatures[setupAsset.name], 'A'.repeat(512))]) await assert.rejects(check(), releases.UpdateError)
  body = manifest
  assert.equal((await check()).name, setupAsset.name)
})

test('updates select the correct build by numeric version and refuse ambiguous or unchecked assets', () => {
  for (const portable of [true, false]) {
    assert.equal(releases.selectBuild(latest, '2.4.9', portable).id, portable ? 12 : 11)
    assert.equal(releases.selectBuild(latest, '2.4.10', portable), null)
    assert.equal(releases.selectBuild(latest, '2.5.0', portable), null)
  }
  for (const patch of [{ draft: true }, { prerelease: true }, { assets: [portableAsset] },
    { assets: [setupAsset, setupAsset] }, { assets: [{ ...setupAsset, digest: null }] },
    { assets: [{ ...setupAsset, size: 300000000 }] }, { assets: [{ ...setupAsset, name: '../' + setupAsset.name }] }]) {
    assert.throws(() => releases.selectBuild({ ...latest, ...patch }, '2.3.13', false))
  }
})

test('update downloads reject untrusted redirects, truncation, corruption and cancellation', async t => {
  const file = path('test.part')
  let response
  t.mock.method(globalThis, 'fetch', async () => response)
  for (const item of [Response.redirect('https://example.org/test'), Response.redirect('http://api.github.com'),
      new Response('short'), new Response(Buffer.alloc(payload.length)), new Response(Buffer.alloc(payload.length + 1))]) {
    response = item
    await assert.rejects(releases.downloadBuild(setupAsset, file, new AbortController().signal, () => {}))
    assert.equal(fs.existsSync(file), false)
  }
  response = new Response(payload)
  const controller = new AbortController()
  await assert.rejects(releases.downloadBuild(setupAsset, file, controller.signal, () => controller.abort()))
  assert.equal(fs.existsSync(file), false)
})

test('update prompts gate downloads and installation, portable builds never launch setup', async t => {
  const { dialog, shell: explorer } = await import('electron')
  const { checkAppUpdate } = require('../src/main/appUpdates.ts')
  const original = process.env.PORTABLE_EXECUTABLE_FILE
  const actions = []
  const win = { isDestroyed: () => false, isVisible: () => true, isMinimized: () => false,
    setProgressBar() {}, webContents: { send() {} } }
  app.getVersion = () => '2.3.13'
  app.quit = () => actions.push('quit')
  globalThis.testUpdateHelper = async args => {
    assert.equal(args[3], digest)
    assert.deepEqual(await io.readFile(args[1]), payload)
    actions.push(args[0])
  }
  explorer.showItemInFolder = () => actions.push('show')
  t.after(() => {
    if (original === undefined) delete process.env.PORTABLE_EXECUTABLE_FILE
    else process.env.PORTABLE_EXECUTABLE_FILE = original
    delete app.getVersion
    delete app.quit
    delete globalThis.testUpdateHelper
    delete explorer.showItemInFolder
    delete dialog.showMessageBox
    store.saveSettings({ autoCheckUpdates: true })
  })
  let choices
  dialog.showMessageBox = async (_, options) => {
    if (options.buttons) assert.equal(options.cancelId, 1)
    return { response: choices.shift() }
  }
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url.origin, 'https://api.github.com')
    assert.ok(url.pathname.startsWith('/repos/jezhisaur/SwitchBoard-Windows-11-10-Utility-/releases/'))
    if (url.pathname.endsWith('/latest')) return Response.json(latest)
    if (url.pathname.endsWith('/assets/13')) return new Response(manifest)
    actions.push(url.pathname.split('/').pop())
    return new Response(payload)
  })
  delete process.env.PORTABLE_EXECUTABLE_FILE
  store.saveSettings({ autoCheckUpdates: false })
  assert.equal(store.getSettings().autoCheckUpdates, false)
  assert.equal(await checkAppUpdate(win, true), 'Check dismissed.')
  choices = [1]
  assert.equal(await checkAppUpdate(win), 'Update postponed.')
  assert.deepEqual(actions, [])
  choices = [0, 1]
  await checkAppUpdate(win)
  assert.deepEqual(actions.splice(0), ['11', 'check-update'])
  choices = [0, 0]
  await checkAppUpdate(win)
  assert.deepEqual(actions.splice(0), ['11', 'check-update', 'start-update', 'quit'])
  process.env.PORTABLE_EXECUTABLE_FILE = 'portable.exe'
  choices = [0]
  await checkAppUpdate(win)
  assert.deepEqual(actions, ['12', 'check-update', 'show'])
})

test('CPU telemetry fills gaps without overriding live readings or reporting bogus values', () => {
  const { combineCpu } = require('../src/main/hardware.ts')
  const windows = { cpuName: 'Intel', cpuClockMhz: 3800, cpuTempC: 65, cpuMaxMhz: 4200, cpuLoad: 10 }
  const sample = { cpuName: 'Processor', cpuClockMhz: null, cpuTempC: 59, cpuLoad: 0 }
  assert.deepEqual(combineCpu(sample, windows), {
    name: 'Intel', clockSource: 'Windows reported frequency. This can be a fixed nominal speed.', currentClockMhz: 3800, temperatureC: 59, maxClockMhz: 4200, loadPercent: 0
  })
  const nominal = { ...sample, cpuClockMhz: 2200, cpuClockSource: 'reported' }
  const estimate = { ...windows, cpuClockEstimated: true }
  assert.equal(combineCpu(nominal, windows).currentClockMhz, 2200)
  assert.equal(combineCpu(nominal, estimate).currentClockMhz, 3800)
  assert.match(combineCpu(nominal, estimate).clockSource, /estimate/)
  assert.equal(combineCpu(nominal, { ...estimate, cpuClockMhz: 65535 }).currentClockMhz, 2200)
  assert.equal(combineCpu({ ...nominal, cpuClockSource: 'sensor' }, estimate).currentClockMhz, 2200)
  assert.equal(combineCpu({ ...sample, cpuTempC: 255 }, windows).temperatureC, 65)
  assert.equal(combineCpu(null, { ...windows, cpuTempC: 0 }).temperatureC, null)
  assert.equal(combineCpu({ ...sample, cpuClockMhz: Infinity }, null).currentClockMhz, null)
})

test('CPU sensor selection supports hybrid cores, effective clocks, package and die readings', { skip: process.platform !== 'win32' }, async () => {
  const { execFileSync } = require('node:child_process')
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  const file = path('cpu-test.cs')
  const exe = path('cpu-test.exe')
  await io.writeFile(file, `
    using System;
    class Check {
      static void Main() {
        var monitor = new CpuClockMonitor();
        var empty = new CpuReadings();
        empty.AddClock("CPU Base Clock", 2200);
        empty.AddClock("Core Maximum", 5800);
        if (monitor.SelectSample(empty, null, null, null, null) != null) throw new Exception("missing");
        if (monitor.SelectSample(empty, 2200, 2200, 50, 2200) != 1100) throw new Exception("idle");
        if (monitor.SelectSample(empty, 2200, 1800, 100, 2200) != 1800) throw new Exception("flat performance");
        if (monitor.SelectSample(empty, 2200, 2200, double.NaN, 1600) != 1600) throw new Exception("invalid ratio");
        var flat = new CpuReadings();
        flat.AddClock("CPU Cores (Average)", 2200);
        for (int i = 0; i < 3; i++) {
          if (monitor.SelectSample(flat, 2200, 2200, 175, 2200) != (i < 2 ? 2200 : 3850))
            throw new Exception("nominal fallback");
        }
        if (monitor.Source != "performance") throw new Exception("estimate source");
        var fixedSpeed = new CpuReadings();
        fixedSpeed.AddClock("Core #1", 4100);
        for (int i = 0; i < 5; i++)
          if (monitor.SelectSample(fixedSpeed, 2200, 2200, 150, 2200) != 4100) throw new Exception("sensor recovery");
        flat.AddClock("P-Core #1", 4500);
        monitor.SelectSample(flat, 2200, 2200, 150, 2200);
        flat.AddClock("E-Core #2", 3100);
        if (monitor.SelectSample(flat, 2200, 2200, 150, 2200) != 3800) throw new Exception("live mixed cores");
        for (int i = 0; i < 2; i++) monitor.SelectSample(flat, 2200, 2200, 150, 2200);
        if (monitor.Source != "performance") throw new Exception("stale mixed cores");
        var r = new CpuReadings();
        r.AddClock("Bus Speed", 100);
        r.AddClock("Uncore", 4100);
        r.AddClock("Core #1", float.NaN);
        r.AddTemperature("Core #1 Distance to TjMax", 37);
        r.AddTemperature("CPU Package", 0);
        if (r.Temperature != null || r.Clock != null) throw new Exception("invalid sensors");
        r.AddClock("P-Core #1 Effective", 1234);
        if (r.Clock != 1234) throw new Exception("effective");
        r.AddClock("P-Core #1", 4700);
        r.AddClock("E-Core #9", 3300);
        if (r.Clock != 4000) throw new Exception("hybrid cores");
        r.AddClock("CPU Cores (Average)", 4400);
        if (r.Clock != 4400) throw new Exception("average");
        r.AddTemperature("P-Core #1", 57);
        r.AddTemperature("E-Core #9", 49);
        if (r.Temperature != 57) throw new Exception("per core");
        r.AddTemperature("CPU Package", 66);
        if (r.Temperature != 66) throw new Exception("package");
        var amd = new CpuReadings();
        amd.AddTemperature("CPU (Tctl/Tdie)", 61);
        if (amd.Temperature != 61) throw new Exception("AMD");
      }
    }`)
  execFileSync(compiler, ['/nologo', '/out:' + exe, resolve('tools/sensors/CpuReadings.cs'), resolve('tools/sensors/CpuClockMonitor.cs'), file], { windowsHide: true })
  execFileSync(exe, { windowsHide: true })
})

test('GPU sensors separate AMD, Intel Arc and integrated graphics readings', { skip: process.platform !== 'win32' }, async () => {
  const { execFileSync } = require('node:child_process')
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  const file = path('gpu-test.cs')
  const exe = path('gpu-test.exe')
  await io.writeFile(file, `
    using System;
    class Check {
      static void Main() {
        var igpu = new GpuReadings();
        igpu.AddLoad("D3D 3D", 46);
        igpu.AddLoad("D3D Video Decode", 68);
        igpu.AddLoad("D3D Copy", 2);
        igpu.AddLoad("GPU Memory", 99);
        igpu.AddLoad("GPU Core", float.NaN);
        igpu.AddMemory("D3D Shared Memory Used", 490);
        igpu.AddMemory("D3D Shared Memory Total", 8192);
        igpu.AddMemory("D3D Dedicated Memory Total", 0);
        igpu.AddClock("GPU Core", 1250);
        if (igpu.Load != 68 || igpu.CoreClock != 1250 || igpu.MemoryTotal != null ||
            igpu.SharedUsed != 490 || igpu.SharedLimit != 8192 || igpu.MemoryUsed != null) throw new Exception("Intel integrated");

        var amd = new GpuReadings();
        amd.AddTemperature("GPU Memory", 84);
        amd.AddTemperature("GPU Hot Spot", 88);
        amd.AddTemperature("GPU Core", -1);
        amd.AddLoad("GPU Memory", 92);
        amd.AddLoad("GPU Core", 101);
        if (amd.Temperature != null || amd.Load != null) throw new Exception("Invalid core data");
        amd.AddTemperature("GPU Core", 61);
        amd.AddClock("GPU Memory", 2050);
        amd.AddClock("GPU SoC", 760);
        amd.AddLoad("GPU Core", 0);
        amd.AddLoad("D3D 3D", 72);
        amd.AddMemory("D3D Dedicated Memory Used", 700);
        amd.AddMemory("D3D Dedicated Memory Total", 7900);
        if (amd.Load != 0 || amd.MemoryUsed != 700 || amd.MemoryTotal != 7900 || amd.SharedUsed != null ||
            amd.Temperature != 61 || amd.MemoryClock != 2050 || amd.CoreClock != null) throw new Exception("AMD fallback");
        amd.AddMemory("GPU Memory Used", 730);
        amd.AddMemory("GPU Memory Total", 8192);
        amd.AddMemory("D3D Dedicated Memory Used", 750);
        if (amd.MemoryUsed != 730 || amd.MemoryTotal != 8192) throw new Exception("Driver priority");

        var arc = new GpuReadings();
        arc.AddLoad("GPU Render/Compute", 51);
        arc.AddLoad("GPU Media", 65);
        if (arc.Load != 65) throw new Exception("Arc engines");
        arc.AddLoad("GPU Core", 32);
        if (arc.Load != 32) throw new Exception("Arc global");
      }
    }`)
  execFileSync(compiler, ['/nologo', '/out:' + exe, resolve('tools/sensors/GpuReadings.cs'), file], { windowsHide: true })
  execFileSync(exe, { windowsHide: true })
})

test('updater cleanup removes only the matching installer and empty download folder', { skip: process.platform !== 'win32' }, async () => {
  const { execFileSync, spawnSync } = require('node:child_process')
  const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
  const driver = path('cleanup-test.cs')
  const helper = path('cleanup-test.exe')
  await io.writeFile(driver, `
    using System.Reflection;
    [assembly: AssemblyProduct("Switchboard")]
    [assembly: AssemblyInformationalVersion("2.3.15")]
    class Check {
      static int Main(string[] args) {
        return UpdateCleanup.RemoveInstaller(args[0], args[1], "2.3.15") ? 0 : 1;
      }
    }`)
  execFileSync(compiler, ['/nologo', '/out:' + helper, resolve('tools/windows/UpdateCleanup.cs'), driver], { windowsHide: true })
  const downloads = path('Test Downloads')
  const folder = join(downloads, 'Switchboard-2.3.15-A7b9Cd')
  const setup = join(folder, 'Switchboard-Setup-2.3.15.exe')
  const run = file => spawnSync(helper, [downloads, file], { windowsHide: true, timeout: 20000 }).status
  await io.mkdir(folder, { recursive: true })
  const other = join(folder, 'keep.txt')
  await io.writeFile(other, 'keep')
  for (const file of [join(folder, 'Switchboard-2.3.15-portable.exe'),
    join(folder, 'Switchboard-Setup-2.3.16.exe'), join(downloads, 'Switchboard-Setup-2.3.15.exe'),
    path('outside', 'Switchboard-2.3.15-AbCd12', 'Switchboard-Setup-2.3.15.exe')]) {
    await io.mkdir(require('node:path').dirname(file), { recursive: true })
    await io.copyFile(helper, file)
    assert.equal(run(file), 1)
    assert.ok(fs.existsSync(file))
  }
  await io.writeFile(setup, 'unrelated data')
  assert.equal(run(setup), 1)
  assert.equal(await io.readFile(setup, 'utf8'), 'unrelated data')
  await io.copyFile(helper, setup)
  assert.equal(run(setup), 0)
  assert.equal(fs.existsSync(setup), false)
  assert.equal(await io.readFile(other, 'utf8'), 'keep')
  const empty = join(downloads, 'Switchboard-2.3.15-ABC123')
  const final = join(empty, 'Switchboard-Setup-2.3.15.exe')
  await io.mkdir(empty)
  await io.copyFile(helper, final)
  assert.equal(run(final), 0)
  assert.equal(fs.existsSync(empty), false)
})

test('legacy build tools can use patched glob through callback, promise and sync APIs', async () => {
  const glob = require('glob')
  const cwd = path('glob {fixture}')
  await io.mkdir(cwd)
  await io.writeFile(join(cwd, 'example.txt'), 'test')
  const options = { cwd }
  assert.deepEqual(glob.sync('*.txt', options), ['example.txt'])
  assert.deepEqual(await require('node:util').promisify(glob.glob)('*.txt', options), ['example.txt'])
  assert.deepEqual(await glob('*.txt', options), ['example.txt'])
  assert.equal(glob.hasMagic('*.txt'), true)
})

test('installation guard protects unrelated files, refuses links and rolls back busy files',
  { skip: process.platform !== 'win32' }, async () => {
    const { execFileSync, spawnSync } = require('node:child_process')
    const compiler = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
    const guard = path('guard.exe')
    const folder = path('test installation')
    const exe = join(folder, 'Switchboard.exe')
    const uninstaller = join(folder, 'Uninstall Switchboard.exe')
    const resources = join(folder, 'resources')
    const data = join(resources, 'app.asar')
    const personal = join(resources, 'personal.txt')
    await io.mkdir(folder)
    await io.writeFile(path('inventory'), ['Switchboard.exe', 'Uninstall Switchboard.exe', 'resources\\app.asar'].join('\n'))
    await io.writeFile(path('product.cs'), 'using System.Reflection; [assembly: AssemblyProduct("Switchboard")] class App { static void Main() {} }')
    execFileSync(compiler, ['/nologo', '/out:' + guard, '/resource:' + path('inventory') + ',inventory',
      resolve('tools/installer/InstallGuard.cs')], { windowsHide: true })
    const run = (...args) => spawnSync(guard, args, { windowsHide: true }).status
    assert.equal(run('target', folder, ''), 0)
    execFileSync(compiler, ['/nologo', '/out:' + exe, path('product.cs')], { windowsHide: true })
    await io.copyFile(exe, uninstaller)
    const outside = path('guard-external-data')
    await io.mkdir(outside)
    await io.writeFile(join(outside, 'app.asar'), 'external')
    await io.symlink(outside, resources, 'junction')
    assert.equal(run('remove', folder), 1)
    assert.equal(await io.readFile(join(outside, 'app.asar'), 'utf8'), 'external')
    await io.unlink(resources)
    await io.mkdir(resources)
    await io.writeFile(data, 'app')
    assert.equal(run('target', folder, ''), 1)
    assert.equal(run('target', folder, folder), 0)
    assert.equal(run('upgrade', folder), 0)
    await io.writeFile(personal, 'keep')
    assert.equal(run('upgrade', folder), 1)
    const locker = path('lock.ps1')
    await io.writeFile(locker, '$f=[IO.File]::OpenRead($args[1]); try { & $args[0] remove $args[2]; exit $LASTEXITCODE } finally { $f.Dispose() }')
    assert.equal(spawnSync('powershell.exe', ['-NoProfile','-NonInteractive','-File',locker,guard,uninstaller,folder],
      { windowsHide: true }).status, 1)
    assert.ok(fs.existsSync(exe) && fs.existsSync(uninstaller) && fs.existsSync(data))
    assert.equal(run('remove', folder), 0)
    assert.equal(await io.readFile(personal, 'utf8'), 'keep')
    assert.ok(!fs.existsSync(exe) && !fs.existsSync(uninstaller) && !fs.existsSync(data))
  })
