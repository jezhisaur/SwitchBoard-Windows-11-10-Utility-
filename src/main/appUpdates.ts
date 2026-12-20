import { app, dialog, shell } from 'electron'
import type { BrowserWindow } from 'electron'
import { mkdtemp, rename, rmdir, unlink } from 'fs/promises'
import { join } from 'path'
import { downloadBuild, latestBuild, UpdateError } from './release'
import { getSettings } from './store'
import { windowsQuery } from './windowsHelper'

let active: AbortController | undefined
let startup: NodeJS.Timeout | undefined

function visible(win: BrowserWindow | null): win is BrowserWindow {
  return !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()
}

export function cancelAppUpdate(): void {
  clearTimeout(startup)
  active?.abort()
}

export function scheduleAppUpdate(getWindow: () => BrowserWindow | null): void {
  if (!app.isPackaged) return
  startup = setTimeout(() => {
    const win = getWindow()
    if (visible(win) && getSettings().autoCheckUpdates) void checkAppUpdate(win, true)
  }, 12000)
}

export async function checkAppUpdate(win: BrowserWindow | null, automatic = false): Promise<string> {
  if (!visible(win)) return 'Open Switchboard to check for updates.'
  if (!app.isPackaged) return 'Update checks are available in packaged builds.'
  if (active) return 'An update check is already in progress.'
  clearTimeout(startup)
  const controller = new AbortController()
  active = controller
  const portable = !!process.env.PORTABLE_EXECUTABLE_FILE
  let folder = ''
  let partial = ''
  let unverified = ''
  let downloading = false
  let last = -1
  const progress = (percent: number): void => {
    if (last === percent || win.isDestroyed()) return
    last = percent
    win.setProgressBar(percent < 0 ? -1 : percent / 100)
    win.webContents.send('app:update-progress', percent)
  }
  const notify = async (message: string): Promise<string> => {
    if (visible(win)) await dialog.showMessageBox(win, { title: 'Switchboard updates', message }).catch(() => {})
    return message
  }
  try {
    const signal = controller.signal
    const current = app.getVersion()
    const build = await latestBuild(current, portable, AbortSignal.any([signal, AbortSignal.timeout(15000)]))
    if (!build) return 'No newer stable release is available.'
    if (!visible(win) || signal.aborted || (automatic && !getSettings().autoCheckUpdates)) return 'Check dismissed.'
    const offer = await dialog.showMessageBox(win, {
      type: 'info', title: 'Switchboard updates',
      message: 'Switchboard v' + build.version + ' is available',
      detail: 'You have v' + current + '. Download the ' + (portable ? 'portable build' : 'installer') +
        ' (' + Math.ceil(build.size / 1048576) + ' MB) from the Switchboard GitHub release?\n\n' +
        'Switchboard verified the release signature and will check the download against the signed SHA-256 checksum. Windows may warn about an unknown publisher.',
      buttons: ['Download', 'Not now'], defaultId: 1, cancelId: 1
    })
    if (offer.response !== 0 || !visible(win) || signal.aborted) return 'Update postponed.'
    downloading = true
    folder = await mkdtemp(join(app.getPath('downloads'), 'Switchboard-' + build.version + '-'))
    const file = join(folder, build.name)
    partial = file + '.part'
    progress(0)
    await downloadBuild(build, partial, AbortSignal.any([signal, AbortSignal.timeout(300000)]),
      fraction => progress(Math.min(99, Math.floor(fraction * 100))))
    await rename(partial, file)
    partial = ''
    unverified = file
    await windowsQuery(['check-update', file, build.version, build.digest], 30000, signal)
    unverified = ''
    progress(-1)
    const saved = 'Verified v' + build.version + ' saved in Downloads.'
    if (!visible(win) || signal.aborted) return saved
    if (portable) {
      shell.showItemInFolder(file)
      return await notify(saved + ' Close Switchboard and open the new portable file to use it.')
    }
    const choice = await dialog.showMessageBox(win, {
      type: 'question', title: 'Switchboard updates', message: 'Install Switchboard v' + build.version + '?',
      detail: 'The version and signed checksum match. Finish any running tasks first. Switchboard will close and Windows Setup will open. Your settings and history are kept.\n\n' + file,
      buttons: ['Close and install', 'Later'], defaultId: 1, cancelId: 1
    })
    if (choice.response !== 0 || !visible(win) || signal.aborted) return saved
    await windowsQuery(['start-update', file, build.version, build.digest], 30000, signal)
    app.quit()
    return 'Setup started.'
  } catch (error) {
    if (controller.signal.aborted) return 'Update cancelled.'
    const message = error instanceof UpdateError ? error.message : downloading
      ? 'Could not download, verify or open the update. Check your connection and Downloads folder.'
      : 'Could not reach GitHub. Check your connection and try again.'
    if (automatic && downloading) return await notify(message)
    return message
  } finally {
    progress(-1)
    if (partial) await unlink(partial).catch(() => {})
    if (unverified) await unlink(unverified).catch(() => {})
    if (folder && (partial || unverified)) await rmdir(folder).catch(() => {})
    active = undefined
  }
}
