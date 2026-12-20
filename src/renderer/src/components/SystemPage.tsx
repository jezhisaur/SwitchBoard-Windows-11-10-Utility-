import { useState } from 'react'
import {
  Cpu,
  HardDrive,
  MemoryStick,
  MonitorCog,
  Network,
  RefreshCw
} from 'lucide-react'
import type { UutSystemInfo } from '../../../shared/types'
import { formatBytes } from '../lib/format'
import { useProgress } from '../lib/progress'
import { PageHeader } from './PageHeader'
import { Button } from './ui/Button'
import { InlineNotice, ToolSection } from './tools/ToolUi'

export function SystemPage(): JSX.Element {
  const progress = useProgress()
  const [systemBusy, setSystemBusy] = useState(false)
  const [systemInfo, setSystemInfo] = useState<UutSystemInfo | null>(null)
  const [systemError, setSystemError] = useState('')

  const scanSystem = async (): Promise<void> => {
    const taskId = progress.start('Scanning system information…')
    setSystemBusy(true)
    setSystemError('')
    try {
      setSystemInfo(await window.api.getUutSystemInfo())
    } catch (error) {
      setSystemError(error instanceof Error ? error.message : 'Could not read system information.')
    } finally {
      setSystemBusy(false)
      progress.finish(taskId)
    }
  }

  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow="System"
        title="System information"
        subtitle="Windows, hardware, storage and network details from this PC."
      />
      <div className="space-y-3">
        <ToolSection
          title="System summary"
          action={
            <Button variant="secondary" size="sm" loading={systemBusy} onClick={() => void scanSystem()}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Scan system
            </Button>
          }
        >
          {systemError ? <p className="mb-2 text-[11px] text-rose">{systemError}</p> : null}
          {systemInfo ? (
            <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
              <SystemRow icon={MonitorCog} label="OS" value={`${systemInfo.osName} · ${systemInfo.build}`} />
              <SystemRow icon={Cpu} label="CPU" value={systemInfo.cpu} />
              <SystemRow icon={MemoryStick} label="Memory" value={formatBytes(systemInfo.totalMemory)} />
              <SystemRow icon={Network} label="IPv4" value={systemInfo.ipv4.join(', ') || '—'} />
              <SystemRow icon={Network} label="IPv6" value={systemInfo.ipv6.join(', ') || '—'} />
              <SystemRow icon={HardDrive} label="System type" value={systemInfo.systemType} />
              <div className="sm:col-span-2">
                <SystemRow icon={Cpu} label="GPUs" value={systemInfo.gpus.join(', ') || '—'} />
                <SystemRow
                  icon={HardDrive}
                  label="Disks"
                  value={
                    systemInfo.disks.length
                      ? systemInfo.disks.map((disk) => `${disk.model} (${formatBytes(disk.size)})`).join(', ')
                      : '—'
                  }
                />
              </div>
            </div>
          ) : (
            <InlineNotice>
              Scan the system to read the OS edition, CPU, GPUs, memory, disks and active IP addresses.
            </InlineNotice>
          )}
        </ToolSection>
      </div>
    </div>
  )
}

function SystemRow({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Cpu
  label: string
  value: string
}): JSX.Element {
  return (
    <div className="flex items-start gap-2 border-b border-[var(--line-1)] py-1.5 last:border-0">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.75} />
      <span className="w-20 shrink-0 text-[10px] text-faint">{label}</span>
      <span className="min-w-0 flex-1 break-words text-[10.5px] text-muted">{value}</span>
    </div>
  )
}
