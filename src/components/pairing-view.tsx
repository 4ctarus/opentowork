import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { Notice } from '@/components/notice'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PairingError, parsePairingLink, redeemPairingCode } from '@/lib/opencode/pairing'
import { connectionItem } from '@/lib/storage'

async function pair(input: string): Promise<void> {
  const link = parsePairingLink(input)
  const token = await redeemPairingCode(link)
  await connectionItem.setValue({ serverUrl: link.serverUrl, token })
}

function PairingErrorMessage({ error }: { error: Error }) {
  if (!(error instanceof PairingError)) return <p>{i18n.t('pairing.errors.unexpectedResponse')}</p>
  switch (error.code) {
    case 'invalid-link':
      return <p>{i18n.t('pairing.errors.invalidLink')}</p>
    case 'not-local':
      return <p>{i18n.t('pairing.errors.notLocal')}</p>
    case 'rejected':
      return <p>{i18n.t('pairing.errors.rejected')}</p>
    case 'unreachable':
      return (
        <>
          <p>{i18n.t('pairing.errors.unreachable', [error.serverUrl ?? ''])}</p>
          <Command>opencode service start</Command>
        </>
      )
    case 'unexpected-response':
      return <p>{i18n.t('pairing.errors.unexpectedResponse')}</p>
  }
}

export function PairingView() {
  const [link, setLink] = useState('')
  const pairing = useMutation({ mutationFn: pair })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{i18n.t('pairing.title')}</CardTitle>
        <CardDescription>{i18n.t('pairing.intro')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ol className="flex list-decimal flex-col gap-3 pl-5">
          <li>
            <div className="flex flex-col gap-1.5">
              {i18n.t('pairing.step1')}
              <Command>opencode pair</Command>
            </div>
          </li>
          <li>{i18n.t('pairing.step2')}</li>
        </ol>
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            pairing.mutate(link)
          }}
        >
          <Label htmlFor="pairing-link">{i18n.t('pairing.linkLabel')}</Label>
          <Input
            id="pairing-link"
            name="pairing-link"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="http://127.0.0.1:…/auth/connect/…"
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" disabled={pairing.isPending || link.trim() === ''}>
            {pairing.isPending ? i18n.t('pairing.connecting') : i18n.t('pairing.connect')}
          </Button>
        </form>
        {pairing.error ? (
          <Notice variant="destructive">
            <PairingErrorMessage error={pairing.error} />
          </Notice>
        ) : null}
      </CardContent>
    </Card>
  )
}
