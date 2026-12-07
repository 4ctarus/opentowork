# opentowork

A browser side panel that connects to the [opencode](https://opencode.ai) on your computer to evaluate job postings on
any site, tailor your CV and cover letter to them, and help you apply.

> **Status: early.** The panel pairs with opencode, prepares a workspace folder, reads the job posting in the active
> tab and has the opentowork agent evaluate it against your base CV, shown as a card with a match score. It imports
> your CV (PDF, Word, Markdown or text), has you approve it as your base CV, and reviews it the way a recruiter would,
> one change at a time, for you to accept or reject. It tailors your CV to a posting, in the posting's language, and
> saves it with the posting in Markdown and as a PDF that applicant tracking systems read. Each posting keeps its own
> conversation; a general chat takes any other request. Letters and assisted applications come next: see the
> [milestones](docs/decisions/0001-architecture.md#milestones).

opentowork is not affiliated with LinkedIn. The name is a nod to the "Open to Work" status.

## How it works

- **The extension** is only the side panel: it reads the posting on the page, shows the results and asks you before
  anything sensitive.
- **opencode** runs the agent, with the model provider you already use (Anthropic, OpenAI, Google, OpenRouter, a local
  model…). Your CV, the postings and your answers stay on your computer, in a folder of files, and go only to that
  provider.
- **[browse](https://github.com/anomalyco/browse)**, optional, lets the agent fill in application forms in your
  browser. The panel asks you before each click, key press, upload or dialog answer, and shows which element it is on.
  You always submit the application yourself. A password manager can block it on some forms: the panel then says which
  setting keeps it out.

The design and its reasons are in [decision 0001](docs/decisions/0001-architecture.md).

## Requirements

- A Chromium browser: Chrome, Edge, Brave, Arc, Vivaldi…
- [opencode](https://opencode.ai) 2.3.2 or later, with at least one model provider connected. opentowork lists only
  the models that can call tools.

## Try it from source

```sh
pnpm install
pnpm build
```

1. Open your browser's extensions page (`chrome://extensions`), turn on **Developer mode**, click **Load unpacked** and
   pick `.output/chrome-mv3`.
2. Click the opentowork button in the toolbar to open the side panel.
3. In a terminal, run `opencode pair` and paste the link it prints into the panel. A link works once, within 5 minutes.
4. Choose the workspace folder, `~/opentowork` by default. The panel writes three files there: `AGENTS.md`, the
   agent's instructions; `opencode.jsonc`, the `opentowork` agent, its permissions and its commands; and
   `.opencode/plugins/opentowork.js`, the tools that show results in the panel. opencode loads them by itself.
5. Open a job posting and click **Analyze the posting on …**, first among the suggestions under the chat. The panel
   may read a tab once you clicked the opentowork button in the toolbar while on it, or on every site if you allow it
   from the panel. It saves the posting to `applications/<date>-<company>-<title>/`, its text in `job.md` and its
   details in `job.json`, and runs `/analyze` on it.
6. The first time, the agent asks for your CV. Drop the file in the panel: it extracts the text, the agent structures
   it, and you approve the result, saved as `profiles/main/base-cv.md`. The agent then evaluates the posting.

`pnpm dev` starts a browser with the extension loaded and reloads it on every change.

## Development

| Command                | What it does                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `pnpm dev`             | Development build with live reload                                                    |
| `pnpm build`           | Production build in `.output/chrome-mv3`                                              |
| `pnpm zip`             | The zip to upload to the Chrome Web Store                                             |
| `pnpm check`           | Type check, lint, format check and unit tests                                         |
| `pnpm e2e`             | Builds, then runs the end-to-end tests in Chromium against a stand-in opencode        |
| `pnpm opencode:schema` | Refreshes `opencode/openapi.json` from your opencode and regenerates the client types |

To also run the end-to-end tests against the opencode installed on your computer: they pair with it through
`opencode pair`, create a workspace in a temporary folder, and ask the agent to evaluate postings, pasted and read
from a page, and to structure a CV, which uses your model provider. `OPENTOWORK_E2E_MODEL` picks the model; otherwise opencode's default.

```sh
OPENTOWORK_E2E_REAL_OPENCODE=1 OPENTOWORK_E2E_MODEL=anthropic/claude-sonnet-5-5 pnpm e2e
```

Contributor conventions are in [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)
