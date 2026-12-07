import { describe, expect, it } from 'vitest'

import { blockedByExtensionPopup } from './extension-popup'

const BLOCKED =
  "Another extension's popup (a password manager, maybe) is covering the page in tab 271114344, and Chrome blocks browse from the tab while it's open. Ask the user to finish or dismiss it in the browser (or use the handoff tool), then retry. The tab is still yours."

describe('blockedByExtensionPopup', () => {
  it("tells any browse tool Chrome blocked for another extension's frame", () => {
    expect(blockedByExtensionPopup('browse_snapshot', BLOCKED)).toBe(true)
    expect(blockedByExtensionPopup('browse_navigate', BLOCKED)).toBe(true)
    expect(
      blockedByExtensionPopup('browse_fill', `No field was filled; then e33 failed: ${BLOCKED}`),
    ).toBe(true)
  })

  it('leaves other errors and other tools alone', () => {
    expect(blockedByExtensionPopup('browse_snapshot', 'Timed out after 10000 ms')).toBe(false)
    expect(blockedByExtensionPopup('browse_snapshot', undefined)).toBe(false)
    expect(blockedByExtensionPopup('read', BLOCKED)).toBe(false)
  })
})
