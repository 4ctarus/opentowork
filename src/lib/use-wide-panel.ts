import { useSyncExternalStore } from 'react'

let wide: MediaQueryList | undefined

/**
 * Tailwind's `lg`, from where the panel shows the history and the documents beside the conversation. Lime's theme is
 * a `reference`, so the breakpoint cannot be read from CSS at run time.
 */
function query(): MediaQueryList {
  wide ??= matchMedia('(min-width: 64rem)')
  return wide
}

function subscribe(onChange: () => void) {
  query().addEventListener('change', onChange)
  return () => query().removeEventListener('change', onChange)
}

export function useWidePanel(): boolean {
  return useSyncExternalStore(subscribe, () => query().matches)
}
