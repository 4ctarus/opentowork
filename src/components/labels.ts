import { i18n } from '#i18n'
import type { ApplicationRecord } from '@/lib/applications'
import {
  type BrowseTool,
  type ToolCallSubject,
  type ToolFile,
  toolCallSubject,
} from '@/lib/chat/tool-calls'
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
    case 'cv':
      return i18n.t('chat.commands.cv')
    case 'cv-approved':
      return i18n.t('chat.commands.cvApproved')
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
    case 'show_tailored_cv':
      return i18n.t('tools.showTailoredCv')
  }
}

function fileLabel(file: ToolFile): string {
  switch (file.known) {
    case 'posting':
      return i18n.t('tools.files.posting')
    case 'postingDetails':
      return i18n.t('tools.files.postingDetails')
    case 'analysis':
      return i18n.t('tools.files.analysis')
    case 'tailoredCv':
      return i18n.t('tools.files.tailoredCv')
    case 'actions':
      return i18n.t('tools.files.actions')
    case 'baseCv':
      return i18n.t('tools.files.baseCv')
    case 'importedCv':
      return i18n.t('tools.files.importedCv')
    case 'criteria':
      return i18n.t('tools.files.criteria')
    case 'instructions':
      return i18n.t('tools.files.instructions')
    case undefined:
      return i18n.t('tools.files.other', [file.name])
  }
}

function browseLabel(action: BrowseTool): string {
  switch (action) {
    case 'snapshot':
      return i18n.t('tools.browse.snapshot')
    case 'screenshot':
      return i18n.t('tools.browse.screenshot')
    case 'scroll':
      return i18n.t('tools.browse.scroll')
    case 'tabs':
      return i18n.t('tools.browse.tabs')
    case 'wait_for':
      return i18n.t('tools.browse.waitFor')
    case 'fill':
      return i18n.t('tools.browse.fill')
    case 'type':
      return i18n.t('tools.browse.type')
    case 'select':
      return i18n.t('tools.browse.select')
    case 'hover':
      return i18n.t('tools.browse.hover')
    case 'click':
      return i18n.t('tools.browse.click')
    case 'press':
      return i18n.t('tools.browse.press')
    case 'drag':
      return i18n.t('tools.browse.drag')
    case 'upload':
      return i18n.t('tools.browse.upload')
    case 'dialog':
      return i18n.t('tools.browse.dialog')
    case 'status':
      return i18n.t('tools.browse.status')
  }
}

function subjectLabel(subject: ToolCallSubject): string {
  switch (subject.tool) {
    case 'read':
      return i18n.t('tools.read', [fileLabel(subject.file)])
    case 'edit':
      return i18n.t('tools.edit', [fileLabel(subject.file)])
    case 'write':
      return i18n.t('tools.write', [fileLabel(subject.file)])
    case 'list':
      return i18n.t('tools.list', [subject.folder])
    case 'glob':
      return i18n.t('tools.glob', [subject.pattern])
    case 'grep':
      return i18n.t('tools.grep', [subject.pattern])
    case 'navigate':
      return i18n.t('tools.browse.navigate', [subject.host])
    case 'browse':
      return browseLabel(subject.action)
  }
}

/**
 * What a tool call does, in words: "Reading the posting", with the file's name as the detail when the label names it
 * otherwise. A tool the panel does not know keeps its name.
 */
export function toolCallLabel(name: string, input: unknown): { label: string; detail?: string } {
  const subject = toolCallSubject(name, input)
  if (!subject) return { label: name }
  const file = 'file' in subject && subject.file.known ? subject.file.name : undefined
  return { label: subjectLabel(subject), detail: file }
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

let displayNames: Intl.DisplayNames | undefined

/** A language's name in the interface's language: "English" for `en`; the tag itself when it is not one. */
export function languageName(tag: string): string {
  displayNames ??= new Intl.DisplayNames(browser.i18n.getUILanguage(), { type: 'language' })
  try {
    return displayNames.of(tag) ?? tag
  } catch {
    return tag
  }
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
