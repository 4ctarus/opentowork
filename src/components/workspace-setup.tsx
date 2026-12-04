import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { i18n } from '#i18n'
import { Notice } from '@/components/notice'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
    <Card>
      <CardHeader>
        <CardTitle>{i18n.t('workspace.title')}</CardTitle>
        <CardDescription>{i18n.t('workspace.intro')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form
          id="workspace-form"
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (absolute) void workspaceItem.setValue(value.trim())
          }}
        >
          <Label htmlFor="workspace-directory">{i18n.t('workspace.label')}</Label>
          <Input
            id="workspace-directory"
            className="font-mono text-xs"
            value={value}
            disabled={suggestion.isPending}
            aria-invalid={value !== '' && !absolute}
            onChange={(event) => setDirectory(event.target.value)}
          />
          <p className="text-muted-foreground">{i18n.t('workspace.hint')}</p>
        </form>
        <Notice>
          <p>{i18n.t('workspace.privacy')}</p>
        </Notice>
      </CardContent>
      <CardFooter>
        <Button type="submit" form="workspace-form" disabled={!absolute}>
          {i18n.t('workspace.create')}
        </Button>
      </CardFooter>
    </Card>
  )
}
