import type { ButtonHTMLAttributes } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
}

const variants: Record<Variant, string> = {
  primary: 'bg-[var(--accent)] text-[var(--button-primary-text)] hover:brightness-110',
  secondary:
    'border border-[var(--line-6)] bg-[var(--overlay-3)] text-ink hover:border-[var(--line-8)] hover:bg-[var(--overlay-5)]',
  ghost: 'text-muted hover:bg-[var(--overlay-5)] hover:text-ink',
  danger:
    'border border-rose/30 bg-rose/[0.1] text-[var(--rose-bright)] hover:border-rose/50 hover:bg-rose/[0.16]',
  subtle:
    'border border-[var(--line-3)] bg-transparent text-muted hover:border-[var(--line-7)] hover:text-ink'
}

const sizes: Record<Size, string> = {
  sm: 'h-7 gap-1.5 rounded-md px-2.5 text-[12px]',
  md: 'h-8 gap-2 rounded-md px-3.5 text-[12.5px]',
  lg: 'h-9 gap-2 rounded-md px-4 text-[13px]'
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps): JSX.Element {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex select-none items-center justify-center font-medium transition-colors duration-150 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 spin" aria-hidden="true" /> : null}
      {children}
    </button>
  )
}
