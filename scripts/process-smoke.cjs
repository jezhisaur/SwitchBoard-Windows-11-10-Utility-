// Isolated profile, real worker lifecycle. Intercept menus and cancel all confirmations.
const { app, Tray, Menu, dialog } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const child = require('node:child_process')
const profile = mkdtempSync(join(tmpdir(), 'switchboard-process-test-'))
for (const key of ['userData', 'sessionData', 'temp', 'appData']) app.setPath(key, profile)
process.argv.push('--user-data-dir=' + profile)
delete process.env.ELECTRON_RENDERER_URL
writeFileSync(join(profile, 'settings.json'), JSON.stringify({
  rammapPath: process.env.SWITCHBOARD_TEST_RAMMAP || join(profile, 'test-only.exe'), dryRun: true
}))
const workers = [], calls = []
let tray, popup
const spawn = child.spawn
child.spawn = function (file, ...args) {
  const proc = spawn.call(this, file, ...args)
  const name = basename(file).toLowerCase()
  if (name === 'switchboard.processes.exe') {
    const write = proc.stdin.write
    proc.stdin.write = function (...args) {
      calls.push(Date.now())
      return write.apply(this, args)
    }
  }
  if (name === 'switchboard.processes.exe' || name === 'sensors.exe') workers.push(proc)
  return proc
}
const setMenu = Tray.prototype.setContextMenu
Tray.prototype.setContextMenu = function (value) {
  tray = this
  return setMenu.call(this, value)
}
Menu.prototype.popup = function ({ callback }) {
  popup = this
  callback()
}
dialog.showMessageBox = async () => ({response:0})
const alive = () => workers.filter(w => w.exitCode === null && w.signalCode === null)
async function until(check) {
  for (let i = 0; i < 120; i++) {
    if (await check()) return
    await delay(100)
  }
  throw Error('Timed out waiting for ' + check)
}
app.on('browser-window-created', (_, win) => {
  win.setOpacity(0)
  win.setIgnoreMouseEvents(true)
  win.setSkipTaskbar(true)

  win.show = () => win.showInactive()
  win.focus = () => {}
  win.once('ready-to-show', async () => {
    const run = code => win.webContents.executeJavaScript(code)
    const navigate = label => run('Array.from(document.querySelectorAll("nav button")).find(b => b.textContent.trim() === ' + JSON.stringify(label) + ').click()')
    const stopped = async () => {
      await until(() => !alive().length)
      const count = calls.length
      await delay(2350)
      assert.equal(calls.length, count)
      assert.equal(alive().length, 0)
    }
    try {
      await until(() => alive().length === 1)
      assert.equal(calls.length, 0)
      await navigate('Processes')
      await until(() => calls.length >= 3)
      assert.equal(alive().length, 1)
      const times = [calls[1]-calls[0], calls[2]-calls[1]]
      console.log('Polling intervals in ms', times)
      assert.ok(times.every(ms => ms >= 1750 && ms < 2800))
      await run('document.querySelector("tbody tr").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true}))')
      await until(() => popup)
      assert.ok(popup.items.some(item => item.label === 'Copy PID'))
      assert.ok(popup.items.some(item => item.label.startsWith('End task') && !item.enabled))
      await run('window.api.window.minimize()')
      await until(() => tray && !win.isVisible())
      await stopped()
      tray.emit('click')
      await until(() => alive().length === 1 && calls.length > 3)
      const restored = calls.length
      await until(() => calls.length > restored)
      await navigate('Settings')
      await stopped()
      console.log('Process menu, dry run, tray, resume, and page cleanup passed')
      app.exit(0)
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(1), 45000)
require('../out/main/index.js')
