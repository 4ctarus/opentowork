import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export type FakeOpencode = {
  url: string
  /** The workspace's files, by absolute path, as text. Setting one sets its bytes too. */
  files: Map<string, string>
  /** The same files, as bytes: what opencode reads. */
  bytes: Map<string, Buffer>
  /** Whether opencode loads the workspace's files when they are written: false keeps the agent missing. */
  setLoadsWorkspace: (loads: boolean) => void
  /** A fresh one-time pairing link, as `opencode pair` prints it. */
  pairingLink: () => string
  /** Every request the service received, with its Origin header. */
  requests: { method: string; path: string; origin: string | undefined }[]
  /** Makes every token issued so far invalid, as revoking the pairing does. */
  revokeTokens: () => void
  /** Ends the handoff that waits on the user, as browse does when they click Continue (`continued`) or close the tab. */
  finishHandoff: (outcome?: string) => void
  /** The status of browse's MCP server in `GET /api/mcp`; null when opencode has no server by that name. */
  setBrowse: (status: { status: string; error?: string } | null) => void
  close: () => Promise<void>
}

const MODEL_DEFAULTS = {
  capabilities: { tools: true, input: ['text'], output: ['text'] },
  variants: [],
  time: { released: 0 },
  cost: [],
  status: 'active',
  enabled: true,
  limit: { context: 200_000, output: 32_000 },
}

const MODELS = [
  {
    id: 'claude-sonnet-5-5',
    modelID: 'claude-sonnet-5-5',
    providerID: 'anthropic',
    name: 'Claude Sonnet 5.5',
  },
  { id: 'gpt-6', modelID: 'gpt-6', providerID: 'openai', name: 'GPT-6' },
  {
    id: 'qwen-small',
    modelID: 'qwen-small',
    providerID: 'ollama',
    name: 'Qwen small',
    tools: false,
  },
].map(({ tools = true, ...model }) => ({
  ...MODEL_DEFAULTS,
  ...model,
  capabilities: { ...MODEL_DEFAULTS.capabilities, tools },
}))

const location = { directory: '/home/someone' }

/**
 * The analysis the stand-in agent shows. The panel computes 67% from it: required skills 0.75 × 45, languages 0 × 10,
 * conditions 1 × 10, over 65 points. Missing German is a deal-breaker: the user's criteria name it as one.
 */
export const ANALYSIS = {
  job: { title: 'Senior QA Automation Engineer', company: 'Acme' },
  criteria: [
    {
      category: 'required_skills',
      requirement: 'Playwright',
      status: 'met',
      evidence: 'Built Playwright suites at two SaaS companies',
      quote: 'Required: Playwright',
      dealBreaker: false,
    },
    {
      category: 'required_skills',
      requirement: 'k6 load testing',
      status: 'partial',
      evidence: 'Some JMeter',
      quote: 'Required: k6',
      dealBreaker: false,
    },
    {
      category: 'languages',
      requirement: 'German',
      status: 'missing',
      evidence: 'The criteria make German a deal-breaker; the CV lists no German.',
      quote: 'Fluent German',
      dealBreaker: true,
    },
    {
      category: 'conditions',
      requirement: 'Remote within the EU',
      status: 'met',
      evidence: 'Based in Lyon',
      quote: 'Remote within the EU',
      dealBreaker: false,
    },
  ],
  strengths: ['Six years of test automation'],
  gaps: ['German'],
  questions: ['Is German needed from day one?'],
  recommendation: 'apply_with_caveats',
  summary: 'A strong match on automation; German is the gap.',
}

/** The stand-in agent's review of a base CV: its changes quote the CV the tests save. */
export const REVIEW = {
  summary: 'A clear CV; the experience would read better with action verbs.',
  changes: [
    {
      category: 'clarity',
      section: 'Jane Doe',
      before: 'Built and maintained Playwright and Cypress suites',
      after: 'Built and maintained Playwright and Cypress test suites',
      reason: 'Say what the suites test.',
    },
    {
      category: 'structure',
      section: 'Jane Doe',
      before: '- Languages: English (fluent), French (native).',
      after: '## Languages\n\nEnglish (fluent), French (native).',
      reason: 'Languages deserve a section of their own.',
    },
  ],
  questions: ['How many tests did you automate?'],
}

/** The stand-in agent's CV tailored to Acme's posting, from the base CV the tests save. */
export const TAILORED = {
  markdown: `# Jane Doe

QA automation engineer, 6 years. Lyon, France.

- Built and maintained Playwright and Cypress test suites in TypeScript at two SaaS companies.
- Set up CI test pipelines on GitHub Actions.
- Languages: English (fluent), French (native).
`,
  language: 'en',
  translated: false,
  changes: [
    {
      section: 'Jane Doe',
      change: 'Put test automation in the title.',
      reason: 'The posting looks for a QA automation engineer.',
    },
  ],
  questions: ['Have you used k6 for load testing?'],
}

/** The same CV in French, as the user asks for it. */
export const TAILORED_FRENCH = {
  markdown: `# Jane Doe

Ingénieure QA automatisation, 6 ans. Lyon, France.

- Conception et maintenance de suites de tests Playwright et Cypress en TypeScript dans deux sociétés SaaS.
- Mise en place de pipelines de tests CI sur GitHub Actions.
- Langues : anglais (courant), français (langue maternelle).
`,
  language: 'fr',
  translated: true,
  changes: [
    { section: 'Jane Doe', change: 'Translated the CV to French.', reason: 'You asked for it.' },
  ],
  questions: [],
}

/** What the stand-in agent writes, and the display tool it calls after. */
type Reply = {
  words: string[]
  tool?: { name: string; input: unknown; output: string }
  /** The files it reads first, by their absolute path. */
  reads?: string[]
}

function tailoredReply(proposal: typeof TAILORED): Reply {
  return {
    words: ['Here ', 'is ', 'your ', 'CV ', 'for ', 'this ', 'posting.'],
    tool: {
      name: 'show_tailored_cv',
      input: proposal,
      output: 'The panel shows the tailored CV to the user.',
    },
  }
}

function analysisReply(analysis: typeof ANALYSIS): Reply {
  return {
    words: ['Here ', 'is ', 'my ', 'evaluation.'],
    tool: {
      name: 'show_analysis',
      input: analysis,
      output: 'The panel shows the analysis with a match score of 67%.',
    },
  }
}

type PermissionRequest = { id: string; action: string; resources: string[] } & Record<
  string,
  unknown
>

/** The application form of the browse trial, as browse's snapshot shows it. */
const FORM_SNAPSHOT = [
  '- heading "Apply: QA Engineer at Acme" [level=1]',
  '  - textbox "Full name" [ref=e1]',
  '  - button "Next" [ref=e4]',
  '  - button "Submit application" [ref=e6]',
].join('\n')

/** What browse answers while another extension's frame is in the tab's page. */
const EXTENSION_POPUP =
  "Another extension's popup (a password manager, maybe) is covering the page in tab 7, and Chrome blocks browse from the tab while it's open. Ask the user to finish or dismiss it in the browser (or use the handoff tool), then retry. The tab is still yours."

/** The next requests the stand-in suggests. */
export const FOLLOW_UPS = ['Tailor my CV to this posting', 'Write the cover letter']

type Session = {
  id: string
  directory: string
  title: string
  created: number
  updated: number
  history: Record<string, unknown>[]
  busy?: number
  idle?: number
  archived?: number
  outcome?: string
  /** Ends the running turn early. */
  interrupt?: () => void
  /** The pending permission request, as opencode gives it, and how to answer it. */
  pending?: { request: PermissionRequest; reply: (decision: string) => void }
}

let counter = 0
const nextId = (prefix: string) => `${prefix}_${(++counter).toString().padStart(6, '0')}`
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function readBytes(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })
}

async function readBody(request: IncomingMessage): Promise<string> {
  return (await readBytes(request)).toString()
}

function contentType(path: string): string {
  if (path.endsWith('.json')) return 'application/json'
  if (path.endsWith('.pdf')) return 'application/pdf'
  return 'application/octet-stream'
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(body))
}

/**
 * A stand-in for opencode's local service with the few routes the panel uses. Like the real one (2.3.2), it answers
 * CORS preflights without Access-Control-Allow-Origin, so a page would be blocked: only the extension's host
 * permission lets its requests through.
 */
export async function startFakeOpencode(): Promise<FakeOpencode> {
  const codes = new Set<string>()
  const tokens = new Set<string>()
  const requests: FakeOpencode['requests'] = []
  const bytes = new Map<string, Buffer>()
  const files = new (class extends Map<string, string> {
    override set(path: string, text: string) {
      bytes.set(path, Buffer.from(text))
      return super.set(path, text)
    }
  })()
  const sessions = new Map<string, Session>()
  const streams = new Set<{ response: ServerResponse; types: string[] }>()
  let loadsWorkspace = true
  let endHandoff: ((outcome: string) => void) | undefined
  let browse: { status: string; error?: string } | null = { status: 'connected' }

  function emit(type: string, data: Record<string, unknown>, directory?: string) {
    const event = {
      id: nextId('evt'),
      created: Date.now(),
      type,
      ...(directory ? { location: { directory } } : {}),
      data,
    }
    for (const stream of streams) {
      if (stream.types.length === 0 || stream.types.includes(type))
        stream.response.write(`data: ${JSON.stringify(event)}\n\n`)
    }
  }

  function sessionInfo(session: Session) {
    return {
      id: session.id,
      projectID: 'prj_1',
      agent: 'opentowork',
      cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: {
        created: session.created,
        updated: session.updated,
        busy: session.busy,
        idle: session.idle,
        archived: session.archived,
      },
      outcome: session.outcome,
      title: session.title,
      location: { directory: session.directory },
    }
  }

  /**
   * The stand-in agent. It reasons, writes, then calls the display tool, as opencode streams it. A prompt containing
   * "slowly" keeps writing until it is interrupted; one containing "permission" first asks to fetch a page; one
   * containing "browse" first takes a snapshot of a form with browse, then asks to click its "Next" button, or its
   * "Submit application" button when the prompt also contains "submit". One containing "hand off" asks the user to act
   * in a tab, the one of "tab <id>" in the prompt, and waits until `finishHandoff`. One containing "suggest" ends with
   * the follow-ups of `FOLLOW_UPS`.
   */
  async function runTurn(session: Session, text: string, reply: Reply = analysisReply(ANALYSIS)) {
    const sessionID = session.id
    const at = session.directory
    const userID = nextId('msg')
    session.history.push({ id: userID, time: { created: Date.now() }, type: 'user', text })
    emit(
      'session.inbox.enqueued',
      { inboxID: userID, sessionID, item: { type: 'user', payload: { text }, delivery: 'steer' } },
      at,
    )
    session.busy = Date.now()
    emit('session.execution.started', { sessionID })

    let interrupted = false
    session.interrupt = () => {
      interrupted = true
    }
    const message = nextId('msg')
    const content: Record<string, unknown>[] = []
    const ids = { sessionID, assistantMessageID: message }
    // Like opencode, the history has the message while it is written.
    session.history.push({
      id: message,
      time: { created: Date.now() },
      type: 'assistant',
      agent: 'opentowork',
      content,
      cost: 0,
      tokens: { input: 1200, output: 340, reasoning: 0, cache: { read: 0, write: 0 } },
    })
    emit(
      'session.step.started',
      { ...ids, agent: 'opentowork', model: { id: 'claude-sonnet-5-5', providerID: 'anthropic' } },
      at,
    )
    emit('session.reasoning.started', { ...ids, ordinal: 0 }, at)
    emit(
      'session.reasoning.delta',
      { ...ids, ordinal: 0, delta: 'The user wants an evaluation.' },
      at,
    )
    emit(
      'session.reasoning.ended',
      { ...ids, ordinal: 0, text: 'The user wants an evaluation.' },
      at,
    )
    content.push({ type: 'reasoning', text: 'The user wants an evaluation.' })

    const ask = async (request: PermissionRequest) => {
      emit('permission.asked', { ...request, sessionID }, at)
      const decision = await new Promise<string>((resolve) => {
        session.pending = { request, reply: resolve }
      })
      session.pending = undefined
      emit('permission.replied', { sessionID, requestID: request.id, reply: decision }, at)
      return decision
    }
    const callTool = (name: string, input: unknown) => {
      const call = { ...ids, id: nextId('call') }
      emit('session.tool.input.started', { ...call, name }, at)
      emit('session.tool.called', { ...call, input, executed: false }, at)
      return {
        id: call.id,
        succeed: (output: string) => {
          const result = [{ type: 'text', text: output }]
          emit('session.tool.success', { ...call, content: result, executed: false }, at)
          content.push({
            type: 'tool',
            id: call.id,
            name,
            state: { status: 'completed', input, content: result },
          })
        },
        fail: (message: string) => {
          emit('session.tool.failed', { ...call, error: { message }, executed: false }, at)
          content.push({
            type: 'tool',
            id: call.id,
            name,
            state: { status: 'error', input, error: { message } },
          })
        },
      }
    }

    for (const path of reply.reads ?? []) callTool('read', { path }).succeed(files.get(path) ?? '')

    if (text.includes('permission')) {
      await ask({ id: 'per_1', action: 'webfetch', resources: ['https://jobs.example/1'] })
    }
    if (text.includes('browse')) {
      callTool('browse_navigate', { tab: '7', url: 'https://jobs.example/apply' }).succeed(
        JSON.stringify({ url: 'https://jobs.example/apply', navigated: true, tab: '7' }),
      )
      callTool('browse_snapshot', { tab: '7' }).succeed(FORM_SNAPSHOT)
      const input = { tab: '7', ref: text.includes('submit') ? 'e6' : 'e4' }
      const click = callTool('browse_click', input)
      const decision = await ask({
        id: nextId('per'),
        action: 'browse_click',
        resources: ['*'],
        save: ['*'],
        metadata: { input },
        source: { type: 'tool', messageID: message, id: click.id },
      })
      if (decision === 'reject') click.fail('The user rejected permission to use this tool')
      else
        click.succeed(
          JSON.stringify({ clicked: `(${input.ref})`, url: 'https://jobs.example/apply' }),
        )
    }

    if (text.includes('upload')) {
      const input = { tab: '7', ref: 'e5', files: `${session.directory}/applications/acme/cv.pdf` }
      const upload = callTool('browse_upload', input)
      const decision = await ask({
        id: nextId('per'),
        action: 'browse_upload',
        resources: ['*'],
        save: ['*'],
        metadata: { input },
        source: { type: 'tool', messageID: message, id: upload.id },
      })
      // browse's own file roots: only the temporary folder unless OPENCODE_BROWSER_FILE_ROOTS adds others.
      upload.fail(
        decision === 'reject'
          ? 'The user rejected permission to use this tool'
          : `upload: ${input.files} is outside the file roots /tmp (files not on this machine can be passed inline as { name, data } with base64 data)`,
      )
    }

    if (text.includes('blocked')) {
      callTool('browse_snapshot', { tab: '7' }).fail(EXTENSION_POPUP)
      callTool('browse_screenshot', { tab: '7' }).fail(EXTENSION_POPUP)
    }

    if (text.includes('hand off')) {
      const tab = /tab (\d+)/.exec(text)?.[1] ?? '7'
      callTool('browse_navigate', { tab, url: 'https://jobs.example/apply' }).succeed(
        JSON.stringify({ url: 'https://jobs.example/apply', navigated: true, tab: Number(tab) }),
      )
      const handoff = callTool('browse_handoff', {
        tab,
        message: 'Check the form, click “Submit application”, then Continue.',
        timeoutSeconds: 600,
      })
      const outcome = await new Promise<string>((resolve) => {
        endHandoff = resolve
      })
      endHandoff = undefined
      handoff.succeed(JSON.stringify({ outcome, tab: Number(tab) }))
    }

    emit('session.text.started', { ...ids, ordinal: 0 }, at)
    let written = ''
    const words = text.includes('slowly') ? Array.from({ length: 600 }, () => 'and ') : reply.words
    for (const word of words) {
      if (interrupted) break
      written += word
      emit('session.text.delta', { ...ids, ordinal: 0, delta: word }, at)
      await sleep(text.includes('slowly') ? 50 : 30)
    }
    emit('session.text.ended', { ...ids, ordinal: 0, text: written }, at)
    content.push({ type: 'text', text: written })

    if (!interrupted && !text.includes('slowly') && reply.tool) {
      const { name, input, output } = reply.tool
      const call = { ...ids, id: nextId('call') }
      emit('session.tool.input.started', { ...call, name: `opentowork_${name}` }, at)
      emit('session.tool.called', { ...call, input, executed: false }, at)
      emit(
        'session.tool.success',
        { ...call, content: [{ type: 'text', text: output }], executed: false },
        at,
      )
      content.push({
        type: 'tool',
        id: call.id,
        name: `opentowork_${name}`,
        state: { status: 'completed', input, content: [{ type: 'text', text: output }] },
      })
    }
    if (!interrupted && text.includes('suggest')) {
      callTool('opentowork_suggest_follow_ups', { suggestions: FOLLOW_UPS }).succeed(
        'The panel shows the suggestions under your answer. End your answer now, without listing them.',
      )
    }
    emit('session.usage.updated', {
      sessionID,
      cost: 0.0123,
      tokens: { input: 1200, output: 340, reasoning: 0, cache: { read: 0, write: 0 } },
    })
    session.idle = Date.now() + 1
    session.updated = session.idle
    session.outcome = interrupted ? 'interrupted' : 'succeeded'
    session.history.push({
      id: nextId('msg'),
      time: { created: Date.now() },
      type: 'idle',
      outcome: session.outcome,
    })
    emit(interrupted ? 'session.execution.interrupted' : 'session.execution.succeeded', {
      sessionID,
    })
    session.interrupt = undefined
  }

  /** The workspace's commands, from the `opencode.jsonc` the panel wrote. */
  function commandsFor(directory: string): Record<string, { template: string }> {
    const config = loadsWorkspace ? files.get(`${directory}/opencode.jsonc`) : undefined
    if (!config) return {}
    const json = config
      .split('\n')
      .filter((line) => !line.trim().startsWith('//'))
      .join('\n')
    return (JSON.parse(json) as { commands?: Record<string, { template: string }> }).commands ?? {}
  }

  /** What the stand-in agent does for a command, as its instructions say. */
  function commandReply(session: Session, name: string, text: string): Reply {
    const file = (path: string) => files.get(`${session.directory}/${path}`)
    const evaluate = (folder: string): Reply => {
      if (file('profiles/main/base-cv.md') === undefined)
        return {
          words: ['I ', 'need ', 'your ', 'CV ', 'first.'],
          tool: {
            name: 'request_file',
            input: { file: 'base_cv', reason: 'I need your CV to evaluate this posting.' },
            output: 'The panel shows a file picker for the CV.',
          },
        }
      const job = file(`${folder}/job.json`)
      const posting = job ? (JSON.parse(job) as { title: string; company?: string }) : undefined
      return {
        ...analysisReply(
          posting
            ? { ...ANALYSIS, job: { title: posting.title, company: posting.company ?? '' } }
            : ANALYSIS,
        ),
        reads: [`${folder}/job.md`, 'profiles/main/base-cv.md'].map(
          (path) => `${session.directory}/${path}`,
        ),
      }
    }
    if (name === 'analyze') return evaluate(text)
    if (name === 'import-cv')
      return {
        words: ['Here ', 'is ', 'your ', 'CV.'],
        tool: {
          name: 'show_base_cv',
          input: {
            markdown: `# Base CV\n\n${file('profiles/main/base-cv.source.txt') ?? ''}`,
            notes: ['The dates of the first position are unclear.'],
          },
          output: 'The panel shows the CV to the user.',
        },
      }
    if (name === 'review-cv')
      return {
        words: ['Here ', 'is ', 'my ', 'review.'],
        tool: {
          name: 'show_cv_review',
          input: REVIEW,
          output: 'The panel shows the review to the user.',
        },
      }
    if (name === 'cv-review-done') return { words: ['Done: ', `${text}. `, ...REVIEW.questions] }
    if (name === 'cv') return tailoredReply(TAILORED)
    if (name === 'cv-approved') return { words: ['Your ', 'tailored ', 'CV ', 'is ', 'saved.'] }
    // base-cv-approved: carry on with the evaluation that asked for the CV, if any.
    const analyze = session.history
      .map((item) => (item.type === 'user' ? /^\/analyze (\S+)/.exec(String(item.text)) : null))
      .findLast(Boolean)
    return analyze?.[1]
      ? evaluate(analyze[1])
      : { words: ['Your ', 'base ', 'CV ', 'is ', 'saved.'] }
  }

  function agentFor(directory: string) {
    const config = loadsWorkspace ? files.get(`${directory}/opencode.jsonc`) : undefined
    const description = /"description": "([^"]+)"/.exec(config ?? '')?.[1]
    return description
      ? [{ id: 'opentowork', name: 'opentowork', mode: 'primary', description }]
      : []
  }

  function authorized(request: IncomingMessage): boolean {
    const header = request.headers.authorization ?? ''
    if (!header.startsWith('Basic ')) return false
    const [user, token] = Buffer.from(header.slice('Basic '.length), 'base64').toString().split(':')
    return user === 'opencode' && token !== undefined && tokens.has(token)
  }

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    requests.push({ method: request.method ?? 'GET', path, origin: request.headers.origin })

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'access-control-allow-methods': 'GET, HEAD, PUT, PATCH, POST, DELETE',
        'access-control-allow-headers': 'authorization',
      })
      response.end()
      return
    }

    const connect = /^\/auth\/connect\/([^/]+)$/.exec(path)
    if (connect?.[1]) {
      const code = connect[1]
      if (!codes.delete(code) || !request.headers.accept?.includes('application/json')) {
        json(response, 401, { _tag: 'UnauthorizedError', message: 'Invalid pairing code' })
        return
      }
      const token = randomBytes(27).toString('base64url')
      tokens.add(token)
      json(response, 200, { token })
      return
    }

    if (!authorized(request)) {
      json(response, 401, { _tag: 'UnauthorizedError', message: 'Unauthorized' })
      return
    }
    void route(request, response, path).catch((error: unknown) => {
      json(response, 500, { _tag: 'InternalError', message: String(error) })
    })
  })

  async function route(request: IncomingMessage, response: ServerResponse, path: string) {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const directory = url.searchParams.get('location[directory]') ?? location.directory
    const sessionRoute = /^\/api\/session\/([^/]+)(\/.*)?$/.exec(path)
    const session = sessionRoute?.[1] ? sessions.get(sessionRoute[1]) : undefined

    if (path === '/api/info') {
      json(response, 200, { version: '2.3.2', pid: 1, urls: [], paths: { tmp: '/tmp' } })
    } else if (path === '/api/mcp') {
      json(response, 200, { location, data: browse ? [{ name: 'browse', status: browse }] : [] })
    } else if (path === '/api/model') {
      json(response, 200, { location, data: MODELS })
    } else if (path === '/api/model/default') {
      json(response, 200, { location, data: MODELS[0] })
    } else if (path === '/api/location') {
      json(response, 200, {
        ...location,
        project: { id: 'prj_1', ...location, canonical: location.directory },
      })
    } else if (path === '/api/experimental/fs/write' && request.method === 'POST') {
      const target = url.searchParams.get('path') ?? ''
      const body = await readBytes(request)
      files.set(target, body.toString())
      bytes.set(target, body)
      json(response, 200, { location, data: { path: target } })
    } else if (path.startsWith('/api/fs/read/')) {
      // Relative to the location, like opencode, which reads nothing outside it.
      const relative = decodeURIComponent(path.slice('/api/fs/read/'.length))
      const target = `${directory}/${relative}`
      const content = relative.split('/').includes('..') ? undefined : bytes.get(target)
      if (content === undefined) {
        json(response, 404, {
          _tag: 'FileNotFoundError',
          path: relative,
          message: `File not found: ${relative}`,
        })
      } else {
        response.writeHead(200, { 'content-type': contentType(relative) })
        response.end(content)
      }
    } else if (path === '/api/fs/list') {
      // What a folder holds, relative to the location: folders first, each ending with "/".
      const folder = (url.searchParams.get('path') ?? '').replace(/\/+$/, '')
      const prefix = `${directory}/${folder ? `${folder}/` : ''}`
      const entries = new Map<string, 'file' | 'directory'>()
      for (const file of files.keys()) {
        if (!file.startsWith(prefix) || folder.split('/').includes('..')) continue
        const [name, ...rest] = file.slice(prefix.length).split('/')
        const relative = `${folder ? `${folder}/` : ''}${name}`
        if (rest.length > 0) entries.set(`${relative}/`, 'directory')
        else entries.set(relative, 'file')
      }
      if (entries.size === 0) {
        json(response, 404, {
          _tag: 'FileNotFoundError',
          path: folder,
          message: `Directory not found: ${folder}`,
        })
      } else {
        const data = [...entries]
          .map(([entry, type]) => ({ path: entry, type }))
          .toSorted((a, b) =>
            a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'directory' ? -1 : 1,
          )
        json(response, 200, { location: { directory }, data })
      }
    } else if (path === '/api/agent') {
      json(response, 200, { location: { directory }, data: agentFor(directory) })
    } else if (path === '/api/plugin') {
      const loaded = loadsWorkspace && files.has(`${directory}/.opencode/plugins/opentowork.js`)
      json(response, 200, {
        location: { directory },
        data: loaded
          ? [
              {
                id: 'opentowork',
                source: { type: 'local' },
                features: { server: true },
                state: { status: 'active' },
              },
            ]
          : [],
      })
    } else if (path === '/api/event') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      response.write(
        `data: ${JSON.stringify({ id: nextId('evt'), type: 'server.connected', data: {} })}\n\n`,
      )
      const stream = { response, types: url.searchParams.getAll('types') }
      streams.add(stream)
      response.on('close', () => streams.delete(stream))
    } else if (path === '/api/session' && request.method === 'GET') {
      // The stand-in's sessions have no parent: `parentID=null` keeps them all.
      const at = url.searchParams.get('directory')
      const limit = Number(url.searchParams.get('limit') ?? 50)
      const order = url.searchParams.get('order') === 'asc' ? 1 : -1
      const archived = url.searchParams.get('archived')
      const data = [...sessions.values()]
        .filter((listed) => !at || listed.directory === at)
        .filter(
          (listed) =>
            archived === null || (listed.archived !== undefined) === (archived === 'true'),
        )
        .toSorted((a, b) => order * (a.updated - b.updated))
        .slice(0, limit)
        .map(sessionInfo)
      json(response, 200, { data, cursor: { previous: null, next: null } })
    } else if (path === '/api/session' && request.method === 'POST') {
      const body = JSON.parse(await readBody(request)) as {
        location: { directory: string }
        agent: string
        title?: string
      }
      if (agentFor(body.location.directory).length === 0) {
        json(response, 404, {
          _tag: 'AgentNotFoundError',
          agentID: body.agent,
          message: 'Agent not found',
        })
        return
      }
      const now = Date.now()
      const created: Session = {
        id: nextId('ses'),
        directory: body.location.directory,
        title: body.title ?? 'New session',
        created: now,
        updated: now,
        history: [],
      }
      sessions.set(created.id, created)
      json(response, 200, { data: sessionInfo(created) })
      emit(
        'session.created',
        { sessionID: created.id, projectID: 'prj_1', title: created.title },
        created.directory,
      )
    } else if (sessionRoute && !session) {
      json(response, 404, {
        _tag: 'SessionNotFoundError',
        sessionID: sessionRoute[1],
        message: 'Session not found',
      })
    } else if (session && sessionRoute?.[2] === undefined && request.method === 'GET') {
      json(response, 200, { data: sessionInfo(session) })
    } else if (session && sessionRoute?.[2] === undefined && request.method === 'PATCH') {
      const body = JSON.parse(await readBody(request)) as { title?: string; archived?: boolean }
      response.writeHead(204)
      response.end()
      if (body.title !== undefined) {
        session.title = body.title
        emit('session.renamed', { sessionID: session.id, title: body.title }, session.directory)
      }
      if (body.archived !== undefined) {
        session.archived = body.archived ? Date.now() : undefined
        emit(
          body.archived ? 'session.archived' : 'session.unarchived',
          { sessionID: session.id },
          session.directory,
        )
      }
    } else if (session && sessionRoute?.[2] === undefined && request.method === 'DELETE') {
      sessions.delete(session.id)
      json(response, 200, { data: true })
      emit('session.deleted', { sessionID: session.id }, session.directory)
    } else if (session && sessionRoute?.[2] === '/message') {
      json(response, 200, { data: session.history.toReversed(), cursor: {} })
    } else if (session && sessionRoute?.[2] === '/permission' && request.method === 'GET') {
      const { pending } = session
      json(response, 200, {
        data: pending ? [{ ...pending.request, sessionID: session.id }] : [],
      })
    } else if (session && sessionRoute?.[2] === '/prompt' && request.method === 'POST') {
      const { text } = JSON.parse(await readBody(request)) as { text: string }
      json(response, 200, {
        data: { id: nextId('msg'), sessionID: session.id, type: 'user', payload: { text } },
      })
      void runTurn(
        session,
        text,
        /\bin French\b/.test(text) ? tailoredReply(TAILORED_FRENCH) : undefined,
      )
    } else if (session && sessionRoute?.[2] === '/command' && request.method === 'POST') {
      const { name, text } = JSON.parse(await readBody(request)) as { name: string; text: string }
      const command = commandsFor(session.directory)[name]
      if (!command) {
        json(response, 404, { _tag: 'CommandNotFoundError', name, message: 'Command not found' })
        return
      }
      response.writeHead(204)
      response.end()
      // opencode expands the template and keeps it as the user's message.
      const expanded = command.template.replaceAll('$ARGUMENTS', text).replaceAll('$1', text)
      void runTurn(session, expanded, commandReply(session, name, text))
    } else if (session && sessionRoute?.[2] === '/interrupt' && request.method === 'POST') {
      session.interrupt?.()
      json(response, 200, { interrupted: true })
    } else if (session && /^\/permission\/[^/]+\/reply$/.test(sessionRoute?.[2] ?? '')) {
      const { decision } = JSON.parse(await readBody(request)) as { decision: string }
      session.pending?.reply(decision)
      response.writeHead(204)
      response.end()
    } else {
      json(response, 404, { _tag: 'NotFound', message: path })
    }
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    url,
    requests,
    pairingLink: () => {
      const code = randomBytes(9).toString('base64url')
      codes.add(code)
      return `${url}/auth/connect/${code}`
    },
    files,
    bytes,
    setLoadsWorkspace: (loads) => {
      loadsWorkspace = loads
    },
    revokeTokens: () => tokens.clear(),
    finishHandoff: (outcome = 'continued') => endHandoff?.(outcome),
    setBrowse: (status) => {
      browse = status
    },
    close: () => {
      for (const stream of streams) stream.response.end()
      server.closeAllConnections()
      return new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      )
    },
  }
}
