import { showAnalysisInput, computeMatchScore } from './analysis'
import { requestFileInput, showBaseCvInput, showTailoredCvInput } from './cv'
import { followUpsInput } from './follow-ups'
import { showCvReviewInput } from './review'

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
  request_file: {
    description:
      'Asks the user for a file in the opentowork panel, which shows a file picker and extracts the file’s text. Call it when you need the user’s CV and profiles/main/base-cv.md does not exist, then end your answer: the panel tells you when the file is imported.',
    input: requestFileInput,
    result: () =>
      'The panel shows a file picker for the CV, and says the user may paste it in the chat instead. End your answer now, without repeating the request; the user’s next message tells you what they did.',
  },
  show_base_cv: {
    description:
      'Proposes the user’s base CV in the opentowork panel, which shows it with your notes. The user approves it there, and the panel saves it as profiles/main/base-cv.md; or they ask you for changes, and you propose it again.',
    input: showBaseCvInput,
    result: () =>
      'The panel shows the CV to the user, who approves it there or asks for changes. Do not repeat the CV. End your answer now: the panel tells you when the user approves it.',
  },
  show_cv_review: {
    description:
      'Shows your review of the user’s base CV in the opentowork panel: your assessment, the changes you propose and your questions. The user accepts or rejects each change there, and the panel applies the accepted ones to profiles/main/base-cv.md.',
    input: showCvReviewInput,
    result: () =>
      'The panel shows the review to the user, who goes through the changes there. Do not repeat them. End your answer now: the panel tells you which changes the user accepted.',
  },
  show_tailored_cv: {
    description:
      'Proposes the user’s CV tailored to a job posting in the opentowork panel, which shows what you changed from the base CV. The user saves it there, and the panel writes cv.md and its PDF, cv.pdf, to the posting’s folder; or they ask you for changes, and you propose it again.',
    input: showTailoredCvInput,
    result: () =>
      'The panel shows the tailored CV and your changes to the user, who saves it there or asks for changes. Do not repeat them. End your answer now: the panel tells you when the user saves it.',
  },
  suggest_follow_ups: {
    description:
      'Suggests up to three next requests under your answer in the opentowork panel, as buttons the user presses to send them. Call it last, when your answer leaves useful next steps: short requests in the user’s language that build on what you found, such as tailoring the CV to the posting, writing the cover letter or applying. Never generic ones such as “Tell me more”. Do not call it when you asked the user a question or wait for them.',
    input: followUpsInput,
    result: () =>
      'The panel shows the suggestions under your answer. End your answer now, without listing them.',
  },
} as const

export type DisplayToolName = keyof typeof displayTools

/** The display tools that show a card, a step of the conversation. */
export type CardToolName = Exclude<DisplayToolName, 'suggest_follow_ups'>

/** The name the model and the event stream use for a display tool. */
export function displayToolId(name: DisplayToolName): string {
  return `${DISPLAY_TOOL_NAMESPACE}_${name}`
}

/** The display tool behind a name from the event stream, if it is one. */
export function findDisplayTool(id: string): DisplayToolName | undefined {
  return (Object.keys(displayTools) as DisplayToolName[]).find((name) => displayToolId(name) === id)
}

/** The display tool behind a name from the event stream, if it shows a card. */
export function findCardTool(id: string): CardToolName | undefined {
  const name = findDisplayTool(id)
  return name === 'suggest_follow_ups' ? undefined : name
}
