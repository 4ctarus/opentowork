import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'

import { CvFileError, cvFileType, extractCvText, MAX_CV_FILE_SIZE } from './extract'

/** A minimal DOCX: the parts Word needs to open it, with one paragraph per line. */
async function docx(lines: string[]): Promise<ArrayBuffer> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  )
  const paragraphs = lines.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')
  zip.file(
    'word/document.xml',
    `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}</w:body></w:document>`,
  )
  return zip.generateAsync({ type: 'arraybuffer' })
}

describe('cvFileType', () => {
  it('knows PDF, DOCX, Markdown and text files', () => {
    expect(cvFileType('Jane Doe CV.PDF')).toBe('pdf')
    expect(cvFileType('cv.docx')).toBe('docx')
    expect(cvFileType('cv.md')).toBe('md')
    expect(cvFileType('cv.doc')).toBeNull()
    expect(cvFileType('cv')).toBeNull()
  })
})

describe('extractCvText', () => {
  it('reads the paragraphs of a DOCX', async () => {
    const file = new File([await docx(['Jane Doe', 'QA engineer'])], 'cv.docx')
    await expect(extractCvText(file)).resolves.toEqual({
      type: 'docx',
      text: 'Jane Doe\n\nQA engineer',
    })
  })

  it('reads a text file and tidies its blank lines', async () => {
    const file = new File(['# Jane Doe  \r\n\r\n\r\n\r\nQA engineer\n'], 'cv.md')
    await expect(extractCvText(file)).resolves.toEqual({
      type: 'md',
      text: '# Jane Doe\n\nQA engineer',
    })
  })

  it('refuses other files, files too large, and files without text', async () => {
    await expect(extractCvText(new File(['x'], 'cv.doc'))).rejects.toMatchObject({
      code: 'unsupported',
    })
    const large = new File([new Uint8Array(MAX_CV_FILE_SIZE + 1)], 'cv.txt')
    await expect(extractCvText(large)).rejects.toMatchObject({ code: 'too-large' })
    await expect(extractCvText(new File(['  \n '], 'cv.txt'))).rejects.toBeInstanceOf(CvFileError)
    await expect(extractCvText(new File(['not a zip'], 'cv.docx'))).rejects.toMatchObject({
      code: 'unreadable',
    })
  })
})
