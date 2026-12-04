import { showAnalysisInput, computeMatchScore } from './analysis'

/** opencode prefixes a plugin's tools with its namespace: `show_analysis` reaches the model as `opentowork_show_analysis`. */
export const DISPLAY_TOOL_NAMESPACE = 'opentowork'

/**
 * The tools the agent calls to show something in the panel. opencode validates their input against these schemas
 * before the call succeeds, and the panel reads that input from the event stream.
 */
export const displayTools = {
  show_analysis: {
    description:
      'Shows the evaluation of a job posting in the opentowork panel, as a card with the match score. Call it once per posting, after reading the posting and the user’s CV and criteria. The panel computes the score from the criteria: never give a score yourself.',
    input: showAnalysisInput,
    result: (input: unknown) => {
      const { percent } = computeMatchScore(showAnalysisInput.parse(input).criteria)
      return percent === null
        ? 'The panel shows the analysis. No criterion could be assessed, so there is no score.'
        : `The panel shows the analysis with a match score of ${percent}%. Do not repeat the criteria: the user sees them.`
    },
  },
} as const

export type DisplayToolName = keyof typeof displayTools

/** The name the model and the event stream use for a display tool. */
export function displayToolId(name: DisplayToolName): string {
  return `${DISPLAY_TOOL_NAMESPACE}_${name}`
}

/** The display tool behind a name from the event stream, if it is one. */
export function findDisplayTool(id: string): DisplayToolName | undefined {
  return (Object.keys(displayTools) as DisplayToolName[]).find((name) => displayToolId(name) === id)
}
