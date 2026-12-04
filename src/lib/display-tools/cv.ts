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
