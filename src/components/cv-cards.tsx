import { type ComponentProps, useRef, useState } from 'react'

import { i18n } from '#i18n'
import { Checkmark, Icon, Upload } from '@/components/lime/icon'
import { Badge } from '@/components/lime/ui/badge'
import { Button } from '@/components/lime/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/lime/ui/card'
import { Markdown } from '@/components/markdown'
import { Notice } from '@/components/notice'
import { CV_FILE_ACCEPT } from '@/lib/cv/extract'
import type { CvActions } from '@/lib/cv/use-cv-actions'
import type { BaseCvProposal, FileRequest } from '@/lib/display-tools/cv'
import { cn } from '@/lib/utils'

/** A button that opens the file picker for a CV. */
export function CvFileButton({
  onFile,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick'> & { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={CV_FILE_ACCEPT}
        className="hidden"
        aria-label={i18n.t('cv.file')}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
      <Button type="button" {...props} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  )
}

/** The agent asked for the user's CV: a drop zone and a file picker, until the user answered. */
export function RequestFileCard({
  request,
  answered,
  cv,
}: {
  request: FileRequest
  /** The user sent a message since: the request is over. */
  answered: boolean
  cv: CvActions
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{i18n.t('cv.requestTitle')}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm">{request.reason}</p>
        {answered ? (
          <p className="text-sm text-fg-2">{i18n.t('cv.requestAnswered')}</p>
        ) : (
          <div
            className={cn(
              'flex flex-col items-center gap-3 rounded-field border border-dashed border-line-strong bg-page p-5 text-center',
              dragging && 'border-accent-line bg-accent-wash',
            )}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              const file = event.dataTransfer.files[0]
              if (file && !cv.busy) cv.onImport(file)
            }}
          >
            <p className="text-sm text-fg-2">{i18n.t('cv.dropHere')}</p>
            <CvFileButton size="sm" variant="solid" disabled={cv.busy} onFile={cv.onImport}>
              <Icon icon={Upload} />
              {i18n.t('cv.chooseFile')}
            </CvFileButton>
            <p className="text-sm text-fg-2">{i18n.t('cv.fileTypes')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function sameCv(saved: string | null | undefined, markdown: string): boolean {
  return typeof saved === 'string' && saved.trim() === markdown.trim()
}

/** The agent's questions to the user, under a card. */
export function Questions({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <p className="text-sm font-medium">{title}</p>
      <ul className="list-disc ps-4 text-sm text-fg-2">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

/** A CV in Markdown, as a card shows it. */
export function CvMarkdown({ children }: { children: string }) {
  return (
    <div className="max-h-96 overflow-y-auto rounded-field bg-page p-4">
      <Markdown
        mode="static"
        className="[&_h1]:text-lg [&_h2]:text-base [&_h3]:text-sm [&_h4]:text-sm"
      >
        {children}
      </Markdown>
    </div>
  )
}

/** The base CV the agent proposes: the user reads it and approves it, or asks for changes in the chat. */
export function BaseCvCard({ proposal, cv }: { proposal: BaseCvProposal; cv: CvActions }) {
  const approved = sameCv(cv.baseCv, proposal.markdown)
  return (
    <section aria-label={i18n.t('cv.proposalLabel')}>
      <Card>
        <CardHeader className="flex-row items-center gap-2">
          <CardTitle>{i18n.t('cv.proposalTitle')}</CardTitle>
          {approved && <Badge variant="success">{i18n.t('cv.approved')}</Badge>}
        </CardHeader>
        <CardContent>
          {proposal.notes.length > 0 && (
            <Notice>
              <p>{i18n.t('cv.notes')}</p>
              <ul className="list-disc ps-4">
                {proposal.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Notice>
          )}
          <CvMarkdown>{proposal.markdown}</CvMarkdown>
        </CardContent>
        <CardFooter className="flex-col items-start">
          {approved ? (
            <p className="text-sm text-fg-2">{i18n.t('cv.saved')}</p>
          ) : (
            <>
              <Button
                size="sm"
                variant="solid"
                disabled={cv.busy || cv.baseCv === undefined}
                onClick={() => cv.onApprove(proposal.markdown)}
              >
                <Icon icon={Checkmark} />
                {i18n.t('cv.approve')}
              </Button>
              <p className="text-sm text-fg-2">{i18n.t('cv.changesHint')}</p>
            </>
          )}
        </CardFooter>
      </Card>
    </section>
  )
}
