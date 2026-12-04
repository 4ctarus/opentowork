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

/** `job.json`: the posting as the panel read it, kept even if the page is taken down. */
export interface JobFile extends PageReading {
  /** When the panel read the page, as an ISO date. */
  readAt: string
}

export function jobFile(reading: PageReading, readAt: Date): JobFile {
  return { ...reading, readAt: readAt.toISOString() }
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

function slug(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
