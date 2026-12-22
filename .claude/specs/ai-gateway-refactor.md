# AI Gateway Refactor

Each place in Mortar that calls a model wires its own masking, and two pending fixes (#681, #682) repair callers that forgot. Put every model call behind one server gateway that always masks, so no caller can forget again. #683, the third fix, improves the masker itself, which a gateway alone would not have caught.

This is a subspec of [Second Interview Refinement Pass](second-interview-refinement.md) under #656. Its decisions, build rules and merge order apply.

Contents:

1.  [Gate](#gate)
1.  [Today](#today)
1.  [Target](#target)
1.  [The Check That Proves It](#the-check-that-proves-it)
1.  [Steps](#steps)
1.  [Principal For Every Door](#principal-for-every-door)
1.  [Risks And Rollback](#risks-and-rollback)
1.  [Must Not Change](#must-not-change)
1.  [Out Of Scope](#out-of-scope)
1.  [Decision Record](#decision-record)

## Gate

Start only when all four conditions hold.

1.  [W5](second-interview-refinement.md#w5-the-live-run-661) passed. Check #661 for five full live walks in a row. Every answer met W5's time limits. No paper went to the wrong place. No answer crossed its group's scope. The bot spoke only when allowed. One failure restarts the count. A recording does not count.
1.  [W6](second-interview-refinement.md#w6-mortar-ai-first-713) has merged. Sign-in opens Mortar AI and the dashboard switch keeps the chat.
1.  [W8](second-interview-refinement.md#w8-scoped-read-keys-715) has merged. Both scoped read keys work.
1.  [W12](second-interview-refinement.md#w12-mortar-ai-on-claude-haiku-720) has merged, so the native `anthropic` provider exists to carry forward.

If the gate is still closed when the full walk is recorded, defer the refactor until after the interview on Monday 28 December. Never delay the walk for this work.

**Waits for W13.** The chat page (#751) streams answers, stops them and saves chats on the server, and it changes the same provider clients, masking and tool loop. Revise this plan to keep all three before step 1. "Keep W6 history in the browser" no longer holds.

**Stop rule.** No G1 pull request merges after the recorded walk. Unmerged steps wait until after 28 December. Step 6 (Ask's switch) never merges before the interview without a full repeat walk after it.

The [merge order](second-interview-refinement.md#merge-order) puts #683 first, then #681 and #682 with the parent's fixes. All three land before this work.

## Today

This table covers the code before those merges and W12. `server/src/index.ts` reads `AI_PROVIDER` at boot. `server/src/app.ts` supplies one chat target to five files that call `callModel`. One file serves two purposes. Slack shares Ask's loop. Jev has its own clients.

| File                                                                                                | Purpose                                                                       | Provider                                                     | Mask before sending                                                                                             | On failure                                                                                                                           | Tests                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/src/assistant/model.ts`, `server/src/assistant/gemini.ts`, `server/src/assistant/openai.ts` | Pick a target and send one turn                                               | `gemini` by default or `openai-compatible` via `AI_PROVIDER` | None in the adapters                                                                                            | Bad provider or unsafe base URL stops boot. Missing settings give no target. Request errors throw                                    | `server/src/assistant/__tests__/model.test.ts`                                                                                                      |
| `server/src/assistant/index.ts`, `server/src/assistant/tools.ts`                                    | Ask Mortar AI by POST or stream                                               | Chat target, up to four rounds in 30 s                       | None on question, history, image or tool results. Tools scope reads and fence messages                          | No target gives 503 `{ fallback: true }`. Call errors give 503 or a stream error. Empty answers and the round cap give a fixed reply | `server/src/assistant/__tests__/assistant.test.ts`, `server/src/__tests__/app.test.ts`                                                              |
| `server/src/slack.ts`                                                                               | Ask as Mortar through `answerAs`                                              | Same chat loop                                               | No input mask. `server/src/slack-interactions.ts` scrubs outgoing replies                                       | Posts the busy or unavailable line, including on a thrown call                                                                       | `server/src/__tests__/slack.test.ts`                                                                                                                |
| `server/src/assistant/analyse.ts`                                                                   | Pick sales groupings and word a takeaway                                      | Chat JSON, 30 s                                              | `maskForAi` with scoped buyers, then an extra long-number scrub                                                 | No target gives 503. Bad JSON or a provider error gives 502. A raw abort gives 503. Drop unsafe prose and keep the counts            | `server/src/assistant/__tests__/analyse.test.ts`                                                                                                    |
| `server/src/assist/ai.ts`, `askUpdateAssist`                                                        | Rewrite a note and suggest a follow-up                                        | Chat JSON, 15 s                                              | `maskForAi` with buyer name variants, IC and phone from `server/src/assist/assist.ts`                           | `null` leaves the rules to pick a follow-up, with no rewrite                                                                         | `server/src/assist/__tests__/assist.test.ts`, `server/src/assist/__tests__/bughunt.test.ts`                                                         |
| `server/src/assist/ai.ts`, `askSay`                                                                 | Reword the rule line for a buyer or banker                                    | Chat JSON, 15 s                                              | `maskForAi` with buyer and banker call names, IC and phone                                                      | `null` keeps the rule line, including on a personal number in the reply                                                              | `server/src/assist/__tests__/assist.test.ts`                                                                                                        |
| `server/src/documents/ai.ts`, `server/src/documents/pipeline.ts`                                    | Back up an unsure document reading                                            | Chat JSON, 15 s                                              | `server/src/documents/mask.ts` masks extracted text with visible buyers' values and caps it at 4,000 characters | `null` leaves the script reading. Upload continues                                                                                   | `server/src/documents/__tests__/mask.test.ts`, `server/src/documents/__tests__/ai-backup.test.ts`, `server/src/documents/__tests__/with-ai.test.ts` |
| `server/src/flow/offerIntakeAi.ts`, `server/src/intake.ts`                                          | Fill missing rate or accept-by date in a banker's emailed offer               | Chat JSON, 15 s                                              | Hide the unit, then `maskForAi` with this buyer's values. Hide amounts too                                      | `null` or invalid fields leave gaps. Keep terms the rules found                                                                      | `server/src/flow/__tests__/offerEmail.test.ts`                                                                                                      |
| `packages/jev/src/service.ts`, `packages/jev/src/jobs.ts`                                           | Extract updates, suggest a next action, rank playbooks and read buyer signals | TypeSafe `systemOne`, `jev-latest`, 3 s, no retries          | None on job state                                                                                               | Use exact cache, then stale, then neutral `unavailable`                                                                              | `packages/jev/src/service.test.ts`, `server/src/__tests__/jev-live.test.ts`, `server/src/__tests__/app.test.ts`                                     |
| `packages/jev/src/proxyClient.ts`                                                                   | Run the same four jobs locally without a TypeSafe key                         | Local Messages proxy, 45 s by default                        | Fences state without masking it                                                                                 | Timeout, bad JSON or unusable probabilities throw into Jev's cache fallback                                                          | `packages/jev/src/proxyClient.test.ts`                                                                                                              |
| `packages/jev/scripts/precompute.ts`                                                                | Build the synthetic Jev cache                                                 | Local proxy if set, else TypeSafe with 15 s                  | Same unmasked jobs                                                                                              | Retry a missed live answer once. Any remaining miss leaves the file alone                                                            | `packages/jev/src/precomputePlan.test.ts` covers fixture hashes and shape only                                                                      |

Two leaks this work closes: Gemini errors carry 200 characters of the provider's reply into the log (`server/src/assistant/gemini.ts`, `server/src/assistant/index.ts`), and a raw proxy fetch error reaches the public `/api/health` (`packages/jev/src/proxyClient.ts`, `server/src/index.ts`).

On a failed stream, `frontend/src/components/brain/AskPanel.tsx` uses `askBrain`. See `frontend/src/components/brain/__tests__/AskPanel.test.tsx`. The limiter in `server/src/assistant/guardrails.ts` caps requests per minute and day. It has no monthly spend limit.

The server prefers `TYPESAFE_API_KEY` over `JEV_PROXY_URL`. With neither it uses cache only. `extract` and `nextAction` try live first. `rankPlaybooks` and `signals` return an exact hit before trying live. `server/src/jev.ts` connects the cache to `server/db/index.ts`.

`server/src/assistant/live-check.ts` calls the Ask route without a session cookie. It stops at 401. Use a signed-in session to prove a live answer.

**What the three pending fixes bring**

1.  #683 adds `server/src/documents/given-names.ts` and cues for bare names to `maskForAi`. Keep `server/src/documents/__tests__/bare-names.test.ts`. Its limits allow misses on up to 5% of the main names and 20% of the unseen names. A lowercase name without a cue can still slip through.
1.  #681 adds `maskJevState` in `packages/jev/src/mask.ts`. It replaces `sender_name` and masks nested `body` and `query` after hashing. `jevMasking` in `server/src/jev.ts` supplies buyer values. Precompute supplies the mask alone. Use `000000-00-XXXX` and `+60 00-000 XXXX` in the tests as the parent requires.
1.  #682 adds `createTurnMask` in `server/src/assistant/mask-turn.ts` and `server/src/assistant/__tests__/mask-turn.test.ts`. One map covers history, question, tool results, arguments and reply. The supplied diff still forwards images. Merge with that shortcut closed. Send no image pending #679.

## Target

One server module, `server/src/ai/`. Its public surface is `server/src/ai/gateway.ts`, built once at boot by a factory, so tests keep their seam.

```ts
createAiGateway({ settings, budget, fetchImpl?, timeoutMs? }): AiGateway

type ChatPurpose = 'ask' | 'analyse' | 'update' | 'say' | 'document' | 'offer'
type JevPurpose = 'extract' | 'next_action' | 'playbooks' | 'signals'

gateway.callAi<T>({
  purpose: ChatPurpose,
  instructions: string,            // trusted prompt, never masked
  input: AiInput,                  // variable text, history, nested fields
  known: Known,                    // required, even when empty
  safe?: string[],                 // Ask's readable terms: amounts, projects, banks, firms
  tools?: Record<string, (args: unknown) => Promise<{ text: string; known: Known }>>,
  parse: (raw: string, ctx: { masked: string; restore(text: string): string }) => T | null,
  signal?: AbortSignal,
}): Promise<AiResult<T>>

gateway.askJev({ purpose: JevPurpose, known, state, questions }): Promise<JevResult>
```

`server/src/index.ts` builds the gateway. `createApp` builds one from `options.assistant`, with an in-memory budget, when none is passed, so the eight server test files that fake the model through `fetchImpl` keep working.

| Route | Purposes                                        | Provider                                                                                          | Limit                                                     |
| ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Chat  | `ask` (and Slack), `analyse`, `update`, `say`, `document`, `offer` | The one configured chat target from the existing `AI_*` variables: W12's `anthropic` (`claude-haiku-5-5`), `gemini` or `openai-compatible` | 30 s for all of Ask's rounds and for analysis, 15 s for the rest |
| Jev   | the four Jev purposes                           | TypeSafe in production; the local proxy for synthetic runs                                        | 3 s TypeSafe, 15 s precompute, 45 s proxy                  |

Purposes differ only in deadline and mask policy. A request cannot pick a client, URL, key, model, deadline or mask policy. An unconfigured route stays off. Never switch providers on failure. W12's adapter omits `temperature`; reject `openai-compatible` with a Claude model at boot.

1.  **Mask before dispatch.** Reuse `maskForAi`, #682's `createTurnMask` (with `safe` and per-booking learning) and #681's `maskJevState`. One map per request, in memory. Mask each caller piece once, when it is appended. A masking failure is a throw or an empty result; then send nothing.
1.  **Replay the model's turns untouched.** `claude-haiku-5-5` thinks by default, and its blocks must go back unmodified with tool results. Keep the model's previous turns byte for byte, opaque provider blocks included; `ModelPart` gains a slot for them.
1.  **Run tools locally.** Restore tokens in a local copy of the arguments, call only an offered handler, add the `known` it returns, mask its text before the next round, and never send the restored copy back.
1.  **Parse inside the gateway.** `parse` gets the raw answer, the masked text and `restore`, so the existing checks (`documents/ai.ts`, `analyse.ts`, `assist/ai.ts`) keep their logic. Unmask only what the purpose allows; unknown tokens stay literal. Drop the map on success, failure or cancel.
1.  **One deadline.** It starts at entry and covers every round and every body read. Abort on disconnect or expiry.
1.  **Safe failures.** Unconfigured, over budget, timeout, blocked, invalid and unavailable are distinct results; each caller keeps its fallback from [Today](#today). Log counts only. Never forward provider error text to logs or `jevLastError`.

**Masking cap.** `maskForAi` cuts at 4,000 characters inside itself. Ask gets an uncapped mode so a name is never split; every other purpose keeps the cap.

**Monthly budget.** One row per Malaysia month in a new `ai_usage` table, counting calls. Before each live call: `update ai_usage set calls = calls + 1 where month = $1 and calls < $2 returning calls`. No row back means over budget. The cap is `AI_MONTHLY_CALL_CAP`, with a default in code. Cache hits and `packages/jev/scripts/precompute.ts` are not counted, so precompute needs no database.

**What stays outside.** Callers own authentication, scope, rate limits, prompts, business rules, `runTool`, approvals, citations, stream events and delivery. The document pipeline owns extraction, `withAi` and `decide`. Jev's clients, questions, hash, cache order, neutral answers and their tests stay in `packages/jev`; the gateway builds the client and wraps `systemOne` for deadline, budget and safe errors, as `server/src/index.ts` does today. `@mortar/jev` never imports the server.

## The Check That Proves It

Two checks, both able to fail when the mistake is planted.

1.  **Imports.** An ESLint `no-restricted-imports` rule in `eslint.config.mjs`, for every file outside `server/src/ai/`: no `@google/genai`, `@google/generative-ai`, `openai`, `@anthropic-ai/sdk`, no `TypeSafeClient` or namespace import of `@typesafe-ai/sdk` (Jev's question builders and types stay allowed), and no import of `server/src/ai/providers/*` or of the old client files.
1.  **Addresses.** A literal search in non-test source outside `server/src/ai/` and `packages/jev/src/` for provider hosts (`generativelanguage.googleapis.com`, `api.openai.com`, `api.anthropic.com`, `typesafe.ai`) and endpoint suffixes (`:generateContent`, `/chat/completions`, `/v1/messages`). It does not trace variables: the Slack, summary and browser fetches of variable addresses are not model calls, and the import rule already stops a caller from reaching a client.

**Capture tests,** in `server/src/ai/__tests__/`, run by `bun test`. A `Record<Purpose, Fixture>` forces one capture per purpose, so a new purpose without one fails typecheck. Each capture stubs the provider, sends synthetic personal values and asserts that none reaches the stub. A planted purpose with an identity mask must fail. Forced masking failure must make zero calls.

## Steps

Each row is one pull request, in order, from fresh `main`, under the [parent's build rules](second-interview-refinement.md#how-we-build-it). Each runs `bun run verify` and exercises its path on the running app with made-up data; database tests use only `TEST_DATABASE_URL`; `buyer-data-auditor` and `api-security-reviewer` run on their surfaces before the merge review. Each step that moves a path updates the files under `docs/` and `.claude/` that name it (find them with a search for the old path), such as `docs/architecture/mortar-ai.md` and decision 0018.

| #   | Change                                                                                                                                         | Prove it in this pull request                                                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The two checks, with today's violations frozen in an exceptions list by file. Each later step removes its own entries                          | A planted SDK import, provider import and provider host each fail on their line. A new violation or an unused exception fails                  |
| 2   | `createAiGateway`, the `ai_usage` budget, and the first caller: `askOfferAi`. Write the [decision record](#decision-record)                     | Two calls race for the last allowance; month rollover; over budget leaves the offer's gaps. No unit, amount or contact leaves                  |
| 3   | Move the two calls in `assist/ai.ts`                                                                                                           | Partial and banker names, forged tokens, length after restore, a personal number in Say, both rule fallbacks                                   |
| 4   | Move `assistant/analyse.ts`                                                                                                                    | The extra number scrub stays. 429 with no call, 502 on bad JSON, a takeaway with an invented figure                                            |
| 5   | Move `documents/ai.ts` and the pipeline's availability check                                                                                   | The capped payload; issued IC and name tokens only; the unsigned check and the proposal cap under the lock                                     |
| 6   | The tool loop, then Ask POST, stream and `answerAs` together; retire the old chat entry; Ask's uncapped mask mode                              | One name across rounds, two users at once, thinking blocks replayed byte for byte, round two's earlier messages equal round one's, no image bytes, approval once, `askBrain` fallback, Slack scrubbing |
| 7   | Move the three chat adapters into `server/src/ai/providers/`, now that no caller imports them                                                  | Headers, tool IDs, JSON, refusals, redirects, safe errors; native Haiku requests carry no `temperature`; Gemini's error text no longer reaches a log |
| 8   | Jev through `askJev`: the gateway builds the TypeSafe and proxy clients from `packages/jev` and wraps `systemOne`. Mask `body`, `query`, `sender_name`, and playbook `title` and `situation` | All four jobs over a stub; unchanged hashes; exact, stale, neutral and cache-only paths; a proxy error no longer reaches `/api/health`           |
| 9   | Empty the exceptions list. Update `docs/agents/invariants.md` and its Enforcers row                                                            | Both checks pass with no exceptions; the planted failures still fail; W6, a paper and a Jev reading work with the model on and off             |

Keep tests in place where possible. [The floor guard](/scripts/floor-guard.ts) counts assertions per changed test file, and an assertion added elsewhere cannot pay for one removed. A test file moves only as a whole rename, inside a running suite. Never skip a test or lower the floor.

## Principal For Every Door

Phase two starts after the gateway steps. Reuse W8's `Principal` with a profile, optional booking restriction and capabilities to read, propose or file papers. Authenticate at each door first. Intersect `scopeSnapshot` with the booking restriction on every read. Check capability and `canAccessBooking` again at use. No model can grant access.

Move one door per pull request. Keep the existing credential checks. For W8, compare fixed-length digests with `timingSafeEqual`. Reject short keys and unknown bookings or profiles at boot. For intake, bind the filing capability to that route and the matched booking. It grants no staff tools. Test the allowed case and each refusal.

| Door                                                                | Identity and limits                                                                                                                                                                                  | Refusal to test                                                                                             |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Session, `server/src/app.ts`                                        | Signed `mortar_session` alone selects the profile. Keep role checks and individual approvals                                                                                                         | Missing or expired cookie gives 401, conflicting `X-Mortar-Profile` gives 409, hidden booking gives 404     |
| Slack, `server/src/slack.ts` and `server/src/slack-interactions.ts` | Verify both signed routes within five minutes. Use Mortar for company-wide reads and a separate linked asker for proposals and approval                                                              | A replay, a different member or a broken link cannot execute a write                                        |
| OAuth and connection keys, `server/src/mcp.ts`                      | Verify the grant, resource and scope or compare the connection key digest. Read only as the granted or configured profile                                                                            | Revoked grant, forged profile and direct `propose_` call                                                    |
| W8 keys, `server/src/mcp.ts`                                        | `AGENT_EXTERNAL_KEY` reads `AGENT_EXTERNAL_BOOKINGS` as sales owner with `get_case` only. `AGENT_INTERNAL_KEY` reads as `AGENT_INTERNAL_PROFILE` with `get_case`, `find_bookings` and `get_my_queue` | Enforce the tool list at dispatch too. Hide other bookings. Neither key can propose or file                 |
| Email, `server/src/intake.ts`                                       | Keep Basic authentication and write-only intake on the matched booking. Keep sender attribution, delivery deduplication and the banker offer check                                                   | No case read. Unknown sender text stays out of the case and Jev unless a Manager approves within 30 minutes |
| W2, `server/src/whatsapp.ts`                                        | `WHATSAPP_INTAKE_KEY` accepts papers and buyer text only for a listed booking as its sales owner. Return only the contract facts and reply                                                           | Wrong booking or IC, replay, or using this key at MCP                                                       |



## Risks And Rollback

| Risk                                               | Response                                                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A name straddles a cut or a token crosses requests | Ask's uncapped mask mode. Fail closed on a mask throw or empty result. Discard each map at the end of its request |
| A provider echoes content in an error              | Drop the body at the adapter. Check logs, health and streamed errors with a synthetic marker                |
| Masking changes a cache key or hides a figure      | Compare fixture hashes and scoped counts before and after. Hash Jev's original state locally                |
| A timeout or exhausted budget breaks the live walk | Stop moving callers. Disable the affected purpose and use its existing fallback                             |

Every merge deploys. Revert the last affected step first, then its dependencies in reverse order if needed. Keep #681, #682, #683, W12, the budget already spent and the approval checks. Never restore a route known to leak. Repeat the affected walk before resuming.

## Must Not Change

1.  **AI is advisory.** A person approves each proposed write. Keep Jev provisional and pass `ai: true` to `decide` for every AI-assisted reading, including the locked recheck. A person confirms every loan approval and SPA signing under [0042](/docs/decisions/0042-papers-on-file-and-person-confirms.md).
1.  **Masking and scope hold at every round.** Keep message fences and scoped tools. No IC or phone in tool results. Keep W6 history in the browser. No raw files, images, token maps or credentials reach a model.
1.  **Keys stay on the server.** No key or provider address in browser settings, health, logs or errors. Keep the agent's model key on its own host. Keep HTTPS except for local runs on loopback.
1.  **Use synthetic data only.** Gemini's free tier stays limited to simulated data. Require explicit no-training terms for prompts and replies and a data processing agreement before any future use with real data. Masking alone grants no exception.

## Out Of Scope

No dashboard redesign, new sign-in method, second model for judging answers or change to filing rules. Leave W3's WhatsApp gateway, the children's model calls, memory and W10 hooks in the agent's repository. W3 itself calls no model. Keep the intake and MCP contracts intact.

## Decision Record

With the first caller, take the next free number for `docs/decisions/NNNN-ai-gateway.md` and update the [index](/docs/decisions/README.md). Use the five sections in [the template](/docs/decisions/template.md). Title it "Mortar masks model requests in one server gateway."

Use #681 and #682 as evidence of callers that missed masking, and #683 as evidence that mask quality is a separate problem. Record the cost of a shared failure point and why a shared helper alone still lets a caller skip masking. Link the gateway and its boundary test. Update [0018](/docs/decisions/0018-separate-jev-and-gemini.md) in place as its paths change. Keep typed Jev classification separate from chat and preserve [0019](/docs/decisions/0019-ask-mortar-ai-read-only-tools.md).

A single answer format for web chat, Slack and WhatsApp is not part of this work; it waits for its own issue after the interview.
