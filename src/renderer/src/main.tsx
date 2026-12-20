import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/jetbrains-mono'
import './styles.css'
import App from './App'
import type { Settings } from '../../shared/types'
import { applyTheme } from './lib/theme'
import { ProgressProvider } from './lib/progress'
import { ErrorBoundary } from './components/ErrorBoundary'

window.addEventListener('error', (event) => {
  const message = event.error instanceof Error
    ? `${event.error.stack ?? event.error.message}\n${event.message}`
    : event.message
  void window.api?.reportRendererError(message).catch(() => undefined)
})

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason
  const message = reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)
  void window.api?.reportRendererError(message).catch(() => undefined)
})

async function bootstrap(): Promise<void> {
  const initialSettings: Settings | null = await window.api.getSettings().catch(() => null)
  applyTheme(initialSettings?.theme ?? 'standard')

  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <ProgressProvider>
          <App initialSettings={initialSettings} />
        </ProgressProvider>
      </ErrorBoundary>
    </React.StrictMode>
  )
}

void bootstrap()
