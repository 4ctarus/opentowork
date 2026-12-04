# opentowork

A browser side panel that connects to the [opencode](https://opencode.ai) on your computer to evaluate job postings on
any site, tailor your CV and cover letter to them, and help you apply.

> **Status: early.** The panel pairs with opencode and lets you choose the model. Analysis, CVs, letters and assisted
> applications come next: see the [milestones](docs/decisions/0001-architecture.md#milestones).

opentowork is not affiliated with LinkedIn. The name is a nod to the "Open to Work" status.

## How it works

- **The extension** is only the side panel: it reads the posting on the page, shows the results and asks you before
  anything sensitive.
- **opencode** runs the agent, with the model provider you already use (Anthropic, OpenAI, Google, OpenRouter, a local
  model…). Your CV, the postings and your answers stay on your computer, in a folder of files, and go only to that
  provider.
- **[browse](https://github.com/anomalyco/browse)**, optional, lets the agent fill in application forms in your
  browser. You always submit the application yourself.

The design and its reasons are in [decision 0001](docs/decisions/0001-architecture.md).

## Requirements

- A Chromium browser: Chrome, Edge, Brave, Arc, Vivaldi…
- [opencode](https://opencode.ai) 2.3 or later, with at least one model provider connected. opentowork lists only the
  models that can call tools.

## Try it from source

```sh
pnpm install
pnpm build
```

1. Open your browser's extensions page (`chrome://extensions`), turn on **Developer mode**, click **Load unpacked** and
   pick `.output/chrome-mv3`.
2. Click the opentowork button in the toolbar to open the side panel.
3. In a terminal, run `opencode pair` and paste the link it prints into the panel. A link works once, within 5 minutes.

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

To also run the end-to-end test against the opencode installed on your computer, which pairs with it through
`opencode pair`:

```sh
OPENTOWORK_E2E_REAL_OPENCODE=1 pnpm e2e
```

Contributor conventions are in [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)
