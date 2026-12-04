import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

/** The text of a PDF, page by page, with the line breaks pdf.js finds. A scanned PDF has none. */
export async function extractPdfText(data: ArrayBuffer): Promise<string> {
  const loading = getDocument({ data: new Uint8Array(data), disableFontFace: true })
  const pdf = await loading.promise
  try {
    const pages: string[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str
        if (item.hasEOL) text += '\n'
      }
      pages.push(text)
    }
    return pages.join('\n\n')
  } finally {
    await loading.destroy()
  }
}
