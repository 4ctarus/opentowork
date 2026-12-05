import { diffWords } from 'diff'
import { useState } from 'react'

import { i18n } from '#i18n'
import { Checkmark, ChevronLeft, Close, Icon } from '@/components/lime/icon'
import { Badge } from '@/components/lime/ui/badge'
import { Button } from '@/components/lime/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/lime/ui/card'
import type { CvActions } from '@/lib/cv/use-cv-actions'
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
    <p className="rounded-field bg-page p-4 text-sm whitespace-pre-wrap" data-testid="review-diff">
      {diffWords(change.before, change.after).map((part, index) =>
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
      <Card>
        <CardHeader>
          <CardTitle>{i18n.t('review.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm">{review.summary}</p>
          {!answered && review.questions.length > 0 && (
            <div>
              <p className="text-sm font-medium">{i18n.t('review.questions')}</p>
              <ul className="list-disc ps-4 text-sm text-fg-2">
                {review.questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </div>
          )}
          {answered || applied ? (
            <p className="text-sm text-fg-2">{i18n.t('review.finished')}</p>
          ) : change ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-fg-2">
                  {i18n.t('review.position', [String(index + 1), String(total)])}
                </span>
                <Badge>{categoryLabel(change.category)}</Badge>
                <span className="truncate text-sm text-fg-2">{change.section}</span>
              </div>
              <ChangeDiff change={change} />
              <p className="text-sm text-fg-2">{change.reason}</p>
            </div>
          ) : (
            total > 0 && (
              <p className="text-sm">
                {i18n.t('review.decided', [String(accepted), String(total - accepted)])}
              </p>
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
                <Icon icon={ChevronLeft} />
              </Button>
            )}
            {change ? (
              <>
                <Button size="sm" variant="solid" onClick={() => decide('accepted')}>
                  <Icon icon={Checkmark} />
                  {i18n.t('review.accept')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => decide('rejected')}>
                  <Icon icon={Close} />
                  {i18n.t('review.reject')}
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="solid"
                disabled={cv.busy}
                onClick={() => {
                  setApplied(true)
                  // On an error, which the panel shows, the user may try again.
                  cv.onApplyReview(review.changes, decisions).catch(() => setApplied(false))
                }}
              >
                <Icon icon={Checkmark} />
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
