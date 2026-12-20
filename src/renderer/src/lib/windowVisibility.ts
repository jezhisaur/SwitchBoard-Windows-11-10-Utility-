// Chromium can report document.hidden after a Windows tray restore.
// Use the native window state for both initial mounting and subsequent changes.
export function watchVisibility(update: (visible: boolean) => void): () => void {
  let initial = true
  const off = window.api.window.onMinimized(minimized => {
    initial = false
    update(!minimized)
  })
  void window.api.window.isVisible().then(visible => {
    if (initial) update(visible)
  })
  return () => {
    initial = false
    off()
  }
}
