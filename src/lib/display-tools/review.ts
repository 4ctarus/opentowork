import { z } from 'zod'

export const REVIEW_CATEGORIES = [
  'structure',
  'clarity',
  'action_verbs',
  'results',
  'dates',
  'length',
  'ats',
  'spelling',
] as const

export type ReviewCategory = (typeof REVIEW_CATEGORIES)[number]

export const cvChangeSchema = z.object({
  category: z
    .enum(REVIEW_CATEGORIES)
    .describe(
      'structure: order and sections; clarity: wording; action_verbs: sentences that start with what the user did; results: outcomes the CV already states, made visible; dates: consistent dates; length: what to cut; ats: readability by applicant tracking systems; spelling: spelling and grammar.',
    ),
  section: z
    .string()
    .min(1)
    .max(200)
    .describe('The section the change is in, as its heading says.'),
  before: z
    .string()
    .min(1)
    .max(5000)
    .describe(
      'The text of profiles/main/base-cv.md that changes, copied exactly. To add text, the text it goes after.',
    ),
  after: z
    .string()
    .max(5000)
    .describe(
      'The text that replaces it; empty to remove it. To add text, the text of before followed by the addition.',
    ),
  reason: z.string().min(1).max(500).describe('Why, in one sentence, in the user’s language.'),
})

export type CvChange = z.infer<typeof cvChangeSchema>

export const showCvReviewInput = z.object({
  summary: z
    .string()
    .min(1)
    .max(1000)
    .describe(
      'Your overall assessment of the CV, in two or three sentences, in the user’s language.',
    ),
  changes: z
    .array(cvChangeSchema)
    .max(30)
    .describe(
      'The changes you propose, most important first, each on its own. None adds a fact that the CV does not state.',
    ),
  questions: z
    .array(z.string().min(1).max(500))
    .max(10)
    .describe(
      'Facts the CV lacks and that would make it stronger (figures, dates, results), as questions to the user, in their language.',
    ),
})

export type CvReview = z.infer<typeof showCvReviewInput>

export type ReviewDecision = 'accepted' | 'rejected'
