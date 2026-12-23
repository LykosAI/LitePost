import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

const isLinuxApp =
  typeof window !== 'undefined' &&
  !!(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ &&
  /Linux/.test(navigator.userAgent)

const EDGES = {
  top: 'top-0 inset-x-3 h-1 cursor-ns-resize',
  bottom: 'bottom-0 inset-x-3 h-1 cursor-ns-resize',
  left: 'left-0 inset-y-3 w-1 cursor-ew-resize',
  right: 'right-0 inset-y-3 w-1 cursor-ew-resize',
  topLeft: 'top-0 left-0 h-3 w-3 cursor-nwse-resize',
  topRight: 'top-0 right-0 h-3 w-3 cursor-nesw-resize',
  bottomLeft: 'bottom-0 left-0 h-3 w-3 cursor-nesw-resize',
  bottomRight: 'bottom-0 right-0 h-3 w-3 cursor-nwse-resize',
}

const edgeOf = (e: Event) => (e.target instanceof HTMLElement ? e.target.dataset.resizeEdge : undefined)

/**
 * Moves and resizes the window on Linux, where Tauri's own drag regions and window borders
 * don't work with the Chromium webview.
 */
export function LinuxWindowDrag() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!isLinuxApp) return
    const appWindow = getCurrentWindow()
    const update = () => void appWindow.isMaximized().then(setMaximized)
    update()
    const unlisten = appWindow.onResized(update)
    return () => void unlisten.then((stop) => stop())
  }, [])

  // Captured on window, ahead of Tauri's drag script and of dialogs that close on an outside press.
  useEffect(() => {
    if (!isLinuxApp) return
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const edge = edgeOf(e)
      const isTitlebar = e.target instanceof HTMLElement && e.target.hasAttribute('data-tauri-drag-region')
      // Tauri's script handles the double click that maximizes.
      if (!edge && !(isTitlebar && e.detail === 1)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      invoke('start_x11_drag', { action: edge ?? 'move' }).catch(console.error)
    }
    const onPointerDown = (e: PointerEvent) => {
      if (edgeOf(e)) e.stopImmediatePropagation()
    }
    window.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [])

  if (!isLinuxApp || maximized) return null

  return (
    <>
      {Object.entries(EDGES).map(([edge, className]) => (
        <div
          key={edge}
          data-resize-edge={edge}
          aria-hidden
          className={`fixed z-[9999] pointer-events-auto ${className}`}
        />
      ))}
    </>
  )
}
