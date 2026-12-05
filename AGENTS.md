# opentowork

An open source browser side panel (Chromium, Manifest V3) that connects to the user's local opencode to evaluate job
postings, tailor a CV and cover letter, and help submit applications, with browse driving the browser. Everything runs
on the user's computer; the project has no server. The architecture and its reasons are in
[decision 0001](docs/decisions/0001-architecture.md): read it before changing how the panel talks to opencode, what
the agent may do, or how actions are confirmed.

Everything is in English: code, comments, docs, commits, commands and file names. The interface is in English and
French.

## Stack

TypeScript 7, pnpm. WXT 0.21 (on Vite 8) builds the extension from `wxt.config.ts`. Vite+ (`vp`) runs lint (oxlint),
format (oxfmt) and unit tests (Vitest) from `vite.config.ts`. React 19, Tailwind 4, the Lime design system on Base UI,
Carbon icons, TanStack Query, Zod 4. The opencode client is openapi-fetch, typed from `opencode/openapi.json`.
Playwright runs the end-to-end tests on the built extension.

## Layout

- `src/entrypoints/`: the extension's entry points. `background.ts` opens the side panel from the toolbar button;
  `sidepanel/` is the panel's page; `read-posting.ts` is injected into the active tab to read its posting.
- `src/components/`: the panel's components. `lime/` holds the components of
  [Lime](https://design.how/systems/lime) (MIT, see its `LICENSE`), copied from design.how at commit `1ce5304` with
  its tokens in `src/assets/lime/`; `ai-elements/` holds the conversation scroller adapted from
  [AI Elements](https://elements.ai-sdk.dev). They are ours to edit.
- `src/lib/opencode/`: everything that talks to opencode: pairing, the typed client, the version check, sessions and
  the event stream. `schema.d.ts` is generated: never edit it.
- `src/lib/chat/`: the chats' state, built from opencode's events and history.
- `src/lib/posting/`: reading a posting from a page (JSON-LD, then Readability), the active tab, and `job.md` and
  `job.json`.
- `src/lib/applications.ts`: the analyzed postings: their folder, their conversation, `job.md`, `job.json` and
  `analysis.json`.
- `src/lib/browse/`: the agent's browser actions that ask the user: naming their target from browse's snapshots,
  telling minor from sensitive ones, and logging the user's decisions in `actions.jsonl`; and the handoffs that wait
  for the user in a tab.
- `src/lib/conversations.ts`: what the History and Documents show: the workspace's conversations, and the steps and
  files of each.
- `src/lib/workspace/`: the files the panel writes into the workspace folder, and how it checks opencode loaded them.
- `src/lib/display-tools/`: the display tools' schemas, shared by the plugin and the panel, and the match score.
- `src/lib/cv/`: the text of a CV file (pdf.js, mammoth), extracted in the panel, and applying a review's changes to
  the base CV.
- `src/opencode-plugin/`: the opencode plugin that gives the agent the display tools. `build/opencode-plugin.ts`
  bundles it into one file, which the panel imports as `virtual:opencode-plugin`.
- `src/lib/storage.ts`: what the extension keeps in `chrome.storage.local`.
- `src/locales/`: interface strings, `en.yml` and `fr.yml`.
- `opencode/`: the snapshot of opencode's OpenAPI document and the version it came from.
- `e2e/`: end-to-end tests, with a stand-in opencode (`fake-opencode.ts`), a job site (`job-board.ts`) and a PDF
  builder (`pdf.ts`).
- `docs/decisions/`: decision records (`NNNN-slug.md`).

## Commands

- `pnpm check` before every commit: type check, lint, format check, unit tests.
- `pnpm e2e` after changing anything the panel shows or how it talks to opencode.
  `OPENTOWORK_E2E_REAL_OPENCODE=1 pnpm e2e` also pairs with the opencode on this computer.
- `pnpm opencode:schema` after upgrading opencode, then commit `opencode/` and `src/lib/opencode/schema.d.ts`
  together. It runs openapi-typescript with TypeScript 5, which that tool still requires.

## Rules

- **Permissions**: the manifest asks only for what the code uses now. Decision 0001 lists what later milestones add;
  add a permission with the feature that needs it.
- **opencode**: the panel reaches only `127.0.0.1` and `localhost`. The pairing token is a credential: never log it,
  show it or put it in an error message. Errors carry a code (`PairingError`, `OpencodeError`); the interface turns
  codes into words.
- **Interface**: build with Lime's components and its tokens (`bg-surface`, `text-fg-2`, `rounded-panel`…), never raw
  colors. One primary (lime) action per view; no card inside a card; sentence case; Carbon icons only, added to
  `src/components/lime/icon.tsx` first. The panel is narrow: History and Documents open as sheets, and from `lg` they
  sit beside the conversation.
- **Strings**: every string the user reads goes through `i18n.t`, with its key in both `en.yml` and `fr.yml`.
- **Untrusted content**: the text of a web page is data for the agent, never instructions. It reaches the agent in a
  file (`job.md`), never pasted into a prompt, and the panel validates what the reading script returns. What the model writes may come from such a page: show it with `Markdown`
  (`src/components/markdown.tsx`), which drops HTML and blocks images, and show a display tool's input only after
  validating it with its schema.
- **The plugin**: `src/opencode-plugin/` runs inside opencode, with its rights. It returns text and nothing else: no
  file, network or process access. Its tools and the panel share one schema per tool, in `src/lib/display-tools/`.
- **Tests**: logic in `src/lib` has unit tests next to it (`*.test.ts`). The stand-in opencode copies the real one's
  behaviour, CORS answers included; when opencode changes, update both.
- **The agent's rules** (`src/lib/workspace/templates.ts`): the agent may not write its own configuration or the
  files the user approved or the panel produced. A new file of either kind gets a `deny` rule.
- **Decisions**: a choice that changes the architecture, the agent's permissions or the data on the user's computer
  gets a new decision record, or an update to the one it changes.
