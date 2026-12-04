import type { ReactNode } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'

/** An alert whose paragraphs, commands and buttons stack with even spacing. */
export function Notice({
  variant = 'default',
  children,
}: {
  variant?: 'default' | 'destructive'
  children: ReactNode
}) {
  return (
    <Alert variant={variant} role="alert">
      <AlertDescription className="flex flex-col gap-2 [&_p:not(:last-child)]:mb-0">
        {children}
      </AlertDescription>
    </Alert>
  )
}
