import { z } from 'zod'

export const CRITERION_CATEGORIES = [
  'required_skills',
  'preferred_skills',
  'experience',
  'languages',
  'conditions',
  'education',
] as const

export type CriterionCategory = (typeof CRITERION_CATEGORIES)[number]

export const CRITERION_STATUSES = ['met', 'partial', 'missing', 'unknown'] as const

export type CriterionStatus = (typeof CRITERION_STATUSES)[number]

export const RECOMMENDATIONS = ['apply', 'apply_with_caveats', 'skip'] as const

export type Recommendation = (typeof RECOMMENDATIONS)[number]

/** The weights of decision 0001, in points out of 100. */
export const CATEGORY_WEIGHTS: Record<CriterionCategory, number> = {
  required_skills: 45,
  preferred_skills: 15,
  experience: 15,
  languages: 10,
  conditions: 10,
  education: 5,
}

/**
 * What makes a criterion a deal-breaker (decision 0001). The tool's schema and the analyze command both quote it, so
 * the model reads one definition and the deal-breaker badge does not depend on the model.
 */
export const DEAL_BREAKER_RULE =
  'A criterion is a deal-breaker only when the user’s criteria file names it as one, or when it is a legal requirement such as a work permit. A requirement the posting calls mandatory is not a deal-breaker for that alone.'

const STATUS_VALUES: Record<Exclude<CriterionStatus, 'unknown'>, number> = {
  met: 1,
  partial: 0.5,
  missing: 0,
}

export const criterionSchema = z.object({
  category: z
    .enum(CRITERION_CATEGORIES)
    .describe(
      'required_skills and preferred_skills: what the posting requires or would like; experience: years and seniority; languages: spoken languages; conditions: location, remote work, contract, salary; education: degrees and certifications.',
    ),
  requirement: z.string().min(1).describe('The requirement, in a few words.'),
  status: z
    .enum(CRITERION_STATUSES)
    .describe(
      'met, partial or missing according to the CV and the user’s criteria; unknown when neither says.',
    ),
  evidence: z
    .string()
    .describe(
      'What in the CV or the criteria supports the status, quoted or summarized. Empty when the status is unknown.',
    ),
  quote: z.string().min(1).describe('The words of the posting the requirement comes from.'),
  dealBreaker: z.boolean().describe(`True for a deal-breaker. ${DEAL_BREAKER_RULE}`),
})

export type Criterion = z.infer<typeof criterionSchema>

export const showAnalysisInput = z.object({
  job: z.object({
    title: z.string().min(1),
    company: z.string().describe('Empty when the posting does not say.'),
  }),
  criteria: z
    .array(criterionSchema)
    .min(1)
    .describe('Every requirement of the posting, one per item.'),
  strengths: z.array(z.string().min(1)).describe('Where the user stands out for this posting.'),
  gaps: z.array(z.string().min(1)).describe('What the user lacks, most important first.'),
  questions: z.array(z.string().min(1)).describe('Questions to ask the employer before applying.'),
  recommendation: z.enum(RECOMMENDATIONS),
  summary: z.string().min(1).describe('Two or three sentences for the user.'),
})

export type Analysis = z.infer<typeof showAnalysisInput>

export interface MatchScore {
  /** From 0 to 100, or null when no criterion is known. */
  percent: number | null
  unknown: number
  /** Deal-breakers that are partial or missing. */
  dealBreakers: Criterion[]
}

/**
 * Computes the match score of decision 0001: the average of each category, weighted, with unknown criteria left out
 * and the weight of an empty category spread over the others.
 */
export function computeMatchScore(
  criteria: readonly Criterion[],
  weights: Record<CriterionCategory, number> = CATEGORY_WEIGHTS,
): MatchScore {
  let weighted = 0
  let totalWeight = 0
  for (const category of CRITERION_CATEGORIES) {
    const values = criteria
      .filter((criterion) => criterion.category === category && criterion.status !== 'unknown')
      .map((criterion) => STATUS_VALUES[criterion.status as keyof typeof STATUS_VALUES])
    if (values.length === 0) continue
    const average = values.reduce((sum, value) => sum + value, 0) / values.length
    weighted += average * weights[category]
    totalWeight += weights[category]
  }
  return {
    percent: totalWeight === 0 ? null : Math.round((weighted / totalWeight) * 100),
    unknown: criteria.filter((criterion) => criterion.status === 'unknown').length,
    dealBreakers: criteria.filter(
      (criterion) =>
        criterion.dealBreaker && (criterion.status === 'missing' || criterion.status === 'partial'),
    ),
  }
}
