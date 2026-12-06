import { z } from 'zod'

/** The longest base CV the agent may propose: a long CV is well under it. */
export const MAX_BASE_CV_LENGTH = 50_000

export const REQUESTED_FILES = ['base_cv'] as const

export type RequestedFile = (typeof REQUESTED_FILES)[number]

export const requestFileInput = z.object({
  file: z
    .enum(REQUESTED_FILES)
    .describe('The file to ask for. base_cv: the user’s CV, which becomes their base CV.'),
  reason: z
    .string()
    .min(1)
    .max(500)
    .describe('Why you need it, in one sentence, in the user’s language.'),
})

export type FileRequest = z.infer<typeof requestFileInput>

export const showBaseCvInput = z.object({
  markdown: z
    .string()
    .min(1)
    .max(MAX_BASE_CV_LENGTH)
    .describe(
      'The whole CV in Markdown: the name as a level-1 heading, then one level-2 heading per section. Every fact of the source, in its words: nothing added, nothing left out.',
    ),
  notes: z
    .array(z.string().min(1).max(500))
    .max(20)
    .describe(
      'What you could not read or were unsure of, in the user’s language. Empty when there is nothing to report.',
    ),
})

export type BaseCvProposal = z.infer<typeof showBaseCvInput>

export const showTailoredCvInput = z.object({
  markdown: z
    .string()
    .min(1)
    .max(MAX_BASE_CV_LENGTH)
    .describe(
      'The whole tailored CV in Markdown, in the form "Tailoring the CV" in AGENTS.md gives.',
    ),
  language: z
    .string()
    .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{1,8})*$/)
    .describe('The language the CV is written in, as a BCP 47 tag: fr, en, de-CH.'),
  translated: z.boolean().describe('Whether the CV is in another language than the base CV.'),
  changes: z
    .array(
      z.object({
        section: z
          .string()
          .min(1)
          .max(200)
          .describe('The section the change is in, as its heading says.'),
        change: z.string().min(1).max(500).describe('What you changed, in the user’s language.'),
        reason: z
          .string()
          .min(1)
          .max(500)
          .describe('Why, for this posting, in one sentence, in the user’s language.'),
      }),
    )
    .max(30)
    .describe('What you changed from the base CV, most important first.'),
  questions: z
    .array(z.string().min(1).max(500))
    .max(10)
    .describe(
      'Facts the posting asks for that the CV does not state, as questions to the user, in their language. Empty when there are none.',
    ),
})

export type TailoredCvProposal = z.infer<typeof showTailoredCvInput>
