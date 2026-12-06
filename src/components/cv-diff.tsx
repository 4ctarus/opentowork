import { type ChangeObject, diffWords } from 'diff'
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/**
 * The words that change from `before` to `after`; none when they change most of the text, which then reads better
 * whole, or when finding them takes too long.
 */
export function wordChanges(before: string, after: string): ChangeObject<string>[] | undefined {
  const parts = diffWords(before, after, { timeout: 200 })
  if (!parts) return undefined
  const changed = parts.reduce(
    (total, part) => total + (part.added || part.removed ? part.value.length : 0),
    0,
  )
  return changed > (before.length + after.length) / 2 ? undefined : parts
}

/** Words removed and added, in the text around them. */
export function CvDiff({
  parts,
  className,
  ...props
}: { parts: ChangeObject<string>[] } & ComponentProps<'p'>) {
  return (
    <p
      className={cn('rounded-field bg-page p-4 text-sm whitespace-pre-wrap', className)}
      {...props}
    >
      {parts.map((part, index) =>
        part.removed ? (
          <del key={index} className="bg-danger-tint text-danger-text">
            {part.value}
          </del>
        ) : part.added ? (
          <ins key={index} className="bg-success-tint text-success-text no-underline">
            {part.value}
          </ins>
        ) : (
          <span key={index}>{part.value}</span>
        ),
      )}
    </p>
  )
}
