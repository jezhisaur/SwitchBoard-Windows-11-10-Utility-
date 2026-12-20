// React 19 callback ref. Keep the offset local to this opening of the dialog.
export function draggableDialog(panel: HTMLDivElement | null): (() => void) | void {
  const header = panel?.querySelector<HTMLElement>('.dialog-handle')
  if (!panel || !header) return

  let x = 0
  let y = 0
  let drag: { id: number; startX: number; startY: number } | undefined

  // Both grid and fixed dialogs start centered. The independent translate
  // property leaves the existing Tailwind centering transform intact.
  const position = (dx: number, dy: number): void => {
    const bounds = panel.getBoundingClientRect()
    const limitX = Math.max(0, (window.innerWidth - bounds.width) / 2 - 12)
    const limitY = Math.max(0, (window.innerHeight - bounds.height) / 2 - 12)
    x = Math.round(Math.max(-limitX, Math.min(limitX, dx)))
    y = Math.round(Math.max(-limitY, Math.min(limitY, dy)))
    panel.style.translate = `${x}px ${y}px`
  }
  const fit = (): void => position(x, y)
  const start = (event: PointerEvent): void => {
    if (drag || !event.isPrimary || event.button !== 0) return
    if ((event.target as Element).closest('button, a, input, select, textarea, label')) return
    header.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, startX: event.clientX - x, startY: event.clientY - y }
    event.preventDefault()
  }
  const move = (event: PointerEvent): void => {
    if (drag?.id === event.pointerId) position(event.clientX - drag.startX, event.clientY - drag.startY)
  }
  const stop = (event: PointerEvent): void => {
    if (drag?.id === event.pointerId) drag = undefined
  }

  const observer = new ResizeObserver(fit)
  observer.observe(panel)
  window.addEventListener('resize', fit)
  header.addEventListener('pointerdown', start)
  header.addEventListener('pointermove', move)
  header.addEventListener('lostpointercapture', stop)
  return () => {
    observer.disconnect()
    window.removeEventListener('resize', fit)
    header.removeEventListener('pointerdown', start)
    header.removeEventListener('pointermove', move)
    header.removeEventListener('lostpointercapture', stop)
  }
}
