// Run with Electron after npm run build. Keep startup isolated from the user's profile.
const { app } = require('electron')
const { mkdtempSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const profile = mkdtempSync(join(tmpdir(), 'switchboard-smoke-'))
for (const key of ['userData', 'sessionData', 'temp', 'appData']) app.setPath(key, profile)
process.argv.push('--user-data-dir=' + profile)
delete process.env.ELECTRON_RENDERER_URL
writeFileSync(join(profile, 'settings.json'), JSON.stringify({
  rammapPath: process.env.SWITCHBOARD_TEST_RAMMAP || join(profile, 'test-only.exe'),
  dryRun: true, theme: 'acrylic'
}))
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
app.on('browser-window-created', (_, win) => {
  win.setOpacity(0)
  win.once('ready-to-show', async () => {
    const run = code => win.webContents.executeJavaScript(code)
    const until = async condition => {
      for (let i = 0; i < 100; i++) {
        if (await run(condition)) return
        await delay(100)
      }
      throw Error('Timed out waiting for ' + condition)
    }
    const open = async text => {
      const button = 'Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim().startsWith(' + JSON.stringify(text) + '))'
      await until(button + ' !== undefined')
      await run(button + '.click()')
      await until('!!document.querySelector(".dialog-handle")')
      await delay(220)
    }
    const rect = () => run(`(() => {
      const header = document.querySelector('.dialog-handle')
      const panel = header.closest('.message-panel')
      const r = panel.getBoundingClientRect()
      const h = header.getBoundingClientRect()
      return { x: Math.round(h.left + 18), y: Math.round(h.top + 15),
        left: r.left, top: r.top, right: innerWidth - r.right, bottom: innerHeight - r.bottom,
        color: getComputedStyle(panel).backgroundColor }
    })()`)
    const drag = async (x, y) => {
      const start = await rect()
      const send = (type, px, py) => win.webContents.sendInputEvent({
        type, x: px, y: py, button: 'left', clickCount: 1,
        modifiers: type === 'mouseMove' ? ['leftButtonDown'] : []
      })
      send('mouseDown', start.x, start.y)
      await delay(60)
      send('mouseMove', x, y)
      await delay(60)
      send('mouseUp', x, y)
      await delay(100)
      return rect()
    }
    try {
      await open('Empty standby list')
      const start = await rect()
      console.log('Initial', start)
      assert.match(start.color, /0\.98/)
      const moved = await drag(start.x + 85, start.y + 35)
      assert.ok(Math.abs(moved.left - start.left - 85) < 2)
      assert.ok(Math.abs(moved.top - start.top - 35) < 2)
      const edge = await drag(...await run('[innerWidth - 1, innerHeight - 1]'))
      assert.ok(edge.right >= 11 && edge.right <= 13 && edge.bottom >= 11)
      win.setMinimumSize(800, 500)
      win.setContentSize(1024, 576)
      await delay(300)
      const fit = await rect()
      assert.ok(fit.right >= 11 && fit.bottom >= 11)
      await run('document.querySelector(".dialog-handle button").click()')
      await until('!document.querySelector(".dialog-handle")')
      await open('Empty standby list')
      const reset = await rect()
      assert.ok(Math.abs(reset.left - reset.right) < 2)
      win.webContents.sendInputEvent({type: 'keyDown', keyCode: 'Escape'})
      win.webContents.sendInputEvent({type: 'keyUp', keyCode: 'Escape'})
      await until('!document.querySelector(".dialog-handle")')
      await run('Array.from(document.querySelectorAll("nav button")).find(b => b.textContent.trim() === "Workspaces").click()')
      await open('New workspace')
      const workspace = await drag(1, 1)
      assert.ok(workspace.left >= 11 && workspace.left <= 13 && workspace.top >= 11)
      console.log('Passed drag, bounds, resize, close, recenter, Escape and workspace checks')
      app.exit(0)
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(1), 30000)
require('../out/main/index.js')
