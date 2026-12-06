import { Document, Font, Link, Page, pdf, StyleSheet, Text, View } from '@react-pdf/renderer'
import { Fragment } from 'react'

import {
  type CvBlock,
  type CvEntry,
  type CvLayout,
  cvLayout,
  type ListItem,
  plain,
  type Run,
} from './layout'

const FONT_WEIGHTS = [400, 500, 600, 700] as const

type FontWeight = (typeof FONT_WEIGHTS)[number]

/** Where a Hanken Grotesk font file is. */
export type FontFile = (
  subset: 'latin' | 'latin-ext',
  weight: FontWeight,
  style: 'normal' | 'italic',
) => string

const LATIN = 'Hanken Grotesk'
const LATIN_EXT = 'Hanken Grotesk Latin Ext'

let registered = false

/**
 * react-pdf reads neither variable fonts nor WOFF2: these are Fontsource's static WOFF files. The Latin Extended family
 * takes over, character by character, for what the Latin one lacks.
 */
function registerFonts(fontFile: FontFile) {
  if (registered) return
  registered = true
  for (const [family, subset] of [
    [LATIN, 'latin'],
    [LATIN_EXT, 'latin-ext'],
  ] as const) {
    Font.register({
      family,
      fonts: FONT_WEIGHTS.flatMap((fontWeight) =>
        (['normal', 'italic'] as const).map((fontStyle) => ({
          src: fontFile(subset, fontWeight, fontStyle),
          fontWeight,
          fontStyle,
        })),
      ),
    })
  }
  // react-pdf hyphenates with English rules by default, which splits words in other languages.
  Font.registerHyphenationCallback((word) => [word])
}

const INK = '#18181b'
const INK_2 = '#3f3f46'
const INK_3 = '#71717a'
const RULE = '#e4e4e7'
// The one accent: the title and the section headings.
const ACCENT = '#1f5f4a'

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 37,
    paddingHorizontal: 48,
    fontFamily: [LATIN, LATIN_EXT],
    fontSize: 9.2,
    lineHeight: 1.42,
    color: INK,
    // Ligatures draw "fi" or "->" as one glyph, which text extractors that do not normalize read as "f" or "-".
    fontFeatureSettings: { liga: false, clig: false, dlig: false, calt: false },
  },
  header: { paddingBottom: 11, borderBottomWidth: 0.75, borderBottomColor: INK, marginBottom: 4 },
  name: { fontSize: 24, fontWeight: 700, letterSpacing: -0.6, lineHeight: 1.1 },
  title: { fontSize: 11.5, fontWeight: 500, color: ACCENT, marginTop: 3 },
  contact: { marginTop: 7, fontSize: 8.6, color: INK_2 },
  separator: { color: INK_3 },
  link: { color: INK_2, textDecoration: 'none' },
  section: { marginTop: 13 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  sectionTitle: {
    fontSize: 7.6,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 0.68,
    color: ACCENT,
  },
  sectionRule: { flexGrow: 1, height: 0.5, backgroundColor: RULE, marginLeft: 8 },
  summary: { fontSize: 9.6, lineHeight: 1.5, color: INK_2, marginTop: 2 },
  entry: { marginTop: 9 },
  entryHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  entryName: { fontSize: 10.6, fontWeight: 700, flexShrink: 1 },
  missionName: { fontSize: 9.7, fontWeight: 600, flexShrink: 1 },
  role: { fontWeight: 400, color: INK_2 },
  missionRole: { fontSize: 9.2, fontWeight: 400, color: INK_2 },
  dash: { color: INK_3 },
  dates: { fontSize: 8.4, color: INK_3, marginLeft: 12, flexShrink: 0 },
  note: { fontSize: 8.6, color: INK_3, marginTop: 1 },
  mission: {
    marginTop: 7,
    marginLeft: 1,
    paddingLeft: 10,
    borderLeftWidth: 0.75,
    borderLeftColor: RULE,
  },
  paragraph: { color: INK_2, marginTop: 1.5 },
  list: { marginTop: 3 },
  item: { flexDirection: 'row', marginTop: 2 },
  bullet: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: INK_3,
    marginTop: 5,
    marginLeft: 1,
    marginRight: 6,
  },
  itemText: { flex: 1 },
  datedItem: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  datedItemText: { flexShrink: 1, color: INK_2 },
  bold: { fontWeight: 600, color: INK },
  italic: { fontStyle: 'italic' },
  meta: { marginTop: 4, fontSize: 8.3, color: INK_3 },
  metaLabel: { fontWeight: 600, color: INK_2 },
  fieldRow: { flexDirection: 'row', marginTop: 3 },
  fieldLabel: { width: 85, paddingRight: 10, fontWeight: 600 },
  fieldValue: { flex: 1, color: INK_2 },
})

function Runs({ runs }: { runs: readonly Run[] }) {
  return runs.map((run, index) => {
    const style = [run.bold ? styles.bold : {}, run.italic ? styles.italic : {}]
    return run.href ? (
      <Link key={index} src={run.href} style={[styles.link, ...style]}>
        {run.text}
      </Link>
    ) : (
      <Text key={index} style={style}>
        {run.text}
      </Text>
    )
  })
}

/** About how much text the blocks hold, in characters. */
function textLength(blocks: readonly CvBlock[]): number {
  return blocks.reduce((total, block) => {
    switch (block.kind) {
      case 'entry':
        return total + block.name.length + textLength(block.blocks)
      case 'paragraph':
        return total + plain(block.runs).length
      case 'list':
        return total + block.items.reduce((sum, item) => sum + plain(item.runs).length, 0)
      case 'meta':
        return total + plain(block.value).length
      case 'fields':
        return total + block.rows.reduce((sum, row) => sum + plain(row.value).length, 0)
    }
  }, 0)
}

function Item({ item }: { item: ListItem }) {
  return item.dates ? (
    <View style={styles.datedItem} wrap={false}>
      <Text style={styles.datedItemText}>
        <Runs runs={item.runs} />
      </Text>
      <Text style={styles.dates}>{item.dates}</Text>
    </View>
  ) : (
    <View style={styles.item} wrap={false}>
      <View style={styles.bullet} />
      <Text style={styles.itemText}>
        <Runs runs={item.runs} />
      </Text>
    </View>
  )
}

function Entry({ entry, first }: { entry: CvEntry; first: boolean }) {
  const mission = entry.level === 4
  // A short mission stays on one page; a long one may break, its heading kept with what follows.
  const keep = mission && textLength(entry.blocks) < 700
  return (
    <View
      style={mission ? styles.mission : [styles.entry, first ? { marginTop: 0 } : {}]}
      wrap={!keep}
    >
      <View style={styles.entryHead} minPresenceAhead={36}>
        <Text style={mission ? styles.missionName : styles.entryName}>
          {entry.name}
          {entry.role && (
            <Text style={mission ? styles.missionRole : styles.role}>
              <Text style={styles.dash}> — </Text>
              {entry.role}
            </Text>
          )}
        </Text>
        {entry.dates && <Text style={styles.dates}>{entry.dates}</Text>}
      </View>
      {entry.note && <Text style={styles.note}>{entry.note}</Text>}
      <Blocks blocks={entry.blocks} inEntry />
    </View>
  )
}

function Blocks({ blocks, inEntry = false }: { blocks: readonly CvBlock[]; inEntry?: boolean }) {
  return blocks.map((block, index) => {
    switch (block.kind) {
      case 'entry':
        return <Entry key={index} entry={block} first={index === 0} />
      case 'paragraph':
        return (
          <Text key={index} style={inEntry ? styles.paragraph : styles.summary}>
            <Runs runs={block.runs} />
          </Text>
        )
      case 'list':
        return (
          <View key={index} style={styles.list}>
            {block.items.map((item, itemIndex) => (
              <Item key={itemIndex} item={item} />
            ))}
          </View>
        )
      case 'meta':
        return (
          <Text key={index} style={styles.meta}>
            <Text style={styles.metaLabel}>{`${block.label}   `}</Text>
            <Runs runs={block.value} />
          </Text>
        )
      case 'fields':
        return (
          <View key={index}>
            {block.rows.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.fieldRow} wrap={false}>
                <Text style={styles.fieldLabel}>{row.label}</Text>
                <Text style={styles.fieldValue}>
                  <Runs runs={row.value} />
                </Text>
              </View>
            ))}
          </View>
        )
    }
  })
}

/**
 * The CV on A4 pages: one column of real text in reading order, which applicant tracking systems read, in the layout
 * the user validated (decision 0001).
 */
function CvDocument({ layout, language }: { layout: CvLayout; language: string }) {
  return (
    <Document
      title={layout.name ? `${layout.name} – CV` : 'CV'}
      author={layout.name}
      language={language}
      creator="opentowork"
      producer="opentowork"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.name}>{layout.name}</Text>
          {layout.title.length > 0 && (
            <Text style={styles.title}>
              <Runs runs={layout.title} />
            </Text>
          )}
          {layout.contact.length > 0 && (
            <Text style={styles.contact}>
              {layout.contact.map((item, index) => (
                <Fragment key={index}>
                  {index > 0 && <Text style={styles.separator}>{'  ·  '}</Text>}
                  <Runs runs={item} />
                </Fragment>
              ))}
            </Text>
          )}
        </View>
        <Blocks blocks={layout.intro} />
        {layout.sections.map((section, index) => (
          <View key={index} style={styles.section}>
            <View style={styles.sectionHead} minPresenceAhead={40}>
              <Text style={styles.sectionTitle}>{section.heading}</Text>
              <View style={styles.sectionRule} />
            </View>
            <Blocks blocks={section.blocks} />
          </View>
        ))}
      </Page>
    </Document>
  )
}

export async function renderCvPdf(
  markdown: string,
  { language, fontFile }: { language: string; fontFile: FontFile },
): Promise<ArrayBuffer> {
  registerFonts(fontFile)
  const blob = await pdf(<CvDocument layout={cvLayout(markdown)} language={language} />).toBlob()
  return blob.arrayBuffer()
}
