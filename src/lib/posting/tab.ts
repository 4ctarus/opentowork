import { useEffect, useState } from 'react'

import { pageReadingSchema } from './job'
import type { PageReading } from './read'

/** The browser tab the panel reads. Its address is known only on sites the extension may read. */
export interface TabInfo {
  id: number
  url?: string
  title?: string
}

/** Every web site: the optional host permission the user may grant from the panel. */
export const ALL_SITES = ['https://*/*', 'http://*/*']

export type ReadTabErrorCode =
  /** The extension may not read this tab: no host permission, and the user did not click its toolbar button on it. */
  | 'no-access'
  /** A browser page, a file, the extension store: no extension may read it. */
  | 'not-a-web-page'
  /** The script returned something that is not a reading. */
  | 'unreadable'
  /** The page has no text. */
  | 'empty'

export class ReadTabError extends Error {
  constructor(
    readonly code: ReadTabErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options)
    this.name = 'ReadTabError'
  }
}

/** A page extensions may read: not one of the browser's own. */
export function isWebPage(url: string): boolean {
  return /^https?:/.test(url)
}

/**
 * Reads the job posting in a tab, with the reading script (`entrypoints/read-posting.ts`). The tab is read again
 * first: its address shows only once the extension may read it.
 */
export async function readTab(tabId: number): Promise<PageReading> {
  let tab
  try {
    tab = await browser.tabs.get(tabId)
  } catch (error) {
    // The tab was closed.
    throw new ReadTabError('unreadable', { cause: error })
  }
  if (!tab.url) throw new ReadTabError('no-access')
  if (!isWebPage(tab.url)) throw new ReadTabError('not-a-web-page')
  let results
  try {
    results = await browser.scripting.executeScript({
      target: { tabId },
      files: ['/read-posting.js'],
    })
  } catch (error) {
    // Chromium says "Cannot access contents of the page. Extension manifest must request permission…" without host
    // access, and names the page for the others ("The extensions gallery cannot be scripted.").
    const message = error instanceof Error ? error.message : String(error)
    throw new ReadTabError(/permission/i.test(message) ? 'no-access' : 'not-a-web-page', {
      cause: error,
    })
  }
  const reading = pageReadingSchema.safeParse(results[0]?.result)
  if (!reading.success) throw new ReadTabError('unreadable', { cause: reading.error })
  if (!reading.data.text.trim()) throw new ReadTabError('empty')
  return reading.data
}

/** The active tab of the panel's window, kept up to date; undefined until the first read. */
export function useActiveTab(): TabInfo | null | undefined {
  const [tab, setTab] = useState<TabInfo | null>()
  useEffect(() => {
    let active = true
    const refresh = async () => {
      const [current] = await browser.tabs.query({ active: true, currentWindow: true })
      if (!active) return
      const next =
        current?.id === undefined
          ? null
          : { id: current.id, url: current.url, title: current.title }
      setTab((previous) =>
        previous?.id === next?.id && previous?.url === next?.url && previous?.title === next?.title
          ? previous
          : next,
      )
    }
    const onActivated = () => void refresh()
    const onUpdated = (_id: number, _change: unknown, updated: { active: boolean }) => {
      if (updated.active) void refresh()
    }
    void refresh()
    browser.tabs.onActivated.addListener(onActivated)
    browser.tabs.onUpdated.addListener(onUpdated)
    // A tab's address becomes visible once the user lets the extension read its site.
    browser.permissions.onAdded.addListener(onActivated)
    browser.permissions.onRemoved.addListener(onActivated)
    return () => {
      active = false
      browser.tabs.onActivated.removeListener(onActivated)
      browser.tabs.onUpdated.removeListener(onUpdated)
      browser.permissions.onAdded.removeListener(onActivated)
      browser.permissions.onRemoved.removeListener(onActivated)
    }
  }, [])
  return tab
}
