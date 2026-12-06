import type { FontFile } from './cv-pdf'

// The build copies them into the extension: the PDF of a CV is laid out offline.
const FILES = import.meta.glob<string>(
  '/node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-latin*-{400,500,600,700}-{normal,italic}.woff',
  { query: '?url', import: 'default', eager: true },
)

/** The address of a font file in the extension. */
export const fontFile: FontFile = (subset, weight, style) => {
  const url =
    FILES[
      `/node_modules/@fontsource/hanken-grotesk/files/hanken-grotesk-${subset}-${weight}-${style}.woff`
    ]
  if (!url) throw new Error(`No font file for ${subset} ${weight} ${style}`)
  return url
}
