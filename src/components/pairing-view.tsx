import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { Button } from '@/components/lime/ui/button'
import { Field, FieldLabel } from '@/components/lime/ui/field'
import { Input } from '@/components/lime/ui/input'
import { Notice } from '@/components/notice'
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
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 overflow-y-auto px-4 pt-6 pb-8">
      <header className="flex flex-col gap-2">
        <h1 className="title-overlay">{i18n.t('pairing.title')}</h1>
        <p className="text-sm text-fg-2">{i18n.t('pairing.intro')}</p>
      </header>
      <ol className="flex list-decimal flex-col gap-3 ps-5 text-sm">
        <li>
          <div className="flex flex-col gap-2">
            {i18n.t('pairing.step1')}
            <Command>opencode pair</Command>
          </div>
        </li>
        <li>{i18n.t('pairing.step2')}</li>
      </ol>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          pairing.mutate(link)
        }}
      >
        <Field name="pairing-link">
          <FieldLabel>{i18n.t('pairing.linkLabel')}</FieldLabel>
          <Input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="http://127.0.0.1:4096/auth/connect/…"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={link.trim() === ''}
          pending={pairing.isPending}
        >
          {pairing.isPending ? i18n.t('pairing.connecting') : i18n.t('pairing.connect')}
        </Button>
      </form>
      {pairing.error ? (
        <Notice tone="danger">
          <PairingErrorMessage error={pairing.error} />
        </Notice>
      ) : null}
    </main>
  )
}
