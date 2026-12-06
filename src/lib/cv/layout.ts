import { lexer, type Token, type Tokens } from 'marked'

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  /** Only `http(s):`, `mailto:` and `tel:` addresses: the Markdown comes from a model. */
  href?: string
}

export interface ListItem {
  runs: Run[]
  /** The year or dates that end the item, shown on the right: `IUT de Saint-Dié · 2015`. */
  dates?: string
}

/** A position (level 3), or a mission inside one (level 4): `Employer — Title` and its dates. */
export interface CvEntry {
  kind: 'entry'
  level: 3 | 4
  name: string
  role?: string
  dates?: string
  /** What follows the dates on their line: `juillet 2023 – aujourd'hui · missions chez les clients`. */
  note?: string
  blocks: CvBlock[]
}

export type CvBlock =
  | { kind: 'paragraph'; runs: Run[] }
  | { kind: 'list'; items: ListItem[] }
  /** `**Label** : values` lines, such as the skills. */
  | { kind: 'fields'; rows: { label: string; value: Run[] }[] }
  /** A position's technologies: `Stack : Vue 3, TypeScript`. */
  | { kind: 'meta'; label: string; value: Run[] }
  | CvEntry

interface CvSection {
  heading: string
  blocks: CvBlock[]
}

/** A CV as the PDF lays it out: its header, then its sections in their order. */
export interface CvLayout {
  name: string
  title: Run[]
  /** The contact line's items: city, phone, email, links. */
  contact: Run[][]
  /** What comes before the first section, besides the title and contact line. */
  intro: CvBlock[]
  sections: CvSection[]
}

const SEPARATOR = /\s+[·|]\s+/
const ROLE_SEPARATOR = /\s+[—–|·]\s+/
const YEAR = /\b(?:19|20)\d{2}\b/
const META = /^(stack|tech(?:nologies|nos)?|technical environment|environnement technique)\s*:\s*/i
const PHONE = /\+?\d[\d .()-]{7,}\d/
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/

/** Dates rather than a sentence: a year, in a few words. */
export function isDates(text: string): boolean {
  const value = text.trim()
  return (
    YEAR.test(value) &&
    value.length <= 40 &&
    value.split(/\s+/).length <= 7 &&
    !/[!?;:]/.test(value)
  )
}

/**
 * Lays out a CV written in Markdown: the name as the first level-1 heading, then the title and the contact line, then
 * one level-2 heading per section. A level-3 heading is a position and a level-4 one a mission inside it, written
 * `Employer — Title`, with their dates as the heading's last `·` part or at the start of the line under it. What does
 * not follow this convention still shows, as headings and paragraphs.
 */
export function cvLayout(markdown: string): CvLayout {
  const layout: CvLayout = { name: '', title: [], contact: [], intro: [], sections: [] }
  let section: CvSection | undefined
  let position: CvEntry | undefined
  let mission: CvEntry | undefined
  // The entry whose next line may give its dates.
  let undated: CvEntry | undefined

  const push = (block: CvBlock) => {
    const into = (mission ?? position)?.blocks ?? section?.blocks ?? layout.intro
    const last = into.at(-1)
    if (block.kind === 'fields' && last?.kind === 'fields') last.rows.push(...block.rows)
    else into.push(block)
  }
  const inHeader = () => Boolean(layout.name) && !section && layout.intro.length === 0

  const paragraph = (runs: Run[]) => {
    const text = plain(runs)
    if (!text.trim()) return
    if (inHeader() && !layout.title.length && !layout.contact.length && isTitle(text)) {
      layout.title = runs
      return
    }
    if (inHeader() && !layout.contact.length && isContact(text)) {
      layout.contact = splitRuns(runs, SEPARATOR).map(withLink)
      return
    }
    if (undated) {
      const entry = undated
      undated = undefined
      const [first = '', ...rest] = text.split(SEPARATOR)
      if (isDates(first)) {
        entry.dates = first.trim()
        if (rest.length)
          entry.note = rest.join(' · ').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
        return
      }
    }
    const meta = META.exec(text)
    if (meta?.[1]) {
      push({ kind: 'meta', label: meta[1], value: trimStart(runs, meta[0].length) })
      return
    }
    const rows = fieldRows(runs)
    push(rows ? { kind: 'fields', rows } : { kind: 'paragraph', runs })
  }

  const walk = (tokens: Token[]) => {
    for (const token of tokens) {
      if (token.type !== 'space' && token.type !== 'paragraph') undated = undefined
      switch (token.type) {
        case 'heading': {
          const text = plain(inline(token.tokens)).trim()
          if (token.depth === 1 && !layout.name) {
            layout.name = text
          } else if (token.depth <= 2) {
            section = { heading: text, blocks: [] }
            layout.sections.push(section)
            position = mission = undefined
          } else if (token.depth >= 4 && position) {
            mission = entryHeading(text, 4)
            position.blocks.push(mission)
            undated = mission.dates ? undefined : mission
          } else {
            position = entryHeading(text, 3)
            mission = undefined
            ;(section?.blocks ?? layout.intro).push(position)
            undated = position.dates ? undefined : position
          }
          break
        }
        case 'paragraph':
          paragraph(inline(token.tokens))
          break
        case 'list':
          push({ kind: 'list', items: (token as Tokens.List).items.flatMap(listItems) })
          break
        case 'blockquote':
          walk(token.tokens ?? [])
          break
        case 'code':
          paragraph([{ text: printable(token.text) }])
          break
        case 'table': {
          const table = token as Tokens.Table
          for (const row of [table.header, ...table.rows])
            paragraph([{ text: row.map((cell) => plain(inline(cell.tokens))).join(' · ') }])
          break
        }
        default:
          break
      }
    }
  }

  walk(lexer(markdown))
  return layout
}

function entryHeading(text: string, level: 3 | 4): CvEntry {
  const parts = text.split(SEPARATOR)
  const last = parts.at(-1)
  const dates = parts.length > 1 && last && isDates(last) ? last.trim() : undefined
  const head = dates ? parts.slice(0, -1).join(' · ') : text
  const role = ROLE_SEPARATOR.exec(head)
  return {
    kind: 'entry',
    level,
    name: role ? head.slice(0, role.index) : head,
    ...(role && { role: head.slice(role.index + role[0].length) }),
    ...(dates && { dates }),
    blocks: [],
  }
}

function listItems(item: Tokens.ListItem): ListItem[] {
  const nested = item.tokens.filter((token): token is Tokens.List => token.type === 'list')
  const runs = item.tokens
    .filter((token) => token.type !== 'list' && token.type !== 'space')
    .flatMap((token, index) => {
      const own = 'tokens' in token && token.tokens ? inline(token.tokens) : []
      return index > 0 && own.length ? [{ text: ' ' }, ...own] : own
    })
  return [datedItem(runs), ...nested.flatMap((list) => list.items.flatMap(listItems))]
}

/** An item whose last `·` part is a year or dates: those go on the right. */
function datedItem(runs: Run[]): ListItem {
  const text = plain(runs)
  const separators = [...text.matchAll(new RegExp(SEPARATOR.source, 'g'))]
  const last = separators.at(-1)
  if (!last) return { runs }
  const dates = text.slice(last.index + last[0].length)
  return isDates(dates)
    ? { runs: trimEnd(runs, text.length - last.index), dates: dates.trim() }
    : { runs }
}

/** A title rather than a sentence: short, without a final period. */
function isTitle(text: string): boolean {
  return text.length <= 120 && !/[.!?]\s*$/.test(text) && !isContact(text)
}

function isContact(text: string): boolean {
  return /@|https?:\/\/|www\.|linkedin\.com|github\.com/i.test(text) || PHONE.test(text)
}

function isWhole(pattern: RegExp, text: string): boolean {
  return pattern.exec(text)?.[0] === text
}

/** `**Label** : value` on every line, or null. */
function fieldRows(runs: Run[]): { label: string; value: Run[] }[] | null {
  const rows: { label: string; value: Run[] }[] = []
  for (const line of splitRuns(runs, /\n/)) {
    const [first, ...rest] = line
    if (!first?.bold) return null
    const label = first.text.replace(/\s*:\s*$/, '').trim()
    const colon = rest[0] ? /^\s*:\s*/.exec(rest[0].text) : null
    const value = first.text.trimEnd().endsWith(':')
      ? rest
      : colon
        ? trimStart(rest, colon[0].length)
        : null
    if (!label || !value) return null
    rows.push({
      label,
      value: trimStart(value, plain(value).length - plain(value).trimStart().length),
    })
  }
  return rows.length ? rows : null
}

function inline(tokens: Token[] | undefined, style: Omit<Run, 'text'> = {}): Run[] {
  return (tokens ?? []).flatMap((token): Run[] => {
    switch (token.type) {
      case 'strong':
        return inline(token.tokens, { ...style, bold: true })
      case 'em':
        return inline(token.tokens, { ...style, italic: true })
      case 'del':
        return inline(token.tokens, style)
      case 'link': {
        const href = safeHref(token.href)
        return inline(token.tokens, href ? { ...style, href } : style)
      }
      case 'br':
        return [{ ...style, text: '\n' }]
      case 'image':
      case 'html':
        return []
      case 'text':
        if ('tokens' in token && token.tokens) return inline(token.tokens, style)
        return [{ ...style, text: printable(token.text) }]
      default:
        return 'text' in token ? [{ ...style, text: printable(String(token.text)) }] : []
    }
  })
}

function safeHref(href: string): string | undefined {
  return /^(https?:|mailto:|tel:)/i.test(href) ? href : undefined
}

/** Gives a contact item that is an email, a phone number or a web address its link. */
function withLink(runs: Run[]): Run[] {
  if (runs.some((run) => run.href)) return runs
  const text = plain(runs).trim()
  const href = isWhole(EMAIL, text)
    ? `mailto:${text}`
    : isWhole(PHONE, text)
      ? `tel:${text.replace(/[^\d+]/g, '')}`
      : /^https?:\/\//i.test(text)
        ? text
        : /^(www\.|[\w-]+\.[a-z]{2,}\/)/i.test(text)
          ? `https://${text}`
          : undefined
  return href ? runs.map((run) => ({ ...run, href })) : runs
}

export function plain(runs: readonly Run[]): string {
  return runs.map((run) => run.text).join('')
}

/** Splits runs where their text matches `separator`, keeping each piece's style. */
function splitRuns(runs: readonly Run[], separator: RegExp): Run[][] {
  const pieces: Run[][] = [[]]
  const global = new RegExp(separator.source, 'g')
  for (const run of runs) {
    let start = 0
    for (const match of run.text.matchAll(global)) {
      if (match.index > start)
        pieces.at(-1)?.push({ ...run, text: run.text.slice(start, match.index) })
      pieces.push([])
      start = match.index + match[0].length
    }
    if (start < run.text.length) pieces.at(-1)?.push({ ...run, text: run.text.slice(start) })
  }
  return pieces.filter((piece) => plain(piece).trim())
}

/** The runs without their first `count` characters. */
function trimStart(runs: readonly Run[], count: number): Run[] {
  let rest = count
  return runs.flatMap((run) => {
    if (rest >= run.text.length) {
      rest -= run.text.length
      return []
    }
    const text = run.text.slice(rest)
    rest = 0
    return [{ ...run, text }]
  })
}

/** The runs without their last `count` characters. */
function trimEnd(runs: readonly Run[], count: number): Run[] {
  let rest = count
  return runs
    .toReversed()
    .flatMap((run) => {
      if (rest >= run.text.length) {
        rest -= run.text.length
        return []
      }
      const text = run.text.slice(0, run.text.length - rest)
      rest = 0
      return [{ ...run, text }]
    })
    .toReversed()
}

/**
 * The text as the PDF's font can draw it: Hanken Grotesk has no arrows, and emoji have no place in a CV that applicant
 * tracking systems read.
 */
export function printable(text: string): string {
  return text
    .replace(/[→⟶➔⇒]/g, '->')
    .replace(/[←⟵⇐]/g, '<-')
    .replace(/\p{Extended_Pictographic}\u{FE0F}?/gu, '')
}
