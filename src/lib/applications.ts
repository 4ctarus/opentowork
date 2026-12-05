import { storage } from 'wxt/utils/storage'

import { type Analysis, CATEGORY_WEIGHTS, computeMatchScore } from './display-tools/analysis'
import type { OpencodeClient } from './opencode/client'
import { applicationFolderName, jobFile, jobText, postingKey } from './posting/job'
import type { PageReading } from './posting/read'
import { readWorkspaceFile, writeWorkspaceFile } from './workspace/files'
import { ANALYSIS_FILE, applicationPath, JOB_FILE, JOB_TEXT_FILE } from './workspace/templates'

/** A posting the user analyzed: its folder in the workspace and its conversation. */
export interface ApplicationRecord {
  serverUrl: string
  directory: string
  /** `postingKey` of the posting's address, which finds the application again. */
  key: string
  url: string
  /** The folder's name in `applications/`. */
  folder: string
  title: string
  company?: string
  /** The opencode session of its conversation; null once opencode no longer has it. */
  sessionID: string | null
  createdAt: string
}

/** The applications, for every service and workspace the panel used. Their files are in the workspace. */
export const applicationsItem = storage.defineItem<ApplicationRecord[]>('local:applications', {
  fallback: [],
})

export function inWorkspace(
  record: Pick<ApplicationRecord, 'serverUrl' | 'directory'>,
  where: { serverUrl: string; directory: string },
): boolean {
  return record.serverUrl === where.serverUrl && record.directory === where.directory
}

export type ApplicationRef = Pick<ApplicationRecord, 'serverUrl' | 'directory' | 'key'>

export function sameApplication(a: ApplicationRef, b: ApplicationRef): boolean {
  return inWorkspace(a, b) && a.key === b.key
}

export function findApplication(
  records: readonly ApplicationRecord[],
  where: { serverUrl: string; directory: string; url: string },
): ApplicationRecord | undefined {
  const ref = { ...where, key: postingKey(where.url) }
  return records.find((record) => sameApplication(record, ref))
}

/** The title of a posting's conversation in opencode. */
export function chatTitle(record: Pick<ApplicationRecord, 'title' | 'company'>): string {
  return [record.title, record.company].filter(Boolean).join(' · ')
}

/** Adds the application, or replaces the one of the same posting. */
export async function saveApplication(record: ApplicationRecord): Promise<void> {
  const records = await applicationsItem.getValue()
  const others = records.filter((other) => !sameApplication(other, record))
  await applicationsItem.setValue([...others, record])
}

/**
 * Writes `job.md` and `job.json` into the posting's folder: the folder it already has, or a new one named after the
 * date, the company and the title, with a number when another posting has that name.
 *
 * @returns the folder's name.
 */
export async function writePosting(
  client: OpencodeClient,
  directory: string,
  reading: PageReading,
  { folder, now }: { folder?: string; now: Date },
): Promise<string> {
  let name = folder
  const base = applicationFolderName(now, reading.title, reading.company)
  for (let index = 1; !name; index++) {
    const candidate = index === 1 ? base : `${base}-${index}`
    const existing = await readWorkspaceFile(
      client,
      directory,
      applicationPath(candidate, JOB_FILE),
    )
    if (existing === null || urlOf(existing) === postingKey(reading.url)) name = candidate
  }
  await Promise.all([
    writeWorkspaceFile(
      client,
      directory,
      applicationPath(name, JOB_TEXT_FILE),
      jobText(reading.text),
    ),
    writeWorkspaceFile(
      client,
      directory,
      applicationPath(name, JOB_FILE),
      `${JSON.stringify(jobFile(reading, now), null, 2)}\n`,
    ),
  ])
  return name
}

function urlOf(job: string): string | undefined {
  try {
    const { url } = JSON.parse(job) as { url?: unknown }
    return typeof url === 'string' ? postingKey(url) : undefined
  } catch {
    return undefined
  }
}

/**
 * Writes `analysis.json`: the agent's evaluation with the score the panel computed and the weights it used, so that
 * the score can be computed again if the weights change.
 */
export async function writeAnalysis(
  client: OpencodeClient,
  directory: string,
  folder: string,
  analysis: Analysis,
): Promise<void> {
  const { percent, unknown, dealBreakers } = computeMatchScore(analysis.criteria, CATEGORY_WEIGHTS)
  const content = {
    ...analysis,
    // The criteria are above: the score names its deal-breakers only.
    score: {
      percent,
      unknown,
      dealBreakers: dealBreakers.map((criterion) => criterion.requirement),
    },
    weights: CATEGORY_WEIGHTS,
  }
  await writeWorkspaceFile(
    client,
    directory,
    applicationPath(folder, ANALYSIS_FILE),
    `${JSON.stringify(content, null, 2)}\n`,
  )
}
