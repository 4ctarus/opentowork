/** The CV files the panel reads. A PDF or DOCX is converted to text in the panel: the model never reads the file. */
export const CV_FILE_TYPES = ['pdf', 'docx', 'md', 'txt'] as const

export type CvFileType = (typeof CV_FILE_TYPES)[number]

/** What the file picker accepts. */
export const CV_FILE_ACCEPT = '.pdf,.docx,.md,.txt'

export const MAX_CV_FILE_SIZE = 10 * 1024 * 1024
export const MAX_CV_TEXT_LENGTH = 50_000

export type CvFileErrorCode =
  /** Not a PDF, DOCX, Markdown or text file. */
  | 'unsupported'
  | 'too-large'
  /** No text in the file: a scanned PDF, for example. */
  | 'no-text'
  /** The file is damaged or protected. */
  | 'unreadable'

export class CvFileError extends Error {
  constructor(
    readonly code: CvFileErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options)
    this.name = 'CvFileError'
  }
}

export function cvFileType(name: string): CvFileType | null {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  return CV_FILE_TYPES.find((type) => type === extension) ?? null
}

/** The text of a CV file, for the agent to structure. The PDF and DOCX readers load only when needed. */
export async function extractCvText(file: File): Promise<{ type: CvFileType; text: string }> {
  const type = cvFileType(file.name)
  if (!type) throw new CvFileError('unsupported')
  if (file.size > MAX_CV_FILE_SIZE) throw new CvFileError('too-large')
  let text: string
  try {
    text = await read(type, file)
  } catch (error) {
    throw new CvFileError('unreadable', { cause: error })
  }
  const normalized = normalize(text).slice(0, MAX_CV_TEXT_LENGTH)
  if (!normalized) throw new CvFileError('no-text')
  return { type, text: normalized }
}

async function read(type: CvFileType, file: File): Promise<string> {
  switch (type) {
    case 'pdf': {
      const { extractPdfText } = await import('./pdf')
      return extractPdfText(await file.arrayBuffer())
    }
    case 'docx': {
      // The browser build reads an ArrayBuffer; the package's main entry is for Node.
      const { default: mammoth } = await import('mammoth/mammoth.browser.js')
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
      return result.value
    }
    case 'md':
    case 'txt':
      return file.text()
  }
}

function normalize(text: string): string {
  return text
    .replaceAll('\r\n', '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t ]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
