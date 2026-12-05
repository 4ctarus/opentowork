import { i18n } from '#i18n'
import type { ApplicationRecord } from '@/lib/applications'
import type { CardToolName } from '@/lib/display-tools'
import type { CommandName } from '@/lib/workspace/templates'

/** What the panel calls a command in the conversation and its steps. */
export function commandLabel(name: CommandName): string {
  switch (name) {
    case 'analyze':
      return i18n.t('chat.commands.analyze')
    case 'import-cv':
      return i18n.t('chat.commands.importCv')
    case 'base-cv-approved':
      return i18n.t('chat.commands.baseCvApproved')
    case 'review-cv':
      return i18n.t('chat.commands.reviewCv')
    case 'cv-review-done':
      return i18n.t('chat.commands.cvReviewDone')
  }
}

export function displayToolLabel(name: CardToolName): string {
  switch (name) {
    case 'show_analysis':
      return i18n.t('tools.showAnalysis')
    case 'request_file':
      return i18n.t('tools.requestFile')
    case 'show_base_cv':
      return i18n.t('tools.showBaseCv')
    case 'show_cv_review':
      return i18n.t('tools.showCvReview')
  }
}

/** A conversation's title: the one the user or opencode gave it, its posting's, or the general chat's. */
export function conversationTitle({
  application,
  title,
}: {
  application?: Pick<ApplicationRecord, 'title'>
  title?: string
}): string {
  return title ?? application?.title ?? i18n.t('chat.general')
}

let dateTimeFormat: Intl.DateTimeFormat | undefined

/** A date and time in the interface's language: "Dec 5, 2026, 10:30 AM". */
export function formatDateTime(date: Date | number): string {
  dateTimeFormat ??= new Intl.DateTimeFormat(browser.i18n.getUILanguage(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return dateTimeFormat.format(date)
}
