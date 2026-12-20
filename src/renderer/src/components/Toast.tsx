import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '../lib/cn'

export type ToastKind = 'success' | 'error' | 'info' | 'warning'

export interface ToastItem {
  id: string
  title: string
  message?: string
  kind: ToastKind
}

const icons = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle
} as const

export function ToastStack({
  toasts,
  onDismiss
}: {
  toasts: ToastItem[]
  onDismiss: (id: string) => void
}): JSX.Element {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(360px,calc(100vw-32px))] flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = icons[toast.kind]
        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className="message-panel panel-elevated animate-fade-in pointer-events-auto flex items-start gap-2.5 rounded-[8px] p-3"
          >
            <Icon
              className={cn(
                'mt-0.5 h-4 w-4 shrink-0',
                toast.kind === 'success'
                  ? 'text-signal'
                  : toast.kind === 'error'
                    ? 'text-rose'
                    : toast.kind === 'warning'
                      ? 'text-amber'
                      : 'text-muted'
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-ink">{toast.title}</p>
              {toast.message ? (
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{toast.message}</p>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(toast.id)}
              className="rounded p-1 text-faint transition-colors hover:bg-[var(--overlay-5)] hover:text-ink"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
