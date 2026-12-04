import { describe, expect, it } from 'vitest'

import { type Criterion, computeMatchScore, showAnalysisInput } from './analysis'

function criterion(overrides: Partial<Criterion>): Criterion {
  return {
    category: 'required_skills',
    requirement: 'TypeScript',
    status: 'met',
    evidence: 'Five years of TypeScript',
    quote: 'You know TypeScript',
    dealBreaker: false,
    ...overrides,
  }
}

describe('computeMatchScore', () => {
  it('weights the average of each category', () => {
    const score = computeMatchScore([
      criterion({ category: 'required_skills', status: 'met' }),
      criterion({ category: 'required_skills', status: 'partial' }),
      criterion({ category: 'languages', status: 'missing' }),
    ])
    // required_skills: 0.75 × 45, languages: 0 × 10, over 55 points.
    expect(score.percent).toBe(61)
  })

  it('leaves unknown criteria out and counts them', () => {
    const score = computeMatchScore([
      criterion({ status: 'met' }),
      criterion({ status: 'unknown' }),
      criterion({ category: 'conditions', status: 'unknown' }),
    ])
    expect(score.percent).toBe(100)
    expect(score.unknown).toBe(2)
  })

  it('gives no score when nothing is known', () => {
    expect(computeMatchScore([criterion({ status: 'unknown' })]).percent).toBeNull()
  })

  it('flags deal-breakers that are not met, without changing the score', () => {
    const permit = criterion({
      category: 'conditions',
      requirement: 'EU work permit',
      status: 'missing',
      dealBreaker: true,
    })
    const score = computeMatchScore([
      criterion({ status: 'met' }),
      permit,
      criterion({ dealBreaker: true }),
    ])
    expect(score.dealBreakers).toEqual([permit])
    // required_skills: 1 × 45, conditions: 0 × 10, over 55 points.
    expect(score.percent).toBe(82)
  })

  it('accepts other weights', () => {
    const score = computeMatchScore(
      [criterion({ status: 'met' }), criterion({ category: 'education', status: 'missing' })],
      {
        required_skills: 1,
        preferred_skills: 1,
        experience: 1,
        languages: 1,
        conditions: 1,
        education: 3,
      },
    )
    expect(score.percent).toBe(25)
  })
})

describe('showAnalysisInput', () => {
  it('rejects an analysis without criteria', () => {
    const result = showAnalysisInput.safeParse({
      job: { title: 'Engineer', company: '' },
      criteria: [],
      strengths: [],
      gaps: [],
      questions: [],
      recommendation: 'apply',
      summary: 'Good match.',
    })
    expect(result.success).toBe(false)
  })
})
