// Repeatable local comparison. Uses a temporary dry-run profile, no RAM actions.
const { app } = require('electron')
const { mkdtempSync, writeFileSync, readFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, join, resolve } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const child = require('node:child_process')
const profile = mkdtempSync(join(tmpdir(), 'switchboard-perf-'))
for (const key of ['userData', 'sessionData', 'temp', 'appData']) app.setPath(key, profile)
process.argv.push('--user-data-dir=' + profile)
delete process.env.ELECTRON_RENDERER_URL
writeFileSync(join(profile, 'settings.json'), JSON.stringify({
  rammapPath: process.env.SWITCHBOARD_TEST_RAMMAP || join(profile, 'test-only.exe'), dryRun: true,
  hardwareAcceleration: process.argv.includes('--accelerated')
}))
const start = Date.now()
const files = resolve('out/renderer')
const initialBytes = [...readFileSync(join(files,'index.html'),'utf8').matchAll(/"(?:\.\/)(assets\/[^"]+)"/g)]
  .reduce((n,m) => n + readFileSync(join(files,m[1])).length,0)
const workers = new Map()
const launches = []
for (const method of ['spawn','execFile']) {
  const original = child[method]
  child[method] = function (file,...args) {
    const proc = original.call(this,file,...args)
    const name = basename(file).toLowerCase()
    launches.push(name)
    workers.set(proc.pid,name)
    proc.once('exit',()=>workers.delete(proc.pid))
    return proc
  }
  if (method === 'execFile') {
    const custom = require('node:util').promisify.custom
    child[method][custom] = (...args) => new Promise((resolve,reject) => {
      child[method](...args,(err,stdout,stderr) => err ? reject(err) : resolve({stdout,stderr}))
    })
  }
}
app.on('browser-window-created', (_,win) => {
  win.setOpacity(0)
  win.setIgnoreMouseEvents(true)
  win.setSkipTaskbar(true)
  win.show = () => win.showInactive()
  win.focus = () => {}
  win.once('ready-to-show', async () => {
    const run = code => win.webContents.executeJavaScript(code)
    const until = async code => {
      for (let i=0;i<200;i++) {
        if (await run(code)) return Date.now()
        await delay(20)
      }
      throw Error(code)
    }
    const report = async label => {
      await delay(1500)
      app.getAppMetrics()
      await delay(4000)
      const m = app.getAppMetrics()
      console.log(JSON.stringify({label,byType:m.map(p=>[p.type,Math.round(p.memory.privateBytes/1024)]), electronPrivateMiB:Math.round(m.reduce((n,p)=>n+p.memory.privateBytes,0)/1024),
        electronCPU:m.reduce((n,p)=>n+p.cpu.percentCPUUsage,0).toFixed(3),
        workers:[...workers.values()], launches:launches.splice(0)}))
    }
    try {
      const overview = await until('!!document.querySelector("h1")')
      const data = await until('!!document.querySelector("[title=\\"Live telemetry\\"]")')
      console.log(JSON.stringify({initialBytes,overviewMs:overview-start,memoryMs:data-start}))
      await report('Overview')
      const clicked = Date.now()
      await run('Array.from(document.querySelectorAll("nav button")).find(b=>b.textContent.trim()==="Processes").click()')
      const rows = await until('!!document.querySelector("tbody tr td:nth-child(3)") && !!document.querySelector("tbody tr td:nth-child(3)").textContent')
      console.log(JSON.stringify({processRowsMs:rows-clicked}))
      await report('Processes')
      await run('window.api.window.minimize()')
      if (win.isVisible()) throw Error('Did not minimize')
      await report('Tray')
      app.exit(0)
    } catch (error) { console.error(error); app.exit(1) }
  })
})
setTimeout(()=>app.exit(1),45000)
require('../out/main/index.js')
