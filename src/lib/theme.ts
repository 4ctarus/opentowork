import { storage } from 'wxt/utils/storage'

export type ThemeChoice = 'system' | 'light' | 'dark'

/** The panel's theme; `system` follows the browser's. */
export const themeItem = storage.defineItem<ThemeChoice>('local:theme', { fallback: 'system' })

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): 'light' | 'dark' {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice
}

/** Keeps Lime's `data-theme` on `root` in step with the choice and, for `system`, with the browser's. */
export function followTheme(root: HTMLElement): () => void {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  let choice: ThemeChoice = 'system'
  const apply = () => {
    root.dataset.theme = resolveTheme(choice, dark.matches)
  }
  const choose = (next: ThemeChoice) => {
    choice = next
    apply()
  }
  apply()
  void themeItem.getValue().then(choose)
  const unwatch = themeItem.watch(choose)
  dark.addEventListener('change', apply)
  return () => {
    unwatch()
    dark.removeEventListener('change', apply)
  }
}
