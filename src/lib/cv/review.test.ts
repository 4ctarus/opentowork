import { describe, expect, it } from 'vitest'

import { applyChanges, reviewOutcome } from './review'

const CV = `# Jane Doe

## Experience

- Was responsible for the test suite.
- Wrote   tests for
  the checkout.
`

describe('applyChanges', () => {
  it('replaces the text of each change, whatever its spacing', () => {
    const { text, applied } = applyChanges(CV, [
      { before: 'Was responsible for the test suite.', after: 'Led the test suite.' },
      { before: 'Wrote tests for the checkout.', after: 'Wrote the checkout tests.' },
    ])
    expect(applied).toEqual([true, true])
    expect(text).toBe(
      '# Jane Doe\n\n## Experience\n\n- Led the test suite.\n- Wrote the checkout tests.\n',
    )
  })

  it('skips a change whose text is not in the CV, and reads special characters as text', () => {
    const { text, applied } = applyChanges(CV, [
      { before: 'Managed (a team of) 5+ people', after: 'x' },
      { before: '## Experience', after: '## Work experience' },
    ])
    expect(applied).toEqual([false, true])
    expect(text).toContain('## Work experience')
  })

  it('skips a change that quotes no text', () => {
    expect(applyChanges(CV, [{ before: ' \n ', after: 'Hired by Acme.' }])).toEqual({
      text: CV,
      applied: [false],
    })
  })

  it('removes a text without leaving a gap', () => {
    const { text } = applyChanges('a\n\nb\n\nc\n', [{ before: 'b', after: '' }])
    expect(text).toBe('a\n\nc\n')
  })
})

describe('reviewOutcome', () => {
  it('numbers the changes as proposed', () => {
    expect(reviewOutcome(['accepted', 'rejected', 'accepted', undefined], [true, false])).toBe(
      'accepted 1; rejected 2, 4; not found 3',
    )
    expect(reviewOutcome([], [])).toBe('no changes')
  })
})
