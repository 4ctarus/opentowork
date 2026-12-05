import { useCallback } from 'react'

/**
 * A ref for an element that sticks to the top or the bottom of the page: the page's scroll padding on that side follows
 * its height, so what scrolls into view or takes focus stays clear of it.
 */
export function useStickyPadding(side: 'top' | 'bottom') {
  return useCallback(
    (element: HTMLElement | null) => {
      if (!element) return
      const property = side === 'top' ? 'scrollPaddingTop' : 'scrollPaddingBottom'
      const { style } = document.documentElement
      const resizes = new ResizeObserver(() => {
        style[property] = `${element.offsetHeight}px`
      })
      resizes.observe(element)
      return () => {
        resizes.disconnect()
        style[property] = ''
      }
    },
    [side],
  )
}
