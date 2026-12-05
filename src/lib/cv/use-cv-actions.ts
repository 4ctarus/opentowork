import { type QueryKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { extractCvText } from '@/lib/cv/extract'
import { applyChanges, reviewOutcome } from '@/lib/cv/review'
import type { CvChange, ReviewDecision } from '@/lib/display-tools/review'
import type { OpencodeClient } from '@/lib/opencode/client'
import { runCommand } from '@/lib/opencode/sessions'
import { readWorkspaceFile, writeWorkspaceFile } from '@/lib/workspace/files'
import { BASE_CV, BASE_CV_TEXT, baseCvHistory, baseCvSource } from '@/lib/workspace/templates'

/** What the CV cards need from the panel. */
export interface CvActions {
  /** The approved base CV; null when there is none, undefined while it is read. */
  baseCv: string | null | undefined
  busy: boolean
  onImport: (file: File) => void
  onApprove: (markdown: string) => void
  /** Applies the accepted changes of a review, then tells the agent what the user decided. */
  onApplyReview: (changes: CvChange[], decisions: (ReviewDecision | undefined)[]) => Promise<void>
}

/** The base CV and what the user does with it: import a file, approve a proposal, have it reviewed. */
export function useCvActions({
  queryKey,
  client,
  directory,
  sessionID,
  holdChat,
  generalChat,
}: {
  /** The prefix of the connection's queries. */
  queryKey: QueryKey
  client: OpencodeClient
  directory: string
  /** The conversation shown, where a card's answer goes. */
  sessionID: string | null
  holdChat: (sessionID: string) => Promise<string | null>
  /** Shows the general chat, where the panel runs a command no conversation asked for, and gives its session. */
  generalChat: () => Promise<string>
}) {
  const queryClient = useQueryClient()
  const baseCvKey = [...queryKey, 'base-cv', directory]
  const baseCv = useQuery({
    queryKey: baseCvKey,
    queryFn: () => readWorkspaceFile(client, directory, BASE_CV),
  })

  const importCv = useMutation({
    mutationFn: async ({ file, sessionID: target }: { file: File; sessionID: string | null }) => {
      const { type, text } = await extractCvText(file)
      const source = baseCvSource(type)
      await writeWorkspaceFile(client, directory, source, await file.arrayBuffer())
      await writeWorkspaceFile(client, directory, BASE_CV_TEXT, `${text}\n`)
      const id = (target ? await holdChat(target) : null) ?? (await generalChat())
      await runCommand(client, id, 'import-cv', source)
    },
  })

  // Told of the approval, the agent carries on with what it was doing.
  const approveCv = useMutation({
    mutationFn: async ({
      markdown,
      sessionID: target,
    }: {
      markdown: string
      sessionID: string
    }) => {
      const content = `${markdown.trimEnd()}\n`
      const current = await readWorkspaceFile(client, directory, BASE_CV)
      if (current !== null && current.trim() !== markdown.trim())
        await writeWorkspaceFile(client, directory, baseCvHistory(new Date()), current)
      await writeWorkspaceFile(client, directory, BASE_CV, content)
      queryClient.setQueryData(baseCvKey, content)
      await runCommand(client, target, 'base-cv-approved', '')
    },
  })

  const reviewCv = useMutation({
    mutationFn: async () => {
      await runCommand(client, await generalChat(), 'review-cv', '')
    },
  })

  const applyReview = useMutation({
    mutationFn: async ({
      changes,
      decisions,
      sessionID: target,
    }: {
      changes: CvChange[]
      decisions: (ReviewDecision | undefined)[]
      sessionID: string
    }) => {
      const accepted = changes.filter((_, index) => decisions[index] === 'accepted')
      let applied = accepted.map(() => false)
      const current =
        accepted.length > 0 ? await readWorkspaceFile(client, directory, BASE_CV) : null
      if (current !== null) {
        const result = applyChanges(current, accepted)
        applied = result.applied
        if (applied.some(Boolean)) {
          await writeWorkspaceFile(client, directory, baseCvHistory(new Date()), current)
          await writeWorkspaceFile(client, directory, BASE_CV, result.text)
          queryClient.setQueryData(baseCvKey, result.text)
        }
      }
      await runCommand(client, target, 'cv-review-done', reviewOutcome(decisions, applied))
    },
  })

  const cvError = importCv.error ?? approveCv.error ?? reviewCv.error ?? applyReview.error
  const cv: CvActions = {
    baseCv: baseCv.isSuccess ? baseCv.data : undefined,
    busy: importCv.isPending || approveCv.isPending || reviewCv.isPending || applyReview.isPending,
    onImport: (file) => importCv.mutate({ file, sessionID }),
    onApprove: (markdown) => {
      if (sessionID) approveCv.mutate({ markdown, sessionID })
    },
    onApplyReview: async (changes, decisions) => {
      if (sessionID) await applyReview.mutateAsync({ changes, decisions, sessionID })
    },
  }

  return {
    cv,
    error: cvError,
    reset: () => {
      importCv.reset()
      approveCv.reset()
      reviewCv.reset()
      applyReview.reset()
    },
    review: () => reviewCv.mutate(),
  }
}
