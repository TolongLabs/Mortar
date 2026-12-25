# Mortar AI

Mortar AI is advisory: a person confirms every proposal before it becomes confirmed case history. Mortar AI has two server-side engines: Jev (`packages/jev/`), which turns case state and messages into typed classifications and scores (`jev-latest` or a local proxy), and a chat model (`server/src/assistant/` and `server/src/documents/ai.ts`), which answers staff questions in Ask Mortar AI and backs up the document reader. The chat model is Google Gemini by default, or any OpenAI-compatible endpoint, such as a self-hosted model ([Provider](#provider)).

Contents:

1.  [Overview](#overview)
1.  [Jev integration](#jev-integration)
    1.  [Fan-out job specifications](#fan-out-job-specifications)
    1.  [Question design rules](#question-design-rules)
    1.  [Fallback and caching ladder](#fallback-and-caching-ladder)
    1.  [Local model proxy](#local-model-proxy)
1.  [Ask Mortar AI](#ask-mortar-ai)
    1.  [Provider](#provider)
    1.  [Analyses](#analyses)
    1.  [Projections and composed drawings](#projections-and-composed-drawings)
    1.  [Saved turns](#saved-turns)
    1.  [Today and the booking threads](#today-and-the-booking-threads)
    1.  [Read-only tools](#read-only-tools)
    1.  [Guardrails, budget and fallback](#guardrails-budget-and-fallback)
1.  [Document reading pipeline](#document-reading-pipeline)
    1.  [Text extraction](#text-extraction)
    1.  [Masking before the AI backup](#masking-before-the-ai-backup)
    1.  [Proposals, `decide()` and undo](#proposals-decide-and-undo)

## Overview

Both Mortar AI engines run only on the Bun server (`server/src/index.ts`), read access-scoped case data, and never write confirmed business state without human action (or, for deterministic script-read documents that pass all six sure-rule checks, a 24-hour undo window).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/mortar-ai-dark.svg" />
    <img src="../assets/diagrams/mortar-ai-light.svg" alt="What Mortar AI reads, proposes and leaves to a person. A pasted message goes to Jev, which answers typed questions and produces a proposal, a provisional event that awaits staff review; only when a person confirms it does it become a confirmed event that moves the stage. An uploaded document is extracted with IC and phone numbers masked, then decide() either applies a sure match with no AI used, which can be undone for 24 hours, or stops at a proposal. A staff question goes to Gemini through read-only tools and returns a cited answer that changes no record." width="100%" />
  </picture>
</p>

## Jev integration

`@mortar/jev` (`packages/jev/src/service.ts`) implements `JevService` over the TypeSafe SDK (`@typesafe-ai/sdk`, model `jev-latest`) or a local Anthropic-Messages-compatible proxy. Jev is a probabilistic reasoning engine: it reads structured state and text and emits typed Choice, Score and Noul probability distributions rather than free-form prose.

In `server/src/index.ts`, Jev starts in one of three modes:

- **TypeSafe API mode:** When `TYPESAFE_API_KEY` is set, `createJevService` calls the TypeSafe API directly.
- **Local proxy mode:** When `TYPESAFE_API_KEY` is unset and `JEV_PROXY_URL` is set, `createProxySystemOne` (`packages/jev/src/proxyClient.ts`) routes calls to the proxy using `JEV_PROXY_KEY` and `JEV_PROXY_MODEL` (default `gemini-3.5-flash-lite` via `||`), tracking the last failed live message in `jevLastError` for `GET /api/health`.
- **Cache-only mode:** When neither variable is set, `createJevService` skips live calls and serves only cached rows from `jev_answers` or neutral `unavailable` responses.

### Fan-out job specifications

Every Jev task dispatches one fan-out request (`packages/jev/src/jobs.ts`) containing a `state` object and multiple typed questions (`choice`, `score`, `noul`). Each job carries a `QUESTION_VERSION` integer (`extract: 2`, `next_action: 1`, `playbooks: 1`, `signals: 1`) that feeds the cache key.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/jev-fan-out-dark.svg" />
    <img src="../assets/diagrams/jev-fan-out-light.svg" alt="One message, one Jev fan-out. The message, the case summary and the question version form one request with three typed questions: the event kind as a choice, the document kind as a choice, and whether action is needed as a probability. The answers here are documents_requested, payslip and 0.96, and each is cached in jev_answers." width="100%" />
  </picture>
</p>

| Job name      | Execution   | State context supplied                                                                       | Target questions and primitives                                                                                                                                                                |
| ------------- | ----------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extract`     | Live-first  | Message body, `sender_role`, `sender_name`, `sent_at`, `caseState(summary)`                  | `event` (Choice: 9 event kinds or `no_update`), `document` (Choice: 6 `DocumentKind` values or `none`), `owner` (Choice: `OwnerRole` or `none`), `withdrawalRisk` (Noul), `needsAction` (Noul) |
| `next_action` | Live-first  | `caseState(summary)`, last 3 chronological messages                                          | `action` (Choice: 7 actions or `wait`), `owner` (Choice: `OwnerRole`), `urgency` (Score: 0 to 2)                                                                                               |
| `playbooks`   | Cache-first | `caseState(summary)`, current `blocker`, `query`, candidate playbooks from `searchPlaybooks` | `fit_<playbookId>` (Score: 0 = does not apply, 1 = partly applies, 2 = directly applies) per candidate                                                                                         |
| `signals`     | Cache-first | Buyer messages sorted by `sentAt` with `hours_since_previous_message` computed in code       | `responsiveness` (Score: 0 = unresponsive, 1 = slow, 2 = prompt), `hesitation` (Score: 0 = committed, 1 = some doubts, 2 = strong doubts)                                                      |

When `extract` returns anything other than `no_update` on an open booking, `proposalFromExtraction` (`packages/core/src/jev.ts`) converts it into a `provisional` `CaseEvent` (`source: 'jev'`, `reportedBy: 'Jev'`, `verifiedBy: null`) for staff review. A loan update goes only to the bank `bankOfMessage` (`packages/core/src/messageBank.ts`) finds: one named in the text, then the sender matched to the booking's bankers. Two banks named, a bank ruled out ("not Maybank"), a bank not on the booking, or a name and sender that disagree make it unclear. The server judges the booking as it stands after Jev has read the message. An unclear bank, or one that is no longer deciding, proposes nothing, nor does a decision while no bank is deciding, and the Timeline shows `noBankReason` with Record An Update. With one bank on the booking and none named, it goes to that bank. For `playbooks`, `playbookValidated` (`status === 'approved'` and non-empty `reviewer`) gates whether a playbook's action and limits are shown as validated guidance; draft playbooks remain illustrative.

### Question design rules

- **Self-contained criteria:** Question IDs are not relied on by the underlying model. Every prompt in `packages/jev/src/jobs.ts` carries its full definition, criteria and distinction rules (such as distinguishing an SPA signing from a booking form or Letter of Offer).
- **Explicit fallbacks:** Extraction Choice questions and the next-action action question include no-match options; the next-action owner question always selects one of `sales`, `sales_admin`, `loan_admin` or `legal`.
- **Confidence threshold:** Extractions below `JEV_REVIEW_THRESHOLD = 0.6` (`packages/core/src/jev.ts`) render a visible `"Needs Review"` tag in the UI.

### Fallback and caching ladder

`createJevService` (`packages/jev/src/service.ts`) runs a four-tier ladder backed by `DbJevCache` (`server/src/jev.ts`, reading and writing the `jev_answers` table):

```text
Request Dispatched
        │
        ▼
  [cacheFirst & exact hash hit?] ──Yes──► Return Cached (source: 'cache')
        │
       No (or live-first)
        │
        ▼
  [Client configured?] ──No──► [Exact / latest cache lookup] ──Miss──► Neutral (source: 'unavailable')
        │
       Yes
        │
        ▼
  Call Jev Live (timeout 3000 ms for SDK, 45000 ms for proxy)
   ├── Success ──► Write jev_answers ──► Return Live (source: 'live')
   └── Timeout / Error
           │
           ▼
     Check stale fallback / exact input_hash / latest subject answer
      ├── Exact hit ──► Return Cached (source: 'cache', stale: false)
      ├── Subject hit ──► Return Stale (source: 'cache', stale: true)
      └── Miss ──► Return Neutral (source: 'unavailable')
```

The optional `page` field gives the model the current Mortar page so it can resolve references such as "here" or "this booking". The prompt uses only the allow-listed name and, on the Case page, a booking ID the signed-in profile can access. Inaccessible IDs are silently discarded, and the assistant continues to use the same read-only tools for case facts.

- **Input hash:** `jevInputHash` (`packages/jev/src/hash.ts`) computes the SHA-256 hex digest of canonical sorted JSON for `{ kind, state, version }`.
- **Precomputed fixtures:** `bun run jev:precompute` writes `server/fixtures/jev-cache.json`, which `addDemoData` (`server/db/reset.ts`) loads into `jev_answers` with `source: 'precomputed'`.
- **Two sources of `stale: true`:** `DbJevCache` marks a response `stale: true` when the exact `input_hash` is absent and it falls back to the latest saved answer for the same `subject_id`. Separately, `GET /api/snapshot` (`server/src/app.ts`) serves the latest saved `next_action` and `signals` answers and recomputes today's input hash, setting `stale: true` if the case state changed after the answer was saved.

### Local model proxy

`createProxySystemOne` (`packages/jev/src/proxyClient.ts`) adapts any local Anthropic-Messages-compatible proxy (such as CLIProxyAPI) to the `systemOne` interface expected by `createJevService`, allowing Jev jobs to run without `TYPESAFE_API_KEY`:

- **Request and timeout:** Sends `POST {url}/v1/messages` with `x-api-key`, `anthropic-version: 2023-06-01`, `max_tokens: 4096`, and a default timeout of `45,000` ms (`DEFAULT_TIMEOUT_MS`).
- **Channel separation:** Developer-written framing, untrusted-data rules, and question criteria go in the `system` field. The serialized `state` (which contains verbatim buyer, banker, solicitor and staff messages) goes alone inside `<state>...</state>` in the `user` message so untrusted text never shares the instruction channel.
- **Validation and normalization:** Reads all `text` blocks (skipping `thinking` blocks), parses the JSON object, verifies every question key is present, discards unknown labels, clamps negatives to `0`, and renormalizes each probability distribution to sum to `1`. If a question's probabilities sum to `0` or less, it throws rather than defaulting to the first declared option, triggering `createJevService`'s cache and neutral fallbacks (`no_update` for `extract`).

## Ask Mortar AI

Ask Mortar AI (`server/src/assistant/index.ts`) handles `POST /api/assistant` and `POST /api/assistant/stream` (SSE events `tool_call`, `tool_result`, `block`, `action`, `delta`, `reset`, `answer`, `suggestions`, `saved` and `error`, see [Streaming](#streaming)). It calls the configured chat model through `callModel` (`server/src/assistant/model.ts`).

### Provider

`AI_PROVIDER`, read once at boot in `server/src/index.ts`, picks one of three adapters behind `callModel`. All receive the same system prompt, tool declarations (`TOOL_DECLARATIONS`) and conversation, in the shapes `model.ts` defines, and all serve Ask Mortar AI and the JSON callers: the update and wording assists, the emailed offer and the document AI backup.

| `AI_PROVIDER`       | Adapter                                                                                                     | Configured when                      | Settings                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| unset or `gemini`   | `callGemini` (`gemini.ts`): `generateContent`, key in `x-goog-api-key`                                      | A key is set                         | `AI_API_KEY` or `GEMINI_API_KEY`; `AI_MODEL` or `GEMINI_MODEL`, default `gemini-3.5-flash-lite` (`DEFAULT_GEMINI_MODEL`) |
| `anthropic`         | `callAnthropic` (`anthropic.ts`): `POST https://api.anthropic.com/v1/messages`, key in `x-api-key`          | A key is set                         | `ANTHROPIC_API_KEY`; `AI_MODEL`, default `claude-haiku-5-5` (`DEFAULT_ANTHROPIC_MODEL`)                                  |
| `openai-compatible` | `callOpenAiCompatible` (`openai.ts`): `POST {AI_BASE_URL}/chat/completions`, key as a bearer token when set | `AI_BASE_URL` and `AI_MODEL` are set | `AI_BASE_URL`, `AI_MODEL`, optional `AI_API_KEY`                                                                         |

- **Translation:** the OpenAI-compatible adapter sends tool declarations as `tools` of type `function` with `tool_choice: auto`, a model turn's calls as `tool_calls`, and each tool result as a `tool` message paired by order with its call's id. An image travels as a `data:` URL. JSON mode is `response_format: { type: 'json_object' }` with no tools. Tool arguments that are not a JSON object become no arguments, and the tool validates what it gets. A `content_filter` finish is treated as a blocked prompt.
- **Anthropic:** a model turn's calls become `tool_use` blocks and each result a `tool_result` paired by order. An image travels as a base64 block. Thinking is off and no `temperature` is sent, because the model refuses one. Each JSON caller passes its answer's JSON Schema, sent as `output_config.format`. A `refusal` stop is treated as a blocked prompt, and a tool call cut off by the token cap never runs.
- **Boot checks:** an unknown `AI_PROVIDER`, or an `AI_BASE_URL` that is not https (http only on `localhost`, `127.0.0.1` or `[::1]`) or carries a user name or password, stops the server with a message that never repeats the address.
- **Health:** `GET /api/health` reports `assistant` (whether a provider is configured) and `aiProvider` (`{ name, model }` or `null`). Settings System Status shows them on the Ask Mortar AI row. The key and the address are never reported.

### Streaming

`POST /api/assistant/stream` sends the answer as it is written. The `delta` events since the last `reset` join to exactly the `answer` in the final event, the cut-short line included, so a client may also ignore both and read `answer` alone. Every piece passes the answer gate (`createAnswerGate`, `server/src/assistant/answer-stream.ts`), with fresh gate state in each round.

- **Release:** text is held until a tool has returned in the question. From then on it is sent as it arrives. A round before any tool result, such as a question back to the person, is checked and sent when it ends.
- **Reset:** a tool call, a refusal, a model error or the deadline after some text sends `reset`. A tool call then continues, a refusal sends the usual no-answer text, and a failure sends `error`. A `reset` does not remove a block already emitted.
- **Saved:** `saved` follows once the turn is in its thread, so a page that could not read the thread knows which of its own turns a later read holds. A question the person stopped gets no event.
- **Suggestions:** After a finished streamed answer (never for a stopped, failed, cut-short or fallback answer, and never for `POST /api/assistant`, Slack, MCP or the WhatsApp agent), `generateSuggestions` (`server/src/assistant/suggestions.ts`) makes one small structured-output call (`maxTokens: 128`, 5-second deadline inside the request deadline), with the page the person is on or came from, for 1 to 3 short follow-up questions, written as plain sentences because the masker reads Title Case as names, masked with the turn's `mask`. Code checks each one for length (at most 10 words and 60 characters, where the model is asked for 7 words), trailing `?`, `createAnswerGate` restoration, no leftover placeholder or `hidden`, no booking outside the answer's citations, no buyer name token absent from the answer, and no repeat or duplicate. When none survive, it asks once more and otherwise sends nothing; there is no written fallback list. Failures log one fixed line and never delay or spoil `answer`.
- **First-view rows (`about`):** `POST /api/assistant/stream` accepts an optional `about` (`reading`, `next_step` or `bank_email`), parsed strictly in `guardrails.ts` and rejected on `POST /api/assistant`. `runAboutBlock` checks it against `scopeSnapshot` and returns one `404` when missing, inaccessible, not a message reading, or not currently offered by `flow.readyEmails`. It emits the block before calling the model: `reading` and `bank_email` carry ids only and never pass message or email text to the model or the store; `next_step` carries the dashboard's `nextAction` (with `tellContext`), `bookingJourney` steps, closure and stall wait. If the model fails or none is configured, the block stands with one plain sentence from the records and saves as `complete`.
- **Web-only blocks:** `server/src/assistant/blocks.ts` keeps web-only block tools outside `TOOL_DECLARATIONS` so MCP, Slack, `POST /api/assistant` and the WhatsApp agent are never offered them and refuse calls to them. On the stream route, `show_buyer_message({ bookingId })` builds a `buyer_message` block from `usualPapers` (`needed`) and `papersRequestDraft`; `show_booking_progress({ bookingId })` builds a `booking_progress` block from confirmed events (`progressFromKinds`, `STAGE_SEGMENTS`) and `usualPapers`; `show_forecast_chart({})` builds a `forecast_chart` block from `forecastInsights` (using `snapshot.forecastModel`) and `weeklySignings`; `show_analysis({ analysis })` builds an [`analysis`](#analyses) block; and `show_projection({ measure, months })` and `show_figures({ title, form, columns?, rows })` build the two [below](#projections-and-composed-drawings); and `show_diagram`, `show_document` and `show_what_if({ measure, months, change })` build the three [after them](#diagrams-documents-and-what-ifs). Every block but `figures`, `diagram` and `document` ignores extra arguments, reads scoped records only, and returns one plain factual line to the model. Drawings keep their figures as drawn with `drawnAt` and never recompute in the browser; when history does not support a forecast estimate, `forecast_chart` carries `supported: false` and no figures. At most three drawings appear per turn (`MAX_DRAWINGS`), with one document beside them, and only the first for a first-view row or a Forecast card's own question, whose drawing is the answer; a progress drawing and a buyer message for the same booking never both appear (the first call wins and the second is refused with one plain line), inaccessible bookings emit no block, and stopping a turn drops all blocks.
- **No words from the model:** beside a drawing the answer reads `Here is what the records show.`, never `NO_ANSWER`.
- **Providers:** only Anthropic streams. `callAnthropic` reads the Messages API's server-sent events when the caller passes `onText`. Gemini and the OpenAI-compatible client make one blocking call, and their text passes the gate as one piece. `POST /api/assistant`, Slack and the JSON callers never ask for a stream.
- **Stop:** when the client disconnects, the server aborts the model request, sends nothing more and cancels the question's pending proposals.
- **Proxies:** the response carries `cache-control: no-cache, no-transform` and `x-accel-buffering: no`, and each event is written on its own.

### Analyses

`analyse` (`packages/core/src/analyses.ts`) works out the analyses an answer can draw, from the functions the Forecast page reads:

| Analysis            | Figures                                                                                                    | Table                                                                           | Bars                                                       | Bookings behind it                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------- |
| `nearby_projects`   | `projectFigures` and `nearbyTakeaway` (`packages/core/src/forecastNearby.ts`)                              | Our project, then the nearby ones: price a sq ft, share sold, days to SPA       | Share of units sold                                        | Every signed booking still standing (`soldBookings`) |
| `second_bank`       | `secondBankScenario` over `forecastInsights` (`packages/core/src/sim/planning.ts`)                         | The five longest-waiting rejected bookings not sent to a second bank            | Of those sent: signed, cancelled or lapsed, and still open | Every booking sent to a second bank or not sent yet  |
| `nearby_bumiputera` | The demo bookings' Bumiputera mark, and `bumiputeraSold` in `packages/core/src/fixtures/nearbyProjects.ts` | Our project at 0 km, then the nearby ones within 5 km: Bumiputera units sold    | Bumiputera units sold                                      | Every signed booking still standing                  |
| `nearby_unit_types` | `ourUnitTypes` (`packages/core/src/forecastNearby.ts`), and each nearby project's `unitTypes`              | The fastest-selling unit type at each project, and how many sell a month        | Units of that type sold a month                            | Every signed booking still standing                  |
| `loans_by_bank`     | `bankQueues` (`packages/core/src/analyses.ts`), which the Loan Admin's Overview reads too                  | Each bank: the loans it has yet to decide, and its longest wait in working days | Loans waiting on each bank                                 | Every booking waiting on a bank                      |

- **A month's pace** of ours is the signed bookings of a type over the months from the first signed booking's date to the reference date, at least one month. A booking's type is the unit model in Settings nearest its price (`modelAt`), as `count_sales` reads it.
- **Which one:** the model passes only the name, and anything else it sends is ignored. A Forecast card's question (`FORECAST_CARD_QUESTIONS`, `packages/core/src/brain/cards.ts`), sent by its Ask button or pressed among the two Nearby Projects offers, draws its analysis before the model is called, so it never depends on the model's choice; the model writes the sentence above it.
- **A figure the records do not hold** is `null` and reads `No Data`, with no bar. `scopeSnapshot` sets `partial` on a snapshot that leaves bookings out. Our share sold is then unknown, and the basis says the counts are of the bookings the person can open. With no finished second-bank booking in view, the outcomes are unknown. Our Bumiputera count is unknown when no signed booking carries the mark, and both our Bumiputera count and our fastest unit type are unknown under `signedLeave`.
- **Without the model** `askBrain` answers every `FORECAST_CARD_QUESTIONS` question from the same functions: an analysis as its takeaway and its basis. `scopeSnapshot` sets `signedLeave` for Loan and Legal, whose bookings leave their view as they sign, so neither `askBrain` nor `get_forecast_summary` gives them a 30-day SPA rate, and `second_bank` gives them no outcome.
- **When the model fails** after an analysis is drawn, the drawing stays under `Here is what the records show.`, and the turn is saved as `complete`.
- **In a saved turn** the store has the analysis drawn again with its project and unit names scrubbed as staff-typed text, so no figure is ever read for private numbers.

### Projections and composed drawings

`projectPace` (`packages/core/src/projection.ts`) carries the past pace of SPA signings, new bookings or their value on for 1 to 12 whole months after the one under way.

- **Pace:** confirmed records known by the report date, over the days counted, so the month under way counts for the days it has had. The days counted are the last 180 at most. They start at the first booking, or for signings 30 days after it, when a first booking could have signed.
- **Range:** the pace, give or take how much past 30-day stretches differed, and never less than chance alone would scatter them. It grows with the square root of one plus the months ahead over the stretches counted. The total adds up the months as shown.
- **No projection:** under two stretches or 10 records, or under `signedLeave`, the model gets the reason and no block is drawn.
- **Dependencies:** every booking in view, since each one could move the pace.

`composeFigures` (`server/src/assistant/figures.ts`) draws what the model sets out as headline figures, bars, a line or a table, once each part passes:

- **Source:** a ledger of the masked results the record tools gave in earlier rounds of this question. Buyers' and bankers' messages, playbooks, other threads, the question and `show_figures` itself are no source.
- **Figure:** it must be in the ledger with the same unit. Digits of dates, IDs, units and day limits are no figures. Only a short amount, such as `RM 13.3m`, may round. A row that names a booking, a buyer, a unit, a month or a nearby project takes figures only from lines that name it too.
- **`calc`:** a sum, difference, average, share or change of figures in the ledger, worked out again and compared as far as it is written. No figure is used more often than the results gave it.
- **Words:** the title, headings, labels and cells pass the answer gate. A number, date or unit in them must be in the ledger, and a placeholder that is not a name refuses the drawing.
- **Shape:** each form has its own count of rows, bars and lines hold one unit and nothing below zero, and a line's months run forward.
- **Refusal:** one line says what is wrong and what to do. The web's cap is six rounds (`MAX_WEB_TOOL_ROUNDS`), so there is one to put it right.
- **Limit:** code cannot tell whether a label describes its figure rightly when it names none of the things above.

In a saved turn the words of a composed drawing are scrubbed like the answer, and its checked figures are kept as drawn.

### Diagrams, documents and what-ifs

The model says what is in a drawing or a document, and never writes markup, a position or a colour. `DiagramBlock` lays the parts out and draws the SVG in the browser.

- **Diagram:** `composeDiagram` (`server/src/assistant/diagram.ts`) takes one of five forms: `flow`, `lanes`, `timeline`, `map` and `matrix`. It checks that the parts join up, such as a decision with two labelled ways out, and gives every part an ID of its own.
- **Figures in a diagram:** a digit in any word must be in the same ledger as a composed drawing's, a number in words may be two to four, and words about a booking take figures only from lines that name it, or for several bookings, one of them. A playbook's figure counts only when `basis` is `playbooks`.
- **`basis`:** `records`, `playbooks`, `general` or `plan`, shown under the drawing. It is refused when nothing of that kind was looked up. A timeline that only looks ahead and names a day no result gave becomes a `plan`.
- **Document:** `composeDocument` (`server/src/assistant/document.ts`) takes an email, message, memo, report, checklist, agenda, minutes or procedure. Its words pass the answer gate. Its figures are not checked against the ledger, as in an answer's own words.
- **What-if:** `runWhatIf` (`server/src/assistant/what-if.ts`) takes `projectPace` and `changePace` (`packages/core/src/projection.ts`) with a change within `WHAT_IF_LIMITS`. The slider works the same function again in the browser, from the projection in the block.
- **A named shape:** when the question names one, such as a timeline or a memo, `shapeAsked` (`server/src/assistant/shape.ts`) adds a line that names the tool, and an answer that shows none is asked for once more. Otherwise a model repeats an earlier answer's words.
- **Changing one:** `lastShown` (`server/src/assistant/shown.ts`) gives the model the newest diagram and document among the turns it reads as history, masked as an earlier answer is, so "make that a swimlane" has something to change.
- **Saved turns:** the words of a diagram and a document are scrubbed like the answer. Edits a person makes to a document stay on the page and are not saved.

### Saved turns

`POST /api/assistant/stream` saves its turn when the body carries `save: true`. `POST /api/assistant`, Slack and MCP never save. The server writes the turn once, after the answer, to the thread it chose when the question started: the booking's thread when the request has a `bookingId`, else the profile's Today thread of the Malaysian day. A thread or booking deleted while the answer is written stays deleted.

- **State:** `complete`, `cut_short`, `stopped` (the person left mid-answer) or `failed`. A stopped or failed turn keeps the words the page held, with no citations, proposals or blocks. The one exception is a first-view row's drawing, which was whole before the model began: it is kept, and Try Again asks about that row again.
- **Dependencies:** the thread's and the page's booking, every booking a tool was asked about or returned, every booking behind an analysis or counted in a `get_forecast_summary` total, those the question names, proposals, and those of the earlier turns sent to the model.
- **History:** the model reads the saved thread's last 6 turns that have an answer and whose every booking the person may still open. The request's `history` is ignored.
- **Failure:** a thread that cannot be opened or written logs one fixed line and the answer is unaffected. A thread that cannot be opened sends no history.

### Today and the booking threads

A question asked in a saved Today thread is also offered three web-only tools (`server/src/assistant/threads.ts`, [ADR 0052](/docs/decisions/0052-today-asks-booking-threads.md)). A booking thread, an unsaved question, a first-view row, `POST /api/assistant`, Slack, MCP and the WhatsApp agent are never offered them.

| Tool                                  | What the model gets                                                                                                        | Bounds                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `list_threads()`                      | The person's booking threads, last used first: booking, buyer, unit, number of questions, the day last used, last question | 20 threads                                                |
| `read_thread({ bookingId })`          | The latest turns of one, with the day of each                                                                              | 6 turns, each question and answer cut to 2,000 characters |
| `ask_thread({ bookingId, question })` | The answer that booking's thread gave. The thread is started when there is none                                            | 3 threads for one question of the person, each asked once |

- **What a thread's turn rests on:** every booking Today had read when it asked, beside the thread's own, because the question can carry their facts. The people on them are hidden from the thread's model, and the turn is withheld once any of them is out of reach.
- **An asked thread** runs the flow of `POST /api/assistant` with its own saved turns as history, and the turn is saved there. It is offered only the tools in `TOOL_DECLARATIONS`: no thread tool, so the depth is one, no `propose_` tool and no drawing. Today proposes, on its own card. No follow-up questions are written for it.
- **Time:** threads asked in one round run side by side. A question that asks one has 45 s in all in place of 30 s, inside the browser's 60 s. Each thread has at most 20 s and ends 10 s before that deadline, so Today can still write (`threadTimes`). Every other question keeps 30 s. Stop on Today aborts its threads.
- **Allowance:** each asked thread counts towards the server's 300 a day, because it costs what a question costs. It does not count towards the address's 8 a minute, because the person asked once. With none left, that thread is not asked and Today still answers.
- **Access:** `canAccessBooking` is checked when a thread is listed, read or asked, and again when its answer is in. A withheld turn is told to the model only as not shown. Every booking behind what was read or answered becomes a dependency of Today's turn.
- **Privacy:** thread text passes the turn's `mask` before it is cut, and is fenced as untrusted data. The question the model writes passes the answer gate, because the person sees it.
- **Failure:** a thread that fails costs only its own card. When Today's own answer then fails and a thread has answered, the cards stand under `Here is what your threads answered.`
- **Block:** each asked thread is a `thread_ask` block `{ kind, bookingId, question, answer, status, drawnAt }`, streamed once as `waiting` and again as `answered` or `failed` for the same booking. Only the second is saved, scrubbed as an answer is. It does not count as a drawing.

### Read-only tools

Every tool in `server/src/assistant/tools.ts` starts by calling `scopeSnapshot(await db.snapshot(), profile)` (`packages/core/src/profiles.ts`), so Ask Mortar AI can read only bookings the caller's signed session profile may open. None of the tools writes to the database:

| Tool                   | Purpose and behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                      | Output caps                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `find_bookings`        | Filters accessible cases by `text` (unit, project, buyer, owners, law firm, banks), `waitingOn` (`buyer`, `bank`, `solicitor`, `developer`), `stage`, `stalled` and `minDaysStalled`                                                                                                                                                                                                                                                                       | Default 6, max 12 (`RESULT_LIMIT`)  |
| `get_case`             | Returns one booking's summary, owners, outstanding documents, bank applications, financing risk, confirmed events, open tasks and messages; wraps the output and message bodies in untrusted-data fences                                                                                                                                                                                                                                                   | Up to 8 events, 3 messages          |
| `get_my_queue`         | Lists the bookings to act on today, open tasks and proposals waiting for confirmation (newest proposals first) for the caller's desk, in the order of the desk's own screen. The Manager can select a desk; with `manager` or no `desk` the bookings are the overdue cases with no standing follow-up, most overdue first (`overdueCases` in `packages/core/src/manager.ts`), as on the Manager's cards, and the tasks and proposals are the whole team's. | Default 8, max 12 (`RESULT_LIMIT`)  |
| `get_forecast_summary` | Runs `forecastInsights` (`packages/core/src/sim/insights.ts`) over the scoped snapshot (using `snapshot.forecastModel` where present) for outlook, approvals, appointments, waiting groups, turnaround, exits and second-bank outcomes                                                                                                                                                                                                                     | Up to 12 booking references         |
| `search_playbooks`     | Runs `searchPlaybooks` (`packages/core/src/jev.ts`) over `snapshot.playbooks`; exposes `reviewer`, `action`, `rationale` and `limits` only when `playbookValidated` passes, otherwise marks the entry illustrative and unreviewed                                                                                                                                                                                                                          | Default 3, max 3 (`PLAYBOOK_LIMIT`) |

For `find_bookings`, `minDaysStalled` matches stalled cases with more than that many days since the last update. Stalled searches show the longest time without an update first, with higher price first on ties. Other searches show the highest price first.

### Guardrails, budget and fallback

- **Input validation (`server/src/assistant/guardrails.ts`):** `readAssistantRequest` requires a non-empty `question` of at most `1,000` characters (`MAX_QUESTION_CHARS`), a valid `persona`, an optional `bookingId` matching `/^bk-\d{3,6}$/i` (authorized via `canAccess`, returning `404` if inaccessible), `history` truncated to the latest `6` turns (`MAX_HISTORY_TURNS`, max `1,000` chars per question; an earlier answer is masked, then shortened to `2,000` chars for the model), and an optional `image` (`image/png`, `image/jpeg` or `image/webp`, decoded size up to `4` MB).
- **Rate limits (`RateLimiter`):** Enforces two in-memory limits in order, returning `429` on breach: `300` requests per day per server instance (`REQUESTS_PER_DAY`) first, then `8` requests per minute per client IP (`REQUESTS_PER_MINUTE`, using `cf-connecting-ip` or the first `x-forwarded-for` entry). A thread Today asks counts only towards the day.
- **Timeout and tool rounds:** A single `30,000` ms (`ASSISTANT_TIMEOUT_MS`) `AbortController` (45,000 ms for a question that [asks booking threads](#today-and-the-booking-threads)) covers the entire request across up to `4` tool rounds (`MAX_TOOL_ROUNDS`), or `6` on the web stream (`MAX_WEB_TOOL_ROUNDS`), and aborts immediately if the HTTP caller disconnects. Reaching the round cap without a final text response returns `NO_ANSWER` (`"Mortar's data does not hold the answer to that..."`). An answer that says a proposal is waiting when the question made none is taken back and the model is asked once more, with two calls beyond the cap for the tool and its sentence; a second such claim returns the no-answer text.
- **Prompt fencing and citation grounding:** `systemPrompt` (`server/src/assistant/prompt.ts`) frames the caller's desk, requires tool lookup before stating facts, caps answers at roughly 150 words of plain text, forbids credit, loan or legal decisions, and instructs the model to treat fenced message bodies as untrusted data. The stream route has its own prompt (`webPrompt`), which keeps those limits and lets the model reason, project, plan, draft and use general knowledge marked as general, in up to about 350 words with short lists, tables and bold; its earlier answers are shortened to `3,000` chars. `createAnswerGate` (`server/src/assistant/answer-stream.ts`) replaces any booking ID with `[unavailable booking]` unless a tool returned it or it is one the person may access that the page, the question's buyer or an earlier answer named. API keys, images and message bodies are never logged.
- **Fallback:** When no provider is configured, `POST /api/assistant` and `/api/assistant/stream` return `503` `{ fallback: true }`; on a model timeout or error, `POST /api/assistant` returns `503` via `modelErrorResponse`. The frontend `AskPanel` (`frontend/src/components/brain/AskPanel.tsx`) falls back client-side to `askBrain` (`packages/core/src/brain/index.ts`), which matches scripted `ASK_QUESTIONS` via MiniSearch with a `0.5` content-word coverage threshold (`MIN_COVERAGE`).

## Document reading pipeline

`POST /api/documents` (`server/src/documents/routes.ts`) accepts a single multipart `file` up to `15` MiB (`MAX_FILE_BYTES`), verifies its magic bytes (`pdf`, `jpeg`, `png`, or `docx` containing `word/document.xml`) and file extension, deduplicates by SHA-256 against accessible linked documents, stores the bytes in `document_files`, and invokes `createDocumentPipeline` (`server/src/documents/pipeline.ts`).

### Text extraction

`extractText` (`server/src/documents/extract.ts`) enforces a `60,000` ms (`EXTRACT_TIMEOUT_MS`) deadline:

- **PDF (`pdf-text` or `ocr`):** Reads text per page with `unpdf`. Any page with fewer than `20` characters (`SCANNED_PAGE_CHARS`) is treated as a scan: up to `10` scanned pages (`MAX_OCR_PAGES`) are rendered at scale 2 with `@napi-rs/canvas` and passed to local `tesseract.js`.
- **Images (`ocr`):** JPEG and PNG files run through `tesseract.js` using local English and Malay trained data (`eng` and `msa` in `server/tessdata`, never fetched over the network), serialized through a 2-job queue (`MAX_OCR_JOBS = 2`).
- **Word (`docx`):** Inspects the zip central directory first to reject archives unpacking past `50` MiB (`DOCX_MAX_UNCOMPRESSED`), then extracts raw text with `mammoth`.

### Masking before the AI backup

`readDocument` (`packages/core/src/documents/read.ts`) runs deterministic pattern extraction first, identifying `ics` (normalizing `O`/`0` and `I`/`l`/`1` OCR swaps), `name`, `unit`, `docType` (10 document types, requiring signed wording for `signed_spa` and `loan_agreement_signed`, and none that says a signature is missing), `bank`, `dates` and `appointmentDate`.

With a provider configured, the AI backup runs when either the high-confidence document type or a high-confidence IC is missing, and `createDocumentPipeline` calls `askDocumentAi` (`server/src/documents/ai.ts`, `15,000` ms `AI_TIMEOUT_MS`, JSON mode). Before calling the model, `maskForAi` (`server/src/documents/mask.ts`) scrubs personal data:

- **Known booking values:** Replaces buyer names (and 2-word sub-phrases), ICs and phone numbers from the uploader's accessible bookings (`visibleFor`) with indexed placeholders (`[NAME_1]`, `[IC_1]`, `[PHONE_1]`).
- **Pattern scrubbing:** Replaces emails (`EMAIL`), 12-digit ICs with OCR swaps (`IC`), Malaysian mobile and landline numbers (`PHONE`), `RM`/`MYR` amounts (`AMOUNT`), labelled or street/postcode addresses (`ADDR`), labelled account/EPF/tax/loan/reference numbers (`ACCOUNT`, `REF`), labelled, titled or connector-linked names (`NAME`), non-vocabulary capitalized word runs (`NAME`), and 5+ digit runs (`REF`).
- **Bounds and re-hydration:** Truncates masked text to `4,000` characters (`MAX_MASKED_CHARS`) without splitting a placeholder token, fences it in `<doc>...</doc>`, and keeps the placeholder map in server memory only. `askDocumentAi` accepts only placeholders it issued (plus `unit` and `bank` strings that appear in the masked text), returning every field as `low` confidence. `withAi` fills only gaps left by `readDocument`, and the pipeline drops an AI answer of a signed agreement when the text says a signature is missing (`saysNotSigned`).

### Proposals, `decide()` and undo

`decide(reading, visible, { persona, ai })` (`packages/core/src/documents/decide.ts`) matches the extracted IC against the uploader's accessible bookings (`visible`), validates `docType`, derives the event draft, and enforces `caseRuleProblem`, `signedSpaProblem` (`packages/core/src/caseRules.ts`) and duplicate-event checks.

- **Automatic updates (`outcome: 'auto'`):** Permitted only when all six sure-rule conditions hold: one accessible booking matches the IC with high confidence; `docType` is high confidence; no case rule or duplicate blocks the event; `ai` is `false`; the case is open for that track (`!isClosed` and either `track === 'loan'` or `!spaSigned`); and any extracted buyer name or unit matches the booking.
- **Always a person:** a `loan_approved` draft carries the reason `A person confirms every loan approval.`, a `spa_signed` draft carries `A person confirms every SPA signing.`, a paper read again after waiting for an earlier step (`kept: true`) carries `This paper was kept from earlier, so a person must check it.`, and a file with an IC other than the buyer's or more than one distinct labelled name carries `This file may hold more than one person's papers.` Each is a reason, so the outcome is a proposal. A file that is kept waits as `outcome: 'waiting'` and is read again with `kept: true` once its step is recorded: a loan agreement kept for the SPA waits until a person confirms the signing.
- **Proposals (`outcome: 'proposal'`):** A proposal requires a unique accessible booking, a high-confidence document type and a complete event that passes case, SPA and duplicate checks; AI assistance, unclear IC, post-SPA track closure or mismatched name or unit then caps it at `proposal`, and failed prerequisites return `no_match`. `decide` writes the `provisional` event (`source: 'document'`, `verifiedBy: null`) for human review.
- **Row-locked recheck and 24-hour undo:** `attachDocumentEvent` (`server/db/documents.ts`) locks the booking and document rows and re-runs `decide` against fresh database state (`ai` stays true only when AI was used; a separate `capped` flag turns any automatic result of a recheck into a proposal when the first decision was a proposal or AI was used, so it can never upgrade under the lock). Automatic updates can be undone within 24 hours via `POST /api/documents/:id/undo` (`canUndo` in `packages/core/src/documents/undo.ts`) if still `confirmed` and no later confirmed event on the same track (or dependent close-out) relies on it, marking the event `superseded` and writing an `event_reviews` row.
