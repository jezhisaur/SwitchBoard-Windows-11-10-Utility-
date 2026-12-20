import { app, clipboard, dialog, Menu, type BrowserWindow } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { createInterface } from 'readline'
import { join } from 'path'
import type { ProcessInfo } from '../shared/types'
import { execFileAsync } from './shell'
import { getSettings } from './store'
import { openShortcut } from './shortcuts'

const helper = app.isPackaged
  ? join(process.resourcesPath, 'Switchboard.Processes.exe')
  : join(__dirname, '../../build/generated/Switchboard.Processes.exe')

let worker: ChildProcessWithoutNullStreams | undefined
let pending: Promise<ProcessInfo[]> | undefined
let complete: ((rows: ProcessInfo[]) => void) | undefined
let timer: NodeJS.Timeout | undefined
let rows: ProcessInfo[] = []
let menu: Menu | undefined
let confirming = false

function finish(result: ProcessInfo[]): void {
  clearTimeout(timer)
  rows = result
  complete?.(rows)
  complete = undefined
  pending = undefined
}

export function stopProcesses(): void {
  const previous = worker
  worker = undefined
  finish([])
  menu?.closePopup()
  menu = undefined
  previous?.kill()
}

function start(): ChildProcessWithoutNullStreams {
  const child = spawn(helper, [], { windowsHide: true })
  worker = child
  const failed = (): void => {
    if (worker === child) stopProcesses()
  }
  child.once('error', failed)
  child.once('exit', failed)
  child.stdin.on('error', failed)
  child.stderr.resume()
  const reader = createInterface({ input: child.stdout })
  reader.on('error', failed)
  reader.on('line', line => {
    if (worker !== child || !complete) return
    try {
      const result = JSON.parse(line)
      if (!Array.isArray(result)) return failed()
      finish(result)
    } catch { failed() }
  })
  return child
}

// The helper waits on stdin between requests. No timer enumerates processes in the main process.
export function listProcesses(): Promise<ProcessInfo[]> {
  if (pending) return pending
  const child = worker ?? start()
  const request = new Promise<ProcessInfo[]>(resolve => { complete = resolve })
  pending = request
  timer = setTimeout(stopProcesses, 8000)
  child.stdin.write('list\n')
  timer.unref()
  return request
}

function visible(win: BrowserWindow): boolean {
  return !win.isDestroyed() && win.isVisible() && !win.isMinimized()
}

async function endTask(win: BrowserWindow, row: ProcessInfo): Promise<void> {
  const session = worker
  if (!session || confirming || !visible(win) || getSettings().dryRun) return
  confirming = true
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning', title: 'Switchboard', buttons: ['Cancel', 'End task'], defaultId: 0, cancelId: 0,
      message: `End ${row.name} (PID ${row.pid})?`,
      detail: 'The process will stop immediately. Unsaved work may be lost.'
    })
    if (response !== 1 || session !== worker || !visible(win) || getSettings().dryRun) return
    await execFileAsync(helper, ['end', String(row.pid), row.identity], { windowsHide: true, timeout: 8000 })
  } catch {
    if (visible(win)) await dialog.showMessageBox(win, {
      type: 'error', message: 'Could not end the task.',
      detail: 'The process may have exited, changed or denied access. Refresh the list and try again.'
    })
  } finally {
    confirming = false
  }
}

export function processMenu(win: BrowserWindow, pid: number, identity: string): void {
  if (!visible(win) || confirming || menu) return
  const row = rows.find(item => item.pid === pid && item.identity === identity)
  if (!row) return
  const allowed = /^\d{15,20}$/.test(row.identity) && pid > 4 && pid !== process.pid &&
    !app.getAppMetrics().some(item => item.pid === pid)
  const dryRun = getSettings().dryRun
  const popup = Menu.buildFromTemplate([
    { label: 'Copy process name', click: () => clipboard.writeText(row.name) },
    { label: 'Copy PID', click: () => clipboard.writeText(String(row.pid)) },
    { label: 'Open Task Manager', click: () => { void openShortcut('tool-taskmgr') } },
    { type: 'separator' },
    { label: dryRun ? 'End task (dry run enabled)' : 'End task', enabled: allowed && !dryRun,
      click: () => { void endTask(win, row) } }
  ])
  menu = popup
  popup.popup({ window: win, callback: () => { if (menu === popup) menu = undefined } })
}
