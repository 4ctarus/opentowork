import { diffWords } from 'diff'
import { CheckIcon, ChevronLeftIcon, XIcon } from 'lucide-react'
import { useState } from 'react'

import { i18n } from '#i18n'
import type { CvActions } from '@/components/cv-cards'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import type { CvChange, CvReview, ReviewCategory, ReviewDecision } from '@/lib/display-tools/review'

function categoryLabel(category: ReviewCategory): string {
  switch (category) {
    case 'structure':
      return i18n.t('review.categories.structure')
    case 'clarity':
      return i18n.t('review.categories.clarity')
    case 'action_verbs':
      return i18n.t('review.categories.actionVerbs')
    case 'results':
      return i18n.t('review.categories.results')
    case 'dates':
      return i18n.t('review.categories.dates')
    case 'length':
      return i18n.t('review.categories.length')
    case 'ats':
      return i18n.t('review.categories.ats')
    case 'spelling':
      return i18n.t('review.categories.spelling')
  }
}

/** The words a change removes and adds. */
function ChangeDiff({ change }: { change: CvChange }) {
  return (
    <p className="rounded-lg border p-3 whitespace-pre-wrap" data-testid="review-diff">
      {diffWords(change.before, change.after).map((part, index) =>
        part.removed ? (
          <del key={index} className="bg-destructive/10 text-destructive">
            {part.value}
          </del>
        ) : part.added ? (
          <ins
            key={index}
            className="bg-green-500/15 text-green-700 no-underline dark:text-green-400"
          >
            {part.value}
          </ins>
        ) : (
          <span key={index}>{part.value}</span>
        ),
      )}
    </p>
  )
}

/**
 * The agent's review of the base CV. The user goes through the changes one at a time, accepting or rejecting each,
 * then applies the accepted ones. Once the user has written since, the review is over.
 */
export function CvReviewCard({
  review,
  answered,
  cv,
}: {
  review: CvReview
  answered: boolean
  cv: CvActions
}) {
  const [decisions, setDecisions] = useState<(ReviewDecision | undefined)[]>(() =>
    review.changes.map(() => undefined),
  )
  const [index, setIndex] = useState(0)
  // Applied, until the user's message shows: the changes are not applied twice.
  const [applied, setApplied] = useState(false)
  const total = review.changes.length
  const change = review.changes[index]
  const accepted = decisions.filter((decision) => decision === 'accepted').length

  function decide(decision: ReviewDecision) {
    setDecisions(decisions.with(index, decision))
    setIndex(index + 1)
  }

  return (
    <section aria-label={i18n.t('review.label')}>
      <Card size="sm">
        <CardHeader>
          <CardTitle>{i18n.t('review.title')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p>{review.summary}</p>
          {!answered && review.questions.length > 0 && (
            <div>
              <p className="font-medium">{i18n.t('review.questions')}</p>
              <ul className="list-disc pl-4 text-muted-foreground">
                {review.questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </div>
          )}
          {answered || applied ? (
            <p className="text-muted-foreground">{i18n.t('review.finished')}</p>
          ) : change ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {i18n.t('review.position', [String(index + 1), String(total)])}
                </span>
                <Badge variant="secondary">{categoryLabel(change.category)}</Badge>
                <span className="truncate text-xs text-muted-foreground">{change.section}</span>
              </div>
              <ChangeDiff change={change} />
              <p className="text-muted-foreground">{change.reason}</p>
            </div>
          ) : (
            total > 0 && (
              <p>{i18n.t('review.decided', [String(accepted), String(total - accepted)])}</p>
            )
          )}
        </CardContent>
        {!answered && !applied && (
          <CardFooter className="flex flex-wrap gap-2">
            {index > 0 && (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={i18n.t('review.previous')}
                title={i18n.t('review.previous')}
                onClick={() => setIndex(index - 1)}
              >
                <ChevronLeftIcon />
              </Button>
            )}
            {change ? (
              <>
                <Button size="sm" onClick={() => decide('accepted')}>
                  <CheckIcon />
                  {i18n.t('review.accept')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => decide('rejected')}>
                  <XIcon />
                  {i18n.t('review.reject')}
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                disabled={cv.busy}
                onClick={() => {
                  setApplied(true)
                  // On an error, which the panel shows, the user may try again.
                  cv.onApplyReview(review.changes, decisions).catch(() => setApplied(false))
                }}
              >
                <CheckIcon />
                {accepted > 0
                  ? i18n.t('review.apply', [String(accepted)])
                  : i18n.t('review.finish')}
              </Button>
            )}
          </CardFooter>
        )}
      </Card>
    </section>
  )
}
