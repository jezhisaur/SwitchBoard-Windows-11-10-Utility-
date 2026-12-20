import { windowsQuery } from './windowsHelper'
import { app } from 'electron'
import { runPowerShellJson } from './shell'

export type Vendor = 'amd' | 'intel' | 'nvidia'
export interface Adapter { name: string; vendor?: Vendor }

export function vendorOf(name: string, id = ''): Vendor | undefined {
  const code = /VEN_([0-9A-F]{4})/i.exec(id)?.[1].toUpperCase()
  if (code) {
    if (code === '10DE') return 'nvidia'
    if (code === '1002') return 'amd'
    if (code === '8086') return 'intel'
    return undefined
  }
  if (/\b(nvidia|geforce|quadro)\b/i.test(name)) return 'nvidia'
  if (/\b(amd|radeon|ati)\b/i.test(name)) return 'amd'
  if (/\bintel\b/i.test(name)) return 'intel'
  return undefined
}

async function queryAdapters(): Promise<Adapter[]> {
  try {
    const devices = await windowsQuery(['adapters'], 5000)
    const rows = devices.map(line => {
      const [name, id] = line.split('\t')
      return { name: name.trim(), vendor: vendorOf(name, id) }
    }).filter(card => card.name)
    if (rows.length) return rows
  } catch {
    // Fall through on systems where application control blocks the helper.
  }
  try {
    const rows = await runPowerShellJson<{ Name: string; PNPDeviceID: string }[]>(`
      $cards = @(Get-CimInstance Win32_VideoController -ErrorAction Stop |
        Where-Object { $_.Name -and $_.ConfigManagerErrorCode -ne 45 } |
        Select-Object Name,PNPDeviceID)
      ConvertTo-Json -InputObject $cards -Compress`, 8000)
    return rows.map(row => ({ name: row.Name.trim(), vendor: vendorOf(row.Name, row.PNPDeviceID) }))
  } catch {
    // Chromium can still enumerate adapters when CIM is blocked.
    try {
      const info = await app.getGPUInfo('basic') as {
        gpuDevice?: { vendorId: number; deviceString?: string }[]
      }
      return (info.gpuDevice ?? []).flatMap(device => {
        const vendor = vendorOf('', 'VEN_' + device.vendorId.toString(16))
        if (!vendor) return []
        const label = { amd: 'AMD', nvidia: 'NVIDIA', intel: 'Intel' }[vendor]
        return [{ name: device.deviceString || label + ' graphics', vendor }]
      })
    } catch {
      return []
    }
  }
}

let cached: { until: number; result: Promise<Adapter[]> } | undefined

export function getAdapters(force = false): Promise<Adapter[]> {
  if (force || !cached || cached.until <= Date.now()) {
    cached = { until: Date.now() + 60000, result: queryAdapters() }
  }
  return cached.result
}
