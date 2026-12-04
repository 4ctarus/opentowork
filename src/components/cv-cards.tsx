import { CheckIcon, FileUpIcon } from 'lucide-react'
import { type ComponentProps, useRef, useState } from 'react'

import { i18n } from '#i18n'
import { Markdown } from '@/components/markdown'
import { Notice } from '@/components/notice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { CV_FILE_ACCEPT } from '@/lib/cv/extract'
import type { BaseCvProposal, FileRequest } from '@/lib/display-tools/cv'
import type { CvChange, ReviewDecision } from '@/lib/display-tools/review'
import { cn } from '@/lib/utils'

/** What the CV cards need from the panel: the approved base CV, and how to import a file or approve a proposal. */
export interface CvActions {
  /** The approved base CV; null when there is none, undefined while it is read. */
  baseCv: string | null | undefined
  busy: boolean
  onImport: (file: File) => void
  onApprove: (markdown: string) => void
  /** Applies the accepted changes of a review, then tells the agent what the user decided. */
  onApplyReview: (changes: CvChange[], decisions: (ReviewDecision | undefined)[]) => Promise<void>
}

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
    <Card size="sm">
      <CardHeader>
        <CardTitle>{i18n.t('cv.requestTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p>{request.reason}</p>
        {answered ? (
          <p className="text-muted-foreground">{i18n.t('cv.requestAnswered')}</p>
        ) : (
          <div
            className={cn(
              'flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center',
              dragging && 'border-primary bg-muted',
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
            <p className="text-muted-foreground">{i18n.t('cv.dropHere')}</p>
            <CvFileButton size="sm" disabled={cv.busy} onFile={cv.onImport}>
              <FileUpIcon />
              {i18n.t('cv.chooseFile')}
            </CvFileButton>
            <p className="text-xs text-muted-foreground">{i18n.t('cv.fileTypes')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The base CV the agent proposes: the user reads it and approves it, or asks for changes in the chat. */
export function BaseCvCard({ proposal, cv }: { proposal: BaseCvProposal; cv: CvActions }) {
  const approved = typeof cv.baseCv === 'string' && cv.baseCv.trim() === proposal.markdown.trim()
  return (
    <section aria-label={i18n.t('cv.proposalLabel')}>
      <Card size="sm">
        <CardHeader className="flex flex-row items-center gap-2">
          <CardTitle>{i18n.t('cv.proposalTitle')}</CardTitle>
          {approved && (
            <Badge variant="secondary">
              <CheckIcon />
              {i18n.t('cv.approved')}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {proposal.notes.length > 0 && (
            <Notice>
              <p>{i18n.t('cv.notes')}</p>
              <ul className="list-disc pl-4">
                {proposal.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Notice>
          )}
          <div className="max-h-96 overflow-y-auto rounded-lg border p-3">
            <Markdown
              mode="static"
              className="[&_h1]:text-lg [&_h2]:text-base [&_h3]:text-sm [&_h4]:text-sm"
            >
              {proposal.markdown}
            </Markdown>
          </div>
        </CardContent>
        <CardFooter className="flex flex-col items-start gap-2">
          {approved ? (
            <p className="text-muted-foreground">{i18n.t('cv.saved')}</p>
          ) : (
            <>
              <Button
                size="sm"
                disabled={cv.busy || cv.baseCv === undefined}
                onClick={() => cv.onApprove(proposal.markdown)}
              >
                <CheckIcon />
                {i18n.t('cv.approve')}
              </Button>
              <p className="text-xs text-muted-foreground">{i18n.t('cv.changesHint')}</p>
            </>
          )}
        </CardFooter>
      </Card>
    </section>
  )
}
