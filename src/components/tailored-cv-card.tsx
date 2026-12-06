import { useMemo } from 'react'

import { i18n } from '#i18n'
import { CvMarkdown, Questions, sameCv } from '@/components/cv-cards'
import { CvDiff, wordChanges } from '@/components/cv-diff'
import { languageName } from '@/components/labels'
import { Checkmark, Icon } from '@/components/lime/icon'
import { Badge } from '@/components/lime/ui/badge'
import { Button } from '@/components/lime/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/lime/ui/card'
import type { CvActions } from '@/lib/cv/use-cv-actions'
import type { TailoredCvProposal } from '@/lib/display-tools/cv'

/**
 * The CV the agent tailored to a posting: what it changed and why, then the words it changed in the base CV, or the
 * whole CV once translated or mostly rewritten. The user saves it, which writes `cv.md` and `cv.pdf` to the posting's
 * folder, or asks for changes in the chat.
 */
export function TailoredCvCard({
  proposal,
  answered,
  cv,
}: {
  proposal: TailoredCvProposal
  /** The user sent a message since: the questions are answered. */
  answered: boolean
  cv: CvActions
}) {
  const saved = sameCv(cv.tailoredCv, proposal.markdown)
  const changes = useMemo(
    () =>
      !proposal.translated && typeof cv.baseCv === 'string'
        ? wordChanges(cv.baseCv, proposal.markdown)
        : undefined,
    [proposal.translated, proposal.markdown, cv.baseCv],
  )
  return (
    <section aria-label={i18n.t('tailored.label')}>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center gap-2">
          <CardTitle>{i18n.t('tailored.title')}</CardTitle>
          {proposal.translated && (
            <Badge>{i18n.t('tailored.translated', [languageName(proposal.language)])}</Badge>
          )}
          {saved && <Badge variant="success">{i18n.t('tailored.saved')}</Badge>}
        </CardHeader>
        <CardContent>
          {proposal.changes.length > 0 && (
            <ul className="flex flex-col gap-2 text-sm">
              {proposal.changes.map((change, index) => (
                <li key={index} className="flex flex-col gap-0.5">
                  <span>
                    <span className="font-medium">{change.section}</span> · {change.change}
                  </span>
                  <span className="text-fg-2">{change.reason}</span>
                </li>
              ))}
            </ul>
          )}
          {!answered && (
            <Questions title={i18n.t('tailored.questions')} items={proposal.questions} />
          )}
          {changes ? (
            <CvDiff
              parts={changes}
              className="max-h-96 overflow-y-auto"
              data-testid="tailored-diff"
            />
          ) : (
            <CvMarkdown>{proposal.markdown}</CvMarkdown>
          )}
        </CardContent>
        <CardFooter className="flex-col items-start">
          {saved ? (
            <p className="text-sm text-fg-2">{i18n.t('tailored.savedHint')}</p>
          ) : cv.onSaveTailored ? (
            <>
              <Button
                size="sm"
                variant="solid"
                disabled={cv.busy || cv.tailoredCv === undefined}
                onClick={() => cv.onSaveTailored?.(proposal)}
              >
                <Icon icon={Checkmark} />
                {i18n.t('tailored.save')}
              </Button>
              <p className="text-sm text-fg-2">{i18n.t('cv.changesHint')}</p>
            </>
          ) : (
            <p className="text-sm text-fg-2">{i18n.t('tailored.noPosting')}</p>
          )}
        </CardFooter>
      </Card>
    </section>
  )
}
