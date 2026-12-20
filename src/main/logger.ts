import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'fs'
import { join } from 'path'

const MAX_LOG_BYTES = 2 * 1024 * 1024

function logFile(): string {
  const dir = join(app.getPath('userData'), 'logs')
  mkdirSync(dir, { recursive: true })
  return join(dir, 'main.log')
}

function rotateIfNeeded(file: string): void {
  try {
    if (existsSync(file) && statSync(file).size > MAX_LOG_BYTES) {
      renameSync(file, file.replace(/\.log$/, '.old.log'))
    }
  } catch {
    // Logging must never break the app.
  }
}

function write(level: 'INFO' | 'ERROR', scope: string, message: string): void {
  try {
    const file = logFile()
    rotateIfNeeded(file)
    const line = `${new Date().toISOString()} [${level}] [${scope}] ${message}\n`
    appendFileSync(file, line, 'utf8')
  } catch {
    // Ignore a full or locked log file.
  }
}

export function logInfo(scope: string, message: string): void {
  write('INFO', scope, message)
}

export function logError(scope: string, error: unknown): void {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}\n${error.stack ?? ''}`
      : String(error)
  write('ERROR', scope, message)
}

export function logDir(): string {
  return join(app.getPath('userData'), 'logs')
}
