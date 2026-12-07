import { type QueryKey, useQuery } from '@tanstack/react-query'
import { createContext, useContext, useId } from 'react'

import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { ConnectionError } from '@/components/connection-error'
import { FileRootsHelp } from '@/components/file-roots-help'
import { Radio, RadioGroup } from '@/components/lime/ui/radio'
import { Status, type StatusName } from '@/components/lime/ui/status'
import { Switch } from '@/components/lime/ui/switch'
import {
  type ApprovalContext,
  type AutoApprovalScope,
  autoApprovalItem,
  coveringScope,
  withScope,
} from '@/lib/browse/auto-approval'
import { type BrowseStatus, getBrowseStatus } from '@/lib/browse/status'
import type { OpencodeClient } from '@/lib/opencode/client'
import { useStorageItem } from '@/lib/use-storage-item'

/** The conversation on screen, which the scopes of "Auto-approve minor actions" name. */
export const ConversationScope = createContext<ApprovalContext & { applicationLabel?: string }>({})

function statusView(status: BrowseStatus): {
  status: StatusName
  label: string
  help: string
  command?: string
} {
  switch (status.status) {
    case 'connected':
      return {
        status: 'done',
        label: i18n.t('browser.status.connected'),
        help: i18n.t('browser.help.connected'),
        command: 'browse pair',
      }
    case 'pending':
      return {
        status: 'running',
        label: i18n.t('browser.status.pending'),
        help: i18n.t('browser.help.pending'),
      }
    case 'disabled':
      return {
        status: 'canceled',
        label: i18n.t('browser.status.disabled'),
        help: i18n.t('browser.help.disabled'),
      }
    case 'failed':
      return {
        status: 'failed',
        label: i18n.t('browser.status.failed'),
        help: i18n.t('browser.help.failed', [status.error]),
        command: 'browse status',
      }
    case 'needs_auth':
      return {
        status: 'failed',
        label: i18n.t('browser.status.needsAuth'),
        help: i18n.t('browser.help.needsAuth', [status.error]),
        command: 'browse status',
      }
    case 'missing':
      return {
        status: 'canceled',
        label: i18n.t('browser.status.missing'),
        help: i18n.t('browser.help.missing'),
        command: 'browse install',
      }
  }
}

function BrowseState({ status }: { status: BrowseStatus }) {
  const view = statusView(status)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">browse</span>
        <Status status={view.status} label={view.label} />
      </div>
      <p className="text-sm wrap-break-word text-fg-2">{view.help}</p>
      {view.command && <Command>{view.command}</Command>}
    </div>
  )
}

function ScopeOption({
  value,
  label,
  detail,
}: {
  value: AutoApprovalScope
  label: string
  detail?: string
}) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <Radio value={value} />
      <span className="min-w-0 wrap-break-word">
        {label}
        {detail && <span className="text-fg-3"> · {detail}</span>}
      </span>
    </label>
  )
}

/** "Auto-approve minor actions", and the rule that covers the conversation on screen. */
function AutoApprove() {
  const hint = useId()
  const settings = useStorageItem(autoApprovalItem)
  const { applicationLabel, ...context } = useContext(ConversationScope)
  if (!settings) return null
  const scope = coveringScope(settings, context)
  const set = (next: AutoApprovalScope | null) =>
    void autoApprovalItem.setValue(withScope(settings, context, next))
  const narrowest: AutoApprovalScope = context.application
    ? 'application'
    : context.site
      ? 'site'
      : 'all'
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          {i18n.t('browser.autoApprove')}
          <Switch
            checked={scope !== undefined}
            onCheckedChange={(on) => set(on ? narrowest : null)}
            aria-describedby={hint}
          />
        </label>
        <p id={hint} className="text-xs text-fg-3">
          {i18n.t('browser.autoApproveHint')}
        </p>
      </div>
      {scope && (
        <RadioGroup
          value={scope}
          onValueChange={(value) => set(value as AutoApprovalScope)}
          aria-label={i18n.t('browser.scope')}
        >
          {context.application && (
            <ScopeOption
              value="application"
              label={i18n.t('browser.scopes.application')}
              detail={applicationLabel}
            />
          )}
          {context.site && (
            <ScopeOption value="site" label={i18n.t('browser.scopes.site')} detail={context.site} />
          )}
          <ScopeOption value="all" label={i18n.t('browser.scopes.all')} />
        </RadioGroup>
      )}
    </div>
  )
}

/** browse as opencode runs it, and what the agent may do in the browser without asking. */
export function BrowserSettings({
  client,
  directory,
  serverUrl,
  queryKey,
}: {
  client: OpencodeClient
  directory: string | null | undefined
  serverUrl: string
  queryKey: QueryKey
}) {
  const id = useId()
  const status = useQuery({
    queryKey: [...queryKey, 'browse', directory],
    queryFn: () => getBrowseStatus(client, directory),
  })
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-base font-semibold">
        {i18n.t('browser.title')}
      </h2>
      {status.isPending ? (
        <p className="text-sm text-fg-2">{i18n.t('browser.checking')}</p>
      ) : status.isError ? (
        <ConnectionError
          error={status.error}
          serverUrl={serverUrl}
          onRetry={() => void status.refetch()}
        />
      ) : (
        <>
          <BrowseState status={status.data} />
          {status.data.status === 'connected' && directory && (
            <FileRootsHelp directory={directory} />
          )}
        </>
      )}
      <AutoApprove />
    </section>
  )
}
