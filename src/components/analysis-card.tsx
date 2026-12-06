import type { ReactNode } from 'react'

import { i18n } from '#i18n'
import { CheckmarkFilled, CircleDash, Help, Icon, MagicWand, Misuse } from '@/components/lime/icon'
import { Badge, type BadgeProps } from '@/components/lime/ui/badge'
import { Button } from '@/components/lime/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/lime/ui/card'
import {
  type Analysis,
  CRITERION_CATEGORIES,
  type CriterionCategory,
  type CriterionStatus,
  computeMatchScore,
  type Recommendation,
} from '@/lib/display-tools/analysis'
import { cn } from '@/lib/utils'

function categoryLabel(category: CriterionCategory): string {
  switch (category) {
    case 'required_skills':
      return i18n.t('analysis.categories.requiredSkills')
    case 'preferred_skills':
      return i18n.t('analysis.categories.preferredSkills')
    case 'experience':
      return i18n.t('analysis.categories.experience')
    case 'languages':
      return i18n.t('analysis.categories.languages')
    case 'conditions':
      return i18n.t('analysis.categories.conditions')
    case 'education':
      return i18n.t('analysis.categories.education')
  }
}

function statusLabel(status: CriterionStatus): string {
  switch (status) {
    case 'met':
      return i18n.t('analysis.statuses.met')
    case 'partial':
      return i18n.t('analysis.statuses.partial')
    case 'missing':
      return i18n.t('analysis.statuses.missing')
    case 'unknown':
      return i18n.t('analysis.statuses.unknown')
  }
}

function recommendationLabel(recommendation: Recommendation): string {
  switch (recommendation) {
    case 'apply':
      return i18n.t('analysis.recommendations.apply')
    case 'apply_with_caveats':
      return i18n.t('analysis.recommendations.applyWithCaveats')
    case 'skip':
      return i18n.t('analysis.recommendations.skip')
  }
}

const statusIcons: Record<CriterionStatus, ReactNode> = {
  met: <Icon icon={CheckmarkFilled} className="text-success-text" />,
  partial: <Icon icon={CircleDash} className="text-warn-text" />,
  missing: <Icon icon={Misuse} className="text-danger-text" />,
  unknown: <Icon icon={Help} className="text-fg-3" />,
}

const recommendationBadges: Record<Recommendation, BadgeProps['variant']> = {
  apply: 'success',
  apply_with_caveats: 'warn',
  skip: 'neutral',
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="list-disc ps-5 text-sm text-fg-2">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </section>
  )
}

/**
 * The evaluation of a posting, from `opentowork_show_analysis`. The panel computes the score, not the model. In the
 * posting's conversation, the user can have their CV tailored to it from here.
 */
export function AnalysisCard({
  analysis,
  onTailor,
  busy = false,
}: {
  analysis: Analysis
  onTailor?: () => void
  busy?: boolean
}) {
  const score = computeMatchScore(analysis.criteria)
  const { job } = analysis

  return (
    <section aria-label={i18n.t('analysis.label', [job.title])}>
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle>{job.title}</CardTitle>
            {job.company && <CardDescription>{job.company}</CardDescription>}
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <span
              className="text-3xl leading-tight font-semibold tabular-nums"
              data-testid="match-score"
            >
              {score.percent === null ? '–' : `${score.percent}%`}
            </span>
            <span className="text-sm text-fg-2">{i18n.t('analysis.match')}</span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Badge variant={recommendationBadges[analysis.recommendation]}>
              {recommendationLabel(analysis.recommendation)}
            </Badge>
            {score.dealBreakers.length > 0 && (
              <Badge variant="danger">{i18n.t('analysis.dealBreaker')}</Badge>
            )}
          </div>
          <p className="text-sm">{analysis.summary}</p>

          <section className="flex flex-col gap-3">
            <h4 className="text-base font-semibold">{i18n.t('analysis.criteria')}</h4>
            {CRITERION_CATEGORIES.map((category) => {
              const criteria = analysis.criteria.filter(
                (criterion) => criterion.category === category,
              )
              if (criteria.length === 0) return null
              return (
                <div key={category} className="flex flex-col gap-2">
                  <h5 className="text-sm font-semibold">{categoryLabel(category)}</h5>
                  <ul className="flex flex-col gap-2 text-sm">
                    {criteria.map((criterion, index) => (
                      <li key={index} className="flex gap-2">
                        <span className="mt-0.5 shrink-0" title={statusLabel(criterion.status)}>
                          {statusIcons[criterion.status]}
                          <span className="sr-only">{statusLabel(criterion.status)}</span>
                        </span>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className={cn(criterion.dealBreaker && 'font-medium')}>
                            {criterion.requirement}
                            {criterion.dealBreaker && (
                              <span className="font-normal text-fg-2">
                                {' '}
                                · {i18n.t('analysis.dealBreakerCriterion')}
                              </span>
                            )}
                          </span>
                          {criterion.evidence && (
                            <span className="text-fg-2">{criterion.evidence}</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
            {score.unknown > 0 && (
              <p className="text-sm text-fg-2">
                {i18n.t('analysis.unknownCount', [String(score.unknown)])}
              </p>
            )}
          </section>

          <List title={i18n.t('analysis.strengths')} items={analysis.strengths} />
          <List title={i18n.t('analysis.gaps')} items={analysis.gaps} />
          <List title={i18n.t('analysis.questions')} items={analysis.questions} />
        </CardContent>
        {onTailor && (
          <CardFooter>
            <Button size="sm" variant="outline" disabled={busy} onClick={onTailor}>
              <Icon icon={MagicWand} />
              {i18n.t('analysis.tailor')}
            </Button>
          </CardFooter>
        )}
      </Card>
    </section>
  )
}
