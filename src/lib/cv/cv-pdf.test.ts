import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'

import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'

import { renderCvPdf } from './cv-pdf'

const FONTS = fileURLToPath(
  new URL('../../../node_modules/@fontsource/hanken-grotesk/files/', import.meta.url),
)

const CV = `# Jeanne Martin

Développeuse Front-end Senior · Vue & produits IA

Lyon · +33 6 12 34 56 78 · jeanne.martin@example.com · linkedin.com/in/jeanne-martin

## Profil

Développeuse front-end, 8 ans d'expérience, avec Łukasz et Zoë.

## Expérience professionnelle

### Studio Nord · Développeuse Full-Stack

Juillet 2022 – aujourd'hui · missions chez les clients

#### Banque Ouest — Développeuse Front-end · mars 2024 – aujourd'hui

- **Performance** : affichage 5× plus rapide (300 → 55 ms) des fichiers financiers, avec Office.js.
- Authentification et autorisations.

Stack : Vue 3, TypeScript

## Compétences

**Front-end** : Vue 3, React

## Formation

- Licence professionnelle – Web · IUT de Lyon · 2014
`

async function pdfText(
  bytes: ArrayBuffer,
): Promise<{ pages: number; text: string; title: unknown }> {
  const document = await getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise
  const { info } = await document.getMetadata()
  const pages: string[] = []
  for (let number = 1; number <= document.numPages; number++) {
    // pdf.js's normalization would hide ligatures that other extractors read as broken words.
    const content = await (
      await document.getPage(number)
    ).getTextContent({ disableNormalization: true })
    pages.push(
      content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
        .join(''),
    )
  }
  return {
    pages: document.numPages,
    text: pages.join('\n'),
    title: (info as { Title?: unknown }).Title,
  }
}

/**
 * The characters each glyph of the PDF's fonts stands for, from their ToUnicode maps. A glyph that stands for several
 * characters is a ligature: extractors that do not split it read "fi" as "f".
 */
function glyphTexts(bytes: ArrayBuffer): string[] {
  const pdf = Buffer.from(bytes)
  const texts: string[] = []
  let start = pdf.indexOf('stream')
  while (start >= 0) {
    const from = pdf.indexOf('\n', start) + 1
    const end = pdf.indexOf('endstream', from)
    let content = ''
    try {
      content = inflateSync(pdf.subarray(from, end)).toString('latin1')
    } catch {
      // Not compressed with Flate: not a font map.
    }
    if (content.includes('begincmap'))
      for (const match of content.matchAll(/<([0-9a-fA-F ]+)>/g)) {
        const hex = match[1]!.replaceAll(' ', '')
        if (hex.length > 4) texts.push(hex)
      }
    start = pdf.indexOf('stream', end + 'endstream'.length)
  }
  return texts
}

describe('renderCvPdf', () => {
  it('writes a PDF whose text reads in order, as applicant tracking systems read it', async () => {
    const bytes = await renderCvPdf(CV, {
      language: 'fr',
      fontFile: (subset, weight, style) =>
        `${FONTS}hanken-grotesk-${subset}-${weight}-${style}.woff`,
    })
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')

    const { pages, text, title } = await pdfText(bytes)
    expect(pages).toBe(1)
    expect(title).toBe('Jeanne Martin – CV')
    const order = [
      'Jeanne Martin',
      'Développeuse Front-end Senior · Vue & produits IA',
      '+33 6 12 34 56 78',
      'jeanne.martin@example.com',
      'PROFIL',
      'Łukasz et Zoë',
      'EXPÉRIENCE PROFESSIONNELLE',
      'Studio Nord',
      "Juillet 2022 – aujourd'hui",
      'Banque Ouest',
      'Performance',
      '300 -> 55 ms',
      'fichiers financiers, avec Office.js',
      'Authentification',
      'Stack',
      'COMPÉTENCES',
      'Front-end',
      'FORMATION',
      'Licence professionnelle – Web · IUT de Lyon',
      '2014',
    ]
    // Each part comes after the one before it.
    let from = 0
    const found = order.map((part) => {
      const index = text.indexOf(part, from)
      if (index >= 0) from = index + part.length
      return [part, index >= 0]
    })
    expect(Object.fromEntries(found)).toEqual(Object.fromEntries(order.map((part) => [part, true])))
    // Ligatures and missing glyphs would break the words applicant tracking systems look for.
    expect(glyphTexts(bytes)).toEqual([])
    expect(text).not.toMatch(/[\u{FB00}-\u{FB06}\u{FFFD}]/u)
  }, 30_000)
})
