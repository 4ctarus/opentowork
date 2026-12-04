// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { MAX_TEXT_LENGTH, htmlToText, readPosting } from './read'

const URL = 'https://jobs.example/postings/42'

function page(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

/** A JSON-LD block, escaped as sites do so that `</script>` in a string does not end it. */
function jsonLd(value: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`
}

const POSTING = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Senior QA Automation Engineer',
  hiringOrganization: { '@type': 'Organization', name: 'Acme &amp; Co' },
  jobLocation: {
    '@type': 'Place',
    address: { addressLocality: 'Lyon', addressCountry: { name: 'France' } },
  },
  jobLocationType: 'TELECOMMUTE',
  applicantLocationRequirements: { '@type': 'Country', name: 'European Union' },
  employmentType: ['FULL_TIME', 'PERMANENT'],
  datePosted: '2026-11-30',
  baseSalary: {
    '@type': 'MonetaryAmount',
    currency: 'EUR',
    value: { minValue: 55000, maxValue: 65000, unitText: 'YEAR' },
  },
  description:
    '<p>We test <b>everything</b>.</p><h3>Requirements</h3><ul><li>5+ years of automation</li><li>Playwright</li></ul><script>alert(1)</script>',
}

describe('readPosting', () => {
  it('reads a JobPosting from the JSON-LD', () => {
    const reading = readPosting(
      page(`<title>Jobs</title>${jsonLd(POSTING)}<p>Cookie banner</p>`),
      URL,
    )
    expect(reading).toEqual({
      url: URL,
      source: 'json-ld',
      title: 'Senior QA Automation Engineer',
      company: 'Acme & Co',
      location: 'Lyon, France · European Union',
      remote: true,
      employmentType: 'FULL_TIME, PERMANENT',
      datePosted: '2026-11-30',
      validThrough: undefined,
      salary: '55000–65000 EUR year',
      text: 'We test everything.\n\nRequirements\n\n- 5+ years of automation\n\n- Playwright',
    })
  })

  it('finds a JobPosting inside a graph', () => {
    const graph = { '@graph': [{ '@type': 'WebPage' }, { ...POSTING, '@type': ['JobPosting'] }] }
    const reading = readPosting(
      page(`<script type="application/ld+json">{oops</script>${jsonLd(graph)}`),
      URL,
    )
    expect(reading.source).toBe('json-ld')
    expect(reading.title).toBe('Senior QA Automation Engineer')
  })

  it('decodes a description encoded twice', () => {
    const encoded = { ...POSTING, description: '&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;' }
    expect(readPosting(page(jsonLd(encoded)), URL).text).toBe('Hello & welcome')
  })

  it('takes the main text of a page without JobPosting', () => {
    const paragraphs = Array.from(
      { length: 6 },
      (_, index) =>
        `<p>Paragraph ${index} of the posting, long enough for a reader to keep it as the main content of the page.</p>`,
    ).join('')
    const html = `<html><head><title>QA Engineer - Acme</title><meta property="og:title" content="QA Engineer"></head>
      <body><nav><a href="/">Home</a><a href="/jobs">Jobs</a></nav><article><h1>QA Engineer</h1>${paragraphs}</article>
      <footer>© Acme</footer></body></html>`
    const reading = readPosting(page(html), URL)
    expect(reading.source).toBe('page')
    expect(reading.title).toBe('QA Engineer')
    expect(reading.text).toContain('Paragraph 0 of the posting')
    expect(reading.text).toContain('Paragraph 5 of the posting')
    expect(reading.text).not.toContain('Home')
  })

  it('keeps at most MAX_TEXT_LENGTH characters', () => {
    const long = { ...POSTING, description: 'word '.repeat(MAX_TEXT_LENGTH) }
    expect(readPosting(page(jsonLd(long)), URL).text).toHaveLength(MAX_TEXT_LENGTH)
  })
})

describe('htmlToText', () => {
  it('keeps lines and drops scripts', () => {
    expect(htmlToText('a<br>b<div>c</div><script>x()</script><style>p{}</style>', document)).toBe(
      'a\nb\nc',
    )
  })
})
