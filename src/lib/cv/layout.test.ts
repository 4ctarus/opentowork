import { describe, expect, it } from 'vitest'

import { cvLayout, isDates, printable } from './layout'

const FRENCH_CV = `# Jeanne MARTIN

Développeuse Front-end Senior · Vue & produits IA

Lyon · télétravail · +33 6 12 34 56 78 · jeanne.martin@example.com · linkedin.com/in/jeanne-martin

## Profil

Développeuse front-end, 8 ans d'expérience sur des applications SaaS.

## Expérience professionnelle

### Studio Nord · Développeuse Full-Stack

Juillet 2022 – aujourd'hui · missions chez les clients

#### Banque Ouest — Développeuse Front-end · mars 2024 – aujourd'hui

- **Performance** : affichage 5× plus rapide (300 → 55 ms).
- Librairie de composants Vue 3 partagée.

Stack : Vue 3, TypeScript, Vitest

#### Assureur Sud — Développeuse Front-end

juillet 2022 – février 2024

- Migration vers Vue 3.

### Agence Est · Lead développeuse front-end

Août 2019 – juin 2022 · équipe de 4 développeurs

- Design system fondé sur la composition.

## Compétences

**Front-end** : Vue 3, React, Angular

**Back-end** : Node.js, Laravel

## Formation

- Licence professionnelle – Web · IUT de Lyon · 2014
`

describe('cvLayout', () => {
  const layout = cvLayout(FRENCH_CV)

  it('reads the header: name, title and the contact items with their links', () => {
    expect(layout.name).toBe('Jeanne MARTIN')
    expect(layout.title).toEqual([{ text: 'Développeuse Front-end Senior · Vue & produits IA' }])
    expect(layout.contact.map((item) => item.map((run) => run.text).join(''))).toEqual([
      'Lyon',
      'télétravail',
      '+33 6 12 34 56 78',
      'jeanne.martin@example.com',
      'linkedin.com/in/jeanne-martin',
    ])
    expect(layout.contact.map((item) => item[0]?.href)).toEqual([
      undefined,
      undefined,
      'tel:+33612345678',
      'mailto:jeanne.martin@example.com',
      'https://linkedin.com/in/jeanne-martin',
    ])
  })

  it('reads positions and missions, with their dates in the heading or on the line under it', () => {
    const experience = layout.sections[1]
    expect(experience?.heading).toBe('Expérience professionnelle')
    const [studio, agence] = experience?.blocks ?? []
    expect(studio).toMatchObject({
      kind: 'entry',
      level: 3,
      name: 'Studio Nord',
      role: 'Développeuse Full-Stack',
      dates: "Juillet 2022 – aujourd'hui",
      note: 'Missions chez les clients',
    })
    if (studio?.kind !== 'entry') throw new Error('not an entry')
    expect(
      studio.blocks.map((block) => block.kind === 'entry' && [block.name, block.role, block.dates]),
    ).toEqual([
      ['Banque Ouest', 'Développeuse Front-end', "mars 2024 – aujourd'hui"],
      ['Assureur Sud', 'Développeuse Front-end', 'juillet 2022 – février 2024'],
    ])
    expect(agence).toMatchObject({
      name: 'Agence Est',
      dates: 'Août 2019 – juin 2022',
      note: 'Équipe de 4 développeurs',
    })
  })

  it('reads bullets with their bold lead-in, and a position’s stack line', () => {
    const studio = layout.sections[1]?.blocks[0]
    const banque = studio?.kind === 'entry' ? studio.blocks[0] : undefined
    if (banque?.kind !== 'entry') throw new Error('not an entry')
    expect(banque.blocks).toEqual([
      {
        kind: 'list',
        items: [
          {
            runs: [
              { text: 'Performance', bold: true },
              { text: ' : affichage 5× plus rapide (300 -> 55 ms).' },
            ],
          },
          { runs: [{ text: 'Librairie de composants Vue 3 partagée.' }] },
        ],
      },
      { kind: 'meta', label: 'Stack', value: [{ text: 'Vue 3, TypeScript, Vitest' }] },
    ])
  })

  it('reads the skills as label and value rows, and the year that ends an item', () => {
    expect(layout.sections[2]?.blocks).toEqual([
      {
        kind: 'fields',
        rows: [
          { label: 'Front-end', value: [{ text: 'Vue 3, React, Angular' }] },
          { label: 'Back-end', value: [{ text: 'Node.js, Laravel' }] },
        ],
      },
    ])
    expect(layout.sections[3]?.blocks).toEqual([
      {
        kind: 'list',
        items: [{ runs: [{ text: 'Licence professionnelle – Web · IUT de Lyon' }], dates: '2014' }],
      },
    ])
  })

  it('reads an English CV whose positions put the title first', () => {
    const english = cvLayout(
      '# Jane Doe\n\nSenior QA Engineer\n\njane@example.com | github.com/jane\n\n## Experience\n\n### Acme — QA Lead\n\nJan 2020 – Present\n\n- Automated 400 tests.\n',
    )
    expect(english.contact.map((item) => item[0]?.href)).toEqual([
      'mailto:jane@example.com',
      'https://github.com/jane',
    ])
    expect(english.sections[0]?.blocks[0]).toMatchObject({
      name: 'Acme',
      role: 'QA Lead',
      dates: 'Jan 2020 – Present',
    })
  })

  it('falls back to plain paragraphs and headings without the convention, and drops images and HTML', () => {
    const loose = cvLayout(
      '# Jane Doe\n\nI test software and I like it.\n\n## Work\n\n### Things I did\n\nA lot of testing, <b>really</b>. ![me](https://example.com/me.png)\n',
    )
    expect(loose.title).toEqual([])
    expect(loose.intro).toEqual([
      { kind: 'paragraph', runs: [{ text: 'I test software and I like it.' }] },
    ])
    expect(loose.sections[0]?.blocks[0]).toMatchObject({
      kind: 'entry',
      name: 'Things I did',
      blocks: [
        {
          kind: 'paragraph',
          runs: [{ text: 'A lot of testing, ' }, { text: 'really' }, { text: '. ' }],
        },
      ],
    })
  })

  it('keeps only web, email and phone links', () => {
    const links = cvLayout(
      '# Jane\n\n## Links\n\n[site](https://example.com) [run](javascript:alert(1))\n',
    )
    expect(links.sections[0]?.blocks[0]).toEqual({
      kind: 'paragraph',
      runs: [{ text: 'site', href: 'https://example.com' }, { text: ' ' }, { text: 'run' }],
    })
  })
})

describe('isDates', () => {
  it('tells dates from a sentence', () => {
    expect(isDates("juillet 2023 – aujourd'hui")).toBe(true)
    expect(isDates('2016 – 2021')).toBe(true)
    expect(isDates('Sept. 2020 – Jan. 2021')).toBe(true)
    expect(isDates('Application métier livrée en 2025 pour la direction technique du groupe')).toBe(
      false,
    )
    expect(isDates('Développeuse Front-end')).toBe(false)
  })
})

describe('printable', () => {
  it('writes arrows the font lacks, and drops emoji', () => {
    expect(printable('300 → 55 ms 🚀')).toBe('300 -> 55 ms ')
  })
})
