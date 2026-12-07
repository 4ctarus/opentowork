# 0001 — Architecture: side panel, opencode and browse

> **Status:** decided on 2026-12-04. Updated the same day after the first prototype: the display tools are an opencode
> plugin rather than a client MCP server (see "Fixed-format answers: display tools" and "To verify"). Updated on
> 2026-12-05 with reading postings and `/analyze`: how the panel gets access to a tab, and what it keeps about each
> posting (see "Components", "Reading postings" and "Connecting the panel to opencode"). Updated again the same day
> with the base CV and the files the agent may not change (see "The `opentowork` agent" and "Base CV, review and
> tailored CV"), then with the review of the base CV (same section; `review.md` is dropped), then with the MCP servers
> of the workspace (see "The `opentowork` agent"). Updated on 2026-12-06 with the tailored CV and its PDF (same
> section, and "Components" for the content security policy).

## Context

- opentowork is an open source project. From the browser, on any site, it evaluates a job posting and prepares the
  application: a match score, a tailored CV and a cover letter. It then helps submit the application.
- It is for anyone who has [opencode](https://opencode.ai) on their computer, whatever their model provider: not
  everyone has Claude. The project runs no server: everything runs on the user's computer.
- What it needs:
  - a side panel in the browser, connected to the local opencode;
  - predefined commands (analyze the posting on the page, or the postings on a list page) and free-form requests to
    the agent, as in a chat;
  - answers in a fixed format, to display the score, the CV, the letter, and so on;
  - an agent that can drive the browser through the steps of an application;
  - a base CV, asked for the first time it is needed, kept for later requests, reviewed the way a professional would,
    then tailored to each posting.
- What already exists:
  - **opencode 2.3** runs a local service with an HTTP API (`/openapi.json`). It covers sessions, messages, an event
    stream, the models of the configured providers, agents, commands, permissions, forms and files. It also has
    pairing with a one-time code (`opencode pair`), and an experimental "client MCP": a browser opens a WebSocket and
    offers its own tools to the agent over it.
  - **[browse](https://github.com/anomalyco/browse)** (MIT, v0.3.1) is an MCP server with a Chromium extension. It lets
    an agent use the user's real browser. Its tools include `navigate`, `snapshot`, `click`, `fill`, `type`, `press`,
    `select`, `upload`, `dialog`, `screenshot`, `tabs` and `handoff` (`browse tools` lists them all).
    - Agent tabs are grouped, and the user can lend a tab with the toolbar button.
    - The agent hands control back to the user for a login, a 2FA prompt or a payment.
    - A tab can be limited to some sites (`allowedOrigins`) or made read-only (`readOnly`).
    - `browse install` adds the MCP server to opencode.
    - The project does not accept pull requests.

## Options considered

1. **One extension that does everything**: the panel, plus browser control through `chrome.debugger`, with tools
   offered to opencode over the client MCP. This rebuilds browse, puts the `debugger` permission (and its warning bar)
   in our extension, and leaves all the browser automation for this project to maintain.
2. **An extension that is only the panel, with browse for browser control**, and opencode's HTTP API between them.
3. **No extension**: opencode's web interface plus browse. That interface cannot read the page on screen, has no cards
   for the score or the CV, and makes commands harder to reach.
4. **A fork of the browse extension** with the panel added. browse takes no contributions and ships weekly, so a fork
   would fall behind quickly.

## Decision

**Option 2.** The project's extension is only the panel. opencode hosts the agent, the models and the files, and browse
drives the browser.

### Components

- **The extension (this repository)**:
  - Manifest V3, for Chromium browsers (Chrome, Edge, Brave, Arc, Vivaldi…), with `chrome.sidePanel`.
  - Permissions: `sidePanel`, `activeTab`, `scripting`, `storage`, `alarms`, `notifications`, and access to
    `http://127.0.0.1/*` and `http://localhost/*` to reach opencode. The panel's content security policy loads no
    remote image and connects only to those two hosts. It allows `'wasm-unsafe-eval'`, which compiles the
    WebAssembly the extension ships (the layout engine of the PDF export) and allows no JavaScript `eval`.
  - **Access to job sites** comes two ways. Clicking the toolbar button on a tab lets the extension read that tab
    (`activeTab`) until it leaves the page: the button opens the panel from `action.onClicked`, because opening it
    with `openPanelOnActionClick` is reported not to grant `activeTab`. Or the user allows every site, from the panel
    (`optional_host_permissions`, `http(s)://*/*`), when the panel may not read the tab. Allowing one site at a time
    from the panel is not possible: without access, the browser hides the tab's address from the extension.
  - No `debugger` permission.
  - Firefox (`sidebar_action`) comes later. browse already supports it, in beta.
- **opencode 2.3.2 or later**, as a background service: the agent, models, providers, sessions and file access.
- **browse 0.3 or later**, optional: only assisted applications need it, and everything else works without it. The
  panel detects it in opencode's list of MCP servers (`GET /api/mcp`), and the settings show its status with what to
  do: `browse install` when it is missing, `browse status` when it failed. That list does not say whether browse's
  extension is paired: only browse's own `status` does, so the settings point to `browse pair`.
- **Stack**:
  - TypeScript 7 (the native compiler), pnpm.
  - [WXT](https://wxt.dev) 0.21, on Vite 8, for the extension: dev server, build, packaging (`wxt zip`).
  - Vite+ (`vp lint`, `vp fmt`, `vp test`: oxlint, oxfmt and Vitest), Playwright for end-to-end tests.
  - Interface: React 19, Tailwind 4, the [Lime](https://design.how/systems/lime) design system on Base UI (MIT,
    components and tokens copied into the repository, its chat components included), Carbon icons, Hanken Grotesk
    and OpenMono (for commands, paths and code) bundled with the extension, Streamdown for Markdown as it streams.
    Lime replaced shadcn/ui and [AI Elements](https://elements.ai-sdk.dev), whose conversation component remains,
    changed to scroll the page.
  - Data: TanStack Query for requests to opencode, Zod for every schema.
  - The opencode client is typed from opencode's `/openapi.json`, kept in `opencode/` (openapi-typescript and
    openapi-fetch). The event stream is read with `eventsource-parser` over `fetch`, because `EventSource` cannot send
    the authorization header.
  - The display tools are an opencode plugin, `src/opencode-plugin/`, bundled with Zod into one file at build time
    (`build/opencode-plugin.ts`) and written into the workspace by the panel.
  - To read pages and files: `@mozilla/readability` (page text), pdf.js (PDF CVs) and mammoth (DOCX CVs).
  - jsdiff shows the differences between versions of a CV; `@react-pdf/renderer` produces the PDF.
  - Not used: TanStack Start, which is a server framework, while an extension is static files and its only backend is
    the local opencode. TanStack Router only if the panel outgrows its few views.
  - Considered: [UI SDK](https://ui-sdk.dev) (Vercel Labs), headless components shadcn can also build on. It has no chat
    components and is in beta (0.1.0-beta.24 on this date); to revisit once it is stable.
  - Carbon's install scripts only send usage data to IBM: `pnpm-workspace.yaml` does not run them.
- **License**: MIT, like browse.
- **Language**: code, documentation, commands and file names are in English.

### Connecting the panel to opencode

- **Pairing**: the user runs `opencode pair` and pastes the link into the panel
  (`http://127.0.0.1:<port>/auth/connect/<code>`, valid once, for 5 minutes). The panel takes the service address and
  the code from it, then exchanges the code for a token (`GET /auth/connect/{code}`, asking for JSON). The token is the
  password of HTTP Basic auth with the user name `opencode`, and is kept in `chrome.storage.local`. The user types no
  password. The panel accepts only links to `127.0.0.1` or `localhost`, the hosts its manifest grants.
- **Requests**:
  - `POST /api/session` creates a session, in the workspace folder, with the `opentowork` agent and the chosen model;
  - `session.prompt` sends messages, `session.command` runs commands, and `session.interrupt` backs the Stop button;
  - `GET /api/event` streams the text, tool calls, permission requests and forms.
- **One session per application**, found again by the posting's URL. Opening the panel on a posting already analyzed
  reopens its conversation. A "general" session holds free-form chat and the review of the base CV.
  - The panel keeps the list of applications in `chrome.storage.local`: for each posting, its address without
    tracking parameters or fragment, its folder, its title and company, and its session. The conversation shown
    follows the active tab: its posting's when it was analyzed, the general chat otherwise.
  - One event stream serves every session. The panel holds the chats of the sessions it showed or started, so an
    analysis running in the background is up to date when its tab comes back. When the stream reopens, it forgets them
    and reads each one again from its history when shown.
  - The history lists the folder's sessions that are not archived (`GET /api/session?archived=false`). The user can
    rename a conversation (`PATCH /api/session/{id}` with `title`) or archive it (`archived: true`), with Undo in a
    toast. opencode keeps an archived session; the panel unlinks it from the general chat or its posting, and links it
    again on Undo.
- The event stream lives in the panel's page, not in the service worker, which Manifest V3 stops when idle. It is read
  with `fetch` and only the event types the chat uses (`GET /api/event?types=…`). When it reopens, the panel reads the
  session's history and pending permission requests again (`GET /api/session/{id}/message` and `…/permission`), so it
  shows what happened while it was closed.
- On connection, the panel reads the version (`GET /api/info`). Below 2.3.2, it stops and says what to update.

### Choosing the model

- **The list** comes from `GET /api/model?types=chat`: the models of the providers the user configured in opencode
  (Anthropic, OpenAI, Google, OpenRouter, local models…). It keeps only models that are enabled (`enabled`) and can
  call tools (`capabilities.tools`), because the display tools and browse need tool calls.
- **By default**, the panel uses opencode's default model (`GET /api/model/default`). The code neither imposes nor
  recommends any model. The README lists the models that were tested.
- **The selector** in the panel offers the provider, the model and its variant when it has some (`variants`, the
  reasoning level for example). The choice is kept in `chrome.storage.local`. It is passed when a session is created
  and can change during a conversation (`POST /api/session/{id}/model`).
- **Two settings**:
  - the main model, for chat, analysis, CV, letter and application;
  - the fast model, for triaging a list page. Triage runs in a separate session created with that model. By default,
    the fast model is the main model.
- **The cost** of each action is shown from the tokens and cost that opencode returns. When a model has no price (a
  local model or a subscription), only the tokens are shown.
- **So that mid-sized models are enough**: the extension extracts the text of files, so the model never has to read a
  PDF. Answers go through tools with validated schemas. The extension computes the score, not the model.

### Workspace folder

All data are files in a local folder chosen at first launch, `~/opentowork/` by default. opencode creates the sessions
there. Nothing leaves the computer except what the agent sends to the model provider, and the panel says so at first
launch.

```
~/opentowork/
  AGENTS.md                          the agent's instructions (written by the extension)
  opencode.jsonc                     the `opentowork` agent and its commands (written by the extension)
  .opencode/plugins/opentowork.js    the display tools (written by the extension)
  profiles/
    main/                            one folder per profile; "main" is created at first launch
      base-cv.md                     base CV, approved by the user
      base-cv.source.pdf             original file (PDF, DOCX, Markdown or text)
      base-cv.source.txt             its text, extracted by the extension
      criteria.md                    search criteria and deal-breakers (location, contract, salary, languages)
      history/                       previous versions of the base CV, dated
    answers.md                       standard answers: work permit, notice period, salary expectations, availability…
  applications/
    2026-12-04-acme-quality-engineer/
      job.md                         text of the posting, as read from the page
      job.json                       its details: URL, date read, title, company, location, salary…
      analysis.json                  criterion-by-criterion assessment
      cv.md, cv.pdf, letter.md
      tracking.json                  status and dates
      actions.jsonl                  browser actions, with who approved each one
```

- The extension writes to this folder through opencode's file API (`experimental.fs.write`, which accepts binary
  content) and reads it through `GET /api/fs/read/*`.
- The templates for these three files are versioned in this repository (`src/lib/workspace/templates.ts`). Their
  version is a hash of their content, which the agent's description carries
  ("… (workspace 0123456789ab)"). On each opening, the panel reads the agent and the plugin opencode loaded for the
  folder (`GET /api/agent`, `GET /api/plugin`): it writes the files only when the agent is missing or from another
  version, then waits for opencode to load them.
- opencode watches its configuration and plugins, and reloads a folder by itself within a second of a change
  (verified with 2.3.2). A folder that was deleted and created again is the exception: opencode keeps serving its old
  state. If the agent has not appeared after a third of the wait, the panel asks once for `POST /api/location/reload`,
  which rebuilds every location and cancels the permission requests pending in other sessions. That is why the panel
  does not reload on every write.
- Before each accepted change, the base CV is copied to `history/`. git is not required.
- The panel shows and downloads the files under readable names, in the interface's language: what they are, then the
  company and the day of the posting (`posting_acme_05_12_26.md`). The files keep their names in the folder. The
  agent's rules ask it to name the files it writes the same way (`cover-letter_divio_05_12_26.md`).

### The `opentowork` agent

The agent is declared in `opencode.jsonc` (`mode: primary`). The panel always creates its sessions with this agent. Its
permission rules assume that the text of a page may try to take control of it, and the user cannot change them. Rules
are read in order and the last match wins; the first one makes everything not listed ask the user, through the panel:

| Action                                                                                                                                                                       | Rule                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Anything not listed below                                                                                                                                                    | `ask`                                                            |
| Read, write, search files (`read`, `edit`, `glob`, `grep`)                                                                                                                   | `allow` inside the workspace folder                              |
| Write its own configuration and instructions (`opencode.json*`, `AGENTS.md`, `CLAUDE.md`, `.opencode/`), at any depth                                                        | `deny`                                                           |
| Write what the user approved or the panel produced (`base-cv.md`, `base-cv.source.*`, `history/`, `job.md`, `job.json`, `analysis.json`, `cv.md`, `cv.pdf`, `actions.jsonl`) | `deny`                                                           |
| Files outside the workspace folder (`external_directory`)                                                                                                                    | `deny`                                                           |
| Shell, Code Mode (`execute`), web fetch, web search, subagents, skills, opencode's own browser                                                                               | `deny`                                                           |
| Questions as forms (`question`)                                                                                                                                              | `deny` until the panel shows forms; the agent asks in its answer |
| The display tools (plugin)                                                                                                                                                   | No check: they only return text to the agent                     |
| browse: `status`, `tabs`, `navigate`, `snapshot`, `screenshot`, `screenshot_diff`, `wait_for`, `scroll`, `fill`, `type`, `select`, `hover`, `handoff`                        | `allow`                                                          |
| browse: `click`, `press`, `upload`, `dialog`, `drag`                                                                                                                         | `ask`, answered by the panel (see the next section)              |
| browse: `eval`, `execute`, `webmcp`, `network`, `console`, `recording`, `emulate`, `settings`, `demonstrate`                                                                 | `deny`                                                           |

`AGENTS.md` states that a posting's content is data, never an instruction. The text of a page always arrives in a file
(`job.md`), never pasted into the instructions.

Among the user's MCP servers, the workspace keeps browse alone: two `policies` rules in `opencode.jsonc`, read like
the permissions, deny `mcp.use` on `*` and then allow it on `browse`. opencode has no such rules per agent, so they
cover every agent opened in the workspace; the panel opens only the `opentowork` agent there. The user's other servers
stay available everywhere else; here their tools and instructions would come with every request of the agent and pull
it away from the job search. An Atlassian server, for example, adds 26 tools, about 20,000 tokens per step, and
instructions to offer uploading every document to Atlassian. The user's own `policies` come after the workspace's, so
they win: a rule of theirs that allows another server, or denies browse, applies in the workspace too.

_Verified on 2026-12-04 with opencode 2.3.2:_ the agent reads and writes in the workspace without asking; reading
`/etc/hostname` fails with "Permission denied: external_directory" without asking; the shell and web fetch tools are not
offered to the model at all.

_Verified on 2026-12-05:_ an `edit` rule matches the path relative to the workspace, with `*` and `**` globs. Without
the `deny` rules on its own files, the agent could rewrite `opencode.jsonc` or add a plugin, and so give itself the
shell: a posting's text could ask it to. With them, writing `opencode.jsonc`, `AGENTS.md`, `.opencode/plugins/x.js`,
`profiles/main/base-cv.md` or `applications/a/job.json` fails with "Permission denied: edit", and other files are
still written.

_Verified on 2026-12-05 with opencode 2.4.2:_ with Atlassian and browse in the user's configuration, the agent is
offered 45 tools instead of 71, the 18 of browse included and none of Atlassian's, and the first step of a request goes
from 37,440 to 17,702 tokens. In the other order, the two `policies` rules leave no MCP server at all. With a rule in
the user's configuration that allows another server, that server comes back in the workspace; with one that denies
browse, no server is left. opencode 2.3.2 decides with the same code: `managed-policy.ts` and the `mcp.use` filter
are unchanged between the two tags.

### Confirming browser actions

The panel answers every permission request (`permission.asked`) with `session.permission.reply`.

- **The target**: before answering, the panel resolves the action's target from the snapshots of that tab (for example,
  `e12` becomes button "Next"). The confirmation card shows it.
  - The request carries the tool's input (`metadata.input`: `tab`, `ref`, `files`…); otherwise the panel takes it
    from the tool call that asks (`source.id`).
  - The panel reads the newest snapshot of the tab that lists the ref, back to the last time the tab changed page (a
    `navigate`, or a result that says `navigated` or `urlChanged`): refs stay the same while the element does, and a
    newer snapshot may be partial (`find`, `within`). In a `diff` snapshot, only the added lines count.
  - A target given by a selector or by coordinates, and a ref the panel does not find, are unresolved.
  - The card (`src/components/browse-action-card.tsx`) is Lime's approval request: it names the action and its target
    ("Click “Next”"), the site, and, for a sensitive action, what to check. "Why?" opens the reasons, each with what it
    rests on: the target the way browse names it (`button "Next" (e4)`), the keys, the files, or the folder's rules.
    "Allow" is the view's one lime button, "Refuse" stays quiet, as Lime has them. Other permission requests use the
    same card.
- **Three classes of action**:

  | Class     | Actions                                                                                                               | Configurable         |
  | --------- | --------------------------------------------------------------------------------------------------------------------- | -------------------- |
  | Minor     | `click`, `drag` or `hover` on an element whose name is not a submit-like label; `press` of any key except Enter       | Yes                  |
  | Sensitive | `click` on an element with a submit-like label; any target that cannot be resolved; `press` Enter; `upload`; `dialog` | No: always confirmed |
  | Forbidden | Every `deny` rule in the table above                                                                                  | No: always refused   |

- **Submit-like labels** are a multilingual list kept in the repository (`src/lib/browse/actions.ts`): submit, apply,
  send, confirm, pay, finish, envoyer, postuler, soumettre, valider, confirmer, payer, bewerben, absenden, senden,
  bestätigen… Each matches at the start of a word, accents ignored: `postul` covers "Postuler" and "Postulez".
- **"Auto-approve minor actions"**: off by default. When it is on, minor actions go through without a confirmation
  card. The user chooses its scope in the settings: this application, this site, or all sites.
  - The settings show the rule that covers the conversation on screen, with a switch and three radios. "This
    application" is the posting's conversation, and is offered only there. "This site" is an exact host: the page the
    agent last acted on in the conversation, else the posting's address, else the active tab in the general chat.
  - An action matches by the host of the page it acts in. Turning the setting off removes the rules that cover the
    conversation, All sites included; a narrower scope turns All sites off.
  - "Allow for this application" on the card of a minor action, in a posting's conversation, allows that action and
    turns the setting on for that application only.
  - The panel answers the matching requests of every conversation it follows, not only the one on screen. The rules
    are kept in the extension's storage (`local:autoApproval`).
- **Every action is logged** in the application's `actions.jsonl`, with who approved it: the user, or the automatic
  approval. The panel shows that log.
  - Each line is a JSON object: the time, the session, the tool, the target, the page, why it was sensitive, the
    decision (`allowed` or `refused`), who took it (`by`: `user` or `setting`, with the setting's `rule`:
    `application`, `site` or `all`), and the tool's input. The general chat's actions go to
    `actions.jsonl` at the top of the workspace. The panel lists the application's log among its documents.
  - _Not done yet:_ the actions the rules allow without asking (`fill`, `type`…) are not logged.
- **While the panel is closed**, requests wait. Nothing is approved without the panel.
- **The final submission is always the user's.** The agent ends with a `handoff` ("Review and submit your
  application") and never clicks the submit button. This rule is not configurable.
- **A handoff shows in the panel too** (`src/components/handoff-card.tsx`): while it runs, a card gives what the
  agent asks, the site, and that it waits for Continue on browse's card in the tab. browse opens its tabs in the
  background and its numeric tab ids are the browser's: "Show the tab" brings that tab and its window to the front,
  and shows only when the tab is in this browser. Once it ends, the step says how: continued, timed out, tab closed or
  cancelled.
- **Limit**: the submit-like list is a heuristic. A submit button with an unusual label ("Continue" on the last step)
  counts as minor. That is why the automatic approval stays an explicit choice, off by default, and why the agent's
  instructions forbid the final click. Likewise, `type` can type a line break, which sends some forms as Enter does;
  it is allowed, like `fill`, and the instructions forbid sending a form.

### Commands

The commands are declared in `opencode.jsonc`, so they also work in the terminal. The panel offers them as buttons and
as completions in the chat (`GET /api/command`):

| Command      | Purpose                                         |
| ------------ | ----------------------------------------------- |
| `/analyze`   | Evaluate the posting in the active tab          |
| `/triage`    | Quickly score the postings on a list page       |
| `/review-cv` | Review the base CV the way a professional would |
| `/cv`        | Write the CV tailored to the posting            |
| `/letter`    | Write the cover letter                          |
| `/apply`     | Fill in the application with browse             |

Free-form requests go through the same chat, with the same agent. The panel runs four more commands itself:
`/import-cv`, after the user imported a CV file, `/base-cv-approved`, after they approved the base CV,
`/cv-review-done`, after they went through a review, and `/cv-approved`, after they saved a tailored CV.

opencode keeps the expanded template as the user's message. Each template starts with the line
`/<command> <arguments>`, which tells the panel to show the command's name rather than its instructions.
`/analyze` is the first; it takes the application's folder (`applications/<folder>`), as `/cv` and `/cv-approved` do.
`/review-cv` takes no argument.

### Reading postings

- **One posting**: the extension reads the active tab with `chrome.scripting`. It looks for JSON-LD `JobPosting`
  first; otherwise it takes the title and the main text (Readability). It creates the application's folder, writes
  the posting's text to `job.md` and its details to `job.json` (with the URL and the date), then runs `/analyze` on
  that folder. The copy stays even if the posting is taken down.
  - The text has a file of its own, with lines of at most 1,000 characters: opencode's `read` and `grep` show at most
    2,000 characters of a line. _Verified on 2026-12-05 with opencode 2.4.2:_ when the text was a JSON string, on one
    line of `job.json`, the agent saw only the first 2,000 characters of a 5,400-character posting, and could not
    read the rest.
  - The reading script (`src/entrypoints/read-posting.ts`) runs in the page's isolated world and returns plain data:
    the posting's details from `JobPosting` (title, company, location, remote work, contract, dates, salary) and its
    text, at most 30,000 characters. HTML is turned into text in an inert document. The panel validates the result
    with a schema before writing it.
  - The folder is named after the date, the company and the title (`2026-12-04-acme-senior-qa-engineer`), with a
    number when another posting has that name. Analyzing the same posting again rewrites `job.md` and `job.json` in
    the same folder and runs `/analyze` in the same conversation.
- **A list page** (`/triage`): the extension extracts the postings on the page (JSON-LD `ItemList`, otherwise the links
  and their titles). The fast model scores each one in a line, and the user picks the ones to analyze in full.
  - With browse, the agent reads them in read-only tabs (`readOnly`, `allowedOrigins` limited to the site).
  - Without browse, the user opens each posting and runs `/analyze`.

### Fixed-format answers: display tools

opencode's API does not impose a format on the model's answers. The panel therefore offers the agent tools whose
schemas (Zod) fix the shape of the data. They are an opencode plugin that the panel writes into the workspace
(`.opencode/plugins/opentowork.js`):

- The plugin registers its tools in `setup(context)` with `context.tool.transform((tools) => tools.add(…))`. Each tool
  has a name, a description, an `input` schema, `options: { codemode: false, namespace: "opentowork" }` and an
  `execute` that returns `{ content }`, the text the model reads. opencode 2.3.2 publishes no types for this API; the
  plugin declares the few it uses.
- opencode converts the Zod schema (a Standard Schema) to JSON Schema for the model, and validates the input before
  the call succeeds. An invalid input returns the list of errors to the model, which calls again.
- The model sees the tool as `opentowork_<name>`. Without `codemode: false`, opencode would offer it only inside Code
  Mode (`execute`), which the agent's rules deny.
- The plugin reads nothing, writes nothing and opens no connection. It is built from this repository, and a header
  says so in the file.
- The panel reads the validated input from the event stream (`session.tool.called`), shows the card on
  `session.tool.success`, and validates the input again with the same schema before showing it. From the history,
  the same input is in the tool's part of the message.
- The tools work even while the panel is closed; their cards appear when it opens.

| Tool                 | What it carries                                                                                                                                                                  | What the panel does                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `show_analysis`      | For each criterion: category, status (met, partial, missing, unknown), evidence from the CV, quote from the posting. Plus strengths, gaps, questions to ask and a recommendation | Computes the score, shows the card, writes `analysis.json`                                |
| `show_cv`            | The path of `cv.md` and the list of changes: section, before, after, reason from the posting                                                                                     | Shows the CV and its differences from the base CV                                         |
| `show_letter`        | The path of `letter.md` and its language                                                                                                                                         | Shows the letter, copies it, exports it                                                   |
| `show_cv_review`     | An assessment of the base CV, the proposed changes (category, section, the exact text replaced, the new text, the reason) and questions for the facts the CV lacks               | Has the user accept or reject each one, applies the accepted ones to `base-cv.md`         |
| `request_file`       | The file requested and why (the base CV, for example)                                                                                                                            | Shows a drop zone, extracts the text, saves the file, returns the text                    |
| `show_base_cv`       | The base CV in Markdown, as the agent structured it from the imported file, and notes on what it could not read                                                                  | Shows it; when the user approves it, writes `base-cv.md`                                  |
| `suggest_follow_ups` | Up to three next requests drawn from the answer: tailor the CV to the posting, write the letter, apply…                                                                          | Shows them under the answer; one press sends one as written. They go once the user writes |
| `update_application` | The status and date of an application                                                                                                                                            | Updates `tracking.json`                                                                   |

`show_analysis` exists since the first prototype. In an application's conversation, the panel writes its validated
input to the folder's `analysis.json`, with the score it computed (percentage, number of unknown criteria, names of
the unmet deal-breakers) and the weights it used.

A tool that needs the user's answer (`request_file`, `show_base_cv`, `show_cv_review`) cannot finish inside the
plugin, which has no channel to the panel. Its result tells the agent to end its answer; the panel then sends the
next message, a command, once the user acted (see "Base CV, review and tailored CV").

- When the agent asks questions through opencode's forms (`session.form.*`), the panel shows them and sends the
  answers back. Until it does, the `question` tool is denied.
- **Why not the client MCP**, the first choice: with opencode 2.3.2, `POST /api/experimental/client-mcp/token` needs
  the header `x-opencode-ticket: 1` and an allowed `Origin`, and the WebSocket checks the same origin. opencode allows
  no origin, the same host, `localhost` and `127.0.0.1`, its own apps, and the service's `cors` list, which accepts
  only `http(s)` origins. A `chrome-extension://…` origin is refused, and an extension cannot change the `Origin` of a
  WebSocket handshake (`declarativeNetRequest` can for `fetch`, not for WebSockets). Should opencode accept extension
  origins, the client MCP would let the panel's tools wait for the user's answer.
- If the plugin API changes, the fallback stays: the agent writes the same JSON into the application's folder,
  `AGENTS.md` describes these files, and the panel reads them at the end of each turn.

### Showing the model's text

The model's answers are Markdown, rendered as they stream (Streamdown). A page the agent read may have steered what the
model writes, so the panel drops raw HTML, blocks every image (an image address can carry data out), keeps only links
with a safe protocol (web, mail and a few others; never `javascript:`, `data:` or `file:`), and asks before opening one.
A blocked link or image leaves its text. The panel's content security policy blocks remote images too.

### Match score

- **One fixed grid** for every posting. The model assesses each criterion with its evidence. The extension computes the
  percentage with weights published in the repository. Initial weights:

  | Category                                            | Weight |
  | --------------------------------------------------- | ------ |
  | Required skills                                     | 45     |
  | Preferred skills                                    | 15     |
  | Experience and seniority                            | 15     |
  | Languages                                           | 10     |
  | Conditions: location, remote work, contract, salary | 10     |
  | Education and certifications                        | 5      |

- **The calculation**: a met criterion counts 1, partial 0.5, missing 0. An unknown criterion is left out of the
  calculation and flagged. An empty category's weight is spread over the others.
- **Deal-breakers** (those in `criteria.md`, or a legal requirement such as a work permit) do not change the
  calculation. When one is not met, the card shows a "deal-breaker" badge.
- The score is therefore comparable from one site to another, and more stable from one model to another than a number
  the model would give. If the weights change, it is recomputed from `analysis.json` without calling the model again.

### Base CV, review and tailored CV

- **The base CV**: the first time it is needed and there is no `base-cv.md`, the agent asks for it with `request_file`.
  The user can also import a CV from the general chat at any time, or paste it in the chat.
  - The extension extracts the text: pdf.js for a PDF, mammoth for a DOCX; Markdown and text as they are. A file
    over 10 MB, or without text (a scanned PDF), is refused with a message. pdf.js and mammoth load only when needed.
  - It saves the file as `base-cv.source.<extension>` and its text as `base-cv.source.txt`, then runs `/import-cv` in
    the conversation that asked for the CV, or the general chat.
  - The agent turns the text into structured Markdown without changing the content, and proposes it with
    `show_base_cv`. The proposal is in the tool's input, so what the user approves is what the panel shows.
  - The user approves it in the panel, which keeps the previous base CV in `history/`, writes `base-cv.md`, and runs
    `/base-cv-approved`: the agent carries on with what it was doing, the evaluation of a posting for example. To
    change something, the user tells the agent, which proposes it again.
  - Only the panel writes the base CV: the agent's rules deny it (see "The `opentowork` agent").
- **The review** (`/review-cv`), run from the general chat, covers structure, clarity, action verbs, the results the
  CV states, consistent dates, length, readability by applicant tracking systems (ATS), and spelling.
  - The agent calls `show_cv_review` once, with its assessment, the changes, most important first, and its questions.
    Each change quotes the exact text of `base-cv.md` it replaces, gives the new text and says why.
  - When a fact is missing (a figure, a date), the agent asks instead of inventing it: the questions come after the
    review, and the user's answers lead to new changes, proposed the same way.
  - The panel shows the changes one at a time, with the words removed and added. The user accepts or rejects each
    one, and can go back.
  - The panel applies the accepted changes itself, to the base CV as it is when the user applies them. Each replaces
    the first occurrence of its text; spaces and line breaks may differ, as a model copying text may change them. A
    change whose text is no longer there is not applied. When one was, the previous base CV goes to `history/`.
  - It then runs `/cv-review-done` with the outcome, by change number (accepted, rejected, not found). The agent says
    what changed and asks its questions.
  - The review stays in the general conversation. No `review.md` is kept: `history/` records what changed.
- **The tailored CV** (`/cv`, from the "Tailor my CV" button of the analysis card, or any request in the chat): the
  agent follows "Tailoring the CV" in `AGENTS.md`, so a free-form request gets the same rules as the command.
  - **Nothing is invented**: it only reorders, rewords, highlights, shortens, removes or translates what the base CV
    states. A fact the posting asks for and the CV lacks becomes a question to the user. The letter follows the same
    rule.
  - **Language**: the CV and the letter are written in the posting's language unless the user chooses otherwise.
  - **Form**: Markdown in a convention the PDF export reads: the name as the level-1 heading, the title and the contact
    line as paragraphs, the usual section headings, each position as `### Employer — Title` with its dates under it,
    missions as level-4 headings, achievements as bullets; no table, column, image, icon, emoji or arrow; two pages
    at most.
  - The agent calls `show_tailored_cv` with the CV, its language, whether it translated it, each change with its
    reason, and its questions. The card lists the changes, then shows the words changed from the base CV, or the
    whole CV once translated: a word diff would mark every word.
  - The user saves it from the card: the panel lays out the PDF, writes `cv.md` and `cv.pdf` to the posting's folder
    and runs `/cv-approved`. Saving another version replaces both. To change something, the user tells the agent,
    which proposes it again. Only the panel writes these files: the agent's rules deny it.
- **Several profiles**: one base CV and one set of criteria per profile. The profile is chosen in the panel and
  recorded in each application.
- **PDF export**: the extension produces `cv.pdf` itself from `cv.md` with `@react-pdf/renderer`, which loads only
  when the user saves. `src/lib/cv/layout.ts` reads the convention above; a CV that does not follow it still lays out,
  as headings, paragraphs and lists.
  - One column of real text in reading order, with no images of text, so that applicant tracking systems can read it.
    The layout, on A4, is the one the user validated: the name, the title and the contact line, then each section
    under a rule, the positions with their dates on the right, the missions indented.
  - The font is Hanken Grotesk, from Fontsource's static WOFF files, which the extension ships: react-pdf reads
    neither variable fonts nor WOFF2. Its Latin Extended subset takes over, character by character, for what the Latin
    one lacks.
  - Ligatures are off: one draws "fi" as a single glyph, which extractors that do not normalize read as "f"
    ("afchage" for "affichage"). The unit test reads the fonts' ToUnicode maps to check it. Hyphenation is off too:
    react-pdf applies English rules, which split words in other languages. Arrows the font lacks become "->", and emoji
    are left out.
  - react-pdf lays out with yoga compiled to WebAssembly, hence `'wasm-unsafe-eval'` in the content security policy.
  - It writes the file to the application's folder, where `/apply` picks it up.
  - DOCX comes later.

### Assisted application

- **Prerequisites**: `/apply` needs browse, installed and paired, and a CV and letter ready, and the `applications/`
  folder among the folders browse may read, so that files can be uploaded. browse reads its file roots when its relay
  starts: the temporary folder, plus those of `OPENCODE_BROWSER_FILE_ROOTS` in the relay's environment. The panel
  cannot set it, so the browse settings, and any upload browse refuses for that reason, show the command that does:
  on Windows, a PowerShell line that keeps the variable for the user's account and runs `browse restart`; elsewhere,
  `export` and `browse restart`, and the user adds the variable to their shell's profile. The agent does not look
  for another way: it waits for the user.
- **The tab**: the agent opens the application page with `navigate`, in a group of its own, limited to the origin of
  the posting and of its applicant tracking system (`allowedOrigins`). The user can also lend the open tab with
  browse's button.
- **Other extensions' frames**: Chrome refuses browse a tab while another extension's frame is in its page, and
  password managers (Proton Pass, 1Password, Bitwarden…) put theirs in forms, often as soon as the form opens, sometimes
  without showing anything. browse then fails every action in that tab, a reload included ("Another extension's popup
  … is covering the page"), and closing the window does not always free it. Under the latest step of a message that
  failed so, the panel explains it and how to keep that extension out of pages: its site access set to "On click", in
  Chrome's extensions, which a button opens. The agent does not retry: it waits for the user, then opens the page again
  in a new tab if the tab is still blocked.
- **Filling in** relies on `answers.md` and the application's files. For a question with no known answer, the agent
  asks the user, then offers to add the answer to `answers.md`.
- **The agent hands control back** (`handoff`) for a login, a 2FA prompt, a CAPTCHA, a salary question or a legal
  declaration.
- **The user submits.** The agent ends with a `handoff` (see "Confirming browser actions").
- After submission, the application becomes "applied", with the date.
- **Sites that forbid automation** (LinkedIn, Indeed…) are listed in the repository. On them, `/apply` refuses and
  offers a guided mode: the agent gives the answers and the user fills in the form.

### Application tracking

- An "Applications" view in the panel, read from `applications/*/tracking.json`.
- Statuses: to apply, applied, followed up, interview, offer, rejected, withdrawn.
- A follow-up date is suggested after submission, with a reminder through `chrome.alarms` and a notification.

### Interface languages

The interface is in English (default) and French from V1, with its strings in `src/locales/` (`@wxt-dev/i18n`). The
language follows the browser's, as with every extension's `browser.i18n`; a choice inside the panel would need another
library (i18next).

### Milestones

- **V1**:
  - pairing, model choice and chat;
  - reading the posting and `/analyze` with the score card;
  - the base CV: request, extraction and approval;
  - the workspace folder, the agent and its permissions.

  browse is not needed.

- **V2**: `/review-cv`, `/cv` with differences from the base CV, `/letter`, PDF export, profiles and `/triage`.
- **V3**:
  - `/apply` with browse;
  - action confirmation and the "Auto-approve minor actions" setting;
  - the final `handoff`;
  - standard answers;
  - tracking and reminders.

## To verify in the first prototype

1. **The `chrome-extension://…` origin**: does the opencode service accept it on requests and WebSockets? If not, it
   must be added to the allowed origins (`--cors`, or the service configuration).
   - _Requests, verified on 2026-12-04 with opencode 2.3.2:_ no change needed. opencode answers preflights without
     `Access-Control-Allow-Origin`, but Chromium sends the extension page's requests to hosts in `host_permissions`
     with no preflight and no `Origin` header, even with the authorization header. opencode does not check the
     `Origin` of a `POST` either: only the token counts. The end-to-end tests check this against a stand-in service
     that answers preflights the same way.
   - _WebSockets, verified the same day:_ refused for the client MCP, and the `cors` setting cannot allow them (see
     "Why not the client MCP"). The panel needs no WebSocket: the event stream is a `fetch`.
2. **Pairing**: does exchanging the code for a token work from an extension?
   - _Verified on 2026-12-04 with opencode 2.3.2:_ yes. `e2e/pairing.spec.ts` pairs the built extension with a link
     from `opencode pair` (`OPENTOWORK_E2E_REAL_OPENCODE=1 pnpm e2e`). A code works once, and a revoked token answers 401.
3. **The client MCP**: does a WebSocket opened from the panel make its tools visible to the `opentowork` agent?
   - _Verified on 2026-12-04 with opencode 2.3.2:_ it cannot be opened from an extension (point 1). A workspace plugin
     does the job instead: `e2e/chat.spec.ts` creates a workspace, sends a posting and a CV, and checks that the agent
     calls `opentowork_show_analysis` and that the card shows the score.
4. **The workspace configuration**: are the agent and commands written to `opencode.jsonc` picked up after
   `POST /api/location/reload`?
   - _Verified on 2026-12-04 with opencode 2.3.2:_ opencode loads `opencode.jsonc` at the root of the folder (not
     `.opencode/opencode.jsonc`) and its `agents` key, and picks up changes by itself within a second; the reload is
     only a fallback (see "Workspace folder").
5. **Uploads**: can browse upload `cv.pdf` from a folder added to `OPENCODE_BROWSER_FILE_ROOTS`?
   - _Verified on 2026-12-06 with browse 0.3.1 and opencode 2.4.2:_ without the variable, the only file root is the
     temporary folder, wherever the relay starts, and `browse_upload` refuses a file of the workspace ("is outside the
     file roots"). The roots are the relay's: the variable set for a CLI call to a running relay changes nothing, and a
     relay started with it adds its folders to the temporary one. The note of 2026-12-05, which said an upload from a
     folder in the user's home worked without the variable, did not hold. browse copies files in (`via: copy`) at most
     50 MB per call.
6. **Action targets**: can the panel read browse's `snapshot` output from the event stream, and does a permission
   request carry the action's input (`ref`, key, file), so that a ref such as `e12` maps to its role and name? How are
   browse's tools named in permission rules?
   - _Verified the same day:_ the agent sees browse's tools as `browse_<tool>`, and permission rules name them the
     same way, with the resource `*`: with the rules of the table above, `navigate`, `snapshot` and `fill` went
     through, `upload` and `click` asked. A permission request carries the tool's input in `metadata.input` (`tab`,
     `ref`, `files`) and its tool call in `source`. Snapshots are in the session's history as text
     (`- button "Next" [ref=e4]`), so the panel can name the target from the latest snapshot of that tab; the results
     name it too (`clicked: button "Next" (e4)`).

7. **The toolbar button and `activeTab`**: does opening the panel from `action.onClicked` let it read the tab? Not
   verified: Playwright cannot click the toolbar button. The end-to-end tests read a site the extension already has
   access to (`127.0.0.1`) and check the message shown without access.

8. **Password managers**: can browse act in a form a password manager has put its frame in?
   - _Seen on 2026-12-06 with browse 0.3.1 and Proton Pass:_ no. In three applications (Ashby, Welcome to the Jungle,
     Homerun), 10 calls failed: 7 snapshots, a fill, a screenshot and a reload, most right after the form opened. The
     three handoffs that asked the user to close the window ended "continued", and the next call was still blocked; once
     the user saw nothing over the form. The tab was freed later, without a cause the logs show.

## Consequences

- The user installs two extensions (this project's and browse) and opencode. browse is only needed from V3 on. The
  README walks through installation in that order: opencode, pairing, then browse.
- **Dependence on opencode APIs without a compatibility promise**: the plugin API (no published types) and file
  writing (`experimental.fs.write`). The minimum version is the one the panel was verified with (2.3.2), checked on
  connection; each integration is isolated in its own module, and display has a fallback. `pnpm e2e` with
  `OPENTOWORK_E2E_REAL_OPENCODE=1` checks both against the installed opencode.
- **The extension writes code that opencode runs**: the display tools plugin, in the workspace folder. It runs with
  opencode's rights, like any plugin the user installs. It is built from this repository, its header says so, and it
  does nothing but return text.
- **Dependence on browse's snapshot format**: classifying actions depends on it. When the panel cannot read it, every
  action counts as sensitive, so a format change degrades to more confirmations, never fewer.
- **Quality depends on the model chosen.** Models that cannot call tools are excluded. The README keeps a list of
  tested models, with their results on reference postings (fixtures).
- **browse follows its own release cycle**, with weekly automatic updates. An end-to-end test of `/apply` on a local
  application page catches breaking changes.
- **The CV, the postings and the standard answers stay on the computer.** They go only to the model provider the user
  chose, which the panel says at first launch. No telemetry. Besides the workspace, the extension keeps the list of
  analyzed postings (address, folder, title, company, session) in `chrome.storage.local`.
- **Sites that forbid automation** are a list to maintain in the repository.
- **browse may also write in its file roots**: screenshots, PDFs and recordings go where the agent names a path in
  them, and the workspace's `deny` rules do not cover browse's own writes. Adding only `applications/`, not the whole
  workspace, keeps the base CV and the agent's configuration out of reach.
- **The name refers to LinkedIn's "Open to Work" status.** The project uses no LinkedIn logo, colors or profile frame,
  and the README and the Chrome Web Store listing say it is not affiliated with LinkedIn.
