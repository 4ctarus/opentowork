import { i18n } from '#i18n'
import {
  type ApprovalChoice,
  type ApprovalReason,
  ApprovalRequest,
} from '@/components/lime/ai/approval-request'
import {
  type BrowseAction,
  type BrowseRequest,
  type SensitiveReason,
  type Target,
  hostOf,
  isMinor,
  targetText,
} from '@/lib/browse/actions'

/** A target in a sentence: the element's name when it has one. */
function targetLabel(target: Target): string {
  switch (target.kind) {
    case 'element':
      return target.element?.name
        ? i18n.t('browseActions.quoted', [target.element.name])
        : i18n.t('browseActions.element', [target.ref])
    case 'selector':
      return i18n.t('browseActions.quoted', [target.selector])
    case 'point':
      return i18n.t('browseActions.point', [String(target.x), String(target.y)])
    case 'none':
      return i18n.t('browseActions.focused')
  }
}

function dialogTitle(action: Extract<BrowseAction, { tool: 'dialog' }>): string | undefined {
  if (action.answer === 'dismiss') return i18n.t('browseActions.dialogDismiss')
  if (action.answer === 'accept')
    return action.promptText === undefined
      ? i18n.t('browseActions.dialogAccept')
      : i18n.t('browseActions.dialogAnswer', [i18n.t('browseActions.quoted', [action.promptText])])
  return undefined
}

function autoDialogs(auto: 'accept' | 'dismiss' | 'off'): string {
  switch (auto) {
    case 'accept':
      return i18n.t('browseActions.dialogAutoAccept')
    case 'dismiss':
      return i18n.t('browseActions.dialogAutoDismiss')
    case 'off':
      return i18n.t('browseActions.dialogAutoOff')
  }
}

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() || path
}

function uploadTitle(action: Extract<BrowseAction, { tool: 'upload' }>): string {
  const [only, ...more] = action.files
  if (only === undefined) return i18n.t('browseActions.uploadWith', [targetLabel(action.target)])
  return more.length === 0
    ? i18n.t('browseActions.upload', [i18n.t('browseActions.quoted', [fileName(only)])])
    : i18n.t('browseActions.uploadFiles', [String(action.files.length)])
}

function actionTitle(action: BrowseAction): string {
  switch (action.tool) {
    case 'click':
      return action.double
        ? i18n.t('browseActions.doubleClick', [targetLabel(action.target)])
        : i18n.t('browseActions.click', [targetLabel(action.target)])
    case 'hover':
      return i18n.t('browseActions.hover', [targetLabel(action.target)])
    case 'drag':
      return i18n.t('browseActions.drag', [targetLabel(action.from), targetLabel(action.to)])
    case 'press': {
      const keys = action.keys.join(', ')
      return action.target.kind === 'none'
        ? i18n.t('browseActions.press', [keys])
        : i18n.t('browseActions.pressIn', [keys, targetLabel(action.target)])
    }
    case 'upload':
      return uploadTitle(action)
    case 'dialog':
      return (
        dialogTitle(action) ??
        (action.auto ? autoDialogs(action.auto) : i18n.t('browseActions.dialogAccept'))
      )
    case 'other':
      return i18n.t('browseActions.other', [i18n.t('browseActions.quoted', [action.name])])
  }
}

function targets(action: BrowseAction): Target[] {
  switch (action.tool) {
    case 'click':
    case 'hover':
    case 'press':
    case 'upload':
      return [action.target]
    case 'drag':
      return [action.from, action.to]
    case 'dialog':
    case 'other':
      return []
  }
}

function toolName(action: BrowseAction): string {
  return `browse_${action.tool === 'other' ? action.name : action.tool}`
}

function warningText(reason: SensitiveReason): string {
  switch (reason) {
    case 'submit':
      return i18n.t('browseActions.warnings.submit')
    case 'unresolved':
      return i18n.t('browseActions.warnings.unresolved')
    case 'enter':
      return i18n.t('browseActions.warnings.enter')
    case 'upload':
      return i18n.t('browseActions.warnings.upload')
    case 'dialog':
      return i18n.t('browseActions.warnings.dialog')
    case 'unknown':
      return i18n.t('browseActions.warnings.unknown')
  }
}

function reasonText(reason: SensitiveReason): string {
  switch (reason) {
    case 'submit':
      return i18n.t('browseActions.reasons.submit')
    case 'unresolved':
      return i18n.t('browseActions.reasons.unresolved')
    case 'enter':
      return i18n.t('browseActions.reasons.enter')
    case 'upload':
      return i18n.t('browseActions.reasons.upload')
    case 'dialog':
      return i18n.t('browseActions.reasons.dialog')
    case 'unknown':
      return i18n.t('browseActions.reasons.unknown')
  }
}

/** What a reason rests on: the element as browse names it, the keys, the files, or else the tool. */
function reasonSource(reason: SensitiveReason, action: BrowseAction, elements: string): string {
  const tool = i18n.t('browseActions.sources.tool', [toolName(action)])
  switch (reason) {
    case 'submit':
      return i18n.t('browseActions.sources.page', [elements])
    case 'unresolved':
      return elements ? i18n.t('browseActions.sources.missing', [elements]) : tool
    case 'enter':
      return action.tool === 'press'
        ? i18n.t('browseActions.sources.keys', [action.keys.join(', ')])
        : tool
    case 'upload':
      return action.tool === 'upload' && action.files.length > 0 ? action.files.join(', ') : tool
    case 'dialog':
    case 'unknown':
      return tool
  }
}

/** Behind "Why?": the reasons to check it, each with what it rests on, the element the agent saw, or the rule that asks. */
function whyReasons({ action, reasons }: BrowseRequest): ApprovalReason[] {
  const elements = targets(action)
    .flatMap((target) => targetText(target) ?? [])
    .join(', ')
  const why = reasons.map((reason) => ({
    text: reasonText(reason),
    source: reasonSource(reason, action, elements),
  }))
  if (elements && !reasons.some((reason) => reason === 'submit' || reason === 'unresolved'))
    why.push({ text: i18n.t('browseActions.seen'), source: elements })
  if (reasons.length === 0)
    why.push({ text: i18n.t('browseActions.rule'), source: i18n.t('browseActions.sources.rules') })
  return why
}

/**
 * An action the agent asks to take in the browser (decision 0001), as Lime's approval request: what it does, on which
 * site, what to check when it is sensitive, and behind "Why?" the element as the agent's snapshot of the tab shows it.
 */
export function BrowseActionCard({
  request,
  pending,
  onReply,
  allowApplication,
}: {
  request: BrowseRequest
  /** The answer on its way. */
  pending?: ApprovalChoice
  onReply: (choice: ApprovalChoice) => void
  /** Offers "Allow for this application", which a sensitive action never does. */
  allowApplication: boolean
}) {
  const { url, reasons } = request
  const [first] = reasons
  return (
    <ApprovalRequest
      title={actionTitle(request.action)}
      reason={url ? i18n.t('browseActions.on', [hostOf(url)]) : i18n.t('browseActions.inTab')}
      warning={first && warningText(first)}
      reasons={whyReasons(request)}
      pending={pending}
      onApprove={() => onReply('approve')}
      onApproveAlways={
        allowApplication && isMinor(request) ? () => onReply('approveAlways') : undefined
      }
      onDecline={() => onReply('decline')}
      labels={{
        approve: i18n.t('browseActions.allow'),
        approveAlways: i18n.t('browseActions.allowApplication'),
        decline: i18n.t('browseActions.refuse'),
        why: i18n.t('browseActions.why'),
      }}
    />
  )
}
