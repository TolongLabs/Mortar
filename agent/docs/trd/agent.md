# Mortar Children

The agent runs one gateway and two children. Each child is this core with `agent.scope` set, in its own container, for
one WhatsApp group. The gateway holds the WhatsApp session and calls no model; a child calls the model and never sees
a WhatsApp ID.

Contents:

- [Scopes](#scopes)
- [Configuration](#configuration)
- [Bridge](#bridge)
- [Gateway](#gateway)
- [Dashboard](#dashboard)
- [Card](#card)
- [Gateway to Child](#gateway-to-child)
- [Checks](#checks)
- [Tokens](#tokens)
- [Memory](#memory)
- [Commands](#commands)

## Scopes

| Scope      | Group                                        | Mortar tools                                |
| ---------- | -------------------------------------------- | ------------------------------------------- |
| `external` | One booking: buyer, banker, solicitor, agent | `get_papers`                                |
| `internal` | One staff member                             | `find_bookings`, `get_case`, `get_my_queue` |

- `src/agent/scope.ts` holds the list. Neither `config.yml` nor the dashboard can widen it. Mortar's scoped key
  enforces the same list on its side.
- Besides these, a child has `recall`, `note` and `history_search`. No other core tool is registered.
- A child creates and switches on its one chat at start. Locked settings are written again at every start; owner
  settings are filled with defaults only when unset, so changes outlive a restart. Any other chat stays pending and
  gets no answer.
- The persona is `characters/mortar`. The rules are `prompts/mortar.md` followed by `prompts/mortar-<scope>.md`, in
  place of `prompts/harness.md`.

## Configuration

Both children mount the same `config.yml`, which holds no `agent` block: an older release rejects a key it does not know. `deploy/agent.compose.yml` gives each its own values:

| Variable           | Value                                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `AGENT_SCOPE`      | `external` or `internal`                                                                                                       |
| `AGENT_CHAT`       | The gateway's name for the group. Never a WhatsApp ID                                                                          |
| `AGENT_BOOKING`    | The external group's one booking, such as `BK-9009`. The external child does not start without it                              |
| `MORTAR_MCP_URL`   | Mortar's `/api/mcp`, over HTTPS                                                                                                |
| `MORTAR_KEY`       | The scope's own read key, in that child's `.env` only                                                                          |
| `LLM_API_KEY`      | The model key, in each child's `.env`                                                                                          |
| `TYPESAFE_API_KEY` | The judge that picks each reply's length and effort, in each child's `.env`. Without it, a reply is an answer at normal effort |
| `OWNER_TOKEN`      | A child's own API credential, which the gateway holds as `CHILD_TOKEN_EXTERNAL` or `CHILD_TOKEN_INTERNAL`                      |

The tools reach Mortar through the MCP client over Streamable HTTP ([Tools](tools.md#external-tool-servers)).

The host's own `config.yml` sets `llm.main.lightEffort` to `'low'`. Without it, the `light` effort route equals `normal`
([Models](models.md)).

## Bridge

`bridge/` holds the WhatsApp session and listens on `127.0.0.1` only. It is Hermes Agent's bridge at commit
`48be2e0e4d` (`bridge/NOTICE`), and only `bridge.js` imports Baileys.

```bash
node bridge/bridge.js --port 3010 --session <folder> --allowed <file>
```

| Route                                 | What it does                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /messages`, `POST /send`         | As the original: what came in since the last call, and one text                  |
| `GET /chat/:id`, `GET /health`        | As the original                                                                  |
| `GET /groups`                         | `{ groups: [{ id, name, people: [{ ids, bot }] }] }`, or 503 while not connected |
| `GET /link`                           | `{ state, qr?, qrExpiresAt?, reason?, since }`                                   |
| `POST /link/start`, `POST /link/stop` | One press. JSON content type only                                                |

`state` is `not_linked`, `waiting_for_scan`, `connected`, `disconnected`, `refused` or `stopped`. `qr` is the raw text,
given only while waiting for a scan, until `qrExpiresAt`.

- **With no session** it opens no connection until `POST /link/start`.
- **It tries again** only after close reason 408, 428, 503 or 515, and waits 3, 10, 30, then 60 seconds. After a scan, 515 reconnects once with the new
  session.

| Stop                                                        | `state`        | `reason`                      |
| ----------------------------------------------------------- | -------------- | ----------------------------- |
| Any other close reason                                      | `refused`      | `logged_out` or `refused_<n>` |
| A QR code asked for by a saved session                      | `refused`      | `session_not_paired`          |
| Five drops with no connection between them                  | `disconnected` | `too_many_drops`              |
| Five attempts with no connection that held for five minutes | `disconnected` | `too_many_attempts`           |
| A QR code that ran out                                      | `not_linked`   | `qr_expired`                  |
| `POST /link/stop`                                           | `stopped`      | `stopped_by_owner`            |
| A stop file that is unreadable or half written              | `stopped`      | `stop_file_unreadable`        |

- **A stop holds** through restarts. It is written to `link-stop.json` in the session folder, atomically and synced,
  before it is reported and before the socket is let go. Only `POST /link/start` clears it.
- **Attempts are counted** in `link-attempts.json` before each one, so a container that restarts in a loop makes five
  at most. A press of start begins the count again.
- **A logged out session** is moved to `set-aside-<time>/` in the session folder at the next start, and a new link
  begins. Nothing is deleted. After any other stop the saved session is used again.
- **Allowed senders** come from `--allowed`, `{ groups: [{ id, senders }] }`, read again when it changes. Missing or
  unreadable means nobody, and nothing outside those groups is read. Of anyone else in a listed group the queue gets `{ unknown: true, chatId, senderId, senderName, ids }`, with
  no words and no file. Each `ids` list holds full ids the config accepts (`@s.whatsapp.net` or `@lid`), expanded from
  the participant's `id`, `lid` and `phoneNumber` fields and the session's `lid-mapping-*.json` files.
- **Logs** hold no QR code, number, id, name or message. Baileys and its libraries are silent.

## Gateway

`src/group/main.ts` runs in the `gateway` container and shares the `net` container's network with the bridge. It needs `WHATSAPP_INTAKE_KEY`, `OWNER_TOKEN` and `GROUP_CONFIG`, a copy of
`group.example.yml` with real ids, which git ignores.

- **In.** It polls the bridge each second. A message counts only from a configured member of a configured group, once,
  and when it is newer than 5 minutes before the start. The file of any other message is deleted.
- **Ids.** The bridge writes a device id as `<number>@<device>@<server>`, so ids are compared by their number. A mention
  of the bot, or a reply that quotes it, counts as a mention.
- **Files.** Only a file inside `mediaDirs` is read or deleted. A buyer's files wait until the group is quiet for 6
  seconds, 30 at most. A request holds up to 6 files and 14 MB. A file over 5 MB is dropped and logged.
- **To Mortar.** A buyer's files and words, and the fact of an agent's mention, never its words. A network error, a 429
  or a 5xx is tried again after 2, 5 and 15 seconds. The files are deleted once Mortar answers 200.
  A phone number or an IC in a file name becomes the word hidden.
- **No answer.** When the child gives none, a buyer or an agent in the external group gets Mortar's own paper list. A banker,
  a solicitor and the internal group get one fixed sentence that says so.
- **To a child.** The role, the form of address, the booking ID and the tokenised words, with Mortar's facts in a `mortar_facts` field of
  their own, because a member can type anything into a message. A `null` reply calls no model. A
  banker's or a solicitor's mention, and an internal group's, goes to the child alone.
- **Out.** One answer per batch or mention, after the check hook. When the child is slow, fails, or its words do not
  pass, Mortar's own sentence is posted. When there is none, an internal group
  is asked to put the question another way, and an external group gets nothing. The gateway reads the members first and posts
  only when they are exactly the configured members and the bot.
  After files, Mortar's sentence is also posted when the child leaves a paper out, when nothing more is needed, and when
  a file is held or cannot be opened. Under a member's `address`, its list opens with a thank-you to that person.
- **Address.** A member's `address` is what the bot calls that person in that group. The child sees a name token for it,
  and the gateway writes the name back. One phone can have another role and another address in each group.
- **Layout.** Code sets the labels of a paper list in bold, because the checks strip every marker a model writes. In an
  internal group, code adds a link to the booking under a paper list, when the question names one booking. A model never
  writes a link, and no file goes into a chat: Mortar masks names and ICs in words, and a file cannot be masked.
- **Member keys and `former`.** Each member may carry a fixed `key` (lowercase letters, a dash, digits) used as the
  sender id sent to the child. When missing, loading assigns `<role>-<position>`, keeping existing history intact. New
  members receive `member-<n>` from the group's `nextMember` counter, so keys are never reused after removal or restart.
  Removed or renamed names (including `address`) stay in `former` and remain masked until `/forget confirm`, the
  dashboard's Forget or `--reset` clears the child, then the token map, then `former`.
- **Allowed senders.** At its start the gateway writes the members' ids and the group ids, atomically and readable by
  its owner only, to `allowed-senders.json` beside `stateFile`, or to `ALLOWED_FILE`. It keeps the newest 5 unknown
  senders of each group in memory, and never treats one as a message. The gateway reads its groups from the shared
  config object, not a copy taken at start.
- **State.** `stateFile` holds each chat's token map, mute and command switches, readable by its owner only. It outlives
  a restart, because a child remembers the tokens. `/forget confirm` clears the child first, then the map.
- **Reset.** `--reset` does the same for every group at once, between practice walks. Mutes and command switches stay.
  One process at a time may use `stateFile`, so a reset refuses while the gateway runs. Mortar's demo data is reset
  separately, in Mortar.
- **Logs** hold booking IDs, counts and times. No id, name, text or key.

- **Gateway to Child.** Each child's owner API listens on `9890` and accepts `AGENT_HOSTNAME` (`external` or `internal` only) as `Host`, without widening the `Origin` rule. Each child has its own `OWNER_TOKEN` (`CHILD_TOKEN_EXTERNAL` or `CHILD_TOKEN_INTERNAL` on the gateway, each falling back to `OWNER_TOKEN` when unset). The dashboard refuses child tokens.
- **First start.** When `GROUP_CONFIG` does not exist and `MORTAR_URL` (https origin, no path), `AGENT_BOOKING` and `AGENT_PROFILE` are set, the gateway writes the initial `group.yml` atomically (`0600`) with `groups: []` and both scopes in `setup`. Existing files are never overwritten; those variables are ignored when the file exists.
- **`setup` list.** Scopes without a WhatsApp group yet sit in `setup` (`scope`, `bookingId`/`profileId`, `chat`, `child`, `childApi`). `groups` may be empty only while `setup` is non-empty. A `chat` sits in one list only. `child` and `childApi` accept `http://127.0.0.1:<port>`, or `http://external:<port>` / `http://internal:<port>` only for their own scope and chat. While `setup` is non-empty the gateway answers in no group, files nothing and sends nothing to a child; it reads messages only to learn unknown senders' display names in chosen groups and deletes files from other messages. Answering begins without a restart when the last scope gets its group.
- **First group pick.** `GET /api/gateway/groups` includes `setup` entries with `needsGroup: true`, `muted: true`, `members: []`. `GET /api/gateway/roster` returns `{ revision, group: { handle: null, name: null }, people: [], members: [], exact: false, needsGroup: true }` without calling the bridge when no `group` handle is given. `PUT /api/gateway/group` validates the group, clears the child's memory first (refusing on failure), writes `state.json` (unmuted: nothing is answered while a scope is in `setup`), updates `allowed-senders.json`, and moves the scope from `setup` to `groups` in one atomic `group.yml` write.
- **Sign-in link.** `--login` (terminal or `LOGIN_TO_PIPE=1`) creates 32 random bytes, writes only the SHA-256 hash, 10-minute expiry and try counter to `login.json` beside `stateFile` (`0600`, atomic, replacing any earlier code), and prints `http://127.0.0.1:<PUBLIC_PORT|DASHBOARD_PORT>/#code=<code>`. `POST /api/login { code }` needs valid `Host` and `Origin`, no token, compares hashes in constant time, deletes `login.json` before answering `{ token }` (`no-store`), and answers `401 { error: "code_refused" }` for wrong, used, expired or malformed codes. Five wrong tries delete the code.
- **Reset.** `--reset` clears configured groups and reports any scopes still in `setup` without a group.
- **Bind address.** The dashboard resolves `DASHBOARD_HOST` (default `127.0.0.1`) and listens only on that resolved address.

| Command                                    | What it does                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `node dist/src/group/main.js`              | Runs the gateway                                                        |
| `node dist/src/group/main.js --login`      | Prints a one-use 10-minute sign-in link (terminal or `LOGIN_TO_PIPE=1`) |
| `node dist/src/group/main.js --list`       | Prints the ids of whoever writes, in a terminal only                    |
| `node dist/src/group/main.js --reset`      | Clears every child's memory and token map                               |
| `node scripts/pair.mjs --bridge --session` | Pairs the spare number with an 8-character code                         |
| `node scripts/bridge-once.mjs bridge.js …` | Runs the bridge, and stops it for good when WhatsApp refuses the login  |

## Dashboard

The gateway serves one dashboard for both children on `127.0.0.1`, port 9980 unless `DASHBOARD_PORT` says otherwise.
It is the owner site ([Site](site.md)) in agent mode: the same shell, theme and components, with six destinations.

| Page       | Shows                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| Overview   | Which services answer, the phone's link, each group, and both groups' inbound activity                                   |
| Phone      | The bot's [WhatsApp link](#phone-page): its state, the QR code to scan, Link, Stop and Try Again                         |
| Chats      | Each group's scope, booking or staff profile, members with roles, edit members, change group, mute, and command switches |
| Characters | The one [card](#card) both groups share, in the studio's editor, and each scope's rules, read only                       |
| Memory     | What the scope's child remembers of its chat, and Forget                                                                 |
| System     | Service health, the child's running settings, read-only, and Appearance                                                  |

The dashboard may change each command switch, mute, the owner settings below, the [card](#card), and Forget.

- A switch in the header picks the scope on Chats, Memory and System. The other pages show both groups or neither. `/api/external/` and `/api/internal/` pass a fixed list of reads to that
  child's owner API.
- `GET /api/<scope>/bookings` answers `{ total, bookings }` with id, unit and stage, read with the child's own Mortar
  key, so it is what the bot can really read. `?stage=` narrows it and `?id=` adds one booking's missing papers. No name
  or raw answer is passed on. Mortar allows a key 8 calls a minute and lists 12 bookings at a time, so each question is
  one call, kept for 5 minutes. When Mortar does not answer: 502 `mortar_unavailable`.
- `GET /api/<scope>/options` returns `{ revision, open, locked }` for that scope's one chat.
  `PUT /api/<scope>/options` takes `{ key, value, expectedRevision }` and forwards it to the child's settings route at
  `level: "chat"` for that chat only. Keys outside `OWNER_SETTINGS` (`replyLength`, `effort`, `features.memory`,
  `features.context`, `context.maxMessages`, `language`, `tools.maxPerMessage` up to 3) answer 403
  `{ "error": "locked_setting" }` at both the gateway and the child. Stale revisions answer 409
  `{ "error": "stale_revision" }`. Extra keys such as `level`, `scope` or `chat` are refused with 400. Every other
  child write stays closed, except the [card](#card) and Forget, which the gateway runs as `/forget confirm` does.
- `GET /api/gateway/found` lists every group the bot is in as `{ groups: [{ handle, name, people, scope }] }`.
- `GET /api/gateway/roster?chat=<chat>[&group=<handle>]` returns `revision`, the group's `handle` and `name`, `people`
  (`handle`, `lastFour`, `name`, `bot`, `memberKey`), `members` (`key`, `role`, `name`, `otherNames`, `address`,
  `present`) and `exact` (true when `post()` would post). Handles are keyed hashes of the id using a random per-process
  key; no full id leaves the gateway.
- `PUT /api/gateway/members` takes `{ chat, expectedRevision, members: [{ key?, handle?, role, names, address? }] }`,
  and `PUT /api/gateway/group` takes `{ chat, expectedRevision, group, members }`. On an old bridge without
  `GET /groups`, all four routes answer `{ "state": "unsupported" }` and change nothing. Writes run one at a time,
  check `expectedRevision` (`409 stale_revision`), reject reserved keys (`__proto__`, `constructor`, `prototype`) and
  unknown fields, and validate with the config schema before saving `allowed-senders.json`, then the config file
  (atomically, `0600`), then memory inside the group's queue after flushing waiting batches. A failed step rolls back
  earlier ones and answers `502 not_saved`.
- Changing a scope's group refuses a group already used by another scope (`409 group_in_use`), the one it has already
  (`409 same_group`) and disallowed roles, mutes the scope, clears the child, then the old group's tokens, and drops its waiting messages after removing their files.
  The new group is muted in the state file, with the same command switches, before the config names it, so a crash in
  between cannot start it unmuted. When the clearing fails nothing changes. When a later step fails the old group stays,
  muted, with its memory cleared.
- Every write, and Phone start and stop, logs one line with what happened, `chat` when applicable, and counts (`added`,
  `removed`, `changed`), never a name, id or handle.
- `POST /api/gateway/mute` takes `{ chat, on }` and updates the group's own muted flag, as `/mute` does.
- `GET /api/phone` answers the bridge's `GET /link`, and `POST /api/phone/start` and `/api/phone/stop` press it. A
  bridge with no such route gives `{ "state": "unsupported" }`, and one that does not answer 502
  `bridge_unavailable`. A press carries the `since` of the state it was made on, and a start must: when the state has
  changed, it answers 409 `state_changed` and does nothing. No child route reaches these.
- Every `/api/` request needs the gateway's `OWNER_TOKEN`, 64 hex characters. A child's token does not open it. A request
  from another site or under another host name is refused.
- WhatsApp ids show their last 4 digits only. Memory shows tokens, as the child stores them.

### Phone Page

- One card: the state in words with its own icon, since when, and the one action that fits. A reason the page does not
  know shows no sentence. A bridge without the link routes shows that the phone is linked on its host, with no button.
- Start is sent only by a press: Link, or Try Again, which asks first after a refusal. It is not sent again after an
  error or a new sign-in. Stop asks first; Cancel on a QR code stops at once. A dialog closes when the state under it
  changes.
- The page reads every 2 seconds while waiting for a scan or connecting, else every 10, one read at a time, and none
  while the tab is hidden. A read that began before a press is thrown away.
- The QR text is held by the page component only and drawn as SVG modules. It is dropped on a scan, a cancel, a failed
  or refused read, leaving the page and at its expiry, counted against the host's clock from the answer's `Date`.
- Overview links the bridge's health to this page.

### Members And Change Group

- On Chats, the Members card edits the scope selected by the header's Scope switch. It reads `GET /api/gateway/roster`
  once on load, after a save or switch, on a conflict and on Try Again, with no polling timer.
- It shows the group's name, each member's name, role, form of address, last four digits when present and `Not In The
Group` when absent. Unadded people show as `Not Added` with their WhatsApp name if known or last four digits and
  `Add`; the bot shows as `This Bot` with no control. When `exact` is false, the card warns that the bot stays silent.
- `Edit Members` edits in place with Role (all four for External; plain text `Agent` for Internal), Name (2 to 80),
  Other Names (one per line, blank lines dropped, 2 to 80 each), What The Bot Calls Them (optional, 2 to 40), and
  undoable `Remove` / `Undo`. Leaving with unsaved changes warns with `beforeunload`.
- `Save` sends `PUT /api/gateway/members` with the revision read with the draft. On `409 stale_revision` it keeps the
  draft, puts the owner's edits on the new list field by field (`member-draft.ts`) and asks the owner to check before
  saving again. On `not_saved` it keeps the draft. When no answer comes it reads the list to learn whether it was saved. Scope switching waits for a running save and stays on the scope if the save fails.
- `Change Group` opens a two-step dialog: pick a group from `GET /api/gateway/found` (current marked `In Use`, the
  other scope's group disabled with its scope), then review and edit its people from `GET /api/gateway/roster?group=`
  with overlapping existing members pre-filled. Confirming sends `PUT /api/gateway/group`, refreshes mute state and
  brings the scope's mute switch into view. `not_cleared` reports nothing changed; `not_saved` reports the group is
  muted and cleared. Esc or a click outside keeps the dialog open while it holds entries; `Cancel` drops them.
- A phone number in a group's title is cut to its last four digits. A WhatsApp name that holds one is not shown.
- On an unsupported bridge, the card lists members from `gateway/groups` read only with no buttons.

## Card

Each child uses the default card, `characters/mortar` in the image, or one edited copy of it under the same id on its
data volume. A copy that does not load gives way to the default and is reported as a fault. The revision of the default
a copy was made from is kept in `characters/mortar.base` on that volume.

A removal is journalled like a publish, with `removal` set and `oldRevision` naming the copy: its revision, or a hash
of its files when it has none. Only the recovery of the card reads it. A copy or backup that the journal does not name
is kept, the journal stays pending and is reported, `stuck` is true in both `GET` answers, and every write answers 409
until someone repairs the volume (`needs_repair` at the gateway).

A copy that holds a file the studio does not know is what the child runs with, when it loads, and is shown. No save or
removal touches it: both answer 409 `{ "error": "unknown_files" }`. To get out, remove that file from
`characters/mortar/` on the child's data volume.

The owner may change the voice only: `displayName`, `languages`, `coreIdentity`, `speechRules` and
`defaultReplyLength` of the card, and in the moods `default`, `faceGroups`, `beats` and each mood's `patterns`, `tone`,
`openers`, `endings`, `faces`, `faceGroups` and `beats`. Anything else, an unknown key at any depth, or a key named
`__proto__`, `constructor` or `prototype` answers 403 `{ "error": "field_locked" }` and writes nothing. Both the child
and the gateway check the body as parsed, before a schema can drop such a key. A saved card is used from the next
message.

On the child, under `/api/characters/mortar/studio`:

- `GET` adds `inUse` (`default` or `edited`), `defaultRevision`, `basedOn`, `defaultChanged`, `broken` and `rules`
  (the text of the rules the child runs with) and `unknown` (the copy holds a file the studio does not know) to the
  studio's answer. `lines` is empty and `privateInstructions` is left out. A scoped child answers no other studio route.
- `PUT { expectedRevision, patch }` saves. On the default it makes the copy and applies the patch in one publish. A
  patch that changes nothing on the default makes no copy and answers `changed: false`.
- `DELETE { expectedRevision }` removes the copy. On the default it answers `changed: false`.
- The gateway also sends `PUT` with `voice` (a whole card and moods, to repair two cards that differ) and with
  `undo: true` (to put back what the last write replaced, kept until the child restarts). `voice` changes the voice of
  the copy in use and keeps its locked fields and base. A `voice` that holds a locked field is refused. Only a child on
  the default copies the default.
- A 400, and a 409 `pack_unparseable`, carry `reason`: the field that is refused and why.

On the gateway:

- `GET /api/card` answers
  `{ inUse, revision, defaultChanged, broken, unknown, stuck, same, otherEdited, card, moods, rules }` with the buyer's
  child's card. `same` is false when the two children differ in `inUse` or voice. Locked fields do not count.
  `otherEdited` is true when the staff child's card is an edited one. `rules` is `{ external, internal }`, which no route
  changes. A silent child answers 502.
- `PUT /api/card { expectedRevision, patch }` and `DELETE /api/card { expectedRevision }` write the buyer's child, then
  the staff one, one save at a time, with a 64 KB body. A stale revision answers 409 `{ "error": "stale_revision" }`.
  When the second write fails the first is put back and the answer is 502, or the second child's own 400 with its
  `reason`; when putting back fails too it is 502 `{ "error": "cards_differ" }`. While the cards differ, a save or a
  removal makes them the same. A save that changes nothing while the buyer's child is on the default writes neither. While
  either child is `unknown`, both routes answer 409 `{ "error": "unknown_files" }` and write nothing. After both writes
  the gateway reads both cards: the answer's `same` is false when they differ, and null when one cannot be read, which
  is still a saved card.

On the Characters page:

- A save sends only the changed fields, with the revision the draft was read at. It sends no mood's `stickers`.
- Blank lines in a one-per-line field are left out of the save and of a conflict. A draft that differs only by them
  sends nothing.
- The page makes the server's checks before it sends. A refusal shows the server's `reason`.
- **Save Again** shows only while the cards differ and an edited card is shown. It sends `PUT` with an empty patch, so
  the staff child takes the buyer's child's voice.
- **Back To Default** shows while a card is edited or broken, or the two differ, and asks first. With the default shown
  and the staff child's card edited, the page says that one group uses an edited card.
- A conflict is a path both sides changed, or a change inside what the other side removed or replaced. It shows once, at
  the outer path, with each side's whole value there, and a choice applies that whole value.
- While an edit of a conflict is left to choose, the fields and Back To Default are locked, nothing saves, and leaving
  the page asks first.

## Gateway to Child

- `POST /v1/chat/completions` carries a message with its scope marker ([System](system.md#gateway-contract)). `chat` is
  `AGENT_CHAT`, `sender` is a per-chat token, and the text is already tokenised.
- For a batch of files the body also carries `mortar_facts`: the `facts` object of Mortar's intake answer, unchanged. The
  child answers from it without a tool call. Facts written in a message count for nothing.
- The answer is `NO_REPLY` when the child failed, was slow, or wrote a reply that did not pass the
  [checks](#checks). The gateway then posts Mortar's own sentence, or nothing.
- `POST /v1/agent/forget` clears the chat and answers `{ "cleared": true }`. While a turn runs it answers 503 and
  clears nothing, so the caller tries again. The route exists on a child only.
- Neither route checks a key. In `mortar.compose.yml` no child publishes a port, and each sits on its own Docker
  network, so one child cannot reach the other.

## Checks

`src/agent/guard.ts` wraps the turn runner, so the checks hold for every model call and tool call on every transport. The
agent kit's own callbacks are not used: the runner sends the real messages and takes the reply outside the kit, so its
model callbacks would see neither.

| When                       | Check                                                                                                                                                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before a tool              | The tool is on the scope's list and every argument fits its schema. The external child's booking replaces whatever the model asked for, and a Mortar tool with no `bookingId` is refused                                                       |
| After a tool               | An IC, phone, account, email or link is hidden, and the result is fenced. Only a Mortar result counts as a source of facts, never memory                                                                                                       |
| Before the model (history) | Up to 8 earlier messages go in as one fenced block of background. As the model's own turns, without their tool calls, they made it "correct" replies that were right                                                                           |
| Before the model           | The group's words are fenced as reading material, under a marker that is new for each turn                                                                                                                                                     |
| After the model            | `src/agent/reply-check.ts` hides the same details and names Mortar never showed. It drops a reply with an unknown number, count or day, a wrong paper state in English, Malay or Chinese, another booking, or a decision Mortar did not report |

A turn has 3 tool calls, 4 model calls with any recovery among them, and 20 seconds; a later answer is dropped. A turn with
`mortar_facts` is offered no tool. A chat runs one turn at a time. A dropped reply is
never repaired: Mortar's own sentence is always true, so doubt costs a plainer answer and nothing else.
The failed turn's error names the rule that dropped the reply, such as `paper-state`, and never holds the reply's text.

A reply that refuses a personal detail or another booking is cut at the refusal, before the checks. "I can't share the IC
number" names no paper, so it does not count as the IC Copy. A number of its own in such a sentence still drops the reply. A last sentence that promises news is left out too.
A draft of a message is an ordinary reply: its papers and counts must hold, and a person copies it.

For staff, a dropped reply about one case is replaced by that case's papers, which code writes from Mortar's result.
A sentence that names a missing paper must say that it is needed, ask about it or explain it; any other is dropped.

The reply check matches words. It does not see a made-up name of one word that opens a sentence, or a false claim in words
it does not list.

## Tokens

- The gateway's tokens, such as `[NAME_1]`, are per chat. The gateway may turn a name token back into the name.
- Mortar masks its own answers with tokens of the same form, numbered afresh on each call. A child replaces each with
  words, such as `(name hidden)`, before the model or a record sees the result, so none can reach the gateway's map.

## Memory

- A child's memory is its own data volume. It holds the tokenised messages, notes and call records of its one chat.
- Clearing removes every row that belongs to the chat, in one transaction. The chat and its settings stay.
- A child takes no timed snapshot and writes no archive, because a copy would outlive `/forget`.
- Without a judge key no note is admitted, so memory is the conversation itself.

## Commands

The gateway reads commands in `src/group/commands.ts`, before any model call. A child registers none.

- A command counts only when it opens the message, after at most one mention of the bot. One message is one command.
- An unknown command, a command from an unknown sender, and a command switched off for the group get no reply.
- In a muted group only a staff command is answered.
- `/forget confirm` counts for the staff member who sent `/forget` in that chat, within 60 seconds. When a memory could
  not be cleared, the reply says so.

## Updates

`deploy/updater/compose-update.mjs` keeps a Compose host on the newest commit of `main` that changed `agent/` and passed
the `Agent` workflow. The user timer `mortar-compose-updater.timer` runs it each minute. It holds no GitHub credential,
because the repository is public. `setup.sh` does not install it: the
[runbook](../../../docs/operations/agent-runbook.md#install-automatic-updates) has the steps.

| Step   | What it does                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Pick   | Finds the last commit that changed `agent/`, and asks GitHub about that commit, not about the tip of `main`                               |
| Build  | Builds the agent image from that commit                                                                                                   |
| Try    | Starts both children in a separate project with made-up keys, and reads the live config and a copy of the token map with the new code     |
| Switch | Sets `AGENT_IMAGE` in `compose.env`, installs the commit's Compose file when it changed, and recreates the gateway and both children      |
| Check  | Needs all three healthy on the new commit and the bridge unchanged, twice. If not, it puts the version before back and refuses the commit |

- **It never touches** `net`, the bridge, the WhatsApp session, the token map or a memory volume. Recreating `net` also
  recreates the bridge, which logs in to WhatsApp again.
- **It waits** for a missing, running or cancelled check, for GitHub, for 10 GB of free disk, and while the live bot is
  not healthy. A build or trial has three tries.
- **A person installs** a commit that changes the group config, the token map's format, the config schema, a migration,
  `bridge/`, `deploy/bridge.Dockerfile`, `deploy/updater/`, or the `net` or `bridge` service in the Compose file.
- **To stop it,** run `mortar-agent hold`, which creates `HOLD` in `~/.mortar-agent`. A switch that was cut short is still
  undone.
- **It does not update itself.** After a change to the script, a person copies it to `~/.mortar-agent/updater/`.

In `~/.mortar-agent/updater/`, `update.log` has one line for each decision, `state.json` holds the running commit, which
a person sets once before the first update, and an optional `settings.json` replaces the defaults at the top of the script.

`deploy/updater/update.mjs` is the same idea for a host with a gateway outside Docker. It reads its own `HOLD`, in the agent's
home folder, so `mortar-agent hold` does not stop it.
