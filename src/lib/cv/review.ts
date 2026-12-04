import type { CvChange, ReviewDecision } from '../display-tools/review'

/**
 * Applies changes to a CV, in order. Each replaces the first occurrence of its `before`; the spaces and line breaks
 * inside it may differ, as a model copying the text may change them. A change whose text is no longer in the CV is
 * not applied.
 */
export function applyChanges(
  cv: string,
  changes: readonly Pick<CvChange, 'before' | 'after'>[],
): { text: string; applied: boolean[] } {
  let text = cv
  const applied = changes.map(({ before, after }) => {
    if (!before.trim()) return false
    const pattern = new RegExp(
      before
        .trim()
        .split(/\s+/)
        .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+'),
    )
    const match = pattern.exec(text)
    if (!match) return false
    text = text.slice(0, match.index) + after.trim() + text.slice(match.index + match[0].length)
    return true
  })
  return { text: `${text.replace(/\n{3,}/g, '\n\n').trimEnd()}\n`, applied }
}

/**
 * What the user did with a review, for the agent: the changes by their number, as proposed, accepted and applied,
 * rejected, or accepted but no longer in the CV.
 */
export function reviewOutcome(
  decisions: readonly (ReviewDecision | undefined)[],
  applied: readonly boolean[],
): string {
  const accepted: number[] = []
  const rejected: number[] = []
  const notFound: number[] = []
  let next = 0
  decisions.forEach((decision, index) => {
    if (decision !== 'accepted') rejected.push(index + 1)
    else if (applied[next++]) accepted.push(index + 1)
    else notFound.push(index + 1)
  })
  const part = (label: string, numbers: number[]) =>
    numbers.length ? [`${label} ${numbers.join(', ')}`] : []
  return (
    [
      ...part('accepted', accepted),
      ...part('rejected', rejected),
      ...part('not found', notFound),
    ].join('; ') || 'no changes'
  )
}
