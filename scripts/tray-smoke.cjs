// Run after the production build. Exercise a real Electron tray with an isolated profile.
const { app, Tray } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const child = require('node:child_process')
const profile = mkdtempSync(join(tmpdir(), 'switchboard-tray-'))
for (const key of ['userData', 'sessionData', 'temp', 'appData']) app.setPath(key, profile)
process.argv.push('--user-data-dir=' + profile)
delete process.env.ELECTRON_RENDERER_URL
writeFileSync(join(profile, 'settings.json'), JSON.stringify({ dryRun: true, rammapPath: join(profile, 'test-only.exe'), theme: process.env.TEST_THEME || 'standard' }))

const workers = []
const spawn = child.spawn
child.spawn = function (file, ...args) {
  const proc = spawn.call(this, file, ...args)
  const name = basename(file).toLowerCase()
  if (['sensors.exe', 'typeperf.exe', 'powershell.exe'].includes(name)) {
    workers.push({ name, proc })
  }
  return proc
}
let tray, menu
const setMenu = Tray.prototype.setContextMenu
Tray.prototype.setContextMenu = function (value) {
  tray = this
  menu = value
  return setMenu.call(this, value)
}
const running = () => workers.filter(({proc}) => proc.exitCode === null && proc.signalCode === null)
async function until(check, description) {
  for (let i = 0; i < 120; i++) {
    if (await check()) return
    await delay(100)
  }
  throw Error(description + ', running workers ' + running().map(w => w.name))
}
app.on('browser-window-created', (_, win) => {
  const materials = []
  const material = win.setBackgroundMaterial.bind(win)
  win.setBackgroundMaterial = value => { materials.push(value); material(value) }
  win.setOpacity(0)
  // Keep the transparent test window from intercepting desktop clicks.
  win.setIgnoreMouseEvents(true)
  win.setSkipTaskbar(true)
  win.show = () => win.showInactive()
  win.focus = () => {}
  win.once('ready-to-show', async () => {
    try {
      const run = code => win.webContents.executeJavaScript(code)
      const stamp = () => run('window.api.getLastMemory().then(v => v?.timestamp || 0)')
      const active = async previous => {
        await until(async () => win.isVisible() && !win.isMinimized() && await stamp() > previous &&
          running().some(w => w.name === 'sensors.exe'), 'Monitoring did not start')
        if (process.env.TEST_THEME === 'acrylic' && Number(require('os').release().split('.')[2]) >= 22621) {
          await until(() => materials.at(-1) === 'acrylic', 'Missing acrylic')
          if (previous) assert.deepEqual(materials.slice(-2), ['none', 'acrylic'])
          materials.length = 0
        }
        assert.equal(running().length, 2)
        console.log('Active', running().map(w => w.name))
      }
      const minimize = async () => {
        await run('window.api.window.minimize()')
        await until(() => tray && !tray.isDestroyed() && !win.isVisible() && !running().length,
          'Window or monitors stayed active')
        const count = workers.length
        const last = await stamp()
        await run('window.api.restartMonitor()')
        await run('window.api.getHardwareTelemetry()')
        await delay(2300)
        assert.equal(await stamp(), last)
        assert.equal(workers.length, count)
        console.log('Hidden, no monitor workers or RAM updates')
        return last
      }
      await active(0)
      const last = await minimize()
      tray.emit('click')
      await active(last)
      assert.ok(tray.isDestroyed())
      const next = await minimize()
      menu.items[0].click()
      await active(next)
      assert.ok(tray.isDestroyed())
      await minimize()
      app.once('will-quit', () => {
        if (!tray.isDestroyed() || running().length) app.exit(1)
        else console.log('Tray quit cleaned up')
      })
      menu.items.at(-1).click()
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(1), 60000)
require('../out/main/index.js')
