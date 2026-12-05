import { i18n } from '#i18n'
import {
  Cursor_1,
  Globe,
  Icon,
  Keyboard,
  type LimeIcon,
  Move,
  Popup,
  Upload,
  WarningFilled,
} from '@/components/lime/icon'
import { Badge } from '@/components/lime/ui/badge'
import { Button } from '@/components/lime/ui/button'
import { Card, CardFooter, CardHeader, CardTitle } from '@/components/lime/ui/card'
import {
  type BrowseAction,
  type BrowseRequest,
  type SensitiveReason,
  type Target,
  targetText,
} from '@/lib/browse/actions'
import { cn } from '@/lib/utils'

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
      return i18n.t('browseActions.upload', [targetLabel(action.target)])
    case 'dialog':
      return (
        dialogTitle(action) ??
        (action.auto ? autoDialogs(action.auto) : i18n.t('browseActions.dialogAccept'))
      )
    case 'other':
      return i18n.t('browseActions.other', [i18n.t('browseActions.quoted', [action.name])])
  }
}

/** What the title leaves out: the elements as browse names them, the files, how later dialogs are answered. */
function actionDetails(action: BrowseAction): string[] {
  switch (action.tool) {
    case 'click':
    case 'hover':
    case 'press':
      return [targetText(action.target) ?? []].flat()
    case 'drag':
      return [action.from, action.to].flatMap((target) => targetText(target) ?? [])
    case 'upload':
      return [...action.files, targetText(action.target) ?? []].flat()
    case 'dialog':
      return action.answer && action.auto ? [autoDialogs(action.auto)] : []
    case 'other':
      return []
  }
}

const ACTION_ICONS: Record<BrowseAction['tool'], LimeIcon> = {
  click: Cursor_1,
  hover: Cursor_1,
  drag: Move,
  press: Keyboard,
  upload: Upload,
  dialog: Popup,
  other: Globe,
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

function host(url: string): string {
  try {
    return new URL(url).host || url
  } catch {
    return url
  }
}

/**
 * An action the agent asks to take in the browser (decision 0001): what it acts on, as the agent's snapshot of the tab
 * shows it, and why to check it when it is sensitive.
 */
export function BrowseActionCard({
  request,
  pending,
  onReply,
}: {
  request: BrowseRequest
  /** The answer is on its way. */
  pending: boolean
  onReply: (decision: 'once' | 'reject') => void
}) {
  const { action, url, reasons } = request
  const title = actionTitle(action)
  const details = [...new Set(actionDetails(action))]
  const sensitive = reasons.length > 0
  // The final submission is the user's: refusing is the answer the card recommends.
  const refuseFirst = reasons.includes('submit')
  return (
    <section aria-label={i18n.t('browseActions.label')}>
      <Card variant="outline" className={cn('gap-3 p-4', sensitive && 'border-warn')}>
        <CardHeader>
          <span className="flex items-center gap-2 text-xs text-fg-2">
            <Icon icon={ACTION_ICONS[action.tool]} />
            {i18n.t('browseActions.label')}
            {url && (
              <span className="truncate" title={url}>
                · {host(url)}
              </span>
            )}
          </span>
          <CardTitle className="text-base">{title}</CardTitle>
          {details.length > 0 && (
            <ul className="font-mono text-xs break-all text-fg-2">
              {details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          )}
        </CardHeader>
        {sensitive && (
          <div className="flex flex-col gap-2 text-sm">
            <Badge variant="warn">
              <Icon icon={WarningFilled} />
              {i18n.t('browseActions.sensitive')}
            </Badge>
            {reasons.map((reason) => (
              <p key={reason}>{reasonText(reason)}</p>
            ))}
          </div>
        )}
        <CardFooter className="flex-wrap">
          <Button
            size="sm"
            variant={refuseFirst ? 'outline' : 'solid'}
            disabled={pending}
            onClick={() => onReply('once')}
          >
            {i18n.t('browseActions.allow')}
          </Button>
          <Button
            size="sm"
            variant={refuseFirst ? 'solid' : 'outline'}
            disabled={pending}
            onClick={() => onReply('reject')}
          >
            {i18n.t('browseActions.refuse')}
          </Button>
        </CardFooter>
      </Card>
    </section>
  )
}
