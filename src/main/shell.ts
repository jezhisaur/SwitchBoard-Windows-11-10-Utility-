import { execFile, spawn } from 'child_process'
import { promisify } from 'util'

export const SYSTEM32 = `${process.env.SystemRoot ?? 'C:\\Windows'}\\System32`
export const POWERSHELL = `${SYSTEM32}\\WindowsPowerShell\\v1.0\\powershell.exe`
// Avoid loading user-installed or PowerShell Core modules in elevated Windows PowerShell.
export const SYSTEM_MODULES = `${SYSTEM32}\\WindowsPowerShell\\v1.0\\Modules`

// Resolve only after Windows accepts the launch. Spawn failures are asynchronous.
export function launchDetached(file: string, args: string[], verbatim = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      detached: true, stdio: 'ignore', windowsVerbatimArguments: verbatim,
      ...(verbatim ? { argv0: '"' + file + '"' } : {})
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
export const execFileAsync = promisify(execFile)

export const encodePowerShell = (script: string): string =>
  Buffer.from(script, 'utf16le').toString('base64')

const UTF8_PREAMBLE = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
`

export async function runPowerShellText(
  script: string,
  timeoutMs = 60000,
  signal?: AbortSignal
): Promise<string> {
  const { stdout } = await execFileAsync(
    POWERSHELL,
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodePowerShell(UTF8_PREAMBLE + script)],
    { env: { ...process.env, PSModulePath: SYSTEM_MODULES }, windowsHide: true, signal, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }
  )
  return stdout
}

export async function runPowerShellJson<T>(
  script: string,
  timeoutMs = 60000,
  signal?: AbortSignal
): Promise<T> {
  const output = await runPowerShellText(script, timeoutMs, signal)
  const start = Math.min(
    ...[output.indexOf('{'), output.indexOf('[')].filter((index) => index >= 0)
  )
  if (!Number.isFinite(start) || start < 0) {
    throw new Error('PowerShell returned no JSON data.')
  }
  return JSON.parse(output.slice(start)) as T
}

// Keep registry values and task names out of PowerShell syntax, including smart quotes.
export const psQuote = (value: string): string =>
  `([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${encodePowerShell(value)}')))`

export const powershellBoolean = (value: boolean): string => (value ? '$true' : '$false')
