import { type Dispatch, useEffect, useMemo, useRef, useState } from 'react'

import type { ApplicationRecord } from '../applications'
import type { ChatsAction } from '../chat/chats'
import type { ChatState } from '../chat/state'
import type { OpencodeClient } from '../opencode/client'
import { useStorageItem } from '../use-storage-item'
import { browseRequest } from './actions'
import { autoApprovalItem, autoApprovalRule, isOff } from './auto-approval'
import { answerRequest } from './log'

/**
 * Answers the minor browser actions that "Auto-approve minor actions" lets through, in every chat the panel follows,
 * and logs them as the setting's. Gives the requests it answers, whose cards stay hidden; a request whose answer
 * failed gets its card back.
 */
export function useAutoApproval({
  client,
  directory,
  chats,
  applications,
  dispatch,
}: {
  client: OpencodeClient
  directory: string
  chats: Readonly<Record<string, ChatState>>
  applications: readonly ApplicationRecord[] | undefined
  dispatch: Dispatch<ChatsAction>
}): ReadonlySet<string> {
  const settings = useStorageItem(autoApprovalItem)
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const answering = useRef(new Set<string>())
  const approvals = useMemo(() => {
    if (!settings || isOff(settings)) return []
    return Object.values(chats).flatMap((chat) => {
      if (chat.permissions.length === 0) return []
      const application = applications?.find((record) => record.sessionID === chat.sessionID)
      return chat.permissions.flatMap((request) => {
        if (failed.has(request.id)) return []
        const browse = browseRequest(request, chat.messages)
        const rule = browse && autoApprovalRule(settings, browse, application)
        return rule ? [{ sessionID: chat.sessionID, request, browse, rule, application }] : []
      })
    })
  }, [chats, applications, settings, failed])

  useEffect(() => {
    for (const { sessionID, request, browse, rule, application } of approvals) {
      if (answering.current.has(request.id)) continue
      answering.current.add(request.id)
      let replied = false
      answerRequest(client, {
        directory,
        folder: application?.folder,
        sessionID,
        request,
        decision: 'once',
        browse,
        by: 'setting',
        rule,
        onReplied: () => {
          replied = true
          dispatch({ type: 'answered', sessionID, requestID: request.id })
        },
      }).catch(() => {
        answering.current.delete(request.id)
        // Answered but not logged: the request is gone, there is no card to bring back.
        if (!replied) setFailed((ids) => new Set(ids).add(request.id))
      })
    }
  }, [approvals, client, directory, dispatch])

  return useMemo(() => new Set(approvals.map(({ request }) => request.id)), [approvals])
}
