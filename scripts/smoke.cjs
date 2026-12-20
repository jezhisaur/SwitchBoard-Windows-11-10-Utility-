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
  dryRun: true, hardwareAcceleration: !!process.env.SWITCHBOARD_TEST_GPU
}))
app.on('browser-window-created', (_, window) => {
  window.show = window.focus = () => {}
  window.webContents.once('did-finish-load', async () => {
    try {
      if (process.env.SWITCHBOARD_SMALL_SCREEN) {
        window.setMinimumSize(800, 500)
        window.setContentSize(1024, 576)
      }
      const result = await window.webContents.executeJavaScript(`
        (async () => {
          const settings = await window.api.getSettings()
          const info = await window.api.getAppInfo()
          const times = []
          const pages = [
            ['Overview', 'Memory overview'], ['Processes', 'Top processes'],
            ['Shader cache', 'Shader cache'], ['Network', 'Network diagnostics'], ['Storage', 'Storage explorer'],
            ['File toolkit', 'File toolkit'], ['Apps', 'App manager'],
            ['Workspaces', 'Workspace presets'], ['RAMMap', 'RAMMap'], ['Toolbox', 'Everything in one place'],
            ['Shortcuts', 'Windows shortcuts'], ['Startup', 'Startup manager'], ['History', 'Action history'],
            ['Activation', 'Windows activation'], ['System information', 'System information'], ['Settings', 'Settings']
          ]
          for (const [label, title] of pages) {
            const start = performance.now()
            const ready = () => Array.from(document.querySelectorAll('h1')).some(h => h.textContent === title)
            if (label !== 'Overview') {
              const button = Array.from(document.querySelectorAll('nav button')).find(b => b.textContent.trim() === label)
              if (!button) throw new Error('Navigation missing for ' + label)
              button.click()
            }
            if (!ready()) await new Promise((resolve, reject) => {
              const observer = new MutationObserver(() => {
                if (!ready()) return
                observer.disconnect()
                clearTimeout(timer)
                resolve()
              })
              const timer = setTimeout(() => {
                observer.disconnect()
                reject(Error('Timed out on ' + label))
              }, 5000)
              observer.observe(document.body, { subtree: true, childList: true, characterData: true })
            })
            if (label !== 'Overview') times.push(Math.round(performance.now() - start))
            if (label === 'Settings') {
              if (!document.body.innerText.includes('Switchboard updates')) throw Error('Missing app update controls')
              if (typeof window.api.checkAppUpdate !== 'function' || typeof window.api.cancelAppUpdate !== 'function') throw Error('Missing updater API')
              const toggle = document.querySelector('[aria-label="Check automatically at startup"]')
              if (!toggle || toggle.getAttribute('aria-checked') !== 'true') throw Error('Missing startup check')
              if (!document.body.innerText.includes('Stable Release')) throw Error('Missing release label')
              const checkSwitches = async () => {
                await new Promise(resolve => setTimeout(resolve, 300))
                const switches = document.querySelectorAll('.switch-root')
                if (switches.length !== 3) throw Error('Expected three settings switches')
                for (const control of switches) {
                  const track = control.getBoundingClientRect()
                  const thumb = control.querySelector('.switch-thumb').getBoundingClientRect()
                  const x = control.dataset.state === 'checked' ? track.right - thumb.right : thumb.left - track.left
                  const y = thumb.top - track.top
                  if (Math.abs(y - (track.bottom - thumb.bottom)) > 0.6 || Math.abs(x - y) > 0.6)
                    throw Error('Switch misaligned: ' + control.getAttribute('aria-label') + ' ' + [x,y])
                }
              }
              await checkSwitches()
              toggle.click()
              await checkSwitches()
              if ((await window.api.getSettings()).autoCheckUpdates !== false) throw Error('Update preference not saved')
            }
            if (label === 'System information') {
              const scan = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Scan system')
              if (!scan || document.querySelector('input[type=password]') ||
                  Object.keys(window.api).some(name => /Uut(Admin|Usb)|removeUut/i.test(name))) throw Error('Unexpected system controls')
              scan.click()
              for (let i = 0; i < 180 && !document.body.innerText.includes('IPv4'); i++) {
                await new Promise(resolve => setTimeout(resolve, 100))
              }
              if (!document.body.innerText.includes('IPv4') || !document.body.innerText.includes('GPUs')) throw Error('System scan failed')
            }
            if (!ready()) throw new Error('Page did not render: ' + title)
          }
          const cache = await window.api.getShaderCacheInfo()
          const vendors = [...new Set(cache.paths.map(p => p.source).filter(s => ['intel','amd','nvidia'].includes(s)))]
          return { vendors, width: innerWidth, height: innerHeight, isolated: settings.dryRun, electron: info.electron,
            pages: pages.length, navigationMs: times, medianMs: [...times].sort((a,b) => a-b)[7],
            nodeHidden: typeof require === 'undefined' }
        })()
      `)
      console.log(JSON.stringify(result))
      if (process.env.SWITCHBOARD_SMALL_SCREEN && (result.width > 1026 || result.height > 580)) {
        throw Error('Small window did not resize')
      }
      if (!result.isolated || result.pages !== 16 || !result.nodeHidden || !result.electron) throw Error('Smoke check failed')
      // Allow the last page to finish compositing and close through the normal cleanup path.
      await new Promise(resolve => setTimeout(resolve, 500))
      app.quit()
    } catch (error) {
      console.error(error)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(1), 30000)
require('../out/main/index.js')
