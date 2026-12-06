import {
  type QueryKey,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { documentsKey } from '@/lib/conversations'
import { fontFile } from '@/lib/cv/cv-fonts'
import { extractCvText } from '@/lib/cv/extract'
import { applyChanges, reviewOutcome } from '@/lib/cv/review'
import type { TailoredCvProposal } from '@/lib/display-tools/cv'
import type { CvChange, ReviewDecision } from '@/lib/display-tools/review'
import type { OpencodeClient } from '@/lib/opencode/client'
import { runCommand } from '@/lib/opencode/sessions'
import { readWorkspaceFile, writeWorkspaceFile } from '@/lib/workspace/files'
import {
  applicationPath,
  BASE_CV,
  BASE_CV_TEXT,
  baseCvHistory,
  baseCvSource,
  CV_FILE,
  CV_PDF_FILE,
} from '@/lib/workspace/templates'

/** A CV as the panel writes it to a file. */
function cvFile(markdown: string): string {
  return `${markdown.trimEnd()}\n`
}

/** What the CV cards need from the panel. */
export interface CvActions {
  /** The approved base CV; null when there is none, undefined while it is read. */
  baseCv: string | null | undefined
  busy: boolean
  onImport: (file: File) => void
  onApprove: (markdown: string) => void
  /** Applies the accepted changes of a review, then tells the agent what the user decided. */
  onApplyReview: (changes: CvChange[], decisions: (ReviewDecision | undefined)[]) => Promise<void>
  /** The CV saved for the conversation's posting; null when there is none, undefined while it is read. */
  tailoredCv: string | null | undefined
  /** Has the agent tailor the CV to the conversation's posting; undefined without a posting. */
  onTailor?: () => void
  /** Saves a tailored CV and its PDF to the posting's folder; undefined without a posting. */
  onSaveTailored?: (proposal: TailoredCvProposal) => void
}

/**
 * The base CV and what the user does with it: import a file, approve a proposal, have it reviewed, have it tailored to
 * a posting.
 */
export function useCvActions({
  queryKey,
  client,
  directory,
  folder,
  sessionID,
  holdChat,
  generalChat,
}: {
  /** The prefix of the connection's queries. */
  queryKey: QueryKey
  client: OpencodeClient
  directory: string
  /** The folder of the conversation's posting; none for the general chat. */
  folder: string | undefined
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
  const tailoredCvKey = (posting: string | undefined) => [
    ...queryKey,
    'tailored-cv',
    directory,
    posting,
  ]
  const tailoredCv = useQuery({
    queryKey: tailoredCvKey(folder),
    queryFn: folder
      ? () => readWorkspaceFile(client, directory, applicationPath(folder, CV_FILE))
      : skipToken,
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
      const content = cvFile(markdown)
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

  const tailor = useMutation({
    mutationFn: async ({ folder, sessionID: target }: { folder: string; sessionID: string }) => {
      await runCommand(client, target, 'cv', applicationPath(folder))
    },
  })

  // The PDF comes first: a CV that cannot be laid out is not saved at all.
  const saveTailored = useMutation({
    mutationFn: async ({
      proposal,
      folder,
      sessionID: target,
    }: {
      proposal: TailoredCvProposal
      folder: string
      sessionID: string
    }) => {
      const content = cvFile(proposal.markdown)
      const { renderCvPdf } = await import('@/lib/cv/cv-pdf')
      const pdf = await renderCvPdf(content, { language: proposal.language, fontFile })
      await Promise.all([
        writeWorkspaceFile(client, directory, applicationPath(folder, CV_FILE), content),
        writeWorkspaceFile(client, directory, applicationPath(folder, CV_PDF_FILE), pdf),
      ])
      queryClient.setQueryData(tailoredCvKey(folder), content)
      void queryClient.invalidateQueries({ queryKey: documentsKey(queryKey) })
      await runCommand(client, target, 'cv-approved', applicationPath(folder))
    },
  })

  const mutations = [importCv, approveCv, reviewCv, applyReview, tailor, saveTailored]
  const cvError = mutations.find((mutation) => mutation.error)?.error ?? null
  const cv: CvActions = {
    baseCv: baseCv.isSuccess ? baseCv.data : undefined,
    busy: mutations.some((mutation) => mutation.isPending),
    onImport: (file) => importCv.mutate({ file, sessionID }),
    onApprove: (markdown) => {
      if (sessionID) approveCv.mutate({ markdown, sessionID })
    },
    onApplyReview: async (changes, decisions) => {
      if (sessionID) await applyReview.mutateAsync({ changes, decisions, sessionID })
    },
    tailoredCv: folder === undefined ? null : tailoredCv.isSuccess ? tailoredCv.data : undefined,
    onTailor: folder && sessionID ? () => tailor.mutate({ folder, sessionID }) : undefined,
    onSaveTailored:
      folder && sessionID
        ? (proposal) => saveTailored.mutate({ proposal, folder, sessionID })
        : undefined,
  }

  return {
    cv,
    error: cvError,
    reset: () => {
      for (const mutation of mutations) mutation.reset()
    },
    review: () => reviewCv.mutate(),
  }
}
