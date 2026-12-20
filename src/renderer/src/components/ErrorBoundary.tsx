import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, FolderOpen, RotateCcw } from 'lucide-react'
import { Button } from './ui/Button'
import logoUrl from '../assets/logo.svg?url'

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const message = `${error.stack ?? error.message}\n${info.componentStack ?? ''}`
    void window.api?.reportRendererError(message).catch(() => undefined)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="app-bg grid place-items-center p-8">
        <div className="panel-elevated w-full max-w-lg rounded-[10px] p-6 shadow-pop">
          <div className="flex items-start gap-3">
            <img src={logoUrl} alt="" className="h-10 w-10 rounded-[9px]" />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-amber">
                Recoverable error
              </p>
              <h1 className="mt-0.5 text-[17px] font-semibold tracking-tight text-ink">
                Something went wrong
              </h1>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                The interface caught the error so the rest of the app could stay alive. Reload the
                window, or open the log folder if it keeps happening.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-md border border-amber/25 bg-amber/[0.05] px-3 py-2.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" strokeWidth={1.75} />
            <p className="min-w-0 break-words font-mono text-[10px] leading-relaxed text-muted">
              {this.state.error.message}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => void window.api?.openLogs()}>
              <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
              Open logs
            </Button>
            <Button variant="primary" size="sm" onClick={() => window.location.reload()}>
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              Reload window
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
