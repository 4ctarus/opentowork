import type { ReactNode } from 'react'

import { Icon, Information, WarningFilled } from '@/components/lime/icon'
import { cn } from '@/lib/utils'

/** A message about the panel's state, whose paragraphs, commands and buttons stack with even spacing. */
export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'danger'
  children: ReactNode
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex gap-3 rounded-field p-4 text-sm text-fg',
        tone === 'danger' ? 'bg-danger-tint' : 'bg-surface',
      )}
    >
      <Icon
        icon={tone === 'danger' ? WarningFilled : Information}
        className={cn('mt-0.5', tone === 'danger' ? 'text-danger-text' : 'text-fg-2')}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
    </div>
  )
}
