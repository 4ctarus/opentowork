import { Readability } from '@mozilla/readability'

/** The most text the panel keeps from a page: a posting is far shorter, a page full of other content is cut. */
export const MAX_TEXT_LENGTH = 30_000

/** What the panel reads from a page, in the page itself. Its content comes from the page: it is data. */
export interface PageReading {
  url: string
  /** `json-ld` when the page describes a `JobPosting` (schema.org), `page` when it is the page's main text. */
  source: 'json-ld' | 'page'
  title: string
  company?: string
  location?: string
  remote?: boolean
  employmentType?: string
  datePosted?: string
  validThrough?: string
  salary?: string
  text: string
}

/** Reads the job posting on a page: its `JobPosting` description when it has one, otherwise its main text. */
export function readPosting(document: Document, url: string): PageReading {
  const posting = findJobPostings(document)[0]
  if (posting) return { url, ...fromJobPosting(posting, document) }

  const article = new Readability(document.cloneNode(true) as Document).parse()
  const text = article?.content
    ? htmlToText(article.content, document)
    : normalize(document.body?.innerText ?? '')
  return {
    url,
    source: 'page',
    title: clean(metaContent(document, 'og:title') ?? article?.title ?? document.title) ?? '',
    text: text.slice(0, MAX_TEXT_LENGTH),
  }
}

type JsonObject = Record<string, unknown>

/** The `JobPosting` objects of the page's JSON-LD, at any depth (`@graph`, arrays, nested entities). */
export function findJobPostings(document: Document): JsonObject[] {
  const found: JsonObject[] = []
  const visit = (value: unknown, depth: number) => {
    if (depth > 8) return
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1)
    } else if (isObject(value)) {
      if (hasType(value, 'JobPosting')) found.push(value)
      else for (const item of Object.values(value)) visit(item, depth + 1)
    }
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.textContent ?? ''), 0)
    } catch {
      // A broken JSON-LD block is skipped, like search engines do.
    }
  }
  return found
}

function fromJobPosting(posting: JsonObject, document: Document): Omit<PageReading, 'url'> {
  let description = text(posting.description)
  // Some sites encode the description's HTML twice.
  if (description && /&lt;\w/.test(description) && !/<\w/.test(description))
    description = htmlToText(description, document)
  const locations = list(posting.jobLocation).map(placeName).filter(Boolean)
  const applicantLocations = list(posting.applicantLocationRequirements)
    .map(placeName)
    .filter(Boolean)
  return {
    source: 'json-ld',
    title:
      plain(text(posting.title) ?? text(posting.name), document) ?? clean(document.title) ?? '',
    company: plain(organizationName(posting.hiringOrganization), document),
    location: [...locations, ...applicantLocations].join(' · ') || undefined,
    remote: list(posting.jobLocationType).some((type) => text(type) === 'TELECOMMUTE') || undefined,
    employmentType:
      list(posting.employmentType)
        .map((type) => text(type))
        .filter(Boolean)
        .join(', ') || undefined,
    datePosted: text(posting.datePosted),
    validThrough: text(posting.validThrough),
    salary: salaryText(posting.baseSalary),
    text: (description ? htmlToText(description, document) : '').slice(0, MAX_TEXT_LENGTH),
  }
}

function organizationName(value: unknown): string | undefined {
  if (isObject(value)) return text(value.name) ?? text(value.legalName)
  return text(value)
}

function placeName(value: unknown): string {
  if (!isObject(value)) return text(value) ?? ''
  const address = value.address
  if (isObject(address)) {
    const country = isObject(address.addressCountry)
      ? text(address.addressCountry.name)
      : text(address.addressCountry)
    return [text(address.addressLocality), text(address.addressRegion), country]
      .filter(Boolean)
      .join(', ')
  }
  return text(address) ?? text(value.name) ?? ''
}

function salaryText(value: unknown): string | undefined {
  if (!isObject(value)) return text(value)
  const amount = isObject(value.value) ? value.value : { value: value.value }
  const min = number(amount.minValue)
  const max = number(amount.maxValue)
  const exact = number(amount.value)
  const range =
    min !== undefined && max !== undefined && min !== max
      ? `${min}–${max}`
      : (exact ?? min ?? max)?.toString()
  if (!range) return undefined
  return [range, text(value.currency), text(amount.unitText)?.toLowerCase()]
    .filter(Boolean)
    .join(' ')
}

const BLOCKS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TR',
  'UL',
])

/**
 * The text of an HTML fragment, with its paragraphs and list items on lines of their own. The fragment is parsed in an
 * inert document: its scripts do not run and its images do not load.
 */
export function htmlToText(html: string, document: Document): string {
  const parsed = new (document.defaultView?.DOMParser ?? DOMParser)().parseFromString(
    html,
    'text/html',
  )
  let output = ''
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      output += node.textContent?.replace(/\s+/g, ' ') ?? ''
      return
    }
    if (node.nodeType !== 1) return
    const element = node as Element
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(element.tagName)) return
    if (element.tagName === 'BR') {
      output += '\n'
      return
    }
    const block = BLOCKS.has(element.tagName)
    if (block) output += '\n'
    if (element.tagName === 'LI') output += '- '
    for (const child of element.childNodes) walk(child)
    if (block) output += '\n'
  }
  walk(parsed.body)
  return normalize(output)
}

function normalize(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function metaContent(document: Document, property: string): string | undefined {
  return (
    document.querySelector(`meta[property="${property}"]`)?.getAttribute('content') ?? undefined
  )
}

function hasType(value: JsonObject, type: string): boolean {
  const types = list(value['@type'])
  return types.some((candidate) => candidate === type || candidate === `schema:${type}`)
}

function list(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

/** A name that may hold HTML entities (`&amp;`), as plain text. */
function plain(value: string | undefined, document: Document): string | undefined {
  return value && /[&<]/.test(value) ? clean(htmlToText(value, document)) : value
}

/** A string or number from the JSON-LD, trimmed. */
function text(value: unknown): string | undefined {
  if (typeof value === 'number') return String(value)
  return typeof value === 'string' ? clean(value) : undefined
}

function clean(value: string | null | undefined): string | undefined {
  const trimmed = value?.replace(/\s+/g, ' ').trim()
  return trimmed || undefined
}

function number(value: unknown): number | undefined {
  const parsed = typeof value === 'string' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : undefined
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
