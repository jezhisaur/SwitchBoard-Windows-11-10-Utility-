import type { RamAction } from './types'

export const RAM_ACTIONS: RamAction[] = [
  {
    id: 'standby',
    title: 'Empty standby list',
    short: 'Reclaim cached pages',
    description:
      'Removes reusable cached pages from the standby list. Windows already reclaims these pages when applications need RAM.',
    warning:
      'Safe for normal use. Expect a short burst of disk activity and slightly slower app launches while caches rebuild.',
    switch: '-Et',
    risk: 'safe',
    icon: 'layers',
    accent: 'emerald'
  },
  {
    id: 'priority0',
    title: 'Empty priority-0 standby',
    short: 'Narrow cache cleanup',
    description:
      'Clears only the lowest-priority standby cache. This is narrower and gentler than emptying the full standby list.',
    warning: 'Low risk. Best when you want a smaller cleanup without touching the entire standby cache.',
    switch: '-E0',
    risk: 'safe',
    icon: 'sparkles',
    accent: 'cyan'
  },
  {
    id: 'modified',
    title: 'Empty modified page list',
    short: 'Flush modified pages',
    description:
      'Asks Windows to write modified pages to disk and move them out of the modified list. This can cause meaningful disk I/O.',
    warning:
      'Advanced. This usually does not improve performance and should not be used routinely. Save your work before running it.',
    switch: '-Em',
    risk: 'advanced',
    icon: 'fileStack',
    accent: 'amber'
  },
  {
    id: 'workingsets',
    title: 'Trim process working sets',
    short: 'Force pages out of RAM',
    description:
      'Trims the working sets of running processes. The used-RAM number can fall, but pages may be faulted back immediately.',
    warning:
      'Disruptive. Applications may stutter or slow down while pages are reloaded. Use only when you understand the trade-off.',
    switch: '-Ew',
    risk: 'disruptive',
    icon: 'scissors',
    accent: 'rose'
  }
]

export const getAction = (id: string): RamAction | undefined =>
  RAM_ACTIONS.find((action) => action.id === id)

export const RISK_LABEL: Record<RamAction['risk'], string> = {
  safe: 'Safe',
  advanced: 'Advanced',
  disruptive: 'Disruptive'
}
