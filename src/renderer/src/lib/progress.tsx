import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState
} from 'react'
import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

interface ProgressTask {
  id: string
  label: string
}

interface ProgressContextValue {
  start: (label: string) => string
  finish: (id: string) => void
  run: <T>(label: string, task: () => Promise<T>) => Promise<T>
}

const ProgressContext = createContext<ProgressContextValue | null>(null)

export function ProgressProvider({ children }: { children: ReactNode }): JSX.Element {
  const [tasks, setTasks] = useState<ProgressTask[]>([])
  const sequence = useRef(0)

  const start = useCallback((label: string): string => {
    sequence.current += 1
    const id = `progress-${sequence.current}`
    setTasks((current) => [...current, { id, label }])
    return id
  }, [])

  const finish = useCallback((id: string): void => {
    setTasks((current) => current.filter((task) => task.id !== id))
  }, [])

  const run = useCallback(
    async <T,>(label: string, task: () => Promise<T>): Promise<T> => {
      const id = start(label)
      try {
        return await task()
      } finally {
        finish(id)
      }
    },
    [start, finish]
  )

  const value = useMemo(() => ({ start, finish, run }), [start, finish, run])
  const current = tasks[tasks.length - 1]

  return (
    <ProgressContext.Provider value={value}>
      {children}
      {current ? (
        <div
          role="status"
          aria-live="polite"
          className="panel-elevated fixed bottom-3 right-3 z-[80] w-[min(340px,calc(100vw-24px))] rounded-[10px] p-3 shadow-pop animate-fade-in"
        >
          <div className="flex items-start gap-2.5">
            <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal spin" strokeWidth={1.75} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium text-ink" title={current.label}>
                {current.label}
              </p>
              {tasks.length > 1 ? (
                <p className="mt-0.5 text-[9.5px] text-faint">
                  {tasks.length - 1} more action{tasks.length - 1 === 1 ? '' : 's'} running
                </p>
              ) : null}
            </div>
          </div>
          <div className="progress-track mt-2.5">
            <span className="progress-indicator" />
          </div>
        </div>
      ) : null}
    </ProgressContext.Provider>
  )
}

export function useProgress(): ProgressContextValue {
  const context = useContext(ProgressContext)
  if (!context) {
    throw new Error('useProgress must be used within ProgressProvider.')
  }
  return context
}
