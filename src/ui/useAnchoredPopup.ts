import { useLayoutEffect, type RefObject } from 'react'

interface PopupLayout {
  minWidth: number
  maxHeight: number
  flipThreshold: number
}

export function useAnchoredPopup(
  anchor: RefObject<HTMLElement | null>,
  popup: RefObject<HTMLElement | null>,
  open: boolean,
  container: HTMLElement | null,
  layout: PopupLayout,
  onDismiss: () => void,
) {
  useLayoutEffect(() => {
    const control = anchor.current
    const panel = popup.current
    if (!open || !control || !panel) return

    const viewport = window.visualViewport
    const position = () => {
      const rect = control.getBoundingClientRect()
      const top = viewport?.offsetTop ?? 0
      const left = viewport?.offsetLeft ?? 0
      const width = viewport?.width ?? document.documentElement.clientWidth
      const height = viewport?.height ?? window.innerHeight
      const margin = 8
      const gap = 4
      const below = top + height - rect.bottom - gap - margin
      const above = rect.top - top - gap - margin
      const opensUp = below < layout.flipThreshold && above > below
      const popupWidth = Math.max(0, Math.min(Math.max(rect.width, layout.minWidth), width - margin * 2))

      Object.assign(panel.style, {
        top: opensUp ? '' : `${rect.bottom + gap}px`,
        bottom: opensUp ? `${window.innerHeight - rect.top + gap}px` : '',
        left: `${Math.max(left + margin, Math.min(rect.left, left + width - popupWidth - margin))}px`,
        width: `${popupWidth}px`,
        maxHeight: `${Math.max(0, Math.min(layout.maxHeight, opensUp ? above : below))}px`,
      })
    }

    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(position)
    }
    const resize = new ResizeObserver(schedule)
    const intersection = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) onDismiss()
    })
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !control.contains(event.target) && !panel.contains(event.target)) onDismiss()
    }

    position()
    resize.observe(control)
    intersection.observe(control)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, true)
    document.addEventListener('pointerdown', dismissOutside, true)
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      intersection.disconnect()
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, true)
      document.removeEventListener('pointerdown', dismissOutside, true)
      viewport?.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
    }
  }, [anchor, popup, open, container, layout, onDismiss])
}
