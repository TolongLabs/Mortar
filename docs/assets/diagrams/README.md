# Diagrams

Every architecture and flow diagram in the docs is an SVG pair, one per GitHub theme, embedded with `<picture>` so it follows the reader's light or dark setting.

Contents:

1.  [Files](#files)
1.  [Sources and styling](#sources-and-styling)
1.  [Changing a diagram](#changing-a-diagram)
1.  [Embedding one](#embedding-one)

## Files

| File                        | Shows                                                    | Used in                                                                   |
| --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------- |
| `system-overview-*.svg`     | The browser, the Bun server, its access gates and models | `README.md`, `docs/architecture/README.md`, `docs/architecture/system.md` |
| `booking-journey-*.svg`     | A booking from deposit to signed SPA, by desk            | `README.md`                                                               |
| `mortar-ai-*.svg`           | What Mortar AI reads, proposes and leaves to a person    | `docs/architecture/mortar-ai.md`                                          |
| `jev-fan-out-*.svg`         | One message as one Jev request with typed questions      | `docs/architecture/mortar-ai.md`                                          |
| `message-triage-*.svg`      | A pasted message becoming a confirmed update             | `docs/PRODUCT.md`                                                         |
| `access-and-session-*.svg`  | How a request gets only its profile's bookings           | `docs/architecture/security-privacy.md`                                   |
| `event-lifecycle-*.svg`     | Provisional, confirmed, disputed and superseded events   | `docs/architecture/data.md`                                               |
| `simulation-pipeline-*.svg` | How the demo bookings are generated                      | `docs/architecture/simulation.md`                                         |
| `financing-risk-*.svg`      | How a booking's financing risk is scored                 | `docs/architecture/financing-risk.md`                                     |
| `deploy-pipeline-*.svg`     | How a change reaches the live demo                       | `docs/architecture/deploy-ci.md`                                          |

## Sources and styling

- **Sources:** `src/<name>.<type>.json` are [Archify](https://github.com/tt-a1i/archify) candidates. The type in the file name is the Archify diagram type: `architecture`, `workflow`, `dataflow`, `sequence` or `lifecycle`.
- **Styling:** `scripts/diagrams/render.mjs` re-skins Archify's export with the tokens in [`docs/DESIGN.md`](/docs/DESIGN.md). Ink and paper carry the ground, the text and the server. Colour comes only from the status tones: info blue for the browser, warning amber for third parties, danger red for access gates and a person's decision, positive green for a healthy result. Geist and Geist Mono are embedded, so the SVG renders the same everywhere.
- **Words:** a node's label is a name from the code or the glossary, and its sublabel is at most about 20 characters. The picture's `alt` text tells the whole diagram in sentences.

## Changing a diagram

1. Edit `src/<name>.<type>.json`, or add a new one.
2. Install what the script needs outside the repository, once: Archify as an agent skill, and a tools folder with `bun add --cwd ~/.cache/mortar-diagrams playwright-core@1.65.0 @fontsource-variable/geist @fontsource-variable/geist-mono`.
3. Render both themes from the repo root:

   ```sh
   ARCHIFY=<archify>/bin/archify.mjs node scripts/diagrams/render.mjs <name>
   ```

   Set `CHROME_PATH` to a Chromium binary when `playwright-core` cannot find its own. Archify checks the source first: a non-zero exit names the node, label or route to fix.

4. Open both SVGs and look at them before committing. Update the table above and the `alt` text where the diagram is embedded.

## Embedding one

Keep the `<picture>` pattern and a full alt text, centred. From a file in `docs/architecture/`:

```html
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/system-overview-dark.svg" />
    <img src="../assets/diagrams/system-overview-light.svg" alt="..." width="100%" />
  </picture>
</p>
```
