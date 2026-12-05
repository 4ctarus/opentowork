import { storage } from 'wxt/utils/storage'

import { type ApplicationRef, sameApplication } from '../applications'
import { type BrowseRequest, isMinor, siteOf } from './actions'

/** Where minor browser actions go through without a confirmation card (decision 0001). */
export interface AutoApproval {
  allSites: boolean
  /** Hosts, matched exactly: `jobs.example`. */
  sites: string[]
  applications: ApplicationRef[]
}

export type AutoApprovalScope = 'application' | 'site' | 'all'

/** "Auto-approve minor actions", off by default. */
export const autoApprovalItem = storage.defineItem<AutoApproval>('local:autoApproval', {
  fallback: { allSites: false, sites: [], applications: [] },
})

/** What a conversation's rule can name: its posting, and the site the agent acts on. */
export interface ApprovalContext {
  application?: ApplicationRef
  site?: string
}

function applicationRef({ serverUrl, directory, key }: ApplicationRef): ApplicationRef {
  return { serverUrl, directory, key }
}

/** Whether no rule is on: nothing goes through without a card. */
export function isOff(settings: AutoApproval): boolean {
  return !settings.allSites && settings.sites.length === 0 && settings.applications.length === 0
}

/** The rule that covers a conversation, the widest first: what the settings show for it. */
export function coveringScope(
  settings: AutoApproval,
  { application, site }: ApprovalContext,
): AutoApprovalScope | undefined {
  if (settings.allSites) return 'all'
  if (application && settings.applications.some((ref) => sameApplication(ref, application)))
    return 'application'
  if (site && settings.sites.includes(site)) return 'site'
  return undefined
}

/**
 * The rule that lets a browser action through without asking: none for a sensitive action. The site is that of the
 * page the action is in.
 */
export function autoApprovalRule(
  settings: AutoApproval,
  request: BrowseRequest,
  application: ApplicationRef | undefined,
): AutoApprovalScope | undefined {
  if (!isMinor(request)) return undefined
  return coveringScope(settings, { application, site: siteOf(request.url) })
}

/**
 * The settings once `scope` covers the conversation, or nothing does. The rules that covered it go first, All sites
 * included: a narrower scope turns All sites off.
 */
export function withScope(
  settings: AutoApproval,
  { application, site }: ApprovalContext,
  scope: AutoApprovalScope | null,
): AutoApproval {
  const sites = settings.sites.filter((host) => host !== site)
  const applications = settings.applications.filter(
    (ref) => !application || !sameApplication(ref, application),
  )
  if (scope === 'site' && site) sites.push(site)
  if (scope === 'application' && application) applications.push(applicationRef(application))
  return { allSites: scope === 'all', sites, applications }
}

/** The settings once they cover the application: what "Allow for this application" on a card turns on. */
export function withApplication(settings: AutoApproval, application: ApplicationRef): AutoApproval {
  return coveringScope(settings, { application })
    ? settings
    : withScope(settings, { application }, 'application')
}
