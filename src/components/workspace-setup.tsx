import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { i18n } from '#i18n'
import { Button } from '@/components/lime/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/lime/ui/field'
import { Input } from '@/components/lime/ui/input'
import { Notice } from '@/components/notice'
import type { OpencodeClient } from '@/lib/opencode/client'
import { workspaceItem } from '@/lib/storage'
import { defaultWorkspaceDirectory } from '@/lib/workspace/workspace'

/** Chooses the workspace folder at first launch, and says what stays on the computer. */
export function WorkspaceSetup({
  client,
  queryKey,
}: {
  client: OpencodeClient
  queryKey: readonly unknown[]
}) {
  const suggestion = useQuery({
    queryKey: [...queryKey, 'default-workspace'],
    queryFn: () => defaultWorkspaceDirectory(client),
  })
  const [directory, setDirectory] = useState<string>()
  const value = directory ?? suggestion.data ?? ''
  const absolute = /^([/\\]|[A-Za-z]:[/\\])/.test(value.trim())

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h2 className="title-overlay">{i18n.t('workspace.title')}</h2>
        <p className="text-sm text-fg-2">{i18n.t('workspace.intro')}</p>
      </header>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (absolute) void workspaceItem.setValue(value.trim())
        }}
      >
        <Field name="workspace-directory" invalid={value !== '' && !absolute}>
          <FieldLabel>{i18n.t('workspace.label')}</FieldLabel>
          <Input
            className="font-mono"
            value={value}
            disabled={suggestion.isPending}
            onChange={(event) => setDirectory(event.target.value)}
            spellCheck={false}
          />
          <FieldDescription>{i18n.t('workspace.hint')}</FieldDescription>
        </Field>
        <Notice>
          <p>{i18n.t('workspace.privacy')}</p>
        </Notice>
        <Button type="submit" size="lg" className="w-full" disabled={!absolute}>
          {i18n.t('workspace.create')}
        </Button>
      </form>
    </div>
  )
}
