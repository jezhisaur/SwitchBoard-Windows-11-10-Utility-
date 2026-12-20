import { Files, Layers3, Scissors, Sparkles } from 'lucide-react'
import { cn } from '../lib/cn'

const ICONS = {
  layers: Layers3,
  sparkles: Sparkles,
  fileStack: Files,
  scissors: Scissors
} as const

export const ACCENT = {
  emerald: {
    text: 'text-[var(--signal-bright)]',
    bg: 'bg-signal/[0.09]',
    border: 'border-signal/20',
    gradient: 'from-signal/60 to-transparent',
    dot: 'bg-signal'
  },
  cyan: {
    text: 'text-[var(--cyan-bright)]',
    bg: 'bg-[var(--overlay-4)]',
    border: 'border-[var(--line-5)]',
    gradient: 'from-white/20 to-transparent',
    dot: 'bg-muted'
  },
  amber: {
    text: 'text-[var(--amber-bright)]',
    bg: 'bg-amber/[0.09]',
    border: 'border-amber/20',
    gradient: 'from-amber/60 to-transparent',
    dot: 'bg-amber'
  },
  rose: {
    text: 'text-[var(--rose-bright)]',
    bg: 'bg-rose/[0.09]',
    border: 'border-rose/25',
    gradient: 'from-rose/60 to-transparent',
    dot: 'bg-rose'
  }
} as const

export type AccentName = keyof typeof ACCENT

export function ActionIcon({
  name,
  className
}: {
  name: string
  className?: string
}): JSX.Element {
  const Icon = ICONS[name as keyof typeof ICONS] ?? Sparkles
  return <Icon className={cn('h-5 w-5', className)} strokeWidth={1.75} />
}
