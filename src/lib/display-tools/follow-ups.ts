import { z } from 'zod'

export const followUpsInput = z.object({
  suggestions: z
    .array(
      z
        .string()
        .min(1)
        .max(120)
        .describe(
          'A next request as the user would write it, in their language, short and standing alone: "Tailor my CV to this posting".',
        ),
    )
    .min(1)
    .max(3)
    .describe('The best one to three next requests, the most useful first.'),
})
