import { z } from 'zod'

import { MAX_TEXT_LENGTH, type PageReading } from './read'

const short = z.string().max(500)

/** What the reading script returns. It ran in the page, whose content is untrusted: the panel checks the shape. */
export const pageReadingSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  source: z.enum(['json-ld', 'page']),
  title: short,
  company: short.optional(),
  location: short.optional(),
  remote: z.boolean().optional(),
  employmentType: short.optional(),
  datePosted: short.optional(),
  validThrough: short.optional(),
  salary: short.optional(),
  text: z.string().max(MAX_TEXT_LENGTH),
}) satisfies z.ZodType<PageReading>

/**
 * `job.json`: the posting's details as the panel read them, kept even if the page is taken down. Its text is in
 * `job.md`.
 */
export interface JobFile extends Omit<PageReading, 'text'> {
  /** When the panel read the page, as an ISO date. */
  readAt: string
}

export function jobFile({ text: _text, ...details }: PageReading, readAt: Date): JobFile {
  return { ...details, readAt: readAt.toISOString() }
}

/**
 * opencode's `read` and `grep` show at most 2,000 characters of a line, and the rest of it is out of the agent's reach.
 */
export const MAX_LINE_LENGTH = 1_000

/** `job.md`: the posting's text, with its long lines wrapped at a space, or cut when they have none. */
export function jobText(text: string): string {
  return `${text
    .split('\n')
    .flatMap((line) => wrap(line, MAX_LINE_LENGTH))
    .join('\n')}\n`
}

function wrap(line: string, max: number): string[] {
  const lines: string[] = []
  let rest = line
  while (rest.length > max) {
    const space = rest.lastIndexOf(' ', max)
    lines.push(rest.slice(0, space > 0 ? space : max))
    rest = rest.slice(space > 0 ? space + 1 : max)
  }
  lines.push(rest)
  return lines
}

/** Query parameters that only track where a visitor came from. */
const TRACKING_PARAMETERS =
  /^(utm_.*|gclid|fbclid|msclkid|mc_cid|mc_eid|_hsenc|_hsmi|trk|trackingId|refId)$/

/**
 * The address that identifies a posting: without the fragment and tracking parameters, its parameters sorted, so
 * that the same posting opened from two links is found again.
 */
export function postingKey(url: string): string {
  const parsed = new URL(url)
  parsed.hash = ''
  const tracking = [...parsed.searchParams.keys()].filter((name) => TRACKING_PARAMETERS.test(name))
  for (const name of tracking) parsed.searchParams.delete(name)
  parsed.searchParams.sort()
  return parsed.toString()
}

/** The application's folder name: the date, the company and the title, in lowercase ASCII. */
export function applicationFolderName(date: Date, title: string, company?: string): string {
  const day = date.toISOString().slice(0, 10)
  const words = slug([company, title].filter(Boolean).join(' ')).slice(0, 60).replace(/-+$/, '')
  return words ? `${day}-${words}` : `${day}-posting`
}

/** Free text as lowercase ASCII letters and digits, words joined by `-`. */
export function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
