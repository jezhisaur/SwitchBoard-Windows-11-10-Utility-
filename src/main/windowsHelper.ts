import { app } from 'electron'
import { join } from 'path'
import { execFileAsync } from './shell'

export function windowsHelper(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'Switchboard.Windows.exe')
    : join(__dirname, '../../build/generated/Switchboard.Windows.exe')
}

export async function windowsQuery(args: string[], timeout: number, signal?: AbortSignal): Promise<string[]> {
  const { stdout } = await execFileAsync(windowsHelper(), args, { timeout, signal, windowsHide: true })
  return stdout.split(/\r?\n/).filter(Boolean)
}
